import http from 'node:http'
import https from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {lookup} from 'node:dns/promises'
import {models,debate,observe,say} from './ai.mjs'

process.umask(0o077)
const run=promisify(execFile)
// HOST may be a Tailscale name (Host header) while binding and self-checks use its IPv4 address
const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT)||8768, address=(await lookup(host,{family:4})).address
const db=new DatabaseSync(process.env.DB || join(import.meta.dirname,'tribune.db'))
db.exec('CREATE TABLE IF NOT EXISTS debates(id TEXT PRIMARY KEY, updated INTEGER, data TEXT)')
const get=id=>JSON.parse(db.prepare('SELECT data FROM debates WHERE id=?').get(id)?.data||'null')
const pending=new Set()
const aliases={'/verifie':'/vérifie','/check':'/vérifie','/review':'/bilan'}
const files={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript'],'/art.js':['art.js','text/javascript'],'/i18n.js':['i18n.js','text/javascript'],'/favicon.svg':['favicon.svg','image/svg+xml'],'/favicon.ico':['favicon.ico','image/x-icon']}
const whois=new Map()
async function allowed(ip){
  if(ip===address)return true
  const hit=whois.get(ip)
  if(hit && performance.now()<hit.expires)return hit.ok
  const {stdout}=await run('/usr/bin/tailscale',['whois','--json',ip],{timeout:3000})
  const ok=!!process.env.OWNER && String(JSON.parse(stdout).Node.User)===process.env.OWNER
  // only answers are cached: a failed whois throws above and is retried
  if(whois.size>=100)whois.clear()
  whois.set(ip,{ok,expires:performance.now()+5000})
  return ok
}
const handle=async(req,res)=>{
  function send(data,status=200){
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(req.headers.host!==host+':'+port || !await allowed(req.socket.remoteAddress).catch(()=>false))return send({},403)
  const path=req.url
  if(req.method==='GET'){
    if(Object.hasOwn(files,path)){
      const [name,type]=files[path]
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(readFileSync(join(import.meta.dirname,'public',name)))
    }
    if(path==='/api/models')return send({models:await models()})
    if(path==='/api')return send({list:db.prepare("SELECT id,updated,json_extract(data,'$.topic') topic,json_extract(data,'$.position') position,coalesce(json_extract(data,'$.lang'),'fr') lang FROM debates ORDER BY updated DESC").all()})
    if(path.startsWith('/api/'))return send(get(path.slice(5)))
    return send({},404)
  }
  const origin=(req.socket.encrypted?'https://':'http://')+req.headers.host
  if(req.method!=='POST'||path!=='/api'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send({},403)
  // lang is the interface language, for error messages; a debate keeps its own in d.lang
  let id,emit,lang='fr'
  try{
    let raw=''
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>16000)return send({},413)}
    const body=JSON.parse(raw)
    lang=body.lang==='en'?'en':'fr'
    const reject=key=>send({error:say(key,lang)},400)
    const d=body.id?get(body.id):{id:randomUUID(),topic:body.topic?.trim(),position:body.position?.trim(),lang,turns:[],observer:[]}
    if(!d)return reject('noDebate')
    if(pending.has(d.id))return reject('busy')
    if(body.id && (d.turns.length!==body.version || (body.observerVersion!==undefined && (d.observer?.length||0)!==body.observerVersion)))return reject('stale')
    if(body.id && body.remove){
      db.prepare('DELETE FROM debates WHERE id=?').run(d.id)
      return send({})
    }
    if(body.id && body.guess!==undefined){
      const {list,entry,check,value}=body.guess||{}
      const claim=['turns','observer'].includes(list)&&Number.isInteger(entry)&&Number.isInteger(check)?d[list]?.[entry]?.checks?.[check]:undefined
      if(!claim)return reject('noClaim')
      if(!['Vrai','Faux','Je ne sais pas'].includes(value))return reject('badGuess')
      if(claim.guess!==null)return reject('guessed')
      claim.guess=value
      db.prepare('UPDATE debates SET data=?, updated=? WHERE id=?').run(JSON.stringify(d),Date.now(),d.id)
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
    db.prepare('INSERT OR REPLACE INTO debates VALUES(?,?,?)').run(id,Date.now(),JSON.stringify(d))
    if(emit){emit('done',d);res.end()}
    else send(d)
  }catch(e){
    const error=e.name!=='Error'?say('unavailable',lang):e.key?say(e.key,lang,e.arg):e.message
    if(emit){emit('error',error);res.end()}
    else send({error},502)
  }
  finally{if(id)pending.delete(id)}
}
// TLS_CERT and TLS_KEY name PEM files from `tailscale cert`; without them the server speaks plain HTTP for local development
const {TLS_CERT,TLS_KEY}=process.env
const server=TLS_CERT&&TLS_KEY?https.createServer({cert:readFileSync(TLS_CERT),key:readFileSync(TLS_KEY)},handle):http.createServer(handle)
server.listen(port,address)
