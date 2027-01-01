import http from 'node:http'
import https from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {lookup} from 'node:dns/promises'
import {providers,searxng,models,debate,observe,say} from './ai.mjs'

process.umask(0o077)
// HOST may be a Tailscale name (Host header) while binding uses its IPv4 address
const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT)||8768, address=(await lookup(host,{family:4})).address
const db=new DatabaseSync(process.env.DB || join(import.meta.dirname,'tribune.db'))
// debates saved before owners existed belong to nobody: erase them, leaving nothing in free pages
db.exec('PRAGMA secure_delete=ON')
const columns=db.prepare("SELECT name FROM pragma_table_info('debates')").all()
if(columns.length&&!columns.some(c=>c.name==='owner'))db.exec('DROP TABLE debates; VACUUM')
db.exec('CREATE TABLE IF NOT EXISTS debates(id TEXT PRIMARY KEY, owner TEXT NOT NULL, updated INTEGER, data TEXT); CREATE INDEX IF NOT EXISTS debates_owner ON debates(owner)')
const get=(id,owner)=>JSON.parse(db.prepare('SELECT data FROM debates WHERE id=? AND owner=?').get(id,owner)?.data||'null')
// one AI request per owner: owner -> visitor's address and id of the debate being answered, null while it is being created
const pending=new Map()
// shortcut: 60 AI requests an hour per browser, 120 AI requests and 120 model lists per IP address, in fixed hours so a burst across the reset can reach twice the cap; use a sliding window if that gets abused
const hourly=new Map()
const purge=()=>db.prepare('DELETE FROM debates WHERE updated<?').run(Date.now()-30*864e5)
purge()
setInterval(()=>{
  hourly.clear()
  // a locked database must not stop the server: the next hour tries again
  try{purge()}catch(e){console.error('purge: '+e.message)}
},36e5).unref()
const aliases={'/verifie':'/vérifie','/check':'/vérifie','/review':'/bilan'}
const files={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript'],'/art.js':['art.js','text/javascript'],'/i18n.js':['i18n.js','text/javascript'],'/favicon.svg':['favicon.svg','image/svg+xml'],'/favicon.ico':['favicon.ico','image/x-icon']}
// TLS_CERT and TLS_KEY name PEM files from `tailscale cert`; without them the server speaks plain HTTP for local development
const {TLS_CERT,TLS_KEY,PUBLIC_URL}=process.env
const tls=!!(TLS_CERT&&TLS_KEY)
// the address browsers use, which differs from HOST behind a proxy such as Funnel
const site=new URL(PUBLIC_URL||(tls?'https://':'http://')+host+':'+port)
// keys travel in HTTP headers: printable ASCII without spaces
const valid=value=>typeof value==='string'&&/^[!-~]{0,500}$/.test(value)
const explain=(e,lang)=>e.key?say(e.key,lang,e.arg):say('unavailable',lang)
// only what the browser may see: never a key, nor the installer's URL
const keyState=keys=>({providers:Object.entries(providers()).map(([id,{name,link,optional}])=>({id,name,link,optional:!!optional})),provider:keys?.provider??null,hasKey:!!keys?.key,hasBrave:!!keys?.brave,searxng:!!searxng()})
// the address the caps count: a whole /64 in IPv6, since one user owns it
function visitor(req){
  let ip=req.socket.remoteAddress||''
  // only a proxy on this machine can be trusted to set the header: from anywhere else it is forgeable
  if(PUBLIC_URL&&/^(::ffff:)?127\.|^::1$/.test(ip))ip=req.headers['x-forwarded-for']?.split(',').at(-1).trim()||ip
  ip=ip.replace(/^::ffff:(?=[\d.]+$)/i,'')
  if(!ip.includes(':'))return ip
  const [head,tail]=ip.split('::').map(part=>part?part.split(':'):[])
  const groups=tail?[...head,...Array(Math.max(0,8-head.length-tail.length)).fill('0'),...tail]:head
  return groups.slice(0,4).map(group=>parseInt(group,16).toString(16)).join(':')
}
const handle=async(req,res)=>{
  function send(data,status=200){
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  const cookie=(name,value)=>new RegExp('(?:^|;) *'+name+'=('+value+') *(?:;|$)').exec(req.headers.cookie)?.[1]
  const setCookie=(name,value,age=2592000)=>res.appendHeader('Set-Cookie',name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age)
  // the cookie names the browser; only its hash is stored, so a leaked database gives no access
  // only a POST, whose origin is checked, may create one: a link from another site arrives without the cookie and would replace it
  function identify(create){
    const token=cookie('tribune_id','[\\w-]{43}')||(create?randomBytes(32).toString('base64url'):null)
    if(!token)return null
    setCookie('tribune_id',token)
    return createHash('sha256').update(token).digest('hex')
  }
  // anything unexpected in the keys cookie counts as no cookie
  function readKeys(){
    try{
      const {provider,key,brave}=JSON.parse(Buffer.from(cookie('tribune_keys','[\\w-]+'),'base64url'))
      const all=providers()
      if(typeof provider==='string'&&Object.hasOwn(all,provider)&&valid(key)&&valid(brave)&&(key||all[provider].optional))return {provider,key,brave}
    }catch{}
  }
  const writeKeys=keys=>setCookie('tribune_keys',Buffer.from(JSON.stringify(keys)).toString('base64url'))
  function saveKeys(input,lang){
    const reject=key=>send({error:say(key,lang)},400)
    if(input===null){
      setCookie('tribune_keys','',0)
      return send(keyState())
    }
    const all=providers(), old=readKeys()
    const {provider}=input, key=input.key??'', brave=input.brave??''
    if(typeof provider!=='string'||!Object.hasOwn(all,provider))return reject('badProvider')
    if(typeof key!=='string'||typeof brave!=='string')return reject('badKey')
    const keys={provider,key:key.trim()||(old?.provider===provider?old.key:''),brave:brave.trim()||old?.brave||''}
    if(!valid(keys.key)||!valid(keys.brave))return reject('badKey')
    if(!keys.key&&!all[provider].optional)return reject('noKey')
    writeKeys(keys)
    send(keyState(keys))
  }
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(req.headers.host!==site.host)return send({},403)
  const [path,query]=req.url.split('?',2)
  if(req.method==='GET')try{
    if(Object.hasOwn(files,path)){
      const [name,type]=files[path]
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(readFileSync(join(import.meta.dirname,'public',name)))
    }
    const owner=path==='/api'||path.startsWith('/api/')?identify():undefined
    const lang=new URLSearchParams(query).get('lang')==='en'?'en':'fr'
    // renewed here only: a slower response would restore keys replaced or forgotten meanwhile
    if(path==='/api/keys'){
      const keys=readKeys()
      if(keys)writeKeys(keys)
      return send(keyState(keys))
    }
    if(path==='/api/models'){
      const keys=readKeys()
      if(!keys)return send({error:say('noKey',lang)},400)
      // a new key means a call to its provider: without a cap, anyone could test keys from this server
      const ip='models:'+visitor(req)
      if(hourly.get(ip)>=120)return send({error:say('tooMany',lang)},429)
      hourly.set(ip,(hourly.get(ip)||0)+1)
      return send({models:await models(keys)})
    }
    if(path==='/api')return send({list:db.prepare("SELECT id,updated,json_extract(data,'$.topic') topic,json_extract(data,'$.position') position,coalesce(json_extract(data,'$.lang'),'fr') lang FROM debates WHERE owner=? ORDER BY updated DESC").all(owner)})
    if(path.startsWith('/api/'))return send(get(path.slice(5),owner))
    return send({},404)
  }catch(e){
    const lang=new URLSearchParams(query).get('lang')
    return send({error:explain(e,lang)},502)
  }
  if(req.method!=='POST'||path!=='/api'||req.headers.origin!==site.origin||req.headers['content-type']!=='application/json')return send({},403)
  const owner=identify(true)
  // lang is the interface language, for error messages; a debate keeps its own in d.lang
  let held,emit,lang='fr'
  try{
    let raw=''
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>16000)return send({},413)}
    const body=JSON.parse(raw)
    lang=body.lang==='en'?'en':'fr'
    if(body.keys!==undefined)return saveKeys(body.keys,lang)
    const reject=(key,status=400)=>send({error:say(key,lang)},status)
    const d=body.id?get(body.id,owner):{id:randomUUID(),topic:body.topic?.trim(),position:body.position?.trim(),lang,turns:[],observer:[]}
    if(!d)return reject('noDebate')
    if(pending.get(owner)?.id===d.id&&(body.remove||body.guess!==undefined))return reject('busy')
    if(body.id && (d.turns.length!==body.version || (body.observerVersion!==undefined && (d.observer?.length||0)!==body.observerVersion)))return reject('stale')
    if(body.id && body.remove){
      db.prepare('DELETE FROM debates WHERE id=? AND owner=?').run(d.id,owner)
      return send({})
    }
    if(body.id && body.guess!==undefined){
      const {list,entry,check,value}=body.guess||{}
      const claim=['turns','observer'].includes(list)&&Number.isInteger(entry)&&Number.isInteger(check)?d[list]?.[entry]?.checks?.[check]:undefined
      if(!claim)return reject('noClaim')
      if(!['Vrai','Faux','Je ne sais pas'].includes(value))return reject('badGuess')
      if(claim.guess!==null)return reject('guessed')
      claim.guess=value
      db.prepare('UPDATE debates SET data=?, updated=? WHERE id=? AND owner=?').run(JSON.stringify(d),Date.now(),d.id,owner)
      return send(d)
    }
    const input=body.id&&typeof body.input==='string'?body.input.trim():''
    if(!d.topic||!d.position||d.topic.length>250||d.position.length>1200||(body.id&&!input)||input.length>5000)return reject('badFields')
    const keys=readKeys()
    if(!keys)return reject('noKey')
    if(pending.has(owner))return reject('busy',429)
    const ip='ip:'+visitor(req), running=[...pending.values()]
    if(running.filter(r=>r.ip===ip).length>=3)return reject('addressBusy',429)
    if(running.length>=10)return reject('serverBusy',429)
    if(!body.id){
      const count=db.prepare('SELECT count(*) total, count(*) FILTER (WHERE owner=?) own FROM debates').get(owner)
      if(count.own>=30)return reject('maxDebates')
      // debates still being created are not in the table yet
      if(count.total+running.filter(r=>!r.id).length>=2000)return reject('serverFull')
    }
    if(hourly.get(owner)>=60||hourly.get(ip)>=120)return reject('tooMany',429)
    for(const key of [owner,ip])hourly.set(key,(hourly.get(key)||0)+1)
    held=true
    pending.set(owner,{ip,id:body.id?d.id:null})
    const ai={...keys,model:body.model}
    if(!(await models(ai)).some(m=>m.id===ai.model))return reject('noModel')
    d.model=ai.model
    if(req.headers.accept==='application/x-ndjson'){
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'})
      res.flushHeaders()
      emit=(type,data)=>{if(!res.destroyed)res.write(JSON.stringify({type,data})+'\n')}
    }
    const onDelta=emit?delta=>emit('delta',delta):undefined
    const command=Object.hasOwn(aliases,input)?aliases[input]:input
    if(body.id && (body.channel==='observer'||command==='/vérifie'||command==='/bilan')){
      const answer=await observe(ai,d,command,onDelta,tool=>emit?.('tool',tool),body.guessFirst===true)
      d.observer??=[]
      if(command!=='/vérifie'&&command!=='/bilan')d.observer.push({role:'user',content:input})
      d.observer.push(answer)
    }else{
      const answer=await debate(ai,d,input,onDelta)
      if(input)d.turns.push({role:'user',content:input})
      d.turns.push({role:'assistant',content:answer})
    }
    db.prepare('INSERT INTO debates(id,owner,updated,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated, data=excluded.data WHERE owner=excluded.owner').run(d.id,owner,Date.now(),JSON.stringify(d))
    if(emit){emit('done',d);res.end()}
    else send(d)
  }catch(e){
    const error=explain(e,lang)
    if(emit){emit('error',error);res.end()}
    else send({error},502)
  }
  finally{if(held)pending.delete(owner)}
}
const server=tls?https.createServer({cert:readFileSync(TLS_CERT),key:readFileSync(TLS_KEY)},handle):http.createServer(handle)
server.listen(port,address)
