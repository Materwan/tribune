import {after,test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {copyFileSync,cpSync,mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// a copy outside the project: no .env there can add a provider or a search source
const root=mkdtempSync(join(tmpdir(),'tribune-'))
after(()=>rmSync(root,{recursive:true}))
for(const file of ['server.mjs','ai.mjs'])copyFileSync(join(import.meta.dirname,'..',file),join(root,file))
cpSync(join(import.meta.dirname,'..','public'),join(root,'public'),{recursive:true})

// Runs inside the server process: no request leaves it
const stub=`
globalThis.fetch=async (url,options)=>{
  console.error('fetch '+url)
  if(String(url).includes('brave'))return Response.json({web:{results:[{title:'t',url:'https://www.insee.fr/a',description:'extrait'}]}})
  if(String(url).includes('down.invalid'))throw TypeError('down '+url)
  if(String(url).includes('searxng'))return Response.json({results:[{title:'t',url:'https://www.insee.fr/a',content:'extrait'}]})
  const key=options.headers.Authorization
  if(key==='Bearer down-key')throw TypeError('down '+url+key)
  if(key==='Bearer refused-key')return new Response('',{status:401})
  if(String(url).endsWith('/models'))return Response.json({data:[{id:'deepseek-v4.1-flash',type:'chat',api:{'chat-completions':true}}]})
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
  const child=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),join(root,'server.mjs')],
    {cwd:tmpdir(),env:{DB:':memory:',PORT:String(port),...env},stdio:['ignore','ignore','pipe']})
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
  const jar=new Map()
  const keep=pair=>pair.endsWith('=')?jar.delete(pair.slice(0,-1)):jar.set(pair.split('=')[0],pair)
  cookie?.split('; ').forEach(keep)
  const self={
    get cookie(){return [...jar.values()].join('; ')},
    async call(path,{headers,...options}={}){
      const r=await fetch(url+path,{...options,headers:{...jar.size&&{Cookie:self.cookie},...headers}})
      for(const header of r.headers.getSetCookie())keep(header.split(';')[0])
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
const keys={provider:'go',key:'sk-secret-ai',brave:'brave-secret'}
// a browser that has saved its keys
async function user(url){
  const client=browser(url)
  assert.equal((await client.post({keys})).status,200)
  return client
}
const model='deepseek-v4.1-flash'

test('serves the page and rejects a stale debate version',async t=>{
  const {url}=await start(t)
  const page=await fetch(url+'/')
  assert.equal(page.status,200)
  assert.match(await page.text(),/<html/i)
  const {post}=await user(url)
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
  // keys given directly, through keyed(), to load() or picked by a condition
  const patterns=[/\btr\('(\w+)'/g,/\bkeyed\(.*,'(\w+)'\)/g,/\bload\(.*,'(loading\w+)'/g,/\btr\([^()'\n]*\?'(\w+)':'(\w+)'/g]
  const used=[...page.matchAll(/data-i18n(?:-[a-z-]+)?="(\w+)"/g),...patterns.flatMap(pattern=>[...app.matchAll(pattern)])]
  for(const [,...keys] of used)for(const key of keys)assert.ok(key in dictionary.fr,key)
})

test('lists debates without fetching the model catalog',async t=>{
  const server=await start(t)
  const client=await user(server.url)
  assert.deepEqual(await client.get('/api'),{list:[]})
  await new Promise(resolve=>setTimeout(resolve,100))
  assert.doesNotMatch(server.log,/v1\/models/)
  const {models}=await client.get('/api/models')
  assert.equal(models[0].id,'deepseek-v4.1-flash')
  assert.match(server.log,/v1\/models/)
})

test('records one guess per claim, without a model call',async t=>{
  const server=await start(t)
  const {url}=server
  const {post,get}=await user(url)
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
  const client=await user(url)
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
  const alice=await user(url), bob=await user(url)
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
  const client=await user(url)
  const r=await client.call('/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify({topic:'Vote',position:'Pour',model})})
  assert.match(r.headers.getSetCookie()[0],format)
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
  const client=await user(server.url)
  assert.equal(await client.get('/api/old'),null)
  assert.doesNotMatch(readFileSync(DB,'latin1'),/ancien-secret/)
  const {data:{id}}=await client.post({topic:'Vote',position:'Pour',model})
  await server.stop()
  const token=/tribune_id=([\w-]+)/.exec(client.cookie)[1]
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

const attributes='; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='
const keysCookie=r=>r.headers.getSetCookie().filter(c=>c.startsWith('tribune_keys='))
const encode=value=>'tribune_keys='+Buffer.from(value).toString('base64url')
const decode=client=>JSON.parse(Buffer.from(/tribune_keys=([\w-]+)/.exec(client.cookie)[1],'base64url'))
const send=(client,url,body)=>client.call('/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)})

test('saves, keeps, replaces, renews and forgets keys',async t=>{
  const {url}=await start(t)
  const client=browser(url)
  const empty=await client.get('/api/keys')
  assert.deepEqual(empty.providers.map(p=>p.id).slice(0,6),['go','openai','mistral','openrouter','groq','deepseek'])
  assert.deepEqual(empty.providers[0],{id:'go',name:'OpenCode Go',link:'https://opencode.ai/go',optional:false})
  assert.deepEqual([empty.provider,empty.hasKey,empty.hasBrave,empty.searxng],[null,false,false,false])
  const state=data=>[data.provider,data.hasKey,data.hasBrave]
  const saved=await send(client,url,{keys:{...keys,key:'  sk-secret-ai\n'}})
  assert.equal(keysCookie(saved).length,1)
  assert.ok(keysCookie(saved)[0].endsWith(attributes+'2592000'))
  assert.deepEqual(state(await saved.json()),['go',true,true])
  assert.deepEqual(decode(client),keys)
  // only loading the keys renews it: a slower response must not restore old ones
  assert.deepEqual(keysCookie(await client.call('/api/keys')),keysCookie(saved))
  for(const path of ['/api','/api/models','/api/none'])assert.deepEqual(keysCookie(await client.call(path)),[],path)
  for(const body of [{},{topic:'Vote',position:'Pour',model},{keys:{provider:'constructor'}}])assert.deepEqual(keysCookie(await send(client,url,body)),[])
  assert.deepEqual(state(await client.get('/api/keys')),['go',true,true])
  await client.post({keys:{provider:'go'}})
  assert.deepEqual(decode(client),keys)
  await client.post({keys:{provider:'go',key:'sk-new',brave:''}})
  assert.deepEqual(decode(client),{...keys,key:'sk-new'})
  // a key belongs to its provider; the Brave key does not
  assert.equal((await client.post({keys:{provider:'openai'}})).status,400)
  await client.post({keys:{provider:'openai',key:'sk-other'}})
  assert.deepEqual(decode(client),{...keys,provider:'openai',key:'sk-other'})
  const forgotten=await send(client,url,{keys:null})
  assert.deepEqual(keysCookie(forgotten),['tribune_keys='+attributes+'0'])
  assert.deepEqual(state(await forgotten.json()),[null,false,false])
  assert.ok(!client.cookie.includes('tribune_keys'))
})

test('rejects bad keys in the request’s language and ignores a bad cookie',async t=>{
  const {url}=await start(t)
  const client=await user(url)
  const bad=[
    {...keys,key:'a\nb'},{...keys,key:'clé'},{...keys,key:'a b'},{...keys,key:'x'.repeat(501)},{...keys,key:5},{...keys,brave:'a\r\nb'},{...keys,brave:['x']},
    {...keys,provider:'constructor'},{...keys,provider:'__proto__'},{...keys,provider:['go']},{...keys,provider:'custom-unknown'},{},5
  ]
  for(const request of bad){
    const r=await client.post({keys:request,lang:'en'})
    assert.equal(r.status,400,JSON.stringify(request))
    assert.match(r.data.error,/^(Invalid key|Unknown provider)/)
  }
  assert.match((await client.post({keys:{provider:'x'}})).data.error,/^Fournisseur inconnu/)
  assert.deepEqual(decode(client),keys)
  assert.equal((await client.post({keys:{...keys,key:'x'.repeat(500)}})).status,200)
  for(const cookie of ['tribune_keys=%%%',encode('not json'),encode('null'),encode('{}'),encode(JSON.stringify({...keys,provider:'__proto__'})),encode(JSON.stringify({...keys,key:'a\nb'})),encode(JSON.stringify({...keys,key:''}))]){
    const r=await fetch(url+'/api/keys',{headers:{Cookie:cookie}})
    assert.equal((await r.json()).hasKey,false,cookie)
    assert.deepEqual(keysCookie(r),[])
  }
})

test('needs keys to list models or debate, per browser',async t=>{
  const server=await start(t)
  const {url}=server
  const alice=await user(url), bob=browser(url)
  const noKey={status:400,data:{error:'Ajoutez la clé de votre fournisseur d’IA sur le site.'}}
  const debate={topic:'Vote',position:'Pour',model}
  assert.deepEqual(await bob.post(debate),noKey)
  assert.deepEqual(await bob.post(debate,{Accept:'application/x-ndjson'}),noKey)
  const listed=await bob.call('/api/models?lang=en')
  assert.equal(listed.status,400)
  assert.equal((await listed.json()).error,'Add your AI provider key on the site.')
  assert.doesNotMatch(server.log,/fetch /)
  const {data:d}=await alice.post(debate)
  await alice.post({keys:null})
  assert.deepEqual(await alice.post({id:d.id,version:1,input:'x',model}),noKey)
  assert.deepEqual(await alice.post({id:d.id,version:1,remove:true}),{status:200,data:{}})
})

test('provider failures leave the server alive and no key leaks',async t=>{
  const DB=tempDB(t)
  const server=await start(t,{DB,PROVIDER_URL:'http://installer.invalid/v1'})
  const {url}=server
  const bodies=[]
  const client=browser(url)
  const ask=async (path,body)=>{
    const r=body?await send(client,url,body):await client.call(path)
    const text=await r.text()
    bodies.push(text)
    return [r.status,JSON.parse(text.trim().split('\n').at(-1))]
  }
  for(const [key,english] of [['down-key','OpenCode Go cannot be reached. Try again in a moment.'],['refused-key','OpenCode Go refused the key. Check it.']]){
    await ask('/api',{keys:{...keys,key}})
    assert.deepEqual(await ask('/api/models?lang=en'),[502,{error:english}])
    assert.equal((await ask('/api/models'))[0],502)
    assert.deepEqual(await ask('/api',{topic:'Vote',position:'For',model,lang:'en'}),[502,{error:english}])
  }
  await ask('/api',{keys})
  await ask('/api/keys')
  assert.equal((await ask('/api/models'))[0],200)
  assert.equal((await ask('/api',{topic:'Vote',position:'Pour',model}))[0],200)
  await ask('/api')
  await ask('/api',{keys:{...keys,key:'bad secret'}})
  // the custom provider needs no key, and its URL stays on the server
  assert.equal((await ask('/api',{keys:{provider:'custom'}}))[1].provider,'custom')
  assert.equal((await ask('/api/models'))[0],200)
  await server.stop()
  assert.doesNotMatch(bodies.join(),/sk-secret|brave-secret|down-key|refused-key|installer\.invalid/)
  // the stub logs the URLs it is given, never headers
  assert.doesNotMatch(server.log,/sk-secret|brave-secret|down-key|refused-key/)
  const dir=join(DB,'..')
  for(const file of readdirSync(dir))assert.doesNotMatch(readFileSync(join(dir,file),'latin1'),/sk-secret|brave-secret|down-key|refused-key/)
})


test('says whether SearXNG is there and never sends its URL',async t=>{
  for(const [host,works] of [['searxng.invalid',true],['searxng.down.invalid',false]]){
    const {url}=await start(t,{SEARXNG_URL:'http://'+host+':8888'})
    const client=browser(url)
    const bodies=[]
    const ask=async body=>{
      const r=body?await send(client,url,body):await client.call('/api/keys')
      const text=await r.text()
      bodies.push(text)
      return JSON.parse(text)
    }
    assert.equal((await ask({keys:{provider:'go',key:'k'}})).searxng,true)
    assert.equal((await ask()).searxng,true)
    const d=await ask({topic:'Vote',position:'Pour',model})
    const checked=await ask({id:d.id,version:1,input:'/vérifie',model})
    if(works)assert.equal(checked.observer[0].checks[0].verdict,'Confirmé')
    else assert.match(checked.error,/^La recherche de ce serveur est indisponible\./)
    assert.doesNotMatch(bodies.join(),/searxng\.(down\.)?invalid|8888/)
  }
})
