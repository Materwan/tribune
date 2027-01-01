import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

delete process.env.PROVIDER_URL
delete process.env.PROVIDER_NAME
delete process.env.SEARXNG_URL
// a copy outside the project: no .env there can add a provider or a search source
const root=mkdtempSync(join(tmpdir(),'tribune-'))
after(()=>rmSync(root,{recursive:true}))
copyFileSync(join(import.meta.dirname,'..','ai.mjs'),join(root,'ai.mjs'))
const {ask,debate,models,observe,providers,say,verify}=await import(join(root,'ai.mjs'))
// a fresh Brave key each time: searches are only spaced out for the same key
let braves=0
const go=()=>({provider:'go',key:'test',brave:'brave-'+braves++,model:'m'})
const realFetch=globalThis.fetch

// raw.extract and raw.check replace the model replies (a string is sent as is)
function stub(url,verdict,raw={}){
  let calls=0
  globalThis.fetch=async u=>{
    const json=data=>({ok:true,json:async()=>data})
    if(String(u).includes('brave'))return json({web:{results:[{title:'t',url,description:'extrait'}]}})
    const reply=calls++===0?(raw.extract??{claims:[{role:'assistant',fact:'f',query:'q'}]}):(raw.check??{verdict,reason:'r',indices:[0]})
    const content=typeof reply==='string'?reply:JSON.stringify(reply)
    return json({choices:[{message:{content},finish_reason:'stop'}]})
  }
}
const run=()=>verify(go(),[{role:'assistant',content:'x'}])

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
  assert.equal(await ask(go(),'s',[],undefined,delta=>deltas.push(delta)),'Débat ouvert.')
  assert.deepEqual(deltas,['Débat',' ouvert.'])
})

test('rejects a stream cut off before completion',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  globalThis.fetch=async()=>new Response('data: {"choices":[{"delta":{"content":"Début"}}]}\n\n')
  await assert.rejects(ask(go(),'s',[],undefined,()=>{}),/Réponse incomplète/)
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
const debated={turns:[{role:'user',content:'x'}],observer:[{role:'check',checks:[{role:'user',fact:'déjà',verdict:'Faux',reason:'r',evidence:[]}]}]}

test('/bilan checks at most two new claims per side and reuses earlier verdicts',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const verdict={verdict:'Confirmé',reason:'r',indices:[0]}
  const seen=stubBilan([{claims:[claim('déjà'),claim('a'),claim('a'),claim('b'),claim('c')]},verdict,verdict,'Bilan.'])
  const result=await observe(go(),debated,'/bilan')
  assert.deepEqual(result.checks.map(c=>[c.fact,c.verdict]),[['a','Introuvable'],['b','Introuvable']])
  assert.equal(seen.searches,2)
  assert.equal(result.content,'Bilan.')
  assert.deepEqual(JSON.parse(seen.inputs.at(-1)).vérifications.map(c=>c.fact),['déjà','a','b'])
})

test('/bilan is still produced and says so when a search fails',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stubBilan([{claims:[claim('a')]},'Bilan.'],false)
  const deltas=[]
  const result=await observe(go(),debated,'/bilan',delta=>deltas.push(delta))
  assert.match(result.content,/^La vérification des faits a échoué.*Bilan\.$/s)
  assert.equal(deltas.join(''),result.content)
  assert.deepEqual(result.checks,[])
})

test('/bilan without a Brave key makes no check',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const seen=stubBilan(['Bilan.'])
  assert.deepEqual(await observe({...go(),brave:''},debated,'/bilan'),{role:'review',content:'Bilan.',checks:[]})
  assert.equal(seen.inputs.length,1)
  await assert.rejects(verify({...go(),brave:''},[]),/clé Brave Search sur le site/)
})

test('guess first marks new checks and keeps unguessed verdicts from the models',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  stub('https://www.insee.fr/a','Confirmé')
  const checked=await observe(go(),{turns:[{role:'assistant',content:'x'}]},'/vérifie',undefined,undefined,true)
  assert.equal(checked.checks[0].guess,null)

  const secret=fact=>({role:'user',fact,verdict:'Faux',reason:'secret',evidence:[{url:'https://secret.example',text:'secret'}],guess:null})
  const d={turns:[{role:'user',content:'x'}],observer:[{role:'check',checks:[secret('caché')]}]}
  const verdict={verdict:'Confirmé',reason:'secret',indices:[0]}
  const seen=stubBilan([{claims:[claim('nouveau')]},verdict,'Bilan.'])
  const review=await observe(go(),d,'/bilan',undefined,undefined,true)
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
  await observe(go(),d,'question')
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
  const d={lang:'en',topic:'Vote',position:'For',turns:[{role:'assistant',content:'x'}]}
  const seen=stubEnglish('https://www.cdc.gov/a','False')
  await debate(go(),d,'')
  assert.match(seen.system[0],/^In English.*political opponent/)
  assert.equal(seen.data[0],'x\nOpen the debate.')
  const {checks}=await observe(go(),d,'/vérifie')
  assert.deepEqual(seen.search,['en'])
  assert.deepEqual([checks[0].verdict,checks[0].evidence[0].kind],['Faux','primaire'])
  assert.match(seen.data.at(-1),/"claim":"f".*"kind":"official"/)
  d.observer=[{role:'check',checks:[{...checks[0],guess:'Vrai'},{...checks[0],fact:'hidden',reason:'secret',guess:null}]}]
  await observe(go(),d,'question')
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
    const [check]=await verify(go(),[{role:'assistant',content:'x'}],undefined,lang)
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
  assert.match((await observe(go(),{...debated,lang:'en'},'/bilan')).content,/^Fact-checking failed/)
  assert.match((await observe(go(),debated,'/bilan')).content,/^La vérification des faits a échoué/)
})

// records each request; reply(url) is the JSON answered
function record(reply=()=>({choices:[{message:{content:'ok'},finish_reason:'stop'}]})){
  const seen=[]
  globalThis.fetch=async (url,options)=>{
    seen.push({url:String(url),headers:options.headers,body:options.body&&JSON.parse(options.body)})
    return Response.json(reply(String(url)))
  }
  return seen
}

test('each provider has its URLs, key header, output limit and extras',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const cases=[
    ['go','https://opencode.ai/inference/go/openai/v1','https://opencode.ai/inference/go/v1/models','max_tokens'],
    ['openai','https://api.openai.com/v1',,'max_completion_tokens'],
    ['mistral','https://api.mistral.ai/v1',,'max_tokens'],
    ['openrouter','https://openrouter.ai/api/v1',,'max_completion_tokens'],
    ['groq','https://api.groq.com/openai/v1',,'max_completion_tokens'],
    ['deepseek','https://api.deepseek.com',,'max_tokens']
  ]
  assert.deepEqual(Object.keys(providers()),cases.map(c=>c[0]))
  for(const [provider,url,catalog=url+'/models',limit] of cases){
    const ai={provider,key:'urls-'+provider,model:'m'}
    const seen=record(u=>u.endsWith('/models')?{data:[{id:'gpt-x',type:'chat',api:{'chat-completions':true},capabilities:{completion_chat:true},architecture:{output_modalities:['text']}}]}:{choices:[{message:{content:'ok'},finish_reason:'stop'}]})
    assert.deepEqual(await models(ai),[{id:'gpt-x',name:'gpt-x'}],provider)
    await ask(ai,'s',[],'session')
    const [list,chat]=seen
    assert.deepEqual([list.url,chat.url],[catalog,url+'/chat/completions'])
    assert.equal(list.headers.Authorization,'Bearer urls-'+provider)
    assert.equal(chat.headers.Authorization,'Bearer urls-'+provider)
    assert.equal(chat.headers['x-opencode-session'],provider==='go'?'session':undefined)
    assert.deepEqual(chat.body,{model:'m',messages:[{role:'system',content:'s'}],[limit]:5000,stream:false,...provider==='openrouter'&&{provider:{data_collection:'deny'}}})
  }
})

test('each model list keeps only chat models, once, sorted except for go',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const ids=async (provider,data)=>{
    record(()=>({data:data.map(m=>typeof m==='string'?{id:m}:m)}))
    return (await models({provider,key:'filter'})).map(m=>m.id)
  }
  const chat={type:'chat',api:{'chat-completions':true}}
  assert.deepEqual(await ids('go',[{id:'z',...chat},{id:'a',...chat},{id:'t',...chat,go:{training:true}},{id:'i',type:'image'},{id:'n',type:'chat'}]),['z','a'])
  assert.deepEqual(await ids('openai',['o3','gpt-5','chatgpt-4o','dall-e-3','whisper-1','omni-moderation','gpt-audio','gpt-realtime','gpt-4o-transcribe','gpt-4o-mini-tts','gpt-image-1','gpt-3.5-turbo-instruct','gpt-5-codex','gpt-4o-search-preview','o3-deep-research','gpt-5-pro','o1-pro-2025']),['chatgpt-4o','gpt-5','o3'])
  assert.deepEqual(await ids('mistral',[{id:'b',capabilities:{completion_chat:true}},{id:'a',capabilities:{completion_chat:true}},{id:'b',capabilities:{completion_chat:true}},{id:'embed',capabilities:{completion_chat:false}}]),['a','b'])
  const out=(id,...output_modalities)=>({id,architecture:{output_modalities}})
  assert.deepEqual(await ids('openrouter',[out('t','text'),out('both','text','image'),out('i','image'),out('t:batch','text'),'none']),['t'])
  assert.deepEqual(await ids('groq',['a',{id:'off',active:false},'whisper-large','x-tts','orpheus-v1','llama-guard']),['a'])
  assert.deepEqual(await ids('deepseek',[{id:'b',name:'A'},{id:'a',name:'B'}]),['b','a'])
})

test('Mistral content chunks keep only the text, streamed or not',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const ai={provider:'mistral',key:'k',model:'m'}
  const chunks=text=>[{type:'thinking',thinking:[{type:'text',text:'privé'}]},{type:'text',text}]
  record(()=>({choices:[{message:{content:chunks('Oui.')},finish_reason:'stop'}]}))
  assert.equal(await ask(ai,'s',[]),'Oui.')
  const event=(content,finish_reason)=>'data: '+JSON.stringify({choices:[{delta:{content},finish_reason}]})+'\n\n'
  globalThis.fetch=async()=>new Response(event([chunks('')[0]])+event(chunks('Dé'))+event('bat','stop'))
  const deltas=[]
  assert.equal(await ask(ai,'s',[],undefined,delta=>deltas.push(delta)),'Débat')
  assert.deepEqual(deltas,['Dé','bat'])
})

test('a refused key and other failures name the provider, and are not cached',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const ai={provider:'mistral',key:'secret-key',model:'m'}
  let status
  globalThis.fetch=async()=>new Response('',{status})
  for(const call of [()=>ask(ai,'s',[]),()=>models(ai)]){
    status=401
    await assert.rejects(call(),/^Error: Mistral a refusé la clé\. Vérifiez-la\.$/)
    for(status of [403,503])await assert.rejects(call(),new RegExp('^Error: Mistral \\('+status+'\\)\\.'))
  }
  globalThis.fetch=async()=>{throw TypeError('down')}
  await assert.rejects(models(ai),/^Error: Mistral est injoignable/)
  record(()=>({data:[]}))
  await assert.rejects(models(ai),/^Error: Mistral ne propose aucun modèle/)
  record(()=>({data:[{id:'a',capabilities:{completion_chat:true}}]}))
  assert.equal((await models(ai)).length,1)
})

test('the model list is cached per provider and key',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const seen=record(()=>({data:[{id:'a'}]}))
  for(const [provider,key] of [['deepseek','one'],['deepseek','one'],['deepseek','two'],['groq','one'],['deepseek','one']])await models({provider,key})
  assert.equal(seen.length,3)
})

test('an expired model list survives a failed refresh, not a refused key',async t=>{
  const now=Date.now
  t.after(()=>{globalThis.fetch=realFetch;Date.now=now})
  const ai={provider:'deepseek',key:'stale'}
  record(()=>({data:[{id:'a'}]}))
  const list=await models(ai)
  Date.now=()=>now()+3600001
  for(const reply of [async()=>new Response('',{status:503}),async()=>{throw TypeError('down')},async()=>Response.json({data:[]})]){
    globalThis.fetch=reply
    assert.deepEqual(await models(ai),list)
  }
  globalThis.fetch=async()=>new Response('',{status:401})
  await assert.rejects(models(ai),/a refusé la clé/)
})

test('the custom provider exists only with PROVIDER_URL, and its key is optional',async t=>{
  // a copy outside the project has no .env to read PROVIDER_URL from
  const dir=mkdtempSync(join(tmpdir(),'tribune-'))
  t.after(()=>{globalThis.fetch=realFetch;delete process.env.PROVIDER_URL;delete process.env.PROVIDER_NAME;rmSync(dir,{recursive:true})})
  copyFileSync(join(import.meta.dirname,'..','ai.mjs'),join(dir,'ai.mjs'))
  const copy=await import(join(dir,'ai.mjs'))
  const ai={provider:'custom',key:'',model:'m'}
  assert.ok(!('custom' in copy.providers()))
  await assert.rejects(copy.ask(ai,'s',[]),/Ajoutez la clé/)
  await assert.rejects(copy.ask({...ai,provider:'constructor',key:'k'},'s',[]),/Ajoutez la clé/)
  await assert.rejects(copy.ask({...ai,provider:'openai'},'s',[]),/Ajoutez la clé/)
  process.env.PROVIDER_URL='http://127.0.0.1:11434/v1/'
  assert.equal(copy.providers().custom.name,'Local')
  process.env.PROVIDER_NAME='Maison'
  assert.equal(copy.providers().custom.name,'Maison')
  const seen=record(u=>u.endsWith('/models')?{data:[{id:'llama'}]}:{choices:[{message:{content:'ok'},finish_reason:'stop'}]})
  await copy.models(ai)
  await copy.ask(ai,'s',[])
  await copy.ask({...ai,key:'k'},'s',[])
  assert.deepEqual(seen.map(r=>r.url),['models','chat/completions','chat/completions'].map(p=>'http://127.0.0.1:11434/v1/'+p))
  assert.deepEqual(seen.map(r=>r.headers.Authorization),[undefined,undefined,'Bearer k'])
  assert.equal(seen[1].body.max_tokens,5000)
})

test('searches are spaced out for one Brave key, not across keys',async t=>{
  t.after(()=>{globalThis.fetch=realFetch})
  const claims={claims:[{role:'assistant',fact:'f',query:'q',contre:'c'}]}
  const times=async ai=>{
    const seen=[]
    stub('https://www.insee.fr/a','Confirmé',{extract:claims})
    const stubbed=globalThis.fetch
    globalThis.fetch=(u,options)=>{
      if(String(u).includes('brave'))seen.push(Date.now())
      return stubbed(u,options)
    }
    await verify(ai,[{role:'assistant',content:'x'}])
    return seen
  }
  const ai=go()
  const [first,second]=await times(ai)
  assert.ok(second-first>=1000)
  const start=Date.now()
  const [other]=await times(go())
  assert.ok(other-start<500)
})


// a fresh module per call: the shared SearXNG spacing then never makes a test wait
let copies=0
async function withSearxng(t){
  process.env.SEARXNG_URL='http://searxng.invalid:8888/'
  t.after(()=>{globalThis.fetch=realFetch;delete process.env.SEARXNG_URL})
  return import(join(root,'ai.mjs')+'?'+copies++)
}
const noBrave=()=>({...go(),brave:''})
// search is the SearXNG answer, or a function replacing the whole search response
function stubSearxng(search,{verdict='Confirmé',claims=[{role:'assistant',fact:'f',query:'q é'}],index=0}={}){
  const seen={urls:[],times:[],data:[]}
  globalThis.fetch=async (u,options)=>{
    if(String(u).includes('brave'))return Response.json({web:{results:[{title:'t',url:'https://www.insee.fr/brave',description:'extrait'}]}})
    if(String(u).includes('searxng')){
      seen.urls.push(String(u))
      seen.times.push(Date.now())
      return typeof search==='function'?search():Response.json(search)
    }
    const {messages,stream}=JSON.parse(options.body)
    const system=messages[0].content
    seen.data.push(messages.at(-1).content)
    const content=/^(Extrais|Extract)/.test(system)?JSON.stringify({claims}):/^(Vérificateur|Neutral)/.test(system)?JSON.stringify({verdict,reason:'r',indices:[index]}):system.includes('requêtes web')?'{"queries":["q"]}':'Réponse [1].'
    if(stream)return new Response('data: '+JSON.stringify({choices:[{delta:{content},finish_reason:'stop'}]})+'\n\n')
    return Response.json({choices:[{message:{content},finish_reason:'stop'}]})
  }
  return seen
}
const hit=(url,content='extrait',title='t')=>({title,url,content})
const exchange=[{role:'assistant',content:'x'}]

test('a Brave key wins over SearXNG, which serves users without one',async t=>{
  const copy=await withSearxng(t)
  const seen=stubSearxng({results:[hit('https://www.insee.fr/searxng')]})
  assert.equal((await copy.verify(go(),exchange))[0].evidence[0].url,'https://www.insee.fr/brave')
  assert.equal(seen.urls.length,0)
  assert.equal((await copy.verify(noBrave(),exchange))[0].evidence[0].url,'https://www.insee.fr/searxng')
  assert.deepEqual(seen.urls,['http://searxng.invalid:8888/search?q=q+%C3%A9&format=json&language=fr'])
})

test('SearXNG searches in the debate’s language',async t=>{
  const copy=await withSearxng(t)
  const seen=stubSearxng({results:[]},{verdict:'Not found'})
  await copy.verify(noBrave(),exchange,undefined,'en')
  assert.match(seen.urls[0],/&language=en$/)
})

test('SearXNG results keep the first 8 with text and drop non-web URLs',async t=>{
  const copy=await withSearxng(t)
  const results=[hit('https://a.example/null',null),hit('https://a.example/empty',''),hit('javascript:alert(1)'),
    ...Array.from({length:9},(_,i)=>hit('https://a.example/'+i,'<b>e</b> '+'x'.repeat(700),'T &amp; '+i))]
  const seen=stubSearxng({results,unresponsive_engines:[['a','CAPTCHA']]},{verdict:'Débattu'})
  await copy.verify(noBrave(),exchange)
  const {sources}=JSON.parse(seen.data.at(-1))
  assert.deepEqual(sources.map(s=>s.url),Array.from({length:7},(_,i)=>'https://a.example/'+i))
  assert.deepEqual([sources[0].title,sources[0].kind,sources[0].text.length],['T & 0','autre',650])
})

test('the verdict rule applies to SearXNG results',async t=>{
  for(const [url,verdict] of [['https://www.insee.fr/a','Confirmé'],['https://blog.example.com/a','Introuvable']]){
    const copy=await withSearxng(t)
    stubSearxng({results:[hit(url)]})
    assert.equal((await copy.verify(noBrave(),exchange))[0].verdict,verdict,url)
  }
})

test('the observer searches through SearXNG',async t=>{
  const copy=await withSearxng(t)
  const seen=stubSearxng({results:[hit('https://www.insee.fr/a')]})
  const answer=await copy.observe(noBrave(),{turns:[]},'question')
  assert.equal(answer.sources[0].url,'https://www.insee.fr/a')
  assert.match(seen.data.at(-2),/question/)
})

test('a SearXNG failure is an error for /vérifie and a warning in /bilan, without its URL',async t=>{
  const cases=[
    [{results:[],unresponsive_engines:[['a','too many requests'],['b','CAPTCHA'],['c','CAPTCHA']]},'searxng','too many requests, CAPTCHA'],
    [()=>new Response('',{status:403}),'searxng',403],
    [()=>new Response('<html>'),'searxngDown'],
    [{},'searxngDown'],
    [()=>{throw TypeError('down http://searxng.invalid:8888')},'searxngDown']
  ]
  for(const [search,key,arg] of cases){
    const claims=[{role:'user',fact:'a',query:'q'}]
    let copy=await withSearxng(t)
    stubSearxng(search,{claims})
    await assert.rejects(copy.verify(noBrave(),[{role:'user',content:'x'}]),e=>{
      assert.deepEqual([e.key,e.arg],[key,arg])
      assert.equal(e.message,say(key,'fr',arg))
      assert.doesNotMatch(e.message+say(key,'en',arg),/invalid|8888/)
      return true
    })
    copy=await withSearxng(t)
    stubSearxng(search,{claims})
    const review=await copy.observe(noBrave(),debated,'/bilan')
    assert.match(review.content,/^La vérification des faits a échoué/)
    assert.deepEqual(review.checks,[])
  }
})

test('no results without a refusing engine is Introuvable, not an error',async t=>{
  const copy=await withSearxng(t)
  stubSearxng({results:[],unresponsive_engines:[]})
  assert.equal((await copy.verify(noBrave(),exchange))[0].verdict,'Introuvable')
})

test('a Brave failure does not fall back to SearXNG',async t=>{
  const copy=await withSearxng(t)
  const seen=stubSearxng({results:[]})
  const stubbed=globalThis.fetch
  globalThis.fetch=async (u,options)=>String(u).includes('brave')?new Response('',{status:429}):stubbed(u,options)
  await assert.rejects(copy.verify(go(),exchange),/^Error: Brave Search \(429\)/)
  assert.equal(seen.urls.length,0)
})

test('SearXNG searches are spaced out across users',async t=>{
  const copy=await withSearxng(t)
  const seen=stubSearxng({results:[]})
  await copy.verify(noBrave(),exchange)
  await copy.verify(noBrave(),exchange)
  assert.ok(seen.times[1]-seen.times[0]>=1000)
})
