import {art} from './art.js'
const $=id=>document.getElementById(id)
const paths={
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v5l3 2',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.1',
 box:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 down:'M6 9l6 6 6-6',arrow:'M3 12h17m-7-7 7 7-7 7',
 refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
 up:'M5 19 19 5M6 5h13v13',close:'M5 5l14 14M19 5 5 19',plus:'M4 12h16M12 4v16',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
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
function notice(text,wait=false){
 clearTimeout(timer)
 $('status').textContent=text
 $('status').hidden=!text
 if(!wait)timer=setTimeout(()=>{$('status').hidden=true},6500)
}
async function api(path='',data){
 const res=await fetch('/api'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'Accès refusé.')
 if(!result)throw Error('Débat introuvable.')
 return result
}
function show(d){
 current=d
 $('home').hidden=!!d
 $('room').hidden=!d
 if(!d){window.scrollTo(0,0);return}
 if([...$('model').options].some(o=>o.value===d.model))$('model').value=d.model
 $('change').innerHTML=icon('box')
 $('change').append($('model').selectedOptions[0].textContent)
 $('subject').textContent=d.topic
 $('stance').textContent=d.position
 $('thread').replaceChildren()
 for(const t of d.turns){
  const block=add($('thread'),'article','',t.role)
  add(block,'strong',{assistant:'Adversaire IA',user:'Vous',review:'Bilan du débat',check:'Vérification des faits'}[t.role])
  if(t.role!=='check'){
   add(block,'p',t.content.replace(/\*\*/g,'').replace(/^#+ /gm,''))
   continue
  }
  if(!t.checks.length)add(block,'p','Aucun fait vérifiable identifié dans ce dernier échange.')
  for(const c of t.checks){
   add(block,'small',c.role==='user'?'Vous':'Adversaire IA')
   add(block,'b',c.fact)
   add(block,'p',c.verdict+' — '+c.reason)
   for(const s of c.evidence){
    const quote=add(block,'blockquote',s.text+' ')
    const link=add(quote,'a',s.title||s.url)
    link.href=s.url
    link.target='_blank'
    link.rel='noopener noreferrer'
    if(kinds[s.kind])add(quote,'small',kinds[s.kind])
   }
  }
  add(block,'small','Analyse de l’IA fondée sur des extraits de Brave Search. Consultez les sources pour vérifier le contexte.')
 }
 if(d.turns.length===1)window.scrollTo(0,0)
 else $('thread').lastChild.scrollIntoView({block:'start'})
}
async function submit(input){
 if(busy)return
 busy=true
 const body=current?{id:current.id,version:current.turns.length,input}:{topic:$('topic').value,position:$('position').value}
 body.model=$('model').value
 const controls=document.querySelectorAll('button,textarea,select,input')
 controls.forEach(el=>el.disabled=true)
 notice(input==='/vérifie'?'Recherche de sources en cours…':input==='/bilan'?'Analyse du débat…':current?'L’IA prépare sa réponse…':'L’IA prépare son ouverture…',true)
 try{
  const d=await api('',body)
  if($('input').value.trim()===input)$('input').value=''
  show(d)
  notice('')
 }catch(e){notice(e.message)}
 finally{busy=false;controls.forEach(el=>el.disabled=false)}
}
$('setup').onsubmit=e=>{e.preventDefault();submit('')}
$('reply').onsubmit=e=>{
 e.preventDefault()
 const value=$('input').value.trim()
 if(value)submit(value==='/verifie'?'/vérifie':value)
}
$('input').onkeydown=e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){
  e.preventDefault();$('reply').requestSubmit()
 }
}
$('check').onclick=()=>submit('/vérifie')
$('review').onclick=()=>submit('/bilan')
$('brand').onclick=$('back').onclick=()=>{
 $('setup').reset()
 $('model').value=current?.model||localStorage.model||$('model').options[0]?.value
 $('input').value=''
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
 '/vérifie analyse le dernier échange. Un vérificateur indépendant examine au plus un fait de chaque côté à partir d’extraits de Brave Search. « Introuvable » signifie que les preuves manquent.',
 '/bilan fait sortir l’IA de son rôle pour examiner les raisonnements des deux côtés. Vous pouvez ensuite poursuivre le débat.',
 'Les débats sont enregistrés sur votre serveur et transmis à OpenCode Go. Seules les requêtes de vérification sont adressées à Brave Search. Évitez les données sensibles.'
 ])add($('body'),'p',text)
}
$('change').onclick=()=>{
 modal('Modèle du débat')
 const select=$('model').cloneNode(true)
 select.removeAttribute('id')
 select.value=$('model').value
 $('body').append(select)
 select.onchange=()=>{
  $('model').value=select.value
  localStorage.model=select.value
  $('change').innerHTML=icon('box')
  $('change').append(select.selectedOptions[0].textContent)
  $('modal').close()
 }
}
$('history').onclick=async()=>{
 modal('Historique')
 try{
  const {list}=await api()
  if(!list.length)add($('body'),'p','Vos prochains débats apparaîtront ici.')
  for(const item of list){
   const row=add($('body'),'div','','row')
   const open=add(row,'button',item.topic,'entry')
   add(open,'small',new Date(item.updated).toLocaleDateString('fr-FR')+' · '+item.position)
   const del=add(row,'button','')
   del.innerHTML=icon('trash')
   del.setAttribute('aria-label','Supprimer le débat')
   open.onclick=async()=>{
    try{
     const d=await api('/'+item.id)
     $('modal').close()
     $('input').value=''
     show(d)
    }catch(e){alert(e.message)}
   }
   del.onclick=async()=>{
    if(!confirm('Supprimer définitivement ce débat de tous vos appareils ?'))return
    try{
     const d=await api('/'+item.id)
     await api('',{id:d.id,version:d.turns.length,remove:true})
     row.remove()
     if(d.id===current?.id)$('back').click()
     if(!$('body').children.length)add($('body'),'p','Aucun débat enregistré.')
    }catch(e){alert(e.message)}
   }
  }
 }catch(e){add($('body'),'p',e.message)}
}
$('model').onchange=()=>localStorage.model=$('model').value
try{
 const {models}=await api()
 for(const m of models)$('model').add(new Option(m.name,m.id))
 if(models.some(m=>m.id===localStorage.model))$('model').value=localStorage.model
}catch{notice('Chargement impossible. Actualisez la page.')}
