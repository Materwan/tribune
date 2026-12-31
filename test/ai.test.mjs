import test from 'node:test'
import assert from 'node:assert/strict'
import {ask,verify} from '../ai.mjs'

process.env.OPENCODE_API_KEY='test'
process.env.BRAVE_API_KEY='test'
const realFetch=globalThis.fetch

// raw.extract and raw.check replace the model replies (a string is sent as is)
function stub(url,verdict,raw={}){
  let calls=0
  globalThis.fetch=async u=>{
    const json=data=>({ok:true,json:async()=>data})
    if(String(u).includes('brave'))return json({web:{results:[{title:'t',url,description:'extrait'}]}})
    const reply=calls++===0?(raw.extract??{claims:[{role:'assistant',fact:'f',query:'q',contre:'c'}]}):(raw.check??{verdict,reason:'r',indices:[0]})
    const content=typeof reply==='string'?reply:JSON.stringify(reply)
    return json({choices:[{message:{content},finish_reason:'stop'}]})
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

test('rejects when the claim extraction is malformed JSON',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Confirmé',{extract:'pas du JSON {'})
  await assert.rejects(run(),/^Error: Analyse illisible/)
})

test('rejects when the verdict call is malformed JSON',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Confirmé',{check:'{verdict: Confirmé'})
  await assert.rejects(run(),/^Error: Analyse illisible/)
})

test('a verdict outside the allowed list becomes Introuvable',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Vrai')
  assert.equal((await run())[0].verdict,'Introuvable')
})

test('invalid evidence indices give Introuvable and no evidence',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const cases=[
    ['out of range',{indices:[5]}],
    ['non-integer',{indices:[0.5]}],
    ['string index',{indices:['0']}],
    ['indices not an array',{indices:'0'}]
  ]
  for(const [name,extra] of cases){
    stub('https://www.insee.fr/a','Confirmé',{check:{verdict:'Confirmé',reason:'r',...extra}})
    const [check]=await run()
    assert.equal(check.verdict,'Introuvable',name)
    assert.deepEqual(check.evidence,[],name)
  }
})
