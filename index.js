import {storeKey,restoreKey} from './vault.js'
import {briefState,timeline,stamp,analyze,defaults,initialSource,promptFor,visible,endpoint,request,listModels,suggestDependency,suggestEffects} from './core.js'
const context=()=>SillyTavern.getContext()
function add(parent,tag,text='',cls=''){
 const e=document.createElement(tag)
 e.textContent=text
 e.className=cls
 parent.append(e)
 return e
}
function button(parent,label,fn){
 const b=add(parent,'button',label,'menu_button')
 b.type='button'
 b.onclick=fn
 return b
}
let analysisApi=null
function draw(parent,row,c,status){
 const list=visible(row,c,true)
 const pendingSuggestions=(c.chatMetadata.pulseV1?.suggestions||[]).filter(p=>p.scene===row.key)
 if(!list.length&&!pendingSuggestions.length)return
 const card=add(parent,'aside','','pulse-card pulse-scene')
 const short=add(card,'details','','pulse-summary')
 add(short,'summary','◈ Пульс')
 const brief=add(short,'div','','pulse-brief')
 const metadata=c.chatMetadata.pulseV1||{}
 const suggestions=pendingSuggestions
 if(suggestions.length)add(brief,'small','Есть предложение новой записи · '+suggestions.length)
 for(const x of list)if(x.paused&&x.event?.present!==false&&x.event?.mind>0)add(brief,'small',(x.role==='player'?'Напоминание для отыгрыша · ':'')+x.person+' — на фоне воздержания напряжение выросло. Срыв не подтверждён.')
 const groups=new Map()
 for(const x of list){
 const items=groups.get(x.person)||[]
 items.push(x)
 groups.set(x.person,items)
 }
 for(const x of list){
 const line=add(brief,'div')
 add(line,'b',x.person+' · '+x.name+' — ')
 line.append(briefState(x))
 }
 const open=button(card,'◈',()=>{
 const dialog=add(document.body,'dialog','','pulse-dialog')
 dialog.onclose=()=>dialog.remove()
 add(dialog,'h3','Пульс · подробности')
 if(suggestions.length)add(dialog,'p','Есть предложение новой зависимости в настройках расширения.')
 for(const [person,items] of groups){
 const group=add(dialog,'section','','pulse-person')
 add(group,'h4',person)
 for(const x of items)add(group,'p',x.name+' · '+briefState(x))
 for(const x of items){
 const detail=add(group,'details','','pulse-dependency')
 add(detail,'summary',x.name+' · '+x.state)
 const inside=add(detail,'div','','pulse-dependency-body')
 if(x.paused)add(inside,'p',x.kind==='relational'?'Работает над личными границами · напряжение не означает возврат к прежнему поведению.':'Воздержание · пока продолжается. Усиление тяги не означает срыв.')
 if(x.baseline)add(inside,'p','Устойчивое состояние · '+x.baseline)
 else add(inside,'p','Устойчивое состояние · данных недостаточно')
 if(x.usualEffect)add(inside,'p',(x.kind==='relational'?'При близости · ':'Обычный эффект · ')+x.usualEffect)
 if(x.withdrawalEffect)add(inside,'p',(x.kind==='relational'?'При дистанции · ':'При ослаблении эффекта · ')+x.withdrawalEffect)
 if(x.currentEffect)add(inside,'p','Сейчас · '+x.currentEffect)
 else add(inside,'p','Текущий эффект · не подтверждён')
 if(x.note)add(inside,'p',x.note)

 for(const [label,value] of (x.kind==='relational'?[['Потребность в близости',x.mind],['Самоконтроль',x.control]]:[['Физический дискомфорт',x.body],['Психологическая тяга',x.mind],['Самоконтроль',x.control]])){
 add(inside,'small',label+' · '+(label==='Физический дискомфорт'&&!x.bodyKnown?(x.event?'нет подтверждённой оценки':'сцена ещё не оценена'):Number(value.toFixed(2))+'%'))
 const meter=add(inside,'progress')
 meter.max=100;meter.value=value
 if(label==='Физический дискомфорт'&&x.bodyReason)add(inside,'p',(x.assessed?'':'Прошлое наблюдение · ')+x.bodyReason)
 }
 if(x.kind!=='relational')add(inside,'small','Последний раз · '+x.last)
 if(row.id===c.chat.findLastIndex(m=>!m.is_user&&!m.is_system))button(inside,'Редактировать',()=>{
 const editor=add(dialog,'form','','pulse-editor')
 dialog.insertBefore(editor,close)
 dialog.classList.add('pulse-editing')
 dialog.scrollTop=0
 const inputs={}
 for(const [key,label] of [['baseline','Устойчивое состояние'],['usualEffect',x.kind==='relational'?'При близости':'Эффект после употребления'],['withdrawalEffect',x.kind==='relational'?'При дистанции':'При ослаблении эффекта'],['currentEffect','Эффект сейчас'],['note','Особенности поведения']]){
 const field=add(editor,'label',label)
 const input=add(field,'textarea','','text_pole')
 input.value=x[key]||''
 inputs[key]=input
 }
 const hint=add(editor,'small')
 const actions=add(editor,'div','','pulse-editor-actions')
 let prior=null
 const review=add(editor,'div','','pulse-review')
 review.hidden=true
 const fill=button(actions,'✦ Заполнить пустые с ИИ',async()=>{
 if(prior){hint.textContent='Сначала прими или отмени предыдущее предложение.';return}
 if(!analysisApi){hint.textContent='Сначала настрой подключение к модели.';return}
 fill.disabled=true
 hint.textContent='Модель предлагает описания…'
 try{
 const proposal=await suggestEffects(c,analysisApi,x,AbortSignal.timeout(60000))
 if(!editor.isConnected)return
 const before=Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value]))
 let filled=0
 for(const [key,input] of Object.entries(inputs))if(!input.value.trim()&&proposal[key]?.trim()){
 input.value=proposal[key].trim().slice(0,500);filled++
 }
 if(filled){
 prior=before;review.replaceChildren();review.hidden=false
 add(review,'small','ИИ заполнил '+filled+' полей. Проверь предложенный текст.')
 button(review,'Отменить заполнение',()=>{for(const [key,value] of Object.entries(prior))inputs[key].value=value;prior=null;review.hidden=true;review.replaceChildren();hint.textContent='Предыдущий текст восстановлен.'})
 button(review,'Принять предложение',()=>{prior=null;review.hidden=true;review.replaceChildren();hint.textContent='Предложение принято. Для записи нажми «Сохранить».'})
 }
 hint.textContent=filled?'Предложение ИИ можно принять или отменить.':'Новых подтверждённых сведений не найдено.'
 }catch{hint.textContent='Не удалось заполнить. Проверь подключение или попробуй другую модель.'}
 finally{fill.disabled=false}
 })
 const line=add(editor,'div','','pulse-editor-actions')
 add(line,'button','Сохранить','menu_button').type='submit'
 button(line,'Назад',()=>{editor.remove();dialog.classList.remove('pulse-editing');dialog.scrollTop=0})
 editor.onsubmit=e=>{
 e.preventDefault()
 if(prior){hint.textContent='Сначала прими или отмени предложение ИИ.';return}
 const data=c.chatMetadata.pulseV1
 const rule=data?.rules?.[x.key]
 if(!rule)return
 for(const key of ['baseline','usualEffect','withdrawalEffect','note'])rule[key]=inputs[key].value.trim().slice(0,500)
 data.events??={}
 const events=data.events[row.key]??=[]
 let current=events.find(e=>e.id===x.key)
 if(!current){current={id:x.key,present:true,shown:false,body:0,mind:0,control:0,reason:'Ручная правка'};events.push(current)}
 current.manualEffect=current.currentEffect!==inputs.currentEffect.value.trim().slice(0,500)||!!current.manualEffect
 current.currentEffect=inputs.currentEffect.value.trim().slice(0,500)
 data.events[row.key]=events
 c.saveMetadataDebounced()
 dialog.close()
 card.remove()
 draw(parent,timeline(c.chat,data.rules,data.events)[row.id],c)
 }
 })
 }
 }
 const close=button(dialog,'Закрыть',()=>dialog.close())
 close.classList.add('pulse-close')
 dialog.showModal()
 })
 open.classList.add('pulse-orb')
 open.title='Подробности состояния'
 open.setAttribute('aria-label',open.title)
}
function init(){
 const drawer=add(document.querySelector('#extensions_settings2')||document.querySelector('#extensions_settings'),'div','','inline-drawer')
 drawer.id='nvl-pulse'
 const header=add(drawer,'div','','inline-drawer-toggle inline-drawer-header')
 add(header,'b','🪻 NVLD-Pulse 🪻 · 3.13.0-alpha')
 add(header,'div','','inline-drawer-icon fa-solid fa-circle-chevron-down down')
 const root=add(drawer,'div','','inline-drawer-content')
 const box=add(root,'details')
 add(box,'summary','Подключение')
 const config=context().extensionSettings.pulseDirect??={}
 let api={chat:!!config.chat,profile:config.profile||'',gemini:!!config.gemini,url:config.url||'',model:config.model||'',key:''}
 analysisApi=api
 box.open=!api.chat&&(!api.url||!!config.needsKey)
 const mode=add(add(box,'label','Модель для анализа'),'select','','text_pole')
 add(mode,'option','Отдельное подключение').value='direct'
 add(mode,'option','Модель чата').value='chat'
 add(mode,'option','Профиль подключения Таверны').value='profile'
 mode.value=api.profile?'profile':api.chat?'chat':'direct'
 const profiles=add(add(box,'label','Профиль Таверны'),'select','','text_pole')
 for(const p of context().extensionSettings?.connectionManager?.profiles||[])add(profiles,'option',p.name).value=p.id
 profiles.value=api.profile
 const direct=add(box,'div')
 const provider=add(add(direct,'label','Подключение'),'select','','text_pole')
 add(provider,'option','Свой адрес (OpenAI-совместимый)').value=''
 add(provider,'option','OpenRouter').value='https://openrouter.ai/api/v1'
 add(provider,'option','OpenAI').value='https://api.openai.com/v1'
 add(provider,'option','Google Gemini (AI Studio)').value='gemini'
 if([...provider.options].some(o=>o.value===api.url))provider.value=api.url

 function input(title,initial,type='text'){
 const f=add(add(direct,'label',title),'input','','text_pole')
 f.type=type
 f.autocomplete='off'
 f.spellcheck=false
 f.value=initial
 return f
 }
 const url=input('Адрес API или прокси',api.url,'url')
 url.placeholder='https://openrouter.ai/api/v1'
 const key=input('API-ключ или пароль прокси','','password')
 key.placeholder='Сохраняется на этом устройстве'
 add(direct,'small','Укажи доверенный адрес, обычно с /v1. Ключ отправляется на этот сервер.')
 const message=add(box,'small')
 message.setAttribute('role','status')
 let revision=0
 function draft(){
 if(mode.value==='chat')return {...api,chat:true,profile:''}
 if(mode.value==='profile')return {profile:profiles.value,chat:false,gemini:false,key:'',url:'',model:''}
 if(provider.value==='gemini')return {gemini:true,chat:false,profile:'',url:'gemini',key:key.value.trim()||api.key,model:model.value.trim()}
 const base=url.value.trim()
 endpoint(base)
 return {url:base,key:key.value.trim()||(base===api.url?api.key:''),model:model.value.trim()}
 }
 const load=button(direct,'Загрузить список моделей',async()=>{
 const token=++revision
 load.disabled=true
 message.textContent='Загружаю список…'
 try{
 const ids=await listModels(draft(),AbortSignal.timeout(20000))
 if(token!==revision)return
 resetList()
 for(const id of ids)add(select,'option',id).value=id
 select.disabled=!ids.length
 select.parentElement.hidden=!ids.length
 if(ids.includes(model.value.trim()))select.value=model.value.trim()
 message.textContent=ids.length?'Доступно моделей по ответу сервера — '+ids.length:'Список пуст. Введи ID вручную.'
 }catch(e){
 if(token===revision)message.textContent=(/^HTTP/.test(e.message)?e.message+'. ':'')+'Проверь адрес, ключ и CORS. Если /models недоступен, введи ID вручную.'
 }finally{if(token===revision)load.disabled=false}
 })
 const select=add(add(direct,'label','Модели сервера'),'select','','text_pole')
 function resetList(){
 select.replaceChildren()
 add(select,'option','Выбрать модель…').value=''
 select.disabled=true
 select.parentElement.hidden=true
 }
 resetList()
 const model=input('ID модели',api.model)
 model.placeholder='Введи ID или загрузи список'
 direct.insertBefore(model.parentElement,load)
 provider.onchange=()=>{
 url.value=provider.value
 url.readOnly=!!provider.value
 url.parentElement.hidden=provider.value==='gemini'
 key.value=''
 model.value=''
 invalidate()
 }
 url.readOnly=!!provider.value
 url.parentElement.hidden=provider.value==='gemini'
 mode.onchange=()=>{direct.hidden=mode.value!=='direct';profiles.parentElement.hidden=mode.value!=='profile';invalidate()}
 mode.onchange()
 select.onchange=()=>{if(select.value)model.value=select.value}
 model.oninput=()=>{select.value=model.value.trim()}
 function invalidate(){
 revision++
 load.disabled=false
 resetList()
 message.textContent=''
 }
 key.oninput=invalidate
 url.oninput=()=>{key.value='';invalidate()}
 const actions=add(box,'div','','pulse-actions')
 button(actions,'Применить',async()=>{
 let next
 try{next=draft()}catch{message.textContent='Укажи HTTPS или локальный URL без параметров.';return}
 if(mode.value==='profile'&&!next.profile){message.textContent='Выбери профиль Таверны.';return}
 if(!next.chat&&!next.profile&&!next.model){message.textContent='Выбери модель или введи её ID.';return}
 pending?.abort()
 api=next
 analysisApi=api
 config.chat=!!api.chat
 config.profile=api.profile||''
 config.gemini=!!api.gemini
 if(!api.chat&&!api.profile)Object.assign(config,{url:api.url,model:api.model,needsKey:!!api.key})
 key.value=''
 let persisted=false
 if(!api.chat&&!api.profile){
 try{await storeKey(context().accountStorage,api.url,api.key);persisted=true}
 catch{context().accountStorage?.removeItem('nvl-pulse-v1')}
 }
 key.placeholder=api.key?(persisted?'Ключ сохранён':'Ключ на эту сессию'):'Введите ключ'
 context().saveSettingsDebounced()
 message.textContent=api.chat?'Используется модель чата.':'Настройки применены. '+(api.key?(persisted?'Ключ сохранён.':'Не удалось сохранить ключ. Доступен до перезагрузки. Нужен HTTPS или localhost.'):'Без ключа.')
 refresh()
 })
 button(actions,'Проверить подключение',async()=>{
 try{
 const next=draft()
 if(!next.chat&&!next.profile&&!next.model){message.textContent='Сначала выбери модель.';return}
 message.textContent='Проверяю подключение…'
 await request(next,[{role:'user',content:'Reply OK'}],AbortSignal.timeout(20000),12)
 message.textContent='Модель отвечает. Для сохранения нажми «Применить».'
 }catch(e){message.textContent='Проверь адрес, CORS и ключ. '+(/^HTTP/.test(e.message)?e.message:'')}
 })
 button(actions,'Забыть ключ',()=>{key.value='';key.placeholder='Введите ключ';context().accountStorage?.removeItem('nvl-pulse-v1');api.key='';pending?.abort();invalidate();message.textContent='Ключ удалён';refresh()})
 const main=add(root,'details')
 add(main,'summary','Главное')
 root.append(main)
 main.open=false
 const ui=add(main,'div')
 ui.id='pulse-ui'
 let timer, pending, notice='',expanded=false
 const original=api
 if(config.needsKey)restoreKey(context().accountStorage,api.url).then(value=>{
 if(value&&original===api&&!key.value&&config.needsKey&&key.placeholder!=='Введите ключ'){
 api.key=value;analysisApi=api;key.placeholder='Ключ сохранён';refresh()
 }
 }).catch(()=>{message.textContent='Введи ключ заново на этом устройстве.'})
 function refresh(autoId=null){
 const c=context()
 const data=c.chatMetadata.pulseV1||{rules:[],prompt:true,panels:true}
 const rows=timeline(c.chat,data.rules,data.events)
 header.classList.toggle('pulse-alert',!!data.suggestions?.length)
 const row=rows.findLast(Boolean)
 for(const node of document.querySelectorAll('#chat .mes[mesid] .mes_text')){
 const id=Number(node.closest('.mes').getAttribute('mesid'))
 const old=node.querySelector(':scope > .pulse-card')
 old?.remove()
 if(data.panels!==false&&rows[id])draw(node,rows[id],c,id===row?.id?notice:'')
 }
 c.setExtensionPrompt('pulseV1',data.prompt&&row?promptFor(row,c,data.mode):'',1,1)
 ui.replaceChildren()
 if(!row)return add(ui,'div','Откройте чат с ответом персонажа.')
 if(row.now)add(ui,'b','Время сцены · '+stamp(row.now))
 if(row.error&&row.items.some(x=>x.minutes))add(ui,'small',row.error+'. Рост по времени приостановлен.','warning')
 function save(){
 if(context().chatId!==c.chatId)return
 c.chatMetadata.pulseV1=data
 c.saveMetadataDebounced()
 refresh()
 }
 const strength=add(add(ui,'label','Влияние на отыгрыш'),'select','','text_pole')
 for(const [value,title] of [['weak','Слабо'],['neutral','Нейтрально'],['real','Максимально натурально']])add(strength,'option',title).value=value
 strength.value=data.mode||'neutral'
 strength.onchange=()=>{data.mode=strength.value;save()}
 const label=add(ui,'label')
 const check=add(label,'input')
 check.type='checkbox'
 check.checked=!!data.prompt
 label.append(' Передавать состояния модели')
 check.onchange=()=>{data.prompt=check.checked;save()}
 const show=add(ui,'label')
 const panel=add(show,'input')
 panel.type='checkbox'
 panel.checked=data.panels!==false
 show.append(' Показывать карточки в чате')
 panel.onchange=()=>{data.panels=panel.checked;save()}
 const slot=JSON.stringify([c.groupId,c.characterId,c.chatId])
 const prefs=(config.chats??={})[slot]??={}
 const ready=api.chat||!!api.profile||!!api.model&&(api.gemini||!!api.url)&&(!config.needsKey||!!api.key)
 if(!api.chat&&config.needsKey&&!api.key)add(ui,'small','Введи и сохрани ключ в подключении.')
 const target=api.chat?"chat":api.profile?"profile:"+api.profile:JSON.stringify([api.url,api.model])
 const labelAuto=add(ui,'label')
 const toggle=add(labelAuto,'input')
 toggle.type='checkbox'
 toggle.checked=prefs.auto!==false&&ready
 toggle.disabled=!ready
 labelAuto.append(' Анализ после каждого нового ответа')
 toggle.onchange=()=>{
 prefs.auto=toggle.checked
 c.saveSettingsDebounced()
 refresh()
 }
 add(ui,'small','Выбранной модели отправляются последний ответ, до двух реплик игрока перед ним и список зависимостей с описаниями. Запросы могут быть платными.')
 const done=data.events?.[row.key]
 const available=!!ready
 const start=add(ui,'div','','pulse-start')
 add(start,'b','Первоначальный анализ')
 const controls={}
 for(const [key,title,checked] of [['bot','Карточка бота',true],['player','Карточка юзер',true],['chat','Анализ чата',false]]){
 const label=add(start,'label')
 const input=add(label,'input')
 input.type='checkbox'
 input.checked=prefs['scan_'+key]??checked
 label.append(' '+title)
 input.onchange=()=>{prefs['scan_'+key]=input.checked;c.saveSettingsDebounced();countLabel.hidden=!controls.chat.checked}
 controls[key]=input
 }
 const countLabel=add(start,'label','Количество сообщений')
 const count=add(countLabel,'select','','text_pole')
 for(const n of [5,10,15,20])add(count,'option',String(n)).value=String(n)
 count.value=String(prefs.count||5)
 countLabel.hidden=!controls.chat.checked
 count.onchange=()=>{prefs.count=+count.value;c.saveSettingsDebounced()}
 add(start,'small','Отмеченные источники отправляются модели. Новые записи сохраняются автоматически.')
 button(start,'Определить зависимости',()=>run({bot:controls.bot.checked,player:controls.player.checked,chat:controls.chat.checked,count:+count.value})).disabled=!available||!!pending
 if(!ready)add(start,'small','Сначала настрой подключение.')

 async function run(selection=null){
 if(pending||!available)return
 const controller=new AbortController()
 pending=controller
 const timeout=setTimeout(()=>controller.abort(),60000)
 notice=selection===null?'Анализ сцены…':'Читаю выбранные источники…'
 const connection=api
 const version=JSON.stringify(data.rules)
 refresh()
 try{
 const source=selection===null?null:initialSource(c,selection)
 if(source&&!source.bot&&!source.player&&!source.messages.length){notice='Нет описаний или сообщений для анализа.';return}
 const before=source?row:timeline(c.chat,data.rules,{...data.events,[row.key]:[]})[row.id]
 const {changes,discoveries}=await analyze(c,connection,before,controller.signal,source)
 const current=context()
 if(controller.signal.aborted||current.chatId!==c.chatId||current.chatMetadata!==c.chatMetadata||api!==connection||JSON.stringify(data.rules)!==version||timeline(current.chat,data.rules).findLast(Boolean)?.key!==row.key||source&&JSON.stringify(initialSource(current,selection))!==JSON.stringify(source)){if(pending===controller)notice='Данные изменились. Повтори анализ.';return}
 data.events??={}
 const previous=data.events[row.key]||[]
 const results=source?[...previous]:changes.map(change=>{
 const manual=previous.find(e=>e.id===change.id&&e.manualEffect)
 return manual?{...change,currentEffect:manual.currentEffect,manualEffect:true}:change
 })
 if(!source&&discoveries.length){data.suggestions??=[];for(const x of discoveries)if(!data.suggestions.some(p=>p.person===x.person&&p.name===x.name))data.suggestions.push({...x,scene:row.key})}
 for(const x of source?discoveries:[]){
 const id=data.rules.length
 data.rules.push({key:id,id:row.id,start:row.now,person:x.person,name:x.name,kind:x.kind,role:x.role,base:0,mind:x.mind,control:70,minutes:0,last:'нет данных',effects:defaults,initialReason:x.reason,baseline:x.baseline,usualEffect:x.usualEffect,withdrawalEffect:x.withdrawalEffect,origin:source?undefined:row.key})
 results.push({id,present:x.present,shown:false,body:0,mind:0,control:0,reason:x.reason})
 }
 if(!source||discoveries.length)data.events[row.key]=results
 if(source&&discoveries.length){prefs.auto=true;c.saveSettingsDebounced()}
 notice=source?'Добавлено записей — '+discoveries.length+'. Прочитано сообщений — '+source.messages.length+(!source.player?' · Нет описания персоны.':'')+(!source.bot?' · Нет описания бота.':''):!results.length?'В сцене нет подтверждённых зависимостей.':''
 save()
 }catch(error){
 console.warn('[NVLD-Pulse] Анализ не выполнен',error)
 if(pending===controller)notice=error.name==='AbortError'?'Время ожидания модели истекло. Попробуй меньше сообщений.':error.message==='json'||error.message==='format'?'Модель вернула неполный или неверный JSON. Попробуй меньше сообщений или другую модель.':'Ошибка подключения к модели. Проверь адрес, ключ и доступность сервера.'
 }finally{
 clearTimeout(timeout)
 if(pending===controller){pending=null;refresh()}
 }
 }
 button(ui,done?'Пересчитать сцену':'Анализировать сцену',()=>run()).disabled=!available||!!pending
 if(done)button(ui,'Отменить анализ сцены',()=>{delete data.events[row.key];for(const r of data.rules)if(r.origin===row.key)r.end=row.id;notice='';save()}).disabled=!!pending
 if(notice)add(ui,'small',notice)
 if(!pending&&!row.items.length&&!notice)add(ui,'small','Записей пока нет. Нажми «Определить зависимости» или дождись сцены с явными признаками.')
 if(autoId===row.id&&toggle.checked&&!done&&available&&!pending){void run();return}
 if(data.suggestions?.length){
 const pendingBox=add(ui,'details')
 add(pendingBox,'summary','◈ Предложения · '+data.suggestions.length)
 for(const suggestion of [...data.suggestions]){
 const line=add(pendingBox,'div')
 add(line,'b',suggestion.person+' · '+suggestion.name)
 add(line,'small',suggestion.reason)
 button(line,'Добавить',()=>{
 const id=data.rules.length
 data.rules.push({key:id,id:row.id,start:row.now,person:suggestion.person,name:suggestion.name,kind:suggestion.kind,role:suggestion.role,base:0,mind:suggestion.mind,control:70,minutes:0,last:'нет данных',effects:defaults,initialReason:suggestion.reason,baseline:suggestion.baseline,usualEffect:suggestion.usualEffect,withdrawalEffect:suggestion.withdrawalEffect})
 data.suggestions=data.suggestions.filter(p=>p!==suggestion)
 save()
 })
 button(line,'Отклонить',()=>{data.suggestions=data.suggestions.filter(p=>p!==suggestion);save()})
 }
 }
 const advanced=add(ui,'details')
 add(advanced,'summary','Ручная настройка · '+row.items.length)
 advanced.open=expanded
 advanced.ontoggle=()=>{if(advanced.isConnected)expanded=advanced.open}
 function targetFields(parent,initialRole='bot',initialName=''){
 const role=add(add(parent,'label','Кого отслеживать'),'select','','text_pole')
 for(const [value,title] of [['bot','Бот'],['player','Персона'],['npc','NPC']])add(role,'option',title).value=value
 role.value=['bot','player','npc'].includes(initialRole)?initialRole:'bot'
 const person=add(add(parent,'label','Имя NPC'),'input','','text_pole')
 person.placeholder='Имя персонажа в чате'
 let npcName=initialRole==='npc'?initialName:''
 const sync=()=>{
  const npc=role.value==='npc'
  person.closest('label').firstChild.textContent=npc?'Имя NPC':'Имя персонажа'
  person.required=npc
  if(npc){person.readOnly=false;person.value=npcName}
  else{person.readOnly=true;person.value=role.value==='bot'?(c.name2||''):(c.name1||'')}
 }
 role.onchange=()=>{if(role.value!=='npc'&&!person.readOnly)npcName=person.value;sync()}
 sync()
 return {role,person}
 }
 function edit(old,use=false){
 ui.querySelector('form')?.remove()
 const form=add(advanced,'form')
 function field(title,value='',type='text',max){
 const l=add(form,'label',title)
 const f=add(l,'input','','text_pole')
 f.type=type
 f.value=value
 f.required=true
 if(max){f.min=0;f.max=max;f.step=1}
 return f
 }
 const inferredRole=old?.role==='bot'||old?.role==='player'||old?.role==='npc'?old.role:!old||old.person===c.name2?'bot':old.person===c.name1?'player':'npc'
 const {role,person}=targetFields(form,inferredRole,old?.person)
 const name=field('Привычка или зависимость',old?.name)
 const kind=add(add(form,'label','Тип зависимости'),'select','','text_pole')
 add(kind,'option','Привычка или вещество').value='habit'
 add(kind,'option','Отношения с человеком').value='relational'
 kind.value=old?.kind||'habit'
 const note=field('Как персонаж это проявляет',old?.note||'')
 note.required=false
 note.placeholder='Например, при людях держится спокойно'
 const base=field('Физический дискомфорт, %',old? (Number.isInteger(old.body)?old.body:''):0,'number',100)
 const mind=field('Психологическая тяга, %',old?.mind??40,'number',100)
 const control=field('Самоконтроль, %',old?.control??70,'number',100)
 const minutes=field('Минут на +1 п. п. (0 — только события)',old?.minutes??0,'number',10080)
 const last=field('Последний раз',use?stamp(row.now):old?.last??'нет данных')
 const adaptKind=()=>{
  for(const input of [base,minutes,last])input.closest('label').hidden=kind.value==='relational'
  mind.closest('label').firstChild.textContent=kind.value==='relational'?'Потребность в близости, %':'Психологическая тяга, %'
 }
 kind.onchange=adaptKind
 adaptKind()
 const effects=old?.effects??defaults
 if(old)add(form,'small','Новая точка отсчёта с текущего ответа. Укажите целый уровень вручную, если прежний был дробным.')
 add(form,'button',use?'Подтвердить употребление':'Сохранить','menu_button').type='submit'
 button(form,'Отмена',()=>form.remove())
 form.onsubmit=e=>{
 e.preventDefault()
 if(!person.value.trim()||!name.value.trim())return
 if(old)data.rules[old.key].end=row.id
 data.rules.push({key:data.rules.length,id:row.id,start:row.now,role:role.value,kind:kind.value,person:person.value.trim(),name:name.value.trim(),bodyKnown:kind.value!=='relational',base:kind.value==='relational'?0:+base.value,minutes:kind.value==='relational'?0:+minutes.value,effects,note:note.value.trim(),mind:+mind.value,control:+control.value,last:kind.value==='relational'?'нет данных':last.value})
 save()
 }
 person.focus()
 }
 for(const x of row.items){
 const line=add(advanced,'div')
 add(line,'b',x.person+' · '+x.name)
 add(line,'small','Тело '+x.percent+' · Тяга '+x.mind+'% · Контроль '+x.control+'%'+(x.minutes?' · +1 п. п. за '+x.minutes+' мин.':' · только события'))
 if(x.event)add(line,'small',x.event.reason)
 {
 button(line,'Изменить',()=>edit(x))
 if(!row.error&&x.kind!=='relational')button(line,'Последний раз сейчас',()=>edit(x,true))
 const pause=button(line,x.kind==='relational'?(x.paused?'Снять отметку':'Работает над границами'):(x.paused?'Снять паузу':'В завязке'),()=>{data.rules[x.key].paused=!x.paused;save()})
 pause.title=x.kind==='relational'?'Отметка сохраняет запись и не означает автоматического изменения поведения':'Воздержание сохраняет зависимость и не означает автоматический срыв'
 button(line,'Удалить',()=>{if(confirm('Удалить зависимость из отслеживания с этого ответа?')){data.rules[x.key].end=row.id;save()}})
 }
 }
 button(advanced,'＋ Добавить вручную',()=>edit())
 const ai=add(ui,'details')
 add(ai,'summary','Добавить с помощью ИИ')
 const {role:aiRole,person:personInput}=targetFields(ai)
 const habitLabel=add(ai,'label','Зависимость или привычка')
 const habitInput=add(habitLabel,'input','','text_pole')
 habitInput.placeholder='Например, курение или никотин'
 add(ai,'small','Модель изучит отмеченные источники первоначального анализа. После ответа проверь описание и начальные показатели перед сохранением.')
 const result=add(ai,'div')
 button(ai,'Подготовить запись',async()=>{
 const person=personInput.value.trim(),habit=habitInput.value.trim(),selectedRole=aiRole.value
 if(!person||!habit){result.textContent='Укажи персонажа и зависимость.';return}
 if(!ready){result.textContent='Сначала настрой подключение.';return}
 if(pending){result.textContent='Дождись завершения текущего анализа.';return}
 const selection={bot:prefs.scan_bot??true,player:prefs.scan_player??true,chat:prefs.scan_chat??false,count:prefs.count||5}
 const source=initialSource(c,selection)
 if(!source.bot&&!source.player&&!source.messages.length){result.textContent='Отметь хотя бы один источник первоначального анализа.';return}
 result.textContent='Модель подготавливает запись…'
 const controller=new AbortController()
 pending=controller
 const timeout=setTimeout(()=>controller.abort(),60000)
 try{
 const proposal=await suggestDependency(c,api,person,habit,source,controller.signal,selectedRole)
 if(controller.signal.aborted||context().chatId!==c.chatId||aiRole.value!==selectedRole||personInput.value.trim()!==person||habitInput.value.trim()!==habit||JSON.stringify(initialSource(context(),selection))!==JSON.stringify(source)){result.textContent='Данные изменились. Повтори запрос.';return}
 result.replaceChildren()
 const preview=add(result,'div')
 add(preview,'b',proposal.person+' · '+proposal.habit)
 add(preview,'p',proposal.note||'Описание не предложено.')
 add(preview,'small',(proposal.kind==='relational'?'Близость ':'Тело '+proposal.body+'% · Тяга ')+proposal.mind+'% · Контроль '+proposal.control+'%')
 add(preview,'small',proposal.reason)
 button(result,'Сохранить запись',()=>{
 if(context().chatId!==c.chatId||aiRole.value!==selectedRole||personInput.value.trim()!==person||habitInput.value.trim()!==habit)return
 const duplicate=data.rules.some(r=>(r.role||((r.person===c.name1)?'player':(r.person===c.name2)?'bot':'npc'))===selectedRole&&r.person.toLowerCase()===person.toLowerCase()&&r.name.toLowerCase()===habit.toLowerCase()&&row.id<r.end)
 if(duplicate){result.textContent='Такая запись уже отслеживается.';return}
 const id=data.rules.length
 data.rules.push({key:id,id:row.id,start:row.now,person,role:selectedRole,name:habit,kind:proposal.kind,base:proposal.kind==='relational'?0:proposal.body,mind:proposal.mind,control:proposal.control,minutes:0,last:'нет данных',note:proposal.note,effects:defaults,initialReason:proposal.reason,baseline:proposal.baseline,usualEffect:proposal.usualEffect,withdrawalEffect:proposal.withdrawalEffect})
 save()
 })
 button(result,'Отмена',()=>{result.replaceChildren()})
 }catch(error){result.textContent=error.name==='AbortError'?'Модель не ответила вовремя.':error.message==='json'||error.message==='format'?'Модель вернула неподходящий ответ. Попробуй другую модель.':'Не удалось подготовить запись. Проверь подключение.'}
 finally{clearTimeout(timeout);if(pending===controller)pending=null}
 })
 }
 const c=context()
 let analysisTimer
 const complete=()=>{
 const current=context()
 const id=current.chat.findLastIndex(m=>!m.is_user&&!m.is_system)
 if(id<0||pending)return
 clearTimeout(analysisTimer)
 analysisTimer=setTimeout(()=>refresh(id),150)
 }
 if(c.eventTypes.MESSAGE_SENT)c.eventSource.on(c.eventTypes.MESSAGE_SENT,()=>refresh())
 if(c.eventTypes.GENERATION_ENDED)c.eventSource.on(c.eventTypes.GENERATION_ENDED,complete)
 if(c.eventTypes.CHARACTER_MESSAGE_RENDERED)c.eventSource.on(c.eventTypes.CHARACTER_MESSAGE_RENDERED,(id,type)=>{
 notice=''
 if(type!=='first_message'&&!c.eventTypes.GENERATION_ENDED)complete()
 else refresh()
 })
 if(c.eventTypes.CHAT_CHANGED)c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{
 pending?.abort()
 pending=null
 clearTimeout(analysisTimer)
 document.querySelectorAll('dialog.pulse-dialog').forEach(d=>d.close())
 notice=''
 refresh()
 })
 for(const key of ['MESSAGE_RECEIVED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_SWIPED','MESSAGE_DELETED','MORE_MESSAGES_LOADED']){
 if(c.eventTypes[key])c.eventSource.on(c.eventTypes[key],()=>{clearTimeout(timer);timer=setTimeout(refresh,100)})
 }
 refresh()
}
if(typeof SillyTavern!=='undefined')jQuery(init)
