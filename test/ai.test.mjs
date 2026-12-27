import test from 'node:test'
import assert from 'node:assert/strict'
import {ask,verify} from '../ai.mjs'

process.env.OPENCODE_API_KEY='test'
process.env.BRAVE_API_KEY='test'
const realFetch=globalThis.fetch

function stub(url,verdict){
  let calls=0
  globalThis.fetch=async u=>{
    const json=data=>({ok:true,json:async()=>data})
    if(String(u).includes('brave'))return json({web:{results:[{title:'t',url,description:'extrait'}]}})
    const content=calls++===0?{claims:[{role:'assistant',fact:'f',query:'q',contre:'c'}]}:{verdict,reason:'r',indices:[0]}
    return json({choices:[{message:{content:JSON.stringify(content)},finish_reason:'stop'}]})
  }
}
const run=()=>verify('m',[{role:'assistant',content:'x'}])

test('Confirmé without a reliable source becomes Introuvable',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://blog.example.com/a','Confirmé')
  assert.equal((await run())[0].verdict,'Introuvable')
})

test('Confirmé with an official source is kept',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Confirmé')
  const [check]=await run()
  assert.equal(check.verdict,'Confirmé')
  assert.equal(check.evidence[0].kind,'primaire')
})

test('streams visible content across SSE and UTF-8 chunk boundaries',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const event=choice=>'data: '+JSON.stringify({choices:[choice]})+'\r\n\r\n'
  const bytes=new TextEncoder().encode(event({delta:{reasoning_content:'privé'}})+
    event({delta:{content:'Débat'}})+event({delta:{content:' ouvert.'}})+
    event({finish_reason:'stop'})+'data: [DONE]\r\n\r\n')
  globalThis.fetch=async (url,options)=>{
    assert.equal(JSON.parse(options.body).stream,true)
    return new Response(new ReadableStream({start(controller){
      for(const byte of bytes)controller.enqueue(Uint8Array.of(byte))
      controller.close()
    }}))
  }
  const deltas=[]
  assert.equal(await ask('m','s',[],undefined,delta=>deltas.push(delta)),'Débat ouvert.')
  assert.deepEqual(deltas,['Débat',' ouvert.'])
})

test('rejects a stream cut off before completion',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  globalThis.fetch=async()=>new Response('data: {"choices":[{"delta":{"content":"Début"}}]}\n\n')
  await assert.rejects(ask('m','s',[],undefined,()=>{}),/Réponse incomplète/)
})
