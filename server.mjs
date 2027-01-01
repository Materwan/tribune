import http from 'node:http'
import https from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {lookup} from 'node:dns/promises'
import {models,debate,observe,say} from './ai.mjs'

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
const pending=new Set()
const aliases={'/verifie':'/vérifie','/check':'/vérifie','/review':'/bilan'}
const files={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript'],'/art.js':['art.js','text/javascript'],'/i18n.js':['i18n.js','text/javascript'],'/favicon.svg':['favicon.svg','image/svg+xml'],'/favicon.ico':['favicon.ico','image/x-icon']}
// TLS_CERT and TLS_KEY name PEM files from `tailscale cert`; without them the server speaks plain HTTP for local development
const {TLS_CERT,TLS_KEY,PUBLIC_URL}=process.env
const tls=!!(TLS_CERT&&TLS_KEY)
// the address browsers use, which differs from HOST behind a proxy such as Funnel
const site=new URL(PUBLIC_URL||(tls?'https://':'http://')+host+':'+port)
const handle=async(req,res)=>{
  function send(data,status=200){
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  // the cookie names the browser; only its hash is stored, so a leaked database gives no access
  function identify(){
    const token=/(?:^|;) *tribune_id=([\w-]{43}) *(?:;|$)/.exec(req.headers.cookie)?.[1]||randomBytes(32).toString('base64url')
    res.setHeader('Set-Cookie','tribune_id='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000')
    return createHash('sha256').update(token).digest('hex')
  }
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(req.headers.host!==site.host)return send({},403)
  const path=req.url
  if(req.method==='GET'){
    if(Object.hasOwn(files,path)){
      const [name,type]=files[path]
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(readFileSync(join(import.meta.dirname,'public',name)))
    }
    const owner=path==='/api'||path.startsWith('/api/')?identify():undefined
    if(path==='/api/models')return send({models:await models()})
    if(path==='/api')return send({list:db.prepare("SELECT id,updated,json_extract(data,'$.topic') topic,json_extract(data,'$.position') position,coalesce(json_extract(data,'$.lang'),'fr') lang FROM debates WHERE owner=? ORDER BY updated DESC").all(owner)})
    if(path.startsWith('/api/'))return send(get(path.slice(5),owner))
    return send({},404)
  }
  if(req.method!=='POST'||path!=='/api'||req.headers.origin!==site.origin||req.headers['content-type']!=='application/json')return send({},403)
  const owner=identify()
  // lang is the interface language, for error messages; a debate keeps its own in d.lang
  let id,emit,lang='fr'
  try{
    let raw=''
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>16000)return send({},413)}
    const body=JSON.parse(raw)
    lang=body.lang==='en'?'en':'fr'
    const reject=key=>send({error:say(key,lang)},400)
    const d=body.id?get(body.id,owner):{id:randomUUID(),topic:body.topic?.trim(),position:body.position?.trim(),lang,turns:[],observer:[]}
    if(!d)return reject('noDebate')
    if(pending.has(d.id))return reject('busy')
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
    id=d.id
    pending.add(id)
    if(!(await models()).some(m=>m.id===body.model))return reject('noModel')
    d.model=body.model
    if(req.headers.accept==='application/x-ndjson'){
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'})
      res.flushHeaders()
      emit=(type,data)=>{if(!res.destroyed)res.write(JSON.stringify({type,data})+'\n')}
    }
    const onDelta=emit?delta=>emit('delta',delta):undefined
    const command=Object.hasOwn(aliases,input)?aliases[input]:input
    if(body.id && (body.channel==='observer'||command==='/vérifie'||command==='/bilan')){
      const answer=await observe(d,command,onDelta,tool=>emit?.('tool',tool),body.guessFirst===true)
      d.observer??=[]
      if(command!=='/vérifie'&&command!=='/bilan')d.observer.push({role:'user',content:input})
      d.observer.push(answer)
    }else{
      const answer=await debate(d,input,onDelta)
      if(input)d.turns.push({role:'user',content:input})
      d.turns.push({role:'assistant',content:answer})
    }
    db.prepare('INSERT INTO debates(id,owner,updated,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated, data=excluded.data WHERE owner=excluded.owner').run(id,owner,Date.now(),JSON.stringify(d))
    if(emit){emit('done',d);res.end()}
    else send(d)
  }catch(e){
    const error=e.name!=='Error'?say('unavailable',lang):e.key?say(e.key,lang,e.arg):e.message
    if(emit){emit('error',error);res.end()}
    else send({error},502)
  }
  finally{if(id)pending.delete(id)}
}
const server=tls?https.createServer({cert:readFileSync(TLS_CERT),key:readFileSync(TLS_KEY)},handle):http.createServer(handle)
server.listen(port,address)
