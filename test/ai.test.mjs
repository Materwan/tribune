import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {ask,debate,observe,verify} from '../ai.mjs'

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

test('rejects a claim extraction without a claims array',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  for(const extract of [{},{claims:'x'}]){
    stub('https://www.insee.fr/a','Confirmé',{extract})
    await assert.rejects(run(),/^Error: Analyse illisible/)
  }
})

// replies are served to the model calls in order; inputs records what each call received
function stubBilan(replies,braveOk=true){
  const seen={inputs:[],searches:0}
  globalThis.fetch=async (u,options)=>{
    const json=data=>({ok:true,json:async()=>data})
    if(String(u).includes('brave')){
      seen.searches++
      return braveOk?json({web:{results:[{title:'t',url:'https://blog.example.com/a',description:'extrait'}]}}):{ok:false,status:429}
    }
    seen.inputs.push(JSON.parse(options.body).messages.at(-1).content)
    const reply=replies.shift()
    const content=typeof reply==='string'?reply:JSON.stringify(reply)
    if(JSON.parse(options.body).stream)return new Response('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:'stop'}]})+'\n\n')
    return json({choices:[{message:{content},finish_reason:'stop'}]})
  }
  return seen
}
const claim=fact=>({role:'user',fact,query:'q'})
const debated={model:'m',turns:[{role:'user',content:'x'}],observer:[{role:'check',checks:[{role:'user',fact:'déjà',verdict:'Faux',reason:'r',evidence:[]}]}]}

test('/bilan checks at most two new claims per side and reuses earlier verdicts',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const verdict={verdict:'Confirmé',reason:'r',indices:[0]}
  const seen=stubBilan([{claims:[claim('déjà'),claim('a'),claim('a'),claim('b'),claim('c')]},verdict,verdict,'Bilan.'])
  const result=await observe(debated,'/bilan')
  assert.deepEqual(result.checks.map(c=>[c.fact,c.verdict]),[['a','Introuvable'],['b','Introuvable']])
  assert.equal(seen.searches,2)
  assert.equal(result.content,'Bilan.')
  assert.deepEqual(JSON.parse(seen.inputs.at(-1)).vérifications.map(c=>c.fact),['déjà','a','b'])
})

test('/bilan is still produced and says so when a search fails',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stubBilan([{claims:[claim('a')]},'Bilan.'],false)
  const deltas=[]
  const result=await observe(debated,'/bilan',delta=>deltas.push(delta))
  assert.match(result.content,/^La vérification des faits a échoué.*Bilan\.$/s)
  assert.equal(deltas.join(''),result.content)
  assert.deepEqual(result.checks,[])
})

test('/bilan without a Brave key makes no check',async t=>{
  // a copy outside the project has no .env to read the key from
  const dir=mkdtempSync(join(tmpdir(),'tribune-'))
  const key=process.env.BRAVE_API_KEY
  delete process.env.BRAVE_API_KEY
  t.after(()=>{globalThis.fetch=realFetch;process.env.BRAVE_API_KEY=key;rmSync(dir,{recursive:true})})
  copyFileSync(join(import.meta.dirname,'..','ai.mjs'),join(dir,'ai.mjs'))
  const ai=await import(join(dir,'ai.mjs'))
  const seen=stubBilan(['Bilan.'])
  assert.deepEqual(await ai.observe(debated,'/bilan'),{role:'review',content:'Bilan.',checks:[]})
  assert.equal(seen.inputs.length,1)
})

test('guess first marks new checks and keeps unguessed verdicts from the models',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Confirmé')
  const checked=await observe({model:'m',turns:[{role:'assistant',content:'x'}]},'/vérifie',undefined,undefined,true)
  assert.equal(checked.checks[0].guess,null)

  const secret=fact=>({role:'user',fact,verdict:'Faux',reason:'secret',evidence:[{url:'https://secret.example',text:'secret'}],guess:null})
  const d={model:'m',turns:[{role:'user',content:'x'}],observer:[{role:'check',checks:[secret('caché')]}]}
  const verdict={verdict:'Confirmé',reason:'secret',indices:[0]}
  const seen=stubBilan([{claims:[claim('nouveau')]},verdict,'Bilan.'])
  const review=await observe(d,'/bilan',undefined,undefined,true)
  assert.equal(review.checks[0].guess,null)
  const sent=JSON.parse(seen.inputs.at(-1))
  assert.deepEqual(sent.vérifications,['caché','nouveau'].map(fact=>({role:'user',fact,enAttente:true})))

  const chat=stubBilan([{queries:[]},'Réponse.'])
  let context
  const stubbed=globalThis.fetch
  globalThis.fetch=async (u,options)=>{
    if(!String(u).includes('brave'))context??=JSON.parse(options.body).messages[1].content
    return stubbed(u,options)
  }
  await observe(d,'question')
  assert.match(context,/caché/)
  assert.doesNotMatch(context,/secret|Faux/)
  assert.equal(chat.inputs.length,2)
  assert.equal(d.observer[0].checks[0].verdict,'Faux')
})

// records model prompts and Brave URLs; every claim gets the same search result and verdict
function stubEnglish(url,verdict,reply='Answer.'){
  const seen={system:[],data:[],search:[]}
  globalThis.fetch=async (u,options)=>{
    if(String(u).includes('brave')){
      seen.search.push(new URL(u).searchParams.get('search_lang'))
      return Response.json({web:{results:[{title:'t',url,description:'excerpt'}]}})
    }
    const [{content:system},...messages]=JSON.parse(options.body).messages
    seen.system.push(system)
    seen.data.push(messages.map(m=>m.content).join('\n'))
    const content=/^Extract|^Extrais/.test(system)?'{"claims":[{"role":"assistant","fact":"f","query":"q"}]}':/^Neutral|^Vérificateur/.test(system)?JSON.stringify({verdict,reason:'r',indices:[0]}):system.includes('web queries')?'{"queries":[]}':reply
    return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
  }
  return seen
}

test('an English debate gets English prompts, labels, search and verdict codes',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const d={model:'m',lang:'en',topic:'Vote',position:'For',turns:[{role:'assistant',content:'x'}]}
  const seen=stubEnglish('https://www.cdc.gov/a','False')
  await debate(d,'')
  assert.match(seen.system[0],/^In English.*political opponent/)
  assert.equal(seen.data[0],'x\nOpen the debate.')
  const {checks}=await observe(d,'/vérifie')
  assert.deepEqual(seen.search,['en'])
  assert.deepEqual([checks[0].verdict,checks[0].evidence[0].kind],['Faux','primaire'])
  assert.match(seen.data.at(-1),/"claim":"f".*"kind":"official"/)
  d.observer=[{role:'check',checks:[{...checks[0],guess:'Vrai'},{...checks[0],fact:'hidden',reason:'secret',guess:null}]}]
  await observe(d,'question')
  const context=seen.data.at(-2)
  assert.match(context,/"topic":"Vote".*"verdict":"False".*"guess":"True".*"fact":"hidden","pending":true/)
  assert.doesNotMatch(context,/secret|Faux|Confirmé|sujet|enAttente/)
  assert.doesNotMatch(seen.system.join(),/français|Tu es/)
})

test('English sources match exact hosts and paths, for English debates only',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const cases=[
    ['en','https://www.parliament.uk/a','primaire'],
    ['en','https://www.reuters.com/fact-check/a','vérification'],
    ['en','https://evilfactcheck.org/a','autre'],
    ['en','https://reuters.com/fact-checking/a','autre'],
    ['en','https://apnews.com/article/fact-check-vote-abc123','vérification'],
    ['en','https://apnews.com/article/election-vote-abc123','autre'],
    ['fr','https://www.cdc.gov/a','autre']
  ]
  for(const [lang,url,kind] of cases){
    stubEnglish(url,lang==='en'?'Debated':'Débattu')
    const [check]=await verify('m',[{role:'assistant',content:'x'}],undefined,lang)
    assert.equal(check.evidence[0].kind,kind,url)
  }
})

test('the /review warning follows the debate language, French stays the default',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  globalThis.fetch=async (u,options)=>{
    if(String(u).includes('brave'))return {ok:false,status:429}
    const system=JSON.parse(options.body).messages[0].content
    const content=/^Extract|^Extrais/.test(system)?'{"claims":[{"role":"user","fact":"a","query":"q"}]}':'Review.'
    return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
  }
  assert.match((await observe({...debated,lang:'en'},'/bilan')).content,/^Fact-checking failed/)
  assert.match((await observe(debated,'/bilan')).content,/^La vérification des faits a échoué/)
})
