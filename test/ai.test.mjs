import test from 'node:test'
import assert from 'node:assert/strict'
import {verify} from '../ai.mjs'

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
