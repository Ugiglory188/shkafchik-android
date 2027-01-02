let calendarCursor=new Date();calendarCursor.setDate(1);
let calendarSelected=new Date();
function updateCalendarNavDate(){
 const now=new Date();
 $('calendarNavDay').textContent=String(now.getDate());
 $('calendarNavMonth').textContent=now.toLocaleDateString('ru-RU',{month:'short'}).replace('.','').toUpperCase();
}
updateCalendarNavDate();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateCalendarNavDate()});
window.addEventListener('focus',updateCalendarNavDate);

function calendarColor(event){
 if(event.color==='none')return null;
 return /^#[0-9a-f]{6}$/i.test(event.color)?event.color.toUpperCase():'#D69B45';
}
const calendarLabel=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'});
function calendarCell(date,day,month,today,selected){
 const key=dayKey(date),colors=new Set();
 let colored=0;
 for(const event of day.events){
  const color=calendarColor(event);
  if(!color)continue;
  colored++;
  if(colors.size<3)colors.add(color);
 }
 const extra=colored-colors.size;
 const fill=Array.from(colors,c=>`<i style="background:${c}"></i>`).join('');
 const note=day.notes.length?'<i class="calendar-marker-note"></i>':'';
 const count=extra?`<span class="calendar-more">+${extra>99?'99…':extra}</span>`:'';
 const label=calendarLabel.format(date);
 return `<button class="calendar-day ${date.getMonth()!==month?'muted':date.getDate()===1?'month-start':date.getDate()===daysInMonth(date.getFullYear(),month+1)?'month-end':''}" data-day="${key}"
  aria-pressed="${key===selected}" ${key===today?'aria-current="date"':''}
  aria-label="${label}, событий ${day.events.length}, заметок ${day.notes.length}">
  <span class="calendar-fill" aria-hidden="true">${fill}</span>
  <span class="calendar-number">${date.getDate()}</span>
  <span class="calendar-flags" aria-hidden="true">${note}${count}</span></button>`;
}
function selectCalendarDate(date){
 calendarSelected=date;
 calendarCursor=new Date(date.getFullYear(),date.getMonth(),1);
 renderCalendar();
}

function requestCalendarDay(){
 $('calendarScreen').dispatchEvent(new CustomEvent('calendar:open-day',{detail:{date:dayKey(calendarSelected)}}));
}
$('calendarToday').onclick=()=>selectCalendarDate(new Date());
$('calendarDays').onclick=e=>{
 const cell=e.target.closest('[data-day]');
 if(!cell)return;
 const date=new Date(cell.dataset.day+'T12:00');
 if(cell.dataset.day===dayKey(calendarSelected)&&date.getMonth()===calendarCursor.getMonth()){
  requestCalendarDay();
  return;
 }
 selectCalendarDate(date);
};
function compareCalendarEvents(a,b){
 const allA=a.allDay||!a.time,allB=b.allDay||!b.time;
 if(allA!==allB)return allA?-1:1;
 return allA?0:a.time.localeCompare(b.time);
}

const calendarNoteBatch=40;
function calendarNotesMarkup(matches,key){
 return matches.slice(0,calendarNoteBatch).map(n=>`<button class="calendar-note" data-calendar-note="${n.id}"><span><i class="calendar-marker-note"></i> ${esc(n.title||'Без названия')}</span><small>${n.calendarDates?.includes(key)?'Привязана':'Создана'}</small></button>`).join('');
}
let selectedDayData;
function renderCalendar(){
 const y=calendarCursor.getFullYear(),m=calendarCursor.getMonth();
 $('calendarMonth').textContent=calendarCursor.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
 const first=new Date(y,m,1),offset=(first.getDay()+6)%7,start=new Date(y,m,1-offset);
 const today=dayKey(new Date()),selected=dayKey(calendarSelected);
 const dates=Array.from({length:42},(_,i)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+i));
 // Index only the visible month and selected date. A note counts once per date.
 const days=new Map();
 for(const d of [...dates,calendarSelected]){
  const noon=new Date(d.getFullYear(),d.getMonth(),d.getDate(),12);
  days.set(dayKey(d),{noon,notes:[],events:[]});
 }
 const paths=calendarPaths();
 for(const note of db.notes){
  if(!calendarVisible(note,paths))continue;
  const created=note.createdAt!=null&&dayKey(new Date(note.createdAt));
  days.get(created)?.notes.push(note);
  for(const key of note.calendarDates||[]){
   if(key!==created)days.get(key)?.notes.push(note);
  }
 }
 for(const event of CalendarSeries.entries(db.events)){
  if((!event.endDate||event.date===event.endDate)&&!['daily','weekly','monthly','yearly'].includes(event.repeat)){
   days.get(event.date)?.events.push(event);
   continue;
  }
  const base=new Date(event.date+'T12:00:00');
  for(const day of days.values())if(CalendarDates.coversDay(event,base,day.noon))day.events.push(event);
 }
 $('calendarDays').innerHTML=dates.map(d=>calendarCell(d,days.get(dayKey(d)),m,today,selected)).join('');
 const key=dayKey(calendarSelected);
 const matches=days.get(key).notes;
 const dayEvents=days.get(key).events.sort(compareCalendarEvents);
 $('calendarDayNotes').innerHTML=`<div class="calendar-day-title">${calendarSelected.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}<button id="openDay">Открыть день ›</button></div>`+
 calendarNotesMarkup(matches,key)+
 (matches.length>calendarNoteBatch?'<button class="secondary" id="allDayNotes">Все заметки дня ('+matches.length+')</button>':'')+
 (!dayEvents.length&&!matches.length?'<div class="empty">Пока ничего нет. Нажмите «+», чтобы добавить событие.</div>':'');
 $('openDay').onclick=requestCalendarDay;
 $('openDay').parentElement.after(...dayEvents.map(event=>eventCard(event,true)));
 if($('allDayNotes'))$('allDayNotes').onclick=()=>{
  requestCalendarDay();
  $('dayNotes').scrollIntoView({block:'start'});
 };
 selectedDayData={key,events:dayEvents,notes:matches,paths};
 if(isDayOpen())renderDayPage();else refreshEventTimes();
 $('calendarDayNotes').querySelectorAll('[data-calendar-note]').forEach(b=>b.onclick=()=>viewNote(b.dataset.calendarNote));
 $('calendarDayNotes').querySelectorAll('[data-calendar-event]').forEach(b=>{
  let pressTimer=null,didLongPress=false,pressX=0,pressY=0;
  const cancelEventPress=()=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}};
  b.style.webkitUserSelect='none';b.style.userSelect='none';b.style.touchAction='pan-y';
  b.addEventListener('pointerdown',e=>{
   if(e.pointerType!=='touch'&&e.pointerType!=='pen')return;
   cancelEventPress();didLongPress=false;pressX=e.clientX;pressY=e.clientY;
   pressTimer=setTimeout(()=>{didLongPress=true;pressTimer=null;openCalendarEventActions(b.dataset.calendarEvent);},550);
  });
  b.addEventListener('pointermove',e=>{if(pressTimer&&(Math.abs(e.clientX-pressX)>12||Math.abs(e.clientY-pressY)>12))cancelEventPress();});
  b.addEventListener('pointerup',cancelEventPress);
  b.addEventListener('pointercancel',cancelEventPress);
  b.addEventListener('contextmenu',e=>{e.preventDefault();cancelEventPress();didLongPress=true;openCalendarEventActions(b.dataset.calendarEvent);});
  b.addEventListener('click',e=>{if(didLongPress){e.preventDefault();e.stopImmediatePropagation();didLongPress=false;return;}editCalendarEvent(b.dataset.calendarEvent);},true);
 });
}
let calendarActionEventId=null;
function openCalendarEventActions(id){
 const ev=CalendarSeries.resolve(db.events,id,calendarSelected)?.item;
 if(!ev)return;
 calendarActionEventId=id;
 let wrap=$('calendarEventActions');
 if(!wrap){
  wrap=document.createElement('div');wrap.className='modal-wrap workspace';wrap.id='calendarEventActions';
  wrap.innerHTML=`<div class="modal"><h3 id="calendarEventActionsTitle"></h3><p style="color:var(--muted);margin:0 0 16px">Что сделать с событием?</p><div class="event-menu"><button type="button" class="secondary" id="calendarEventEditAction">Редактировать</button><button class="secondary" id="calendarDuplicate">Дублировать</button><button type="button" class="danger" id="calendarEventDeleteAction">Удалить</button></div><div class="actions"><button type="button" class="secondary" id="calendarEventCancelAction">Отмена</button></div></div>`;
  document.body.appendChild(wrap);
  $('calendarEventCancelAction').onclick=()=>closeModal('calendarEventActions');
  $('calendarEventEditAction').onclick=()=>{const selected=calendarActionEventId;closeModal('calendarEventActions');editCalendarEvent(selected);};
  $('calendarDuplicate').onclick=()=>{
   closeModal('calendarEventActions');
   editCalendarEvent(calendarActionEventId,true);
  };
  $('calendarEventDeleteAction').onclick=()=>deleteCalendarEvent(
   CalendarSeries.resolve(db.events,calendarActionEventId,calendarSelected),'calendarEventActions');
  wrap.addEventListener('click',e=>{if(e.target===wrap)closeModal('calendarEventActions');});
 }
 $('calendarEventActionsTitle').textContent=ev.title||'Без названия';
 openModal('calendarEventActions');
}
let editingOccurrence=null,editingCalendarEvent=null,initialEventState='',eventPalette=[];
function eventState(){
 return JSON.stringify([draft,$('eventTitle').value,$('eventDescription').value,
  $('eventRepeat').value,$('eventReminder').value,selectedEventColor,eventPalette]);
}
function mayLeaveEvent(){
 return !document.body.inert && (eventState()===initialEventState ||
  confirm('Выйти без сохранения? Изменения события и палитры будут потеряны.'));
}
function handleEventBack(){
 for(const id of ['seriesModal','calendarEventActions']){
  if($(id)?.classList.contains('show')){closeModal(id);return true}
 }
 if(!$('eventModal').classList.contains('show'))return false;
 if(dismissPicker())return true;
 if($('noteColorModal').classList.contains('show'))closeModal('noteColorModal');
 else if(mayLeaveEvent())closeModal('eventModal');
 return true;
}
function fitEventText(){
 for(const field of [$('eventTitle'),$('eventDescription')]){
  const top=field.scrollTop;
  field.style.height='auto';
  field.style.height=field.scrollHeight+'px';
  field.scrollTop=top;
 }
}
$('eventTitle').oninput=$('eventDescription').oninput=fitEventText;
window.addEventListener('resize',()=>{if($('eventModal').classList.contains('show'))fitEventText()});

let selectedEventColor='#D69B45';
function setEventColor(color){
 selectedEventColor=color;
 $('eventModal').style.setProperty('--event-accent',/^#[0-9a-f]{6}$/i.test(color)?color:'transparent');
 $('currentEventColor').textContent=color==='none'?'Без цвета':color;
 $('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>{
  const active=b.dataset.eventColor.toLowerCase()===color.toLowerCase();
  b.classList.toggle('selected',active);
  b.setAttribute('aria-pressed',String(active));
 });
 renderEventSavedColors();
}
$('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>b.onclick=()=>setEventColor(b.dataset.eventColor));
function renderEventSavedColors(){
 const box=$('eventSavedColors');if(!box)return;
 $('favoriteHeading').hidden=!eventPalette.length;
 box.replaceChildren(...eventPalette.map((color,i)=>{
  const item=document.createElement('span');
  item.className='saved-color-item';
  const swatch=document.createElement('button'),remove=document.createElement('button');
  swatch.className='event-color-swatch';
  swatch.dataset.eventSavedColor=color;
  swatch.style.backgroundColor=color;
  const active=color.toLowerCase()===selectedEventColor.toLowerCase();
  swatch.classList.toggle('selected',active);
  swatch.setAttribute('aria-pressed',String(active));
  swatch.setAttribute('aria-label','Применить цвет '+color);
  swatch.onclick=()=>setEventColor(color);
  remove.className='saved-color-remove';
  remove.dataset.eventColorRemove=i;
  remove.setAttribute('aria-label','Убрать из избранного '+color);
  remove.textContent='×';
  remove.onclick=()=>{eventPalette.splice(i,1);renderEventSavedColors()};
  item.append(swatch,remove);
  return item;
 }));
}
renderEventSavedColors();


function currentClockValue(){
 const d=new Date();
 return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}
const twoDigits=n=>String(n).padStart(2,'0');
let activePicker=null;
function dismissPicker(){
 if(!activePicker)return false;
 activePicker.classList.remove('open');
 activePicker.setAttribute('aria-hidden','true');
 activePicker=null;
 return true;
}
function showPicker(kind,confirm){
 dismissPicker();
 const panel=$('event'+kind+'Wheel');
 activePicker=panel;
 panel.classList.toggle('dark',$('eventModal').classList.contains('show')?$('eventModal').classList.contains('dark'):document.documentElement.classList.contains('home-dark'));
 panel.classList.add('open');
 panel.querySelector('.picker-card').scrollTop=0;
 panel.setAttribute('aria-hidden','false');
 panel.onclick=e=>{if(e.target===panel)dismissPicker()};
 $('cancelEvent'+kind).onclick=dismissPicker;
 $('confirmEvent'+kind).onclick=()=>{if(confirm()!==false)dismissPicker()};
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissPicker()});

function pickDate(value,apply){
 const month=$('pickMonth'),year=$('pickYear'),grid=$('pickDays');
 const names=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
 month.replaceChildren(...names.map((name,i)=>new Option(name,i+1)));
 year.replaceChildren(...Array.from({length:323},(_,i)=>new Option(1900+i,1900+i)));
 let day;
 function draw(){
  const y=+year.value,m=+month.value,count=daysInMonth(y,m);
  day=Math.min(day,count);
  grid.innerHTML='Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(s=>'<small>'+s+'</small>').join('');
  for(let i=1;i<=count;i++){
   const button=document.createElement('button');
   button.textContent=i;
   button.setAttribute('aria-pressed',String(day===i));
   if(i===1)button.style.gridColumnStart=1+(new Date(y,m-1,1).getDay()+6)%7;
   button.onclick=()=>{day=i;draw()};
   grid.append(button);
  }
 }
 function select(date){
  year.value=Math.max(1900,Math.min(2222,date.getFullYear()));
  month.value=date.getMonth()+1;
  day=date.getDate();
  draw();
 }
 month.onchange=year.onchange=draw;
 $('pickToday').onclick=()=>select(new Date());
 $('pickTomorrow').onclick=()=>{const d=new Date();d.setDate(d.getDate()+1);select(d)};
 select(new Date(value+'T12:00'));
 showPicker('Date',()=>apply(year.value+'-'+twoDigits(month.value)+'-'+twoDigits(day)));
}

function timeColumn(id,input,max,initial){
 const wheel=$(id);
 const spacer='<div class="time-wheel-spacer"></div>';
 wheel.innerHTML=spacer+Array.from({length:max},(_,i)=>
  '<div class="time-wheel-option">'+twoDigits(i)+'</div>').join('')+spacer;
 const options=wheel.querySelectorAll('.time-wheel-option');
 const step=options[0].offsetHeight;
 let selected,typed=false;
 function highlight(n){
  if(selected===options[n])return;
  selected?.classList.remove('selected');
  selected=options[n];
  selected?.classList.add('selected');
 }
 function read(){
  if(typed)return;
  const n=Math.max(0,Math.min(max-1,Math.round(wheel.scrollTop/step)));
  highlight(n);
  if(input.value!==twoDigits(n))input.value=twoDigits(n);
 }
 function move(n){
  highlight(n);
  wheel.scrollTop=n*step;
 }
 input.required=true;
 input.pattern=max===24?'([01]?[0-9]|2[0-3])':'[0-5]?[0-9]';
 input.onfocus=()=>input.select();
 input.oninput=()=>{
  typed=true;
  if(input.validity.valid)move(+input.value);
 };
 wheel.onscroll=read;
 wheel.onpointerdown=wheel.onwheel=()=>{typed=false;input.blur()};
 options.forEach((option,i)=>option.onclick=()=>{
  typed=true;
  input.value=twoDigits(i);
  highlight(i);
  wheel.scrollTo({top:i*step,behavior:workspaceMotion.enabled()?'smooth':'auto'});
 });
 move(+initial);
 read();
 return ()=>{
  read();
  return input.reportValidity()?twoDigits(+input.value):null;
 };
}
function pickTime(value,apply){
 const [hour,minute]=value.split(':');
 showPicker('Time',()=>{
  const h=hours(),m=minutes();
  if(!h||!m)return false;
  apply(h+':'+m);
 });
 const hours=timeColumn('timeHourWheel',$('pickHour'),24,hour);
 const minutes=timeColumn('timeMinuteWheel',$('pickMinute'),60,minute);
}

let draft;
const endpoints=[['date','time','Начало'],['endDate','endTime','Окончание']];
for(const [date,time,label] of endpoints){
 const row=document.createElement('div');
 row.className='event-setting';
 row.innerHTML='<span>'+label+'</span><input readonly role="button"><input readonly role="button">';
 const [d,t]=row.querySelectorAll('input');
 d.id=date;t.id=time;
 d.setAttribute('aria-label',label+' · дата');
 t.setAttribute('aria-label',label+' · время');
 d.onclick=()=>pickDate(draft[date],v=>{if(v!==draft[date])changeRange(date,v)});
 t.onclick=()=>{
  $('timeHeading').textContent=label+' · время';
  pickTime(draft[time],v=>{if(v!==draft[time])changeRange(time,v)});
 };
 $('eventRange').append(row);
}
function displayRange(){
 $('allDay').checked=draft.allDay;
 $('allDayHint').hidden=!draft.allDay;
 for(const [date,time] of endpoints){
  $(date).value=draft[date].split('-').reverse().join('.');
  $(time).value=draft[time];
  $(time).hidden=draft.allDay;
 }
 const error=CalendarDates.rangeError(draft);
 $('rangeError').textContent=error;
 $('saveEvent').disabled=!!error;
}
function changeRange(key,value){
 draft=CalendarDates.changeRange(draft,key,value);
 displayRange();
}
$('allDay').onchange=e=>changeRange('allDay',e.target.checked);
$('eventCustomColorBtn').onclick=()=>openCustomColorPicker('event',selectedEventColor==='none'?'#D69B45':selectedEventColor);

function editCalendarEvent(id,duplicate=false){
 if($('eventModal').classList.contains('show')){
  if(activePicker||$('noteColorModal').classList.contains('show')||!mayLeaveEvent())return;
  closeModal('eventModal');
 }
 const context=id?CalendarSeries.resolve(db.events,id,calendarSelected):null;
 if(id&&!context){toast('Событие больше недоступно');return}
 const ev=context?.item;
 editingOccurrence=duplicate?null:context;
 editingCalendarEvent=editingOccurrence?id:null;
 $('eventModalTitle').textContent=editingOccurrence?'Изменить событие':'Новое событие';
 $('eventTitle').value=ev?.title||'';
 draft=CalendarDates.eventRange(ev,dayKey(calendarSelected),currentClockValue());
 displayRange();
 $('eventDescription').value=ev?.description||'';
 $('eventRepeat').value=duplicate?'none':ev?.repeat||'none';
 $('eventReminder').value=String(ev?.reminder??0);
 eventPalette=[...(db.eventColors||[])];
 setEventColor(ev?.color??'#D69B45');
 initialEventState=eventState();
 paperTheme();
 $('eventActions').hidden=!editingOccurrence;
 openModal('eventModal');
 fitEventText();
 $('eventScroll').scrollTop=0;
}

function clearNoteSearch(){
 clearTimeout(noteSearchTimer);
 $('linkSearch').oninput=$('linkFolder').onchange=null;
 $('linkSearch').value='';
 $('linkResults').replaceChildren();
 $('linkFolder').replaceChildren();
}
let noteSearchTimer;
let selectedCalendarNoteFolder='__root__';
let calendarNoteFolderOptions=[];
function renderCalendarNoteFolderList(){
 $('calendarNoteFolderList').innerHTML=calendarNoteFolderOptions.map(o=>`
 <button type="button" class="move-destination-option ${o.value===selectedCalendarNoteFolder?'selected':''}" data-calendar-note-folder="${esc(o.value)}" role="option" aria-selected="${o.value===selectedCalendarNoteFolder}">
  <span class="move-folder-icon">${o.value==='__root__'?'▤':'📁'}</span>
  <span class="move-folder-name">${esc(o.label)}</span>
  <span class="move-check"></span>
 </button>`).join('');
 $('calendarNoteFolderList').querySelectorAll('[data-calendar-note-folder]').forEach(b=>b.onclick=()=>{
  selectedCalendarNoteFolder=b.dataset.calendarNoteFolder;renderCalendarNoteFolderList();
 });
}
function openCalendarNoteFolderPicker(){
 calendarNoteFolderOptions=Array.from(calendarPaths(),([id,label])=>({value:id??'__root__',label}));
 selectedCalendarNoteFolder='__root__';
 renderCalendarNoteFolderList();
 openModal('calendarNoteFolderModal');
}
$('cancelCalendarNoteFolder').onclick=()=>closeModal('calendarNoteFolderModal');
$('confirmCalendarNoteFolder').onclick=()=>{
 const folderId=selectedCalendarNoteFolder==='__root__'?null:selectedCalendarNoteFolder;
 closeModal('calendarNoteFolderModal');
 editNote(null,folderId,dayKey(calendarSelected));
};
$('calendarMonth').onclick=()=>{
 const cursor=calendarCursor;
 const day=Math.min(calendarSelected.getDate(),daysInMonth(cursor.getFullYear(),cursor.getMonth()+1));
 pickDate(dayKey(new Date(cursor.getFullYear(),cursor.getMonth(),day)),key=>selectCalendarDate(new Date(key+'T12:00')));
};
$('cancelEvent').onclick=handleEventBack;
$('calendarPrev').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar()};
$('calendarNext').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar()};
$('calendarNav').onclick=()=>{setBottomTab('calendar');renderCalendar();pushNavigation()};

function chooseEventScope(context,deleting,apply){
 if(!CalendarSeries.repeats(context.root))return apply('all');
 $('seriesPrompt').textContent=deleting?'Что удалить?':'Что изменить?';
 for(const button of $('seriesModal').querySelectorAll('[data-series-scope]')){
  button.onclick=()=>{
   closeModal('seriesModal');
   return apply(button.dataset.seriesScope);
  };
 }
 openModal('seriesModal');
}
function replaceSeries(context,scope,data){
 const index=db.events.findIndex(e=>e.id===context.root.id&&JSON.stringify(e)===JSON.stringify(context.root));
 if(index<0){toast('Открой событие заново');return}
 try{
  const changed=CalendarSeries.change(context,scope,data,uid());
  const events=db.events.slice();
  events.splice(index,1,...changed);
  return {events,index,after:changed[0]};
 }catch(error){alert(error.message)}
}
function deleteCalendarEvent(context,modal){
 if(!context)return;
 return chooseEventScope(context,true,async scope=>{
  if(scope!=='one'&&CalendarSeries.repeats(context.root)&&
    !confirm(scope==='all'?'Удалить всю серию?':'Удалить это и все последующие события?'))return;
  const change=replaceSeries(context,scope,null);
  if(!change)return;
  const undo=withDelete(db,{type:'event',before:context.root,after:change.after,index:change.index,
   key:scope==='one'?context.key:null,label:scope==='all'&&CalendarSeries.repeats(context.root)?'Серия удалена':'Событие удалено'});
  if(!await storeEvents(change.events,db.eventColors,undo))return;
  closeModal(modal);renderCalendar();showUndo();
 });
}
async function storeEvents(events,eventColors=db.eventColors,undoDeletes=activeDeletes(db)){
 if(document.body.inert)return false;
 document.body.inert=true;
 try{
  if(!await saveDatabase({...db,events,eventColors,undoDeletes:undoDeletes.length?undoDeletes:undefined}))return false;
  Object.assign(db,{events,eventColors});
  if(undoDeletes.length)db.undoDeletes=undoDeletes;else delete db.undoDeletes;
  scanCalendarReminders();
  return true;
 }finally{document.body.inert=false}
}
$('saveEvent').onclick=()=>{
 const title=$('eventTitle').value.trim(),context=editingOccurrence;
 if(!title){toast('Введи название события');$('eventTitle').focus();return}
 if(CalendarDates.rangeError(draft))return;
 if(context&&eventState()===initialEventState){closeModal('eventModal');return}
 const data={...draft,title,description:$('eventDescription').value.trim(),
  repeat:$('eventRepeat').value,reminder:Number($('eventReminder').value),color:selectedEventColor};
 async function commit(scope){
  const events=context?replaceSeries(context,scope,data)?.events:
   [...db.events,{id:uid(),...data,createdAt:Date.now()}];
  if(!events||!await storeEvents(events,eventPalette))return;
  if(!context||context.item.date!==data.date){
   calendarSelected=new Date(data.date+'T12:00');
   calendarCursor=new Date(calendarSelected.getFullYear(),calendarSelected.getMonth(),1);
  }
  closeModal('eventModal');renderCalendar();toast('Событие сохранено');
 }
 return context?chooseEventScope(context,false,commit):commit('all');
};
$('duplicateEvent').onclick=()=>editCalendarEvent(editingCalendarEvent,true);
$('deleteEvent').onclick=()=>{
 if(mayLeaveEvent())return deleteCalendarEvent(editingOccurrence,'eventModal');
};

let dayTimer;
function isDayOpen(){return $('dayPage').classList.contains('visible')}
function closeCalendarDay(){
 if(!isDayOpen()||document.querySelector('.modal-wrap.show'))return false;
 clearTimeout(dayTimer);
 workspaceMotion.day(true);
 $('dayPage').classList.remove('visible');
 document.body.classList.remove('day-open');
 refreshEventTimes();
 history.replaceState({shkafchik:navSnapshot()},'','#app');
 $('calendarDays').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 return true;
}
$('calendarScreen').addEventListener('calendar:open-day',()=>{
 if(isDayOpen())return;
 document.body.classList.add('day-open');
 $('dayPage').classList.add('visible');
 if($('calendarDays').querySelector('[aria-pressed=true]')&&selectedDayData?.key===dayKey(calendarSelected)){
  renderDayPage();
 }else selectCalendarDate(calendarSelected);
 workspaceMotion.day(false);
 pushNavigation();
 $('dayBack').focus({preventScroll:true});
});
$('dayBack').onclick=closeCalendarDay;
$('dayCreate').onclick=()=>editCalendarEvent(null);
function moveDay(step){
 const date=new Date(calendarSelected);
 date.setDate(date.getDate()+step);
 selectCalendarDate(date);
}
$('dayPrev').onclick=()=>moveDay(-1);
$('dayNext').onclick=()=>moveDay(1);

let dayTouch;
$('dayScroll').addEventListener('touchstart',e=>{
 dayTouch=e.touches.length===1?e.touches[0]:null;
},{passive:true});
$('dayScroll').addEventListener('touchend',e=>{
 if(!dayTouch)return;
 const dx=e.changedTouches[0].clientX-dayTouch.clientX;
 const dy=e.changedTouches[0].clientY-dayTouch.clientY;
 dayTouch=null;
 if(Math.abs(dx)>Math.max(52,1.6*Math.abs(dy))){
  if(e.cancelable)e.preventDefault();
  moveDay(dx<0?1:-1);
 }
},{passive:false});
$('dayScroll').addEventListener('touchcancel',()=>{dayTouch=null});
let heroHeight=1;
new ResizeObserver(([entry])=>{
 heroHeight=entry.contentRect.height||1;
 collapseDay();
}).observe($('dayHero'));
function collapseDay(){
 const progress=Math.min(1,Math.max(0,$('dayScroll').scrollTop/heroHeight));
 $('dayHeading').style.transform='scale('+(1-.42*progress)+')';
 $('dayHero').style.opacity=1-progress;
 $('dayCompact').style.opacity=Math.max(0,2*progress-1);
}
$('dayScroll').onscroll=collapseDay;

function renderDayPage(){
 const {events,notes,paths,key}=selectedDayData;
 // Each calendar render replaces selectedDayData, even for note-only changes.
 // A return to the same selection can reuse the previous cards and scroll position.
 if(!selectedDayData.rendered){
  buildDayCards(events,notes,paths);
  selectedDayData.rendered=true;
 }
 refreshEventTimes();
}
function eventCard(event,compact){
 const card=document.createElement('button');
 card.className='event-card '+(compact?'calendar-event':'day-card');
 card.style.setProperty('--tint',calendarColor(event)||'transparent');
 const repeat={daily:'ежедневно',weekly:'еженедельно',monthly:'ежемесячно',yearly:'ежегодно'}[event.repeat];
 const when=event.allDay||!event.time?'Весь день':event.time+(event.endTime?' – '+event.endTime:'');
 card.innerHTML='<span class="day-time">'+esc(when)+(compact&&repeat?' · '+repeat:'')+'<b hidden>Сейчас</b></span>'+
  '<strong>'+esc(event.title)+'</strong>'+
  (event.description?'<span class="day-description">'+esc(event.description)+'</span>':'');
 if(compact)card.dataset.calendarEvent=event.id;
 else{
  card.onclick=()=>editCalendarEvent(event.id);
  card.oncontextmenu=e=>{e.preventDefault();openCalendarEventActions(event.id)};
 }
 return card;
}
function refreshEventTimes(){
 clearTimeout(dayTimer);
 if(!$('calendarScreen').classList.contains('visible')||document.hidden)return;
 const {key,events}=selectedDayData,now=new Date(),today=dayKey(now)===key;
 const clock=twoDigits(now.getHours())+':'+twoDigits(now.getMinutes());
 const cards=isDayOpen()?$('dayCards').children:$('calendarDayNotes').querySelectorAll('.calendar-event');
 events.forEach((event,i)=>{
  const current=today&&CalendarDates.isCurrent(event,now);
  const started=today&&!event.allDay&&event.time&&(event.time<=clock||
   !CalendarDates.occursAtNoon(event,new Date(event.date+'T12:00'),new Date(key+'T12:00')));
  cards[i].querySelector('b').hidden=!current;
  cards[i].classList.toggle('elapsed',!!started&&!current);
 });
 dayTimer=setTimeout(refreshEventTimes,60000-now.getTime()%60000);
}
function buildDayCards(events,notes,paths){
 const date=calendarSelected,key=dayKey(date),scroll=$('dayScroll');
 if(scroll.dataset.date!==key)scroll.scrollTop=0;
 scroll.dataset.date=key;
 $('dayCompact').textContent=calendarLabel.format(date);
 $('dayMonth').textContent=date.toLocaleDateString('ru-RU',{month:'long'})+' '+date.getFullYear();
 $('dayNumber').textContent=date.getDate();
 $('dayWeek').textContent=date.toLocaleDateString('ru-RU',{weekday:'long'});
 $('dayCards').replaceChildren(...events.map(event=>eventCard(event,false)));
 renderDayNotes(notes,key,paths);
 collapseDay();
}
document.addEventListener('visibilitychange',()=>{
 if($('calendarScreen').classList.contains('visible')&&!document.hidden)renderCalendar();
});
// A missing path also excludes descendants of an inaccessible folder.
function calendarAccessible(item){
 return !item.deletedAt&&!item.hidden&&!item.protected&&!item.locked&&!item.hiddenPhotoNote&&!item.photoId;
}
function calendarPaths(){
 const paths=new Map([[null,'Заметки']]),children=new Map();
 for(const f of db.folders){
  if(!calendarAccessible(f))continue;
  const parent=f.parentId??null;
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(f);
 }
 for(const [id,path] of paths){
  for(const f of children.get(id)||[])paths.set(f.id,path+' › '+f.name);
 }
 return paths;
}
function calendarVisible(note,paths){
 return calendarAccessible(note)&&paths.has(note.folderId??null);
}
function dismissCalendarNotePicker(){
 const picker=document.querySelector('#linkNoteModal.show,#calendarNoteFolderModal.show');
 if(!picker)return false;
 if(!document.body.inert)closeModal(picker.id);
 return true;
}
async function setNoteLink(id,key,link){
 if(document.body.inert||dayKey(calendarSelected)!==key)return;
 const note=db.notes.find(n=>n.id===id);
 if(!note||!calendarVisible(note,calendarPaths()))return;
 const dates=new Set(note.calendarDates||[]);
 if(dates.has(key)===link)return;
 if(link)dates.add(key);
 else{
  if(!confirm('Убрать привязку к этой дате? Сама заметка сохранится.'))return;
  dates.delete(key);
 }
 const updated={...note,calendarDates:[...dates]};
 const notes=db.notes.map(n=>n===note?updated:n);
 document.body.inert=true;
 try{
  if(!await saveDatabase({...db,notes}))return;
  note.calendarDates=updated.calendarDates;
  if(link)closeModal('linkNoteModal');
  renderCalendar();
 }finally{document.body.inert=false}
}

// Keep long documents out of the DOM and append large collections in batches.
function showNoteCards(box,notes,paths,key,mode){
 box.replaceChildren();
 let offset=0;
 function append(){
  const batch=notes.slice(offset,offset+calendarNoteBatch);
  offset+=batch.length;
  for(const note of batch){
   const row=document.createElement('div');
   row.className='note';
   if(/^#[0-9a-f]{6}$/i.test(note.color||''))row.style.setProperty('--note-color',note.color);
   const button=document.createElement('button');
   button.dataset.calendarNote=note.id;
   button.className='note-content';
   button.innerHTML=`<span class="note-title">${esc(note.title?.trim()||'Без названия')}</span>
    <span class="note-preview">${esc(cardPreview(note).slice(0,160))}</span>
    <span class="note-path">${esc(paths.get(note.folderId??null))}</span>`;
   button.onclick=()=>mode==='choose'?setNoteLink(note.id,key,true):viewNote(note.id);
   row.append(button);
   if(mode==='manual'){
    const remove=document.createElement('button');
    remove.className='unlink-note';
    remove.textContent='×';
    remove.setAttribute('aria-label','Убрать привязку к дате');
    remove.onclick=()=>setNoteLink(note.id,key,false);
    row.append(remove);
   }
   box.append(row);
  }
  if(offset<notes.length){
   const more=document.createElement('button');
   more.className='secondary';
   more.textContent='Показать ещё';
   more.onclick=()=>{more.remove();append()};
   box.append(more);
  }
 }
 append();
}
function renderDayNotes(notes,key,paths){
 const manual=[],created=[];
 for(const n of notes)(n.calendarDates?.includes(key)?manual:created).push(n);
 $('manualGroup').hidden=!manual.length;
 $('createdGroup').hidden=!created.length;
 showNoteCards($('manualNotes'),manual,paths,key,'manual');
 showNoteCards($('createdNotes'),created,paths,key,'created');
}
$('newDayNote').onclick=openCalendarNoteFolderPicker;
$('linkDayNote').onclick=()=>{
 const paths=calendarPaths(),key=dayKey(calendarSelected);
 const candidates=db.notes.filter(n=>calendarVisible(n,paths)&&!n.calendarDates?.includes(key));
 const folder=$('linkFolder'),search=$('linkSearch'),results=$('linkResults');
 folder.replaceChildren(new Option('Все папки',''));
 for(const [id,path] of paths)folder.add(new Option(path,id??'__root__'));
 search.value='';
 function update(){
  const q=search.value.trim().toLowerCase(),scope=folder.value;
  const matches=candidates.filter(n=>(!scope||(n.folderId??'__root__')===scope)&&
   (!q||n.title?.toLowerCase().includes(q)||n.body?.toLowerCase().includes(q)));
  showNoteCards(results,matches,paths,key,'choose');
  if(!matches.length)results.textContent='Нет подходящих заметок';
  results.scrollTop=0;
 }
 search.oninput=()=>{clearTimeout(noteSearchTimer);noteSearchTimer=setTimeout(update,150)};
 folder.onchange=update;
 update();
 openModal('linkNoteModal');
};
