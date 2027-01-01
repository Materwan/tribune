import {art} from './art.js'
import {lang,tr,translate,switchLang} from './i18n.js'
const $=id=>document.getElementById(id)
translate()
$('lang').lang=lang==='fr'?'en':'fr'
const reducedMotion=matchMedia('(prefers-reduced-motion:reduce)')
let running, missed
// update() runs a frame later when animated: await the result before reading the page
function transition(name,update){
 if(!document.startViewTransition||reducedMotion.matches)return update()
 const root=document.documentElement
 const next=running=document.startViewTransition(update)
 root.dataset.transition=name
 next.ready.catch(()=>{})
 next.finished.finally(()=>{
  if(running!==next)return
  running=undefined
  delete root.dataset.transition
 })
 return next.updateCallbackDone
}
// the snapshot swallows clicks: end the animation and pass the click to what is underneath
addEventListener('pointerdown',e=>{
 missed=undefined
 if(!running||e.button||e.target!==document.documentElement)return
 running.skipTransition()
 missed=document.elementFromPoint(e.clientX,e.clientY)?.closest('button,a,input,textarea,select,label')
},true)
addEventListener('click',e=>{
 if(!missed||e.target!==document.documentElement)return
 const hit=missed
 missed=undefined
 hit.focus()
 hit.click()
},true)
let theme
function setTheme(name,animate){
 theme=localStorage.theme=name
 const apply=()=>{
  document.documentElement.dataset.theme=theme
  $('theme').textContent=theme==='dark'?'☀':'☾'
  $('theme').setAttribute('aria-label',tr(theme==='dark'?'themeLight':'themeDark'))
 }
 if(animate)transition('theme',apply)
 else apply()
}
setTheme(localStorage.theme==='light'?'light':'dark')
$('theme').onclick=()=>setTheme(theme==='dark'?'light':'dark',true)
const paths={
 key:'M12 15.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0M10.7 12.3 21 2m-5 5 3 3m0-6 2 2',
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v5l3 2',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.1',
 box:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 down:'M6 9l6 6 6-6',arrow:'M3 12h17m-7-7 7 7-7 7',
 refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
 up:'M5 19 19 5M6 5h13v13',close:'M5 5l14 14M19 5 5 19',plus:'M4 12h16M12 4v16',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
 panel:'M3 4h18v16H3zM14 4v16',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
 trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'
}
const icon=name=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))
let page=0, current=null, busy=false, timer
const add=(parent,tag,text,cls='')=>{
 const el=document.createElement(tag)
 el.textContent=text
 el.className=cls
 parent.append(el)
 return el
}
function cards(){
 $('cards').replaceChildren()
 tr('ideas').slice(page,page+4).forEach(([topic,position],i)=>{
  const card=add($('cards'),'button','','card')
  card.innerHTML=art(i)+'<div class="caption"><div class="row">'+tr('categories')[i]+icon('up')+'</div><h3>'+topic.replace(' ?', '\u202f?')+'</h3></div>'
  card.onclick=()=>{
   $('topic').value=topic
   $('position').value=position
   $('position').focus()
  }
 })
}
cards()
$('shuffle').onclick=()=>{page=4-page; cards()}
function notice(text){
 clearTimeout(timer)
 $('status').textContent=text
 $('status').hidden=!text
 if(text)timer=setTimeout(()=>{$('status').hidden=true},6500)
}
// a key lets a message already on screen follow a language switch
const fail=key=>Object.assign(Error(tr(key)),{key})
async function api(path='',data){
 const res=await fetch('/api'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,lang})}:{})
 const result=await res.json()
 if(!res.ok)throw result.error?Error(result.error):fail('denied')
 if(!result)throw fail('notFound')
 return result
}
async function stream(body,onEvent){
 const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify({...body,lang})})
 if(!res.ok){
  const result=await res.json()
  throw result.error?Error(result.error):fail('denied')
 }
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
 let buffer=''
 try{
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   buffer+=value
   const lines=buffer.split('\n')
   buffer=lines.pop()
   for(const line of lines){
    const {type,data}=JSON.parse(line)
    if(type==='done')return data
    if(type==='error')throw Error(data)
    onEvent(type,data)
   }
  }
  throw fail('disconnected')
 }finally{await reader.cancel().catch(()=>{})}
}
const plain=text=>text.replace(/\*\*/g,'').replace(/^#+ /gm,'')
function sourceLink(parent,s){
 const link=add(parent,'a',s.title||s.url)
 link.href=s.url
 link.target='_blank'
 link.rel='noopener noreferrer'
 if(tr('kinds')[s.kind])add(parent,'small',tr('kinds')[s.kind])
}
// a claim awaiting a guess keeps its verdict and sources out of the page
function claim(parent,c,where){
 const box=add(parent,'div','')
 add(box,'small',tr(c.role==='user'?'user':'opponent'))
 add(box,'b',c.fact)
 if(c.guess!==null){
  const verdict=add(box,'p',(tr('verdicts')[c.verdict]||c.verdict)+' — '+c.reason,'verdict')
  if(c.guess)verdict.prepend(add(verdict,'small',tr('yourAnswer',tr('guesses')[c.guess]||c.guess)))
  for(const s of c.evidence)sourceLink(add(box,'blockquote',s.text+' '),s)
  return box
 }
 const group=add(box,'div','','guesses')
 group.setAttribute('role','group')
 group.setAttribute('aria-label',tr('yourView',c.fact))
 for(const value of ['Vrai','Faux','Je ne sais pas']){
  const button=add(group,'button',tr('guesses')[value]||value)
  button.type='button'
  button.onclick=()=>guess(box,group,button,{...where,value})
 }
 return box
}
// only this claim is redrawn, so the panel keeps its scroll position
async function guess(box,group,button,answer){
 if(busy)return
 busy=true
 // a language switch would redraw the claim under this request
 $('lang').disabled=true
 const {id,turns,observer}=current
 for(const b of group.children)b.disabled=true
 notice('')
 try{
  const d=await api('',{id,version:turns.length,observerVersion:observer?.length||0,guess:answer})
  if(current?.id!==id||!box.isConnected)return
  current=d
  const next=claim(box.parentElement,d[answer.list][answer.entry].checks[answer.check])
  // scroll anchoring would shift the panel when the claim grows
  const scroller=box.closest('.transcript'), top=scroller.scrollTop
  box.replaceWith(next)
  scroller.scrollTop=top
  const verdict=next.querySelector('.verdict')
  verdict.tabIndex=-1
  verdict.focus({preventScroll:true})
 }catch(e){
  for(const b of group.children)b.disabled=false
  button.focus({preventScroll:true})
  notice(e.message)
 }finally{
  busy=false
  $('lang').disabled=false
 }
}
function checkList(parent,turn){
 const list=current.observer?.includes(turn)?'observer':'turns'
 const entry=current[list].indexOf(turn)
 turn.checks.forEach((c,check)=>claim(parent,c,{list,entry,check}))
 add(parent,'small',tr('disclaimer'))
}
function message(parent,t,observer=false){
 const block=add(parent,'article','',t.role)
 add(block,'strong',tr({user:'user',review:'reviewTitle',check:'checkTitle'}[t.role]||(observer?'observer':'opponent')))
 if(t.role!=='check'){
  add(block,'p',plain(t.content)).lang=current?.lang||'fr'
  if(t.sources?.length){
   const links=add(block,'ul','','sources')
   for(const source of t.sources){
    const item=add(links,'li','['+source.number+'] ')
    sourceLink(item,source)
   }
  }
  if(t.checks?.length)checkList(block,t)
  return block
 }
 if(!t.checks.length)add(block,'p',tr('noFacts'))
 checkList(block,t)
 return block
}
const compact=matchMedia('(max-width:760px)')
let observerOpen=!compact.matches
function setObserver(open,animate){
 observerOpen=open
 $('toggle-observer').setAttribute('aria-expanded',open)
 const apply=()=>{
  $('observer').hidden=!observerOpen
  $('room').classList.toggle('observer-open',observerOpen)
 }
 if(animate)transition('observer',apply)
 else apply()
}
setObserver(observerOpen)
compact.addEventListener('change',()=>setObserver(!compact.matches))
$('toggle-observer').onclick=()=>setObserver(!observerOpen,true)
const nearEnd=el=>el.scrollHeight-el.scrollTop-el.clientHeight<48
function renderThread(parent,turns,observer=false){
 parent.replaceChildren()
 for(const turn of turns)message(parent,turn,observer)
}
function changeLabel(){
 $('change').innerHTML=icon('box')
 $('change').append($('model').selectedOptions[0]?.textContent||tr('model'))
}
function skeleton(parent,kind){
 const box=add(parent,'div','')
 box.setAttribute('aria-hidden','true')
 const bone=(el,cls='')=>add(el,'div','','bone '+cls)
 if(kind==='history')for(let i=0;i<2;i++){
  const row=add(box,'div','','row')
  const text=add(row,'div','','grow')
  bone(text)
  bone(text,'short')
  bone(row,'square')
 }
 else if(kind==='debate')for(const cls of ['title','short','gap','','short'])bone(box,cls)
 else bone(box,'field')
}
// translate() rewrites the element on a language switch
function keyed(el,key){
 el.dataset.i18n=key
 el.textContent=tr(key)
}
// Skeleton while request() runs, then render(data,content); a message and a retry button on failure
function load(box,kind,key,request,render){
 box.replaceChildren()
 const status=add(box,'p','')
 status.setAttribute('role','status')
 status.tabIndex=-1
 const content=add(box,'div','')
 const run=async()=>{
  content.replaceChildren()
  status.className='sr'
  delete status.dataset.i18n
  status.textContent=''
  skeleton(content,kind)
  // a live region is only announced if its text changes after it is in the page
  const announce=setTimeout(()=>keyed(status,key),100)
  try{
   const data=await request()
   delete status.dataset.i18n
   status.textContent=''
   content.replaceChildren()
   render(data,content)
  }catch(e){
   status.className=''
   const failure=e.key||(e.name!=='Error'&&'loadFailed')
   if(failure)keyed(status,failure)
   else{
    delete status.dataset.i18n
    status.textContent=e.message
   }
   content.replaceChildren()
   const retry=add(content,'button','','retry')
   keyed(retry,'retry')
   retry.type='button'
   retry.onclick=()=>{status.focus();run()}
  }finally{clearTimeout(announce)}
 }
 run()
}
// the saved provider and which keys exist, never the keys; this request also renews their cookie
let keyState
const loadKeys=()=>keyState??=api('/keys').catch(e=>{
 keyState=undefined
 throw e
})
// a debate keeps its model when the provider still has it
function selectModel(){
 for(const id of [localStorage.model,current?.model])if([...$('model').options].some(o=>o.value===id))$('model').value=id
}
let catalog
function loadModels(){
 if(catalog)return catalog
 // a newer save or forget replaces catalog: a slower answer is then ignored
 const request=catalog=loadKeys().then(({provider})=>provider?api('/models?lang='+lang):{models:[]}).then(({models})=>{
  if(request!==catalog)return
  for(const m of models)$('model').add(new Option(m.name,m.id))
  selectModel()
  if(models.length)$('model-state').replaceChildren()
  $('modelBox').hidden=!models.length
  $('start').disabled=!models.length
  if(current)changeLabel()
 },e=>{
  if(request!==catalog)return
  catalog=undefined
  throw e
 })
 return request
}
function keyButton(parent){
 const button=add(parent,'button','','add-key')
 button.type='button'
 button.innerHTML=icon('key')
 keyed(add(button,'span',''),'addKey')
 button.onclick=keysDialog
}
function refreshModels(){
 catalog=undefined
 $('model').replaceChildren()
 $('modelBox').hidden=true
 $('start').disabled=true
 if(current)changeLabel()
 load($('model-state'),'model','loadingModels',loadModels,(_,content)=>{if(!$('model').length)keyButton(content)})
}
function keysForm({providers,provider,hasKey,hasBrave,searxng},content){
 const form=add(content,'form','')
 // disabling the fieldset disables every control, so a save cannot be sent twice
 const set=add(form,'fieldset','')
 const field=(parent,tag,id)=>{
  const el=add(parent,tag,'')
  el.id=id
  return el
 }
 const label=(text,id)=>{
  const el=add(set,'label',text)
  el.htmlFor=id
  return el
 }
 const secret=id=>{
  const el=field(set,'input',id)
  el.type='password'
  el.autocomplete='off'
  el.spellcheck=false
  return el
 }
 label(tr('providerLabel'),'provider')
 const box=add(set,'div','','select')
 box.innerHTML='<i>'+icon('box')+'</i>'
 const select=field(box,'select','provider')
 box.insertAdjacentHTML('beforeend','<i>'+icon('down')+'</i>')
 for(const p of providers)select.add(new Option(p.name,p.id))
 select.value=provider||providers[0].id
 const keyLabel=label('','key'), key=secret('key')
 const link=add(set,'a','','get-key')
 link.target='_blank'
 link.rel='noopener noreferrer'
 label(tr('braveKey'),'brave')
 const brave=secret('brave')
 brave.setAttribute('aria-describedby','brave-hint')
 add(set,'small',tr(searxng?'searxngHint':'braveHint')).id='brave-hint'
 add(set,'button',tr('save'),'primary')
 const forget=add(set,'button',tr('forget'),'forget')
 forget.type='button'
 const status=add(form,'p','')
 status.setAttribute('role','status')
 add(form,'small',tr('keysNote'),'note')
 const update=()=>{
  const p=providers.find(p=>p.id===select.value)
  keyLabel.textContent=tr('apiKey',p.name)+(p.optional?' '+tr('optional'):'')
  key.value=''
  key.placeholder=tr(hasKey&&p.id===provider?'keySaved':'pasteKey')
  brave.placeholder=tr(hasBrave?'keySaved':'pasteKey')
  link.textContent=tr('getKey',p.name)
  link.href=p.link
  link.hidden=!p.link
  forget.hidden=!provider
 }
 select.onchange=update
 update()
 select.focus()
 const save=async value=>{
  set.disabled=true
  status.textContent=value?tr('checking'):''
  try{
   const request=api('',{keys:value}), before=keyState
   // a dialog reopened meanwhile waits for this answer, so two saves cannot cross
   keyState=request.catch(()=>before)
   const saved=await request
   ;({provider,hasKey,hasBrave}=saved)
   brave.value=''
   update()
   refreshModels()
   await loadModels()
   // closed or reused while waiting
   if(!form.isConnected)return
   $('modal').close()
   if(document.activeElement===document.body)$('keys').focus()
  }catch(e){
   status.textContent=e.name==='Error'?e.message:tr('loadFailed')
   set.disabled=false
   key.focus()
  }
 }
 form.onsubmit=e=>{
  e.preventDefault()
  save({provider:select.value,key:key.value,brave:brave.value})
 }
 forget.onclick=()=>save(null)
}
function keysDialog(){
 modal(tr('keys'))
 load(add($('body'),'div',''),'model','loadingKeys',loadKeys,keysForm)
}
// animated only between home and debate
function show(d,scroll){
 const moved=!!d!==!!current
 current=d
 // a newer show() replaces a render that is still waiting
 const update=()=>{if(d===current)render(d,scroll)}
 return moved?transition('view',update):update()
}
function render(d,{debateTop,observerTop}={}){
 $('home').hidden=!!d
 $('room').hidden=!d
 document.body.classList.toggle('in-room',!!d)
 if(!d){window.scrollTo(0,0);return}
 if([...$('model').options].some(o=>o.value===d.model))$('model').value=d.model
 changeLabel()
 $('subject').textContent=d.topic
 $('stance').textContent=d.position
 const mainTurns=d.turns.filter(t=>t.role==='user'||t.role==='assistant')
 const observerTurns=[...d.turns.filter(t=>t.role==='check'||t.role==='review'),...(d.observer||[])]
 renderThread($('thread'),mainTurns)
 renderThread($('observer-thread'),observerTurns,true)
 $('observer-empty').hidden=!!observerTurns.length
 $('debate-scroll').scrollTop=debateTop??(mainTurns.length<=1?0:$('debate-scroll').scrollHeight)
 $('observer-scroll').scrollTop=observerTop??$('observer-scroll').scrollHeight
}
async function submit(input,observer=false,field){
 if(busy)return
 if(!$('model').value)return notice(tr('noModel'))
 busy=true
 const previous=current
 const sent=field?.value
 if(field)field.value=''
 const command=observer&&(input==='/vérifie'||input==='/bilan')
 const body=current?{id:current.id,version:current.turns.length,observerVersion:current.observer?.length||0,input,channel:observer?'observer':'debate'}:{topic:$('topic').value.trim(),position:$('position').value.trim(),lang}
 body.model=$('model').value
 body.guessFirst=$('guess-first').checked
 const controls=[...document.querySelectorAll('button:not(#toggle-observer),select,input')].filter(el=>!el.disabled)
 controls.forEach(el=>el.disabled=true)
 notice('')
 if(!previous)await show({...body,turns:[]})
 if(observer)setObserver(true)
 const thread=$(observer?'observer-thread':'thread')
 const scroller=$(observer?'observer-scroll':'debate-scroll')
 $('observer-empty').hidden=observer||!!$('observer-thread').childElementCount
 if(input&&!command)message(thread,{role:'user',content:input},observer)
 const answer=message(thread,{role:input==='/bilan'?'review':'assistant',content:''},observer)
 if(input==='/vérifie')answer.querySelector('strong').textContent=tr('checkTitle')
 const content=answer.querySelector('p')
 const status=add(answer,'div',tr(input==='/vérifie'?'finding':input==='/bilan'?'reviewing':observer?'observing':previous?'replying':'opening'),'response-status')
 status.setAttribute('role','status')
 if(previous)scroller.scrollTop=scroller.scrollHeight
 let raw=''
 try{
  const d=await stream(body,(type,data)=>{
   const follow=nearEnd(scroller)
   if(type==='tool'){
    status.hidden=false
    // a claim search query can hint at the verdict to guess
    status.textContent=!data.active?tr('analysing'):command&&body.guessFirst?tr('searching'):tr('searchingFor',data.query)
   }
   if(type==='delta'){
    status.hidden=true
    raw+=data
    content.textContent=plain(raw)
   }
   if(follow)scroller.scrollTop=scroller.scrollHeight
  })
  show(d,{
   debateTop:!observer&&nearEnd(scroller)?Number.MAX_SAFE_INTEGER:$('debate-scroll').scrollTop,
   observerTop:observer&&nearEnd(scroller)?Number.MAX_SAFE_INTEGER:$('observer-scroll').scrollTop
  })
  if(command&&observerOpen)thread.lastElementChild.scrollIntoView({block:'start'})
 }catch(e){
  show(previous,{debateTop:$('debate-scroll').scrollTop,observerTop:$('observer-scroll').scrollTop})
  // give the message back, before anything typed meanwhile
  if(sent)field.value=[sent,field.value].filter(Boolean).join('\n')
  notice(e.message)
 }finally{
  busy=false
  controls.forEach(el=>el.disabled=false)
  // the model list may have changed during the reply
  $('start').disabled=!$('model').length
 }
}
$('setup').onsubmit=e=>{e.preventDefault();submit('')}
// same aliases as the server: both languages' commands work whatever the interface shows
const aliases={'/verifie':'/vérifie','/check':'/vérifie','/review':'/bilan'}
const canonical=value=>Object.hasOwn(aliases,value)?aliases[value]:value
function bindReply(form,field,observer){
 $(form).onsubmit=e=>{
  e.preventDefault()
  const input=canonical($(field).value.trim())
  if(input)submit(input,observer||input==='/vérifie'||input==='/bilan',$(field))
 }
 $(field).onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){
   e.preventDefault()
   $(form).requestSubmit()
  }
 }
}
bindReply('reply','input',false)
bindReply('observer-reply','observer-input',true)
$('guess-first').checked=localStorage.guessFirst==='1'
$('guess-first').onchange=()=>localStorage.guessFirst=$('guess-first').checked?'1':''
$('check').onclick=()=>submit('/vérifie',true)
$('review').onclick=()=>submit('/bilan',true)
$('brand').onclick=$('back').onclick=()=>{
 $('setup').reset()
 selectModel()
 $('input').value=''
 $('observer-input').value=''
 show(null)
}
function modal(title){
 $('body').replaceChildren()
 $('title').textContent=title
 $('modal').showModal()
}
$('close').onclick=()=>$('modal').close()
// typed keys must not stay in the page, however the dialog was closed
$('modal').onclose=()=>{if(!$('modal').open)$('body').replaceChildren()}
$('keys').onclick=keysDialog
$('help').onclick=()=>{
 modal(tr('help'))
 for(const text of tr('helpText'))add($('body'),'p',text)
}
$('change').onclick=()=>{
 modal(tr('modelTitle'))
 load(add($('body'),'div',''),'model','loadingModels',loadModels,(_,content)=>{
  if(!$('model').length)return keyButton(content)
  const select=$('model').cloneNode(true)
  select.removeAttribute('id')
  select.value=$('model').value
  select.setAttribute('aria-label',tr('modelSelect'))
  content.append(select)
  select.onchange=()=>{
   $('model').value=select.value
   localStorage.model=select.value
   changeLabel()
   $('modal').close()
  }
 })
}
function historyList(list,content){
 if(!list.length)add(content,'p',tr('noHistory'))
 for(const item of list){
  const row=add(content,'div','','row')
  const open=add(row,'button',item.topic,'entry')
  add(open,'small',new Date(item.updated).toLocaleDateString(tr('dateLocale'))+' · '+item.position)
  const del=add(row,'button','')
  del.innerHTML=icon('trash')
  del.setAttribute('aria-label',tr('remove'))
  // the list is replaced while loading, so a second click cannot start another load
  open.onclick=()=>{
   const box=content.parentElement
   $('close').focus()
   load(box,'debate','loadingDebate',()=>api('/'+item.id),d=>{
    // the dialog was closed or reused while loading
    if(!$('modal').open||!box.isConnected)return
    $('modal').close()
    $('input').value=''
    $('observer-input').value=''
    show(d)
   })
  }
  del.onclick=async()=>{
   if(!confirm(tr('confirmRemove')))return
   try{
    const d=await api('/'+item.id)
    await api('',{id:d.id,version:d.turns.length,observerVersion:d.observer?.length||0,remove:true})
    row.remove()
    if(d.id===current?.id)$('back').click()
    if(!content.children.length)add(content,'p',tr('noDebates'))
   }catch(e){alert(e.message)}
  }
 }
}
$('history').onclick=()=>{
 modal(tr('history'))
 load(add($('body'),'div',''),'history','loadingHistory',()=>api(),({list},content)=>historyList(list,content))
}
$('lang').onclick=()=>{
 switchLang()
 $('lang').lang=lang==='fr'?'en':'fr'
 setTheme(theme)
 cards()
 notice('')
 if(!current)return
 // redraw in place; render() would otherwise reset a model picked since the last reply
 const model=$('model').value
 render(current,{debateTop:$('debate-scroll').scrollTop,observerTop:$('observer-scroll').scrollTop})
 $('model').value=model
 changeLabel()
}
$('model').onchange=()=>localStorage.model=$('model').value
refreshModels()
