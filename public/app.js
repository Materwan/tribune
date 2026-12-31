import {art} from './art.js'
const $=id=>document.getElementById(id)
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
  $('theme').setAttribute('aria-label',theme==='dark'?'Activer le thème clair':'Activer le thème sombre')
 }
 if(animate)transition('theme',apply)
 else apply()
}
setTheme(localStorage.theme==='light'?'light':'dark')
$('theme').onclick=()=>setTheme(theme==='dark'?'light':'dark',true)
const paths={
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
const ideas=[
 ['Énergie','Faut-il relancer le nucléaire ?','Défends la construction de nouveaux réacteurs nucléaires en France pour décarboner la production électrique.'],
 ['Institutions','Pour une VIᵉ République ?','Défends une VIᵉ République parlementaire où le pouvoir du président serait réduit.'],
 ['Logement','Faut-il encadrer les loyers ?','Oppose-toi au plafonnement des loyers dans les grandes villes françaises.'],
 ['Économie','Faut-il rétablir l’ISF ?','Défends le rétablissement de l’impôt de solidarité sur la fortune en France.'],
 ['Énergie','Sortir du nucléaire en France ?','Défends une sortie progressive du nucléaire au profit des énergies renouvelables.'],
 ['Institutions','Le vote doit-il être obligatoire ?','Défends le vote obligatoire en France avec reconnaissance du vote blanc.'],
 ['Logement','Construire davantage en ville ?','Défends la densification urbaine pour limiter l’artificialisation des sols.'],
 ['Économie','Un revenu universel pour tous ?','Oppose-toi au versement d’un revenu de base sans condition de ressources.']
]
const kinds={primaire:'Source officielle','vérification':'Service de vérification',autre:'Autre source'}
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
 ideas.slice(page,page+4).forEach(([category,topic,position],i)=>{
  const card=add($('cards'),'button','','card')
  card.innerHTML=art(i)+'<div class="caption"><div class="row">'+category+icon('up')+'</div><h3>'+topic.replace(' ?', '\u202f?')+'</h3></div>'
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
async function api(path='',data){
 const res=await fetch('/api'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'Accès refusé.')
 if(!result)throw Error('Débat introuvable.')
 return result
}
async function stream(body,onEvent){
 const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body:JSON.stringify(body)})
 if(!res.ok){
  const result=await res.json()
  throw Error(result.error||'Accès refusé.')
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
  throw Error('Connexion interrompue. Rouvrez le débat depuis l’historique avant de réessayer.')
 }finally{await reader.cancel().catch(()=>{})}
}
const plain=text=>text.replace(/\*\*/g,'').replace(/^#+ /gm,'')
const labels={user:'Vous',review:'Bilan du débat',check:'Vérification des faits'}
function sourceLink(parent,s){
 const link=add(parent,'a',s.title||s.url)
 link.href=s.url
 link.target='_blank'
 link.rel='noopener noreferrer'
 if(kinds[s.kind])add(parent,'small',kinds[s.kind])
}
// a claim awaiting a guess keeps its verdict and sources out of the page
function claim(parent,c,where){
 const box=add(parent,'div','')
 add(box,'small',c.role==='user'?'Vous':'Adversaire IA')
 add(box,'b',c.fact)
 if(c.guess!==null){
  const verdict=add(box,'p',c.verdict+' — '+c.reason,'verdict')
  if(c.guess)verdict.prepend(add(verdict,'small','Votre réponse : '+c.guess))
  for(const s of c.evidence)sourceLink(add(box,'blockquote',s.text+' '),s)
  return box
 }
 const group=add(box,'div','','guesses')
 group.setAttribute('role','group')
 group.setAttribute('aria-label','Votre avis sur : '+c.fact)
 for(const value of ['Vrai','Faux','Je ne sais pas']){
  const button=add(group,'button',value)
  button.type='button'
  button.onclick=()=>guess(box,group,button,{...where,value})
 }
 return box
}
// only this claim is redrawn, so the panel keeps its scroll position
async function guess(box,group,button,answer){
 if(busy)return
 busy=true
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
 }finally{busy=false}
}
function checkList(parent,turn){
 const list=current.observer?.includes(turn)?'observer':'turns'
 const entry=current[list].indexOf(turn)
 turn.checks.forEach((c,check)=>claim(parent,c,{list,entry,check}))
 add(parent,'small','Analyse de l’IA fondée sur des extraits de Brave Search. Consultez les sources pour vérifier le contexte.')
}
function message(parent,t,observer=false){
 const block=add(parent,'article','',t.role)
 add(block,'strong',labels[t.role]||(observer?'Observateur':'Adversaire IA'))
 if(t.role!=='check'){
  add(block,'p',plain(t.content))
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
 if(!t.checks.length)add(block,'p','Aucun fait vérifiable identifié dans ce dernier échange.')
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
 $('change').append($('model').selectedOptions[0]?.textContent||'Modèle')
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
// Skeleton while request() runs, then render(data,content); a message and a retry button on failure
function load(box,kind,label,request,render){
 box.replaceChildren()
 const status=add(box,'p','')
 status.setAttribute('role','status')
 status.tabIndex=-1
 const content=add(box,'div','')
 const run=async()=>{
  content.replaceChildren()
  status.className='sr'
  status.textContent=''
  skeleton(content,kind)
  // a live region is only announced if its text changes after it is in the page
  const announce=setTimeout(()=>status.textContent=label,100)
  try{
   const data=await request()
   status.textContent=''
   content.replaceChildren()
   render(data,content)
  }catch(e){
   status.className=''
   status.textContent=e.name==='Error'?e.message:'Chargement impossible.'
   content.replaceChildren()
   const retry=add(content,'button','Réessayer','retry')
   retry.type='button'
   retry.onclick=()=>{status.focus();run()}
  }finally{clearTimeout(announce)}
 }
 run()
}
let catalog
function loadModels(){
 return catalog??=api('/models').then(({models})=>{
  for(const m of models)$('model').add(new Option(m.name,m.id))
  // a resumed debate keeps its model even when the list arrives after it
  for(const id of [localStorage.model,current?.model])if(models.some(m=>m.id===id))$('model').value=id
  $('model-state').replaceChildren()
  $('modelBox').hidden=false
  $('start').disabled=false
  if(current)changeLabel()
 }).catch(e=>{
  catalog=undefined
  throw e
 })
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
 if(!$('model').value)return notice('Aucun modèle sélectionné. Ouvrez le choix du modèle.')
 busy=true
 const previous=current
 const command=observer&&(input==='/vérifie'||input==='/bilan')
 const body=current?{id:current.id,version:current.turns.length,observerVersion:current.observer?.length||0,input,channel:observer?'observer':'debate'}:{topic:$('topic').value.trim(),position:$('position').value.trim()}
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
 if(input==='/vérifie')answer.querySelector('strong').textContent=labels.check
 const content=answer.querySelector('p')
 const status=add(answer,'div',input==='/vérifie'?'Repérage des affirmations…':input==='/bilan'?'Analyse du débat…':observer?'L’observateur prépare sa réponse…':previous?'L’IA prépare sa réponse…':'L’IA prépare son ouverture…','response-status')
 status.setAttribute('role','status')
 if(previous)scroller.scrollTop=scroller.scrollHeight
 let raw=''
 try{
  const d=await stream(body,(type,data)=>{
   const follow=nearEnd(scroller)
   if(type==='tool'){
    status.hidden=false
    // a claim search query can hint at the verdict to guess
    status.textContent=!data.active?'Analyse des résultats…':command&&body.guessFirst?'Recherche Brave…':'Recherche Brave · '+data.query
   }
   if(type==='delta'){
    status.hidden=true
    raw+=data
    content.textContent=plain(raw)
   }
   if(follow)scroller.scrollTop=scroller.scrollHeight
  })
  if(field&&(field.value.trim()===input||input==='/vérifie'&&field.value.trim()==='/verifie'))field.value=''
  show(d,{
   debateTop:!observer&&nearEnd(scroller)?Number.MAX_SAFE_INTEGER:$('debate-scroll').scrollTop,
   observerTop:observer&&nearEnd(scroller)?Number.MAX_SAFE_INTEGER:$('observer-scroll').scrollTop
  })
  if(command&&observerOpen)thread.lastElementChild.scrollIntoView({block:'start'})
 }catch(e){
  show(previous,{debateTop:$('debate-scroll').scrollTop,observerTop:$('observer-scroll').scrollTop})
  notice(e.message)
 }finally{
  busy=false
  controls.forEach(el=>el.disabled=false)
 }
}
$('setup').onsubmit=e=>{e.preventDefault();submit('')}
function bindReply(form,field,observer){
 $(form).onsubmit=e=>{
  e.preventDefault()
  const value=$(field).value.trim()
  const input=value==='/verifie'?'/vérifie':value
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
 $('model').value=current?.model||localStorage.model||$('model').options[0]?.value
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
$('help').onclick=()=>{
 modal('Mode d’emploi')
 for(const text of [
 'Choisissez un sujet et indiquez la position à défendre. Une carte préremplit ces deux champs. Vous pouvez les modifier avant de commencer.',
 'L’IA ouvre le débat. Questionnez ses arguments ou défendez votre point de vue. Utilisez Maj + Entrée pour revenir à la ligne sur ordinateur.',
 'Dans l’observateur, Vérifier analyse le dernier échange. Un vérificateur indépendant examine au plus un fait de chaque côté à partir d’extraits de Brave Search. « Introuvable » signifie que les preuves manquent.',
 'Bilan examine les raisonnements des deux côtés et vérifie au plus deux nouveaux faits par côté, en tenant compte des vérifications précédentes. Vous pouvez aussi demander des informations, des sources ou de l’aide à l’observateur.',
 'Avec « Deviner avant de voir », activé dans l’observateur, répondez Vrai, Faux ou Je ne sais pas pour chaque affirmation vérifiée avant de voir son verdict et ses sources.',
 'Les débats sont enregistrés sur votre serveur et transmis à OpenCode Go. Les requêtes de recherche sont adressées à Brave Search. Évitez les données sensibles.'
 ])add($('body'),'p',text)
}
$('change').onclick=()=>{
 modal('Modèle du débat')
 load(add($('body'),'div',''),'model','Chargement des modèles…',loadModels,(_,content)=>{
  const select=$('model').cloneNode(true)
  select.removeAttribute('id')
  select.value=$('model').value
  select.setAttribute('aria-label','Modèle OpenCode Go')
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
 if(!list.length)add(content,'p','Vos prochains débats apparaîtront ici.')
 for(const item of list){
  const row=add(content,'div','','row')
  const open=add(row,'button',item.topic,'entry')
  add(open,'small',new Date(item.updated).toLocaleDateString('fr-FR')+' · '+item.position)
  const del=add(row,'button','')
  del.innerHTML=icon('trash')
  del.setAttribute('aria-label','Supprimer le débat')
  // the list is replaced while loading, so a second click cannot start another load
  open.onclick=()=>{
   const box=content.parentElement
   $('close').focus()
   load(box,'debate','Chargement du débat…',()=>api('/'+item.id),d=>{
    // the dialog was closed or reused while loading
    if(!$('modal').open||!box.isConnected)return
    $('modal').close()
    $('input').value=''
    $('observer-input').value=''
    show(d)
   })
  }
  del.onclick=async()=>{
   if(!confirm('Supprimer définitivement ce débat de tous vos appareils ?'))return
   try{
    const d=await api('/'+item.id)
    await api('',{id:d.id,version:d.turns.length,observerVersion:d.observer?.length||0,remove:true})
    row.remove()
    if(d.id===current?.id)$('back').click()
    if(!content.children.length)add(content,'p','Aucun débat enregistré.')
   }catch(e){alert(e.message)}
  }
 }
}
$('history').onclick=()=>{
 modal('Historique')
 load(add($('body'),'div',''),'history','Chargement de l’historique…',()=>api(),({list},content)=>historyList(list,content))
}
$('model').onchange=()=>localStorage.model=$('model').value
load($('model-state'),'model','Chargement des modèles…',loadModels,()=>{})
