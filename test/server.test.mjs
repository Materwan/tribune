import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Runs inside the server process: no request leaves it
const stub=`
globalThis.fetch=async (url,options)=>{
  console.error('fetch '+url)
  if(String(url).includes('brave'))return Response.json({web:{results:[{title:'t',url:'https://www.insee.fr/a',description:'extrait'}]}})
  if(!String(url).endsWith('/chat/completions'))throw Error('no network in tests')
  const {messages,stream}=JSON.parse(options.body)
  const system=messages[0].content
  const content=/^(Extrais|Extract)/.test(system)?'{"claims":[{"role":"assistant","fact":"f","query":"q"}]}':/^(Vérificateur|Neutral)/.test(system)?'{"verdict":"'+(system.startsWith('Neutral')?'Confirmed':'Confirmé')+'","reason":"r","indices":[0]}':'Thèse.'
  if(stream)return new Response('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:'stop'}]})+'\\n\\n')
  return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
}
`

async function freePort(){
  const probe=net.createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  probe.close()
  await once(probe,'close')
  return port
}

async function start(t,env){
  const port=await freePort()
  // launched from another directory, with a minimal environment so no real key is inherited
  const child=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),join(import.meta.dirname,'..','server.mjs')],
    {cwd:tmpdir(),env:{DB:':memory:',PORT:String(port),OPENCODE_API_KEY:'test',BRAVE_API_KEY:'test',...env},stdio:['ignore','ignore','pipe']})
  const server={url:'http://127.0.0.1:'+port,port,log:''}
  child.stderr.on('data',chunk=>server.log+=chunk)
  server.stop=async()=>{
    if(child.exitCode!==null||child.signalCode)return
    child.kill()
    await once(child,'exit')
  }
  t.after(server.stop)
  for(let i=0;i<100;i++){
    try{await fetch(server.url+'/');return server}
    catch{await new Promise(resolve=>setTimeout(resolve,50))}
  }
  throw Error('server did not start: '+server.log)
}

// one cookie jar per browser
function browser(url,cookie){
  const self={
    get cookie(){return cookie},
    async call(path,{headers,...options}={}){
      const r=await fetch(url+path,{...options,headers:{...cookie&&{Cookie:cookie},...headers}})
      cookie=r.headers.getSetCookie()[0]?.split(';')[0]||cookie
      return r
    },
    get:async path=>(await self.call(path)).json(),
    async post(body,headers){
      const r=await self.call('/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
      return {status:r.status,data:await r.json()}
    }
  }
  return self
}
const model='deepseek-v4.1-flash'

test('serves the page and rejects a stale debate version',async t=>{
  const {url}=await start(t)
  const page=await fetch(url+'/')
  assert.equal(page.status,200)
  assert.match(await page.text(),/<html/i)
  const {post}=browser(url)
  const {data:d}=await post({topic:'Vote',position:'Pour',model})
  assert.equal(d.turns.length,1)
  // the unknown model shows the version check still runs before the model catalog
  for(const stale of [{version:0},{version:1,observerVersion:1}]){
    const r=await post({id:d.id,input:'Réponse',model:'unknown',...stale})
    assert.deepEqual(r,{status:400,data:{error:'Ce débat a changé. Rouvrez-le depuis l’historique.'}})
  }
  assert.equal((await post({id:d.id,input:'Réponse',model:'unknown',version:1})).data.error,'Modèle indisponible.')
})

test('serves the interface strings, complete in both languages',async t=>{
  const {url}=await start(t)
  const script=await fetch(url+'/i18n.js')
  assert.equal(script.status,200)
  assert.match(script.headers.get('content-type'),/^text\/javascript/)
  const {dictionary}=await import('../public/i18n.js')
  assert.deepEqual(Object.keys(dictionary.en),Object.keys(dictionary.fr))
  assert.equal(dictionary.en.ideas.length,8)
  const page=await (await fetch(url+'/')).text()
  const app=await (await fetch(url+'/app.js')).text()
  const used=[...page.matchAll(/data-i18n(?:-[a-z-]+)?="(\w+)"/g),...app.matchAll(/\btr\('(\w+)'/g)]
  for(const [,key] of used)assert.ok(key in dictionary.fr,key)
})

test('lists debates without fetching the model catalog',async t=>{
  const server=await start(t)
  assert.deepEqual(await (await fetch(server.url+'/api')).json(),{list:[]})
  await new Promise(resolve=>setTimeout(resolve,100))
  assert.doesNotMatch(server.log,/v1\/models/)
  const {models}=await (await fetch(server.url+'/api/models')).json()
  assert.equal(models[0].id,'deepseek-v4.1-flash')
  assert.match(server.log,/v1\/models/)
})

test('records one guess per claim, without a model call',async t=>{
  const server=await start(t)
  const {url}=server
  const {post,get}=browser(url)
  const {data:{id}}=await post({topic:'Vote',position:'Pour',model})
  const {data:d}=await post({id,version:1,observerVersion:0,input:'/vérifie',guessFirst:true,model})
  assert.equal(d.observer[0].checks[0].guess,null)
  const guess={list:'observer',entry:0,check:0,value:'Vrai'}
  // no model in the request: a guess does not need the catalog
  const body={id,version:1,observerVersion:1,guess}
  const logged=server.log.length
  assert.equal((await post(body,{Origin:'http://evil.example'})).status,403)
  const refused=[
    [{...body,version:0},/a changé/],
    [{...body,observerVersion:0},/a changé/],
    [{...body,guess:null},/introuvable/],
    [{...body,guess:{...guess,list:'constructor'}},/introuvable/],
    [{...body,guess:{...guess,check:'__proto__'}},/introuvable/],
    [{...body,guess:{...guess,entry:9}},/introuvable/],
    [{...body,guess:{...guess,value:'Peut-être'}},/invalide/]
  ]
  for(const [request,error] of refused){
    const r=await post(request)
    assert.equal(r.status,400)
    assert.match(r.data.error,error)
  }
  assert.equal((await post(body)).data.observer[0].checks[0].guess,'Vrai')
  assert.match((await post(body)).data.error,/n’attend plus/)
  assert.equal((await get('/api/'+id)).observer[0].checks[0].guess,'Vrai')
  assert.doesNotMatch(server.log.slice(logged),/fetch /)
})

test('keeps each debate’s language, translates errors and accepts English commands',async t=>{
  const server=await start(t)
  const {url}=server
  const client=browser(url)
  const post=async body=>(await client.post(body)).data
  assert.equal((await post({lang:'en'})).error,'Fields are missing or too long.')
  assert.equal((await post({lang:'de'})).error,'Champs incomplets ou trop longs.')
  const d=await post({topic:'Vote',position:'For',lang:'en',model})
  assert.equal(d.lang,'en')
  assert.equal((await post({id:d.id,version:1,input:'x',model:'unknown',lang:'en'})).error,'Model unavailable.')
  // the interface language of a later request does not change the debate's
  const reviewed=await post({id:d.id,version:1,input:'/review',model,lang:'fr'})
  assert.equal(reviewed.lang,'en')
  assert.deepEqual(reviewed.observer.map(turn=>turn.role),['review'])
  const checked=await post({id:d.id,version:1,input:'/check',model})
  assert.deepEqual(checked.observer.map(turn=>turn.role),['review','check'])
  const french=await post({topic:'Vote',position:'Pour',model})
  const {list}=await client.get('/api')
  assert.deepEqual(Object.fromEntries(list.map(item=>[item.id,item.lang])),{[d.id]:'en',[french.id]:'fr'})
})

test('keeps each browser’s debates private',async t=>{
  const {url}=await start(t)
  const alice=browser(url), bob=browser(url)
  const {data:{id}}=await alice.post({topic:'Vote',position:'Pour',model})
  await alice.post({id,version:1,input:'/vérifie',guessFirst:true,model})
  const mine=await alice.get('/api/'+id)
  assert.ok(!('owner' in mine))
  assert.deepEqual(await bob.get('/api'),{list:[]})
  assert.equal(await bob.get('/api/'+id),null)
  const missing={status:400,data:{error:'Débat introuvable.'}}
  for(const request of [
    {input:'Réponse',model},
    {guess:{list:'observer',entry:0,check:0,value:'Vrai'}},
    {remove:true}
  ])assert.deepEqual(await bob.post({id,version:1,observerVersion:1,...request}),missing)
  // node:sqlite reads an object as named parameters: it must not shift the owner check
  assert.deepEqual(await bob.post({id:{},version:1,remove:true}),missing)
  assert.deepEqual(await alice.get('/api/'+id),mine)
  assert.equal((await alice.get('/api')).list.length,1)
  assert.deepEqual(await alice.post({id,version:1,remove:true}),{status:200,data:{}})
  assert.deepEqual(await alice.get('/api'),{list:[]})
})

test('sets a protected identity cookie, renews it and replaces a malformed one',async t=>{
  const {url}=await start(t)
  const format=/^tribune_id=([\w-]{43}); Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000$/
  const cookie=async header=>(await fetch(url+'/api',{headers:header===undefined?{}:{Cookie:header}})).headers.get('set-cookie')
  const first=await cookie()
  assert.match(first,format)
  const own=first.split(';')[0]
  assert.equal(await cookie(own),first)
  assert.equal(await cookie('other=a=b; xtribune_id=1; '+own+'; last'),first)
  for(const bad of ['tribune_id=short',own+'x','x'+own,'tribune_id='+'!'.repeat(43)]){
    const fresh=await cookie(bad)
    assert.match(fresh,format)
    assert.notEqual(fresh,first)
  }
  assert.equal((await fetch(url+'/')).headers.get('set-cookie'),null)
  const refused=await fetch(url+'/api',{method:'POST',headers:{Origin:'http://evil.example','Content-Type':'application/json'},body:'{}'})
  assert.equal(refused.status,403)
  assert.equal(refused.headers.get('set-cookie'),null)
  // the streaming response sends its headers before the reply exists
  const client=browser(url)
  const r=await client.call('/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify({topic:'Vote',position:'Pour',model})})
  assert.match(r.headers.get('set-cookie'),format)
  const done=JSON.parse((await r.text()).trim().split('\n').at(-1))
  assert.equal(done.type,'done')
  assert.equal((await client.get('/api')).list[0].id,done.data.id)
})

function tempDB(t){
  const dir=mkdtempSync(join(tmpdir(),'tribune-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return join(dir,'test.db')
}

test('wipes debates saved without an owner, then keeps new ones across restarts',async t=>{
  const DB=tempDB(t)
  const old=new DatabaseSync(DB)
  old.exec('CREATE TABLE debates(id TEXT PRIMARY KEY, updated INTEGER, data TEXT)')
  old.prepare('INSERT INTO debates VALUES(?,?,?)').run('old',1,JSON.stringify({topic:'ancien-secret '.repeat(1000)}))
  old.close()
  let server=await start(t,{DB})
  const client=browser(server.url)
  assert.equal(await client.get('/api/old'),null)
  assert.doesNotMatch(readFileSync(DB,'latin1'),/ancien-secret/)
  const {data:{id}}=await client.post({topic:'Vote',position:'Pour',model})
  await server.stop()
  const token=client.cookie.split('=')[1]
  const file=readFileSync(DB,'latin1')
  assert.ok(!file.includes(token))
  assert.ok(file.includes(createHash('sha256').update(token).digest('hex')))
  server=await start(t,{DB})
  assert.equal((await browser(server.url,client.cookie).get('/api/'+id)).id,id)
})

test('accepts only the PUBLIC_URL host and origin when set',async t=>{
  // the default port is dropped, as browsers do
  const {port}=await start(t,{PUBLIC_URL:'https://server.tailnet.ts.net:443/'})
  const status=(host,origin)=>new Promise((resolve,reject)=>{
    const headers={Host:host,...origin&&{Origin:origin,'Content-Type':'application/json'}}
    http.request({port,path:'/api',method:origin?'POST':'GET',headers,agent:false},r=>{r.resume();resolve(r.statusCode)}).on('error',reject).end(origin?'{}':undefined)
  })
  const host='server.tailnet.ts.net', origin='https://'+host
  assert.equal(await status(host),200)
  assert.equal(await status('127.0.0.1:'+port),403)
  assert.equal(await status('evil.example'),403)
  // 400 is the empty debate: the request got past the checks
  assert.equal(await status(host,origin),400)
  for(const bad of ['http://'+host,'https://evil.example','http://127.0.0.1:'+port])assert.equal(await status(host,bad),403)
})
