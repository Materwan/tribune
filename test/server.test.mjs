import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Runs inside the server process: no request leaves it and the real tailscale is never called
const stub=`
import child from 'node:child_process'
import {promisify} from 'node:util'
import {syncBuiltinESMExports} from 'node:module'
globalThis.fetch=async (url,options)=>{
  console.error('fetch '+url)
  if(String(url).includes('brave'))return Response.json({web:{results:[{title:'t',url:'https://www.insee.fr/a',description:'extrait'}]}})
  if(!String(url).endsWith('/chat/completions'))throw Error('no network in tests')
  const system=JSON.parse(options.body).messages[0].content
  const content=/^(Extrais|Extract)/.test(system)?'{"claims":[{"role":"assistant","fact":"f","query":"q"}]}':/^(Vérificateur|Neutral)/.test(system)?'{"verdict":"'+(system.startsWith('Neutral')?'Confirmed':'Confirmé')+'","reason":"r","indices":[0]}':'Thèse.'
  return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
}
const seen={}
child.execFile=()=>{}
child.execFile[promisify.custom]=async(file,args)=>{
  const ip=args.at(-1)
  seen[ip]=(seen[ip]||0)+1
  console.error('whois '+ip)
  if(ip==='127.0.0.2'&&seen[ip]===1)throw Error('whois failed')
  return {stdout:JSON.stringify({Node:{User:ip==='127.0.0.2'?1:2}})}
}
syncBuiltinESMExports()
`

async function freePort(){
  const probe=net.createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  probe.close()
  await once(probe,'close')
  return port
}

async function start(t){
  const port=await freePort()
  // launched from another directory, with a minimal environment so no real key is inherited
  const child=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),join(import.meta.dirname,'..','server.mjs')],
    {cwd:tmpdir(),env:{DB:':memory:',PORT:String(port),OWNER:'1',OPENCODE_API_KEY:'test',BRAVE_API_KEY:'test'},stdio:['ignore','ignore','pipe']})
  const server={url:'http://127.0.0.1:'+port,port,log:''}
  child.stderr.on('data',chunk=>server.log+=chunk)
  t.after(async()=>{
    if(child.exitCode!==null||child.signalCode)return
    child.kill()
    await once(child,'exit')
  })
  for(let i=0;i<100;i++){
    try{await fetch(server.url+'/');return server}
    catch{await new Promise(resolve=>setTimeout(resolve,50))}
  }
  throw Error('server did not start: '+server.log)
}

test('serves the page and rejects a stale debate version',async t=>{
  const {url}=await start(t)
  const page=await fetch(url+'/')
  assert.equal(page.status,200)
  assert.match(await page.text(),/<html/i)
  const post=async body=>{
    const r=await fetch(url+'/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)})
    return {status:r.status,data:await r.json()}
  }
  const model='deepseek-v4.1-flash'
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

test('caches whois answers but not failures',async t=>{
  const server=await start(t)
  const status=localAddress=>new Promise((resolve,reject)=>{
    http.get(server.url+'/',{localAddress,agent:false},r=>{r.resume();resolve(r.statusCode)}).on('error',reject)
  })
  const owner=[await status('127.0.0.2'),await status('127.0.0.2'),await status('127.0.0.2')]
  assert.deepEqual(owner,[403,200,200])
  const stranger=[await status('127.0.0.3'),await status('127.0.0.3')]
  assert.deepEqual(stranger,[403,403])
  assert.equal(server.log.match(/whois 127\.0\.0\.2/g).length,2)
  assert.equal(server.log.match(/whois 127\.0\.0\.3/g).length,1)
})

test('records one guess per claim, without a model call',async t=>{
  const server=await start(t)
  const {url}=server
  const post=async (body,origin=url)=>{
    const r=await fetch(url+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
    return {status:r.status,data:await r.json()}
  }
  const model='deepseek-v4.1-flash'
  const {data:{id}}=await post({topic:'Vote',position:'Pour',model})
  const {data:d}=await post({id,version:1,observerVersion:0,input:'/vérifie',guessFirst:true,model})
  assert.equal(d.observer[0].checks[0].guess,null)
  const guess={list:'observer',entry:0,check:0,value:'Vrai'}
  // no model in the request: a guess does not need the catalog
  const body={id,version:1,observerVersion:1,guess}
  const logged=server.log.length
  assert.equal((await post(body,'http://evil.example')).status,403)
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
  assert.equal((await (await fetch(url+'/api/'+id)).json()).observer[0].checks[0].guess,'Vrai')
  assert.doesNotMatch(server.log.slice(logged),/fetch /)
})

test('keeps each debate’s language, translates errors and accepts English commands',async t=>{
  const server=await start(t)
  const {url}=server
  const post=async body=>{
    const r=await fetch(url+'/api',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)})
    return r.json()
  }
  const model='deepseek-v4.1-flash'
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
  const {list}=await (await fetch(url+'/api')).json()
  assert.deepEqual(Object.fromEntries(list.map(item=>[item.id,item.lang])),{[d.id]:'en',[french.id]:'fr'})
})
