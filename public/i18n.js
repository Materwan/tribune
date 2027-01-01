// Interface strings. Debates keep their own language (d.lang); verdict, guess and source kind codes stay French.
const text={
 fr:{
  docTitle:'Tribune — Débat politique',switchCode:'EN',switchLabel:'EN, switch to English',dateLocale:'fr-FR',
  history:'Historique',theme:'Changer de thème',themeLight:'Activer le thème clair',themeDark:'Activer le thème sombre',help:'Mode d’emploi',
  newDebate:'Nouveau débat',intro:'Choisissez le sujet et la position que l’IA défendra.',
  topic:'Sujet du débat',topicExample:'Ex. La semaine de quatre jours',position:'Position de l’IA',positionExample:'Ex. Défends le passage à quatre jours de travail sans baisse de salaire.',
  model:'Modèle',modelSelect:'Modèle d’IA',start:'Lancer le débat',ideasTitle:'Idées de débat',shuffle:'Autres idées',
  observer:'Observateur',debateLog:'Conversation du débat',argument:'Votre argument ou votre question…',reply:'Votre réponse',changeModel:'Changer de modèle',send:'Envoyer au débat',
  check:'Vérifier',review:'Bilan',guessFirst:'Deviner avant de voir',observerLog:'Conversation avec l’observateur',observerEmpty:'Demandez des sources, une vérification ou de l’aide sur le débat.',
  question:'Votre question à l’observateur…',questionLabel:'Votre question à l’observateur',sendObserver:'Envoyer à l’observateur',footer:'L’IA peut se tromper. Vérifiez les informations importantes.',close:'Fermer',
  keys:'Vos clés',addKey:'Ajouter une clé pour choisir un modèle',providerLabel:'Fournisseur d’IA',apiKey:name=>'Clé API '+name,optional:'(facultative)',
  keySaved:'Clé enregistrée. Collez-en une autre pour la remplacer.',pasteKey:'Collez votre clé',getKey:name=>'Obtenir une clé '+name,
  braveKey:'Clé Brave Search (facultative)',braveHint:'Sans clé Brave, le débat et le bilan fonctionnent, mais pas la vérification des faits.',searxngHint:'Sans clé Brave, la recherche passe par le SearXNG de ce serveur.',
  save:'Enregistrer',forget:'Oublier mes clés',keysNote:'Vos clés restent dans un cookie de ce navigateur. Le serveur s’en sert pour chaque appel, sans les enregistrer. Vos débats sont conservés sur le serveur, puis supprimés après 30 jours sans activité. Détails dans le mode d’emploi.',
  checking:'Vérification de la clé…',loadingKeys:'Chargement de vos clés…',
  categories:['Énergie','Institutions','Logement','Économie'],
  // two pages of four, one per category
  ideas:[
   ['Faut-il relancer le nucléaire ?','Défends la construction de nouveaux réacteurs nucléaires pour décarboner la production d’électricité.'],
   ['Le vote doit-il être obligatoire ?','Défends le vote obligatoire avec reconnaissance du vote blanc.'],
   ['Faut-il encadrer les loyers ?','Oppose-toi au plafonnement des loyers dans les grandes villes.'],
   ['Un revenu universel pour tous ?','Oppose-toi au versement d’un revenu de base sans condition de ressources.'],
   ['Faut-il interdire les jets privés ?','Défends l’interdiction des jets privés, sauf pour les urgences médicales.'],
   ['Voter dès 16 ans ?','Oppose-toi à l’abaissement du droit de vote à 16 ans.'],
   ['Construire davantage en ville ?','Défends la densification urbaine pour limiter l’artificialisation des sols.'],
   ['Un impôt mondial sur la fortune ?','Défends un impôt minimal mondial sur les grandes fortunes.']
  ],
  kinds:{primaire:'Source officielle','vérification':'Service de vérification',autre:'Autre source'},
  verdicts:{},guesses:{},
  user:'Vous',opponent:'Adversaire IA',reviewTitle:'Bilan du débat',checkTitle:'Vérification des faits',
  yourAnswer:value=>'Votre réponse : '+value,yourView:fact=>'Votre avis sur : '+fact,
  disclaimer:'Analyse de l’IA fondée sur des extraits de recherche web. Consultez les sources pour vérifier le contexte.',
  noFacts:'Aucun fait vérifiable identifié dans ce dernier échange.',
  denied:'Accès refusé.',notFound:'Débat introuvable.',disconnected:'Connexion interrompue. Rouvrez le débat depuis l’historique avant de réessayer.',
  loadFailed:'Chargement impossible.',retry:'Réessayer',loadingModels:'Chargement des modèles…',loadingDebate:'Chargement du débat…',loadingHistory:'Chargement de l’historique…',
  noModel:'Aucun modèle sélectionné. Ouvrez le choix du modèle.',
  finding:'Repérage des affirmations…',reviewing:'Analyse du débat…',observing:'L’observateur prépare sa réponse…',replying:'L’IA prépare sa réponse…',opening:'L’IA prépare son ouverture…',
  analysing:'Analyse des résultats…',searching:'Recherche web…',searchingFor:query=>'Recherche web · '+query,
  modelTitle:'Modèle du débat',noHistory:'Vos prochains débats apparaîtront ici.',noDebates:'Aucun débat enregistré.',
  remove:'Supprimer le débat',confirmRemove:'Supprimer définitivement ce débat ?',
  helpText:[
   'Ajoutez d’abord la clé de votre fournisseur d’IA avec le bouton en forme de clé, en haut de la page. Une clé Brave Search, facultative, sert à la vérification des faits.',
   'Choisissez un sujet et indiquez la position à défendre. Une carte préremplit ces deux champs. Vous pouvez les modifier avant de commencer.',
   'L’IA ouvre le débat. Questionnez ses arguments ou défendez votre point de vue. Utilisez Maj + Entrée pour revenir à la ligne sur ordinateur.',
   'Dans l’observateur, Vérifier analyse le dernier échange. Un vérificateur indépendant examine au plus un fait de chaque côté à partir d’extraits de recherche web. « Introuvable » signifie que les preuves manquent.',
   'Bilan examine les raisonnements des deux côtés et vérifie au plus deux nouveaux faits par côté, en tenant compte des vérifications précédentes. Vous pouvez aussi demander des informations, des sources ou de l’aide à l’observateur.',
   'Avec « Deviner avant de voir », activé dans l’observateur, répondez Vrai, Faux ou Je ne sais pas pour chaque affirmation vérifiée avant de voir son verdict et ses sources.',
   'Le serveur enregistre le sujet, la position, les messages et les vérifications de chaque débat. Ces données peuvent révéler vos opinions politiques.',
   'Elles ne sont pas chiffrées sur ce serveur : la personne qui l’administre peut les lire.',
   'Un débat est supprimé après 30 jours sans réponse ni avis de votre part. L’ouvrir pour le relire ne compte pas. Vous pouvez aussi le supprimer tout de suite dans l’historique.',
   'Vos messages sont envoyés au fournisseur d’IA que vous choisissez. Les requêtes de recherche vont à Brave Search avec votre clé, ou sinon au SearXNG de ce serveur, qui les transmet à des moteurs de recherche publics.',
   'Votre adresse IP reste en mémoire une heure au plus, ou le temps d’une réponse en cours, uniquement pour limiter les abus.',
   'Un cookie identifie votre navigateur. Si vous l’effacez, vous perdez l’accès à vos débats.',
   'N’écrivez pas de noms ni de données personnelles sensibles.',
   'Limites par utilisateur : 30 débats enregistrés et 60 demandes à l’IA par heure, une à la fois.'
  ]
 },
 en:{
  docTitle:'Tribune — Political debate',switchCode:'FR',switchLabel:'FR, passer en français',dateLocale:'en-GB',
  history:'History',theme:'Change theme',themeLight:'Switch to light theme',themeDark:'Switch to dark theme',help:'How to play',
  newDebate:'New debate',intro:'Choose the topic and the position the AI will defend.',
  topic:'Debate topic',topicExample:'E.g. The four-day week',position:'AI’s position',positionExample:'E.g. Defend moving to a four-day working week with no pay cut.',
  model:'Model',modelSelect:'AI model',start:'Start the debate',ideasTitle:'Debate ideas',shuffle:'More ideas',
  observer:'Observer',debateLog:'Debate conversation',argument:'Your argument or question…',reply:'Your reply',changeModel:'Change model',send:'Send to the debate',
  check:'Check',review:'Review',guessFirst:'Guess before seeing',observerLog:'Conversation with the observer',observerEmpty:'Ask for sources, a fact-check or help with the debate.',
  question:'Your question to the observer…',questionLabel:'Your question to the observer',sendObserver:'Send to the observer',footer:'The AI can be wrong. Check important information.',close:'Close',
  keys:'Your keys',addKey:'Add a key to choose a model',providerLabel:'AI provider',apiKey:name=>name+' API key',optional:'(optional)',
  keySaved:'Key saved. Paste another to replace it.',pasteKey:'Paste your key',getKey:name=>'Get a '+name+' key',
  braveKey:'Brave Search key (optional)',braveHint:'Without a Brave key, debates and reviews work, but fact-checking does not.',searxngHint:'Without a Brave key, searches go through this server’s SearXNG.',
  save:'Save',forget:'Forget my keys',keysNote:'Your keys stay in a cookie in this browser. The server uses them for each call without storing them. Your debates are kept on the server, then deleted after 30 days without activity. Details in How to play.',
  checking:'Checking the key…',loadingKeys:'Loading your keys…',
  categories:['Energy','Institutions','Housing','Economy'],
  ideas:[
   ['Tax meat for the climate?','Defend a tax on meat to cut greenhouse gas emissions.'],
   ['Term limits for elected officials?','Defend a limit on the number of terms any elected official can serve.'],
   ['Limit short-term rentals?','Defend strict limits on short-term rentals in cities that lack housing.'],
   ['A four-day week?','Defend a four-day working week with no loss of pay.'],
   ['Tax frequent flyers?','Oppose a tax that rises with each extra flight a person takes.'],
   ['Should courts overrule parliaments?','Oppose letting courts strike down laws passed by parliament.'],
   ['Tax empty homes?','Defend a special tax on homes left empty.'],
   ['Abolish inheritance tax?','Oppose abolishing inheritance tax.']
  ],
  kinds:{primaire:'Official source','vérification':'Fact-checking service',autre:'Other source'},
  verdicts:{Confirmé:'Confirmed',Faux:'False',Trompeur:'Misleading',Débattu:'Debated',Introuvable:'Not found'},
  guesses:{Vrai:'True',Faux:'False','Je ne sais pas':'I don’t know'},
  user:'You',opponent:'AI opponent',reviewTitle:'Debate review',checkTitle:'Fact-check',
  yourAnswer:value=>'Your answer: '+value,yourView:fact=>'Your view on: '+fact,
  disclaimer:'AI analysis based on web search excerpts. Open the sources to check the context.',
  noFacts:'No checkable fact found in the latest exchange.',
  denied:'Access denied.',notFound:'Debate not found.',disconnected:'Connection lost. Reopen the debate from the history before trying again.',
  loadFailed:'Loading failed.',retry:'Try again',loadingModels:'Loading models…',loadingDebate:'Loading the debate…',loadingHistory:'Loading the history…',
  noModel:'No model selected. Open the model choice.',
  finding:'Finding claims…',reviewing:'Analysing the debate…',observing:'The observer is preparing a reply…',replying:'The AI is preparing its reply…',opening:'The AI is preparing its opening…',
  analysing:'Analysing the results…',searching:'Web search…',searchingFor:query=>'Web search · '+query,
  modelTitle:'Debate model',noHistory:'Your future debates will appear here.',noDebates:'No saved debates.',
  remove:'Delete the debate',confirmRemove:'Permanently delete this debate?',
  helpText:[
   'First add your AI provider key with the key button at the top of the page. An optional Brave Search key is used for fact-checking.',
   'Choose a topic and the position to defend. A card fills in both fields. You can edit them before starting.',
   'The AI opens the debate. Question its arguments or defend your own view. On a computer, use Shift + Enter for a new line.',
   'In the observer, Check analyses the latest exchange. An independent checker examines at most one fact from each side using web search excerpts. “Not found” means there is not enough evidence.',
   'Review examines the reasoning on both sides and checks at most two new facts per side, taking earlier checks into account. You can also ask the observer for information, sources or help.',
   'With “Guess before seeing”, turned on in the observer, answer True, False or I don’t know for each checked claim before seeing its verdict and sources.',
   'The server stores the topic, the position, the messages and the fact-checks of each debate. This data can reveal your political opinions.',
   'It is not encrypted on this server: whoever runs the server can read it.',
   'A debate is deleted after 30 days with no reply or answer from you. Opening it to read it does not count. You can also delete it at once from the history.',
   'Your messages are sent to the AI provider you choose. Search queries go to Brave Search with your key, or otherwise to this server’s SearXNG, which forwards them to public search engines.',
   'Your IP address is kept in memory for at most one hour, or while a reply is in progress, only to limit abuse.',
   'A cookie identifies your browser. If you clear it, you lose access to your debates.',
   'Do not write names or sensitive personal data.',
   'Limits per user: 30 saved debates and 60 AI requests an hour, one at a time.'
  ]
 }
}
export const dictionary=text
// the saved choice, otherwise the browser: French if it is in French, English otherwise
export let lang=['fr','en'].includes(globalThis.localStorage?.lang)?localStorage.lang:/^fr\b/i.test(navigator.language)?'fr':'en'
export const tr=(key,arg)=>typeof text[lang][key]==='function'?text[lang][key](arg):text[lang][key]
export function translate(){
 document.documentElement.lang=lang
 for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=tr(el.dataset.i18n)
 for(const name of ['aria-label','placeholder','title'])for(const el of document.querySelectorAll('[data-i18n-'+name+']'))el.setAttribute(name,tr(el.getAttribute('data-i18n-'+name)))
}
export function switchLang(){
 lang=localStorage.lang=lang==='fr'?'en':'fr'
 translate()
}
