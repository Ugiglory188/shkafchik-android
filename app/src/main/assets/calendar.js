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
 return `<button class="calendar-day ${date.getMonth()!==month?'muted':''}" data-day="${key}"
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

function calendarNotesMarkup(matches,key){
 return matches.map(n=>`<button class="calendar-note" data-calendar-note="${n.id}"><span><i class="calendar-marker-note"></i> ${esc(n.title||'Без названия')}</span><small>${n.updatedAt&&dayKey(new Date(n.updatedAt))===key?'Изменена':'Создана'}</small></button>`).join('');
}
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
 for(const note of db.notes){
  if(note.deletedAt||note.hiddenPhotoNote)continue;
  const created=note.createdAt&&dayKey(new Date(note.createdAt));
  const updated=note.updatedAt&&dayKey(new Date(note.updatedAt));
  days.get(created)?.notes.push(note);
  if(updated!==created)days.get(updated)?.notes.push(note);
 }
 for(const event of db.events){
  if(!event.endDate&&!['daily','weekly','monthly','yearly'].includes(event.repeat)){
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
 (dayEvents.length?dayEvents.map(ev=>`<button class="calendar-event" data-calendar-event="${ev.id}"><i class="event-stripe" style="background:${calendarColor(ev)||'transparent'}"></i><span class="event-main"><strong>${esc(ev.title)}</strong><small>${esc(ev.allDay?'Весь день':ev.time||'Весь день')}${ev.repeat&&ev.repeat!=='none'?' · '+({daily:'ежедневно',weekly:'еженедельно',monthly:'ежемесячно',yearly:'ежегодно'}[ev.repeat]):''}</small></span></button>`).join(''):'')+
 calendarNotesMarkup(matches,key)+
 (!dayEvents.length&&!matches.length?'<div class="empty">На эту дату заметок и событий нет</div>':'');
 $('openDay').onclick=requestCalendarDay;
 if(isDayOpen())renderDayPage(dayEvents,matches);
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
 const ev=(db.events||[]).find(x=>String(x.id)===String(id));
 if(!ev)return;
 calendarActionEventId=ev.id;
 let wrap=$('calendarEventActions');
 if(!wrap){
  wrap=document.createElement('div');wrap.className='modal-wrap';wrap.id='calendarEventActions';
  wrap.innerHTML=`<div class="modal"><h3 id="calendarEventActionsTitle"></h3><p style="color:var(--muted);margin:0 0 16px">Что сделать с этим напоминанием?</p><div class="actions" style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="secondary" id="calendarEventEditAction">Редактировать</button><button type="button" class="danger" id="calendarEventDeleteAction">Удалить</button></div><div class="actions"><button type="button" class="secondary" id="calendarEventCancelAction">Отмена</button></div></div>`;
  document.body.appendChild(wrap);
  $('calendarEventCancelAction').onclick=()=>closeModal('calendarEventActions');
  $('calendarEventEditAction').onclick=()=>{const selected=calendarActionEventId;closeModal('calendarEventActions');editCalendarEvent(selected);};
  $('calendarEventDeleteAction').onclick=async()=>{
   const selected=calendarActionEventId;
   const item=(db.events||[]).find(x=>String(x.id)===String(selected));
   if(!item)return;
   if(!confirm('Удалить напоминание «'+(item.title||'Без названия')+'»?'))return;
   if(!await storeEvents(db.events.filter(x=>String(x.id)!==String(selected))))return;
   closeModal('calendarEventActions');renderCalendar();toast('Напоминание удалено');
  };
  wrap.addEventListener('click',e=>{if(e.target===wrap)closeModal('calendarEventActions');});
 }
 $('calendarEventActionsTitle').textContent=ev.title||'Без названия';
 openModal('calendarEventActions');
}
let editingCalendarEvent=null,initialEventState='',eventPalette=[];
function eventState(){
 return JSON.stringify([draft,$('eventTitle').value,$('eventDescription').value,
  $('eventRepeat').value,$('eventReminder').value,selectedEventColor,eventPalette]);
}
function mayLeaveEvent(){
 return !document.body.inert && (eventState()===initialEventState ||
  confirm('Выйти без сохранения? Изменения события и палитры будут потеряны.'));
}
function handleEventBack(){
 if(!$('eventModal').classList.contains('show'))return false;
 if(dismissPicker())return true;
 if($('noteColorModal').classList.contains('show'))closeModal('noteColorModal');
 else if(mayLeaveEvent())closeModal('eventModal');
 return true;
}
function fitEventText(){
 for(const field of [$('eventTitle'),$('eventDescription')]){
  field.style.height='auto';
  field.style.height=field.scrollHeight+'px';
 }
}
$('eventTitle').oninput=$('eventDescription').oninput=fitEventText;
window.addEventListener('resize',()=>{if($('eventModal').classList.contains('show'))fitEventText()});

let selectedEventColor='#D69B45';
function setEventColor(color){
 selectedEventColor=color;
 $('eventModal').style.setProperty('--event-accent',/^#[0-9a-f]{6}$/i.test(color)?color:'transparent');
 $('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>b.classList.toggle('selected',b.dataset.eventColor===color));
 renderEventSavedColors();
}
$('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>b.onclick=()=>setEventColor(b.dataset.eventColor));
function renderEventSavedColors(){
 const box=$('eventSavedColors');if(!box)return;
 box.innerHTML=eventPalette.map((c,i)=>`<span class="saved-color-item"><button type="button" class="event-color-swatch ${selectedEventColor===c?'selected':''}" style="--swatch:${c}" data-event-saved-color="${c}" aria-label="Применить цвет"></button><button type="button" class="saved-color-remove" data-event-color-remove="${i}" aria-label="Удалить сохранённый цвет">×</button></span>`).join('');
 box.querySelectorAll('[data-event-saved-color]').forEach(b=>b.onclick=()=>setEventColor(b.dataset.eventSavedColor));
 box.querySelectorAll('[data-event-color-remove]').forEach(b=>b.onclick=()=>{eventPalette.splice(Number(b.dataset.eventColorRemove),1);renderEventSavedColors()});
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
 panel.classList.add('open');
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
  selected?.classList.remove('selected');
  selected=options[n];
  selected?.classList.add('selected');
 }
 function read(){
  if(typed)return;
  const n=Math.max(0,Math.min(max-1,Math.round(wheel.scrollTop/step)));
  highlight(n);
  input.value=twoDigits(n);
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
  wheel.scrollTo({top:i*step,behavior:'smooth'});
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
 d.onclick=()=>pickDate(draft[date],v=>changeRange(date,v));
 t.onclick=()=>pickTime(draft[time],v=>changeRange(time,v));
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

function editCalendarEvent(id){
 if($('eventModal').classList.contains('show')){
  if(activePicker||$('noteColorModal').classList.contains('show')||!mayLeaveEvent())return;
  closeModal('eventModal');
 }
 const ev=id?db.events.find(x=>x.id===id):null;editingCalendarEvent=id||null;
 $('eventModalTitle').textContent=ev?'Изменить событие':'Новое событие';
 $('eventTitle').value=ev?.title||'';
 draft=CalendarDates.eventRange(ev,dayKey(calendarSelected),currentClockValue());
 displayRange();
 $('eventDescription').value=ev?.description||'';
 $('eventRepeat').value=ev?.repeat||'none';
 $('eventReminder').value=String(ev?.reminder??0);
 eventPalette=[...(db.eventColors||[])];
 setEventColor(ev?.color??'#D69B45');
 initialEventState=eventState();
 paperTheme();
 $('deleteEvent').style.display=ev?'block':'none';
 openModal('eventModal');
 fitEventText();
 $('eventScroll').scrollTop=0;
}

let selectedCalendarNoteFolder='__root__';
let calendarNoteFolderOptions=[];
function renderCalendarNoteFolderList(){
 $('calendarNoteFolderList').innerHTML=calendarNoteFolderOptions.map(o=>`
 <button type="button" class="move-destination-option ${o.value===selectedCalendarNoteFolder?'selected':''}" data-calendar-note-folder="${esc(o.value)}" role="option" aria-selected="${o.value===selectedCalendarNoteFolder}">
  <span class="move-folder-icon">${o.value==='__root__'?'⌂':'📁'}</span>
  <span class="move-folder-name">${esc(o.value==='__root__'?'Главная':o.label)}${o.path?`<small class="move-folder-path">${esc(o.path)}</small>`:''}</span>
  <span class="move-check"></span>
 </button>`).join('');
 $('calendarNoteFolderList').querySelectorAll('[data-calendar-note-folder]').forEach(b=>b.onclick=()=>{
  selectedCalendarNoteFolder=b.dataset.calendarNoteFolder;renderCalendarNoteFolderList();
 });
}
function openCalendarNoteFolderPicker(){
 const options=[{value:'__root__',label:'Главная',path:''}];
 function addChildren(parent){
  db.folders.filter(f=>f.parentId===parent&&!f.deletedAt).sort((a,b)=>a.name.localeCompare(b.name,'ru')).forEach(f=>{
   options.push({value:f.id,label:f.name,path:folderPath(f.id).map(x=>x.name).join(' › ')});
   addChildren(f.id);
  });
 }
 addChildren(null);
 calendarNoteFolderOptions=options;
 selectedCalendarNoteFolder='__root__';
 renderCalendarNoteFolderList();
 openModal('calendarNoteFolderModal');
}
$('addCalendarNote').onclick=openCalendarNoteFolderPicker;
$('cancelCalendarNoteFolder').onclick=()=>closeModal('calendarNoteFolderModal');
$('confirmCalendarNoteFolder').onclick=()=>{
 const folderId=selectedCalendarNoteFolder==='__root__'?null:selectedCalendarNoteFolder;
 closeModal('calendarNoteFolderModal');
 editNote(null,folderId);
};
$('addCalendarEvent').onclick=()=>editCalendarEvent(null);
$('cancelEvent').onclick=handleEventBack;
$('calendarPrev').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar()};
$('calendarNext').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar()};
$('calendarNav').onclick=()=>{setBottomTab('calendar');renderCalendar();pushNavigation()};

async function storeEvents(events,eventColors=db.eventColors){
 if(document.body.inert)return false;
 document.body.inert=true;
 try{
  if(!await saveDatabase({...db,events,eventColors}))return false;
  db.events=events;
  db.eventColors=eventColors;
  scanCalendarReminders();
  return true;
 }finally{document.body.inert=false}
}
$('saveEvent').onclick=async()=>{
 const title=$('eventTitle').value.trim();
 if(!title){toast('Введи название события');$('eventTitle').focus();return}
 if(CalendarDates.rangeError(draft))return;
 const data={...draft,title,description:$('eventDescription').value.trim(),
  repeat:$('eventRepeat').value,reminder:Number($('eventReminder').value),color:selectedEventColor};
 const events=editingCalendarEvent
  ?db.events.map(e=>e.id===editingCalendarEvent?{...e,...data}:e)
  :[...db.events,{id:uid(),...data,createdAt:Date.now()}];
 if(!await storeEvents(events,eventPalette))return;
 const [yy,mm,dd]=data.date.split('-').map(Number);
 if(!isDayOpen()||!editingCalendarEvent||!CalendarDates.coversDay(data,new Date(data.date+'T12:00'),new Date(dayKey(calendarSelected)+'T12:00'))){
  calendarSelected=new Date(yy,mm-1,dd);
  calendarCursor=new Date(yy,mm-1,1);
 }
 closeModal('eventModal');renderCalendar();toast('Событие сохранено');
};
$('deleteEvent').onclick=async()=>{
 if(!editingCalendarEvent||!confirm('Удалить это событие?'))return;
 if(!await storeEvents(db.events.filter(e=>e.id!==editingCalendarEvent)))return;
 closeModal('eventModal');renderCalendar();toast('Событие удалено');
};

let dayTimer;
function isDayOpen(){return $('dayPage').classList.contains('visible')}
function closeCalendarDay(){
 if(!isDayOpen()||document.querySelector('.modal-wrap.show'))return false;
 clearTimeout(dayTimer);
 $('dayPage').classList.remove('visible');
 document.body.classList.remove('day-open');
 history.replaceState({shkafchik:navSnapshot()},'','#app');
 $('calendarDays').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 return true;
}
$('calendarScreen').addEventListener('calendar:open-day',()=>{
 if(isDayOpen())return;
 document.body.classList.add('day-open');
 $('dayPage').classList.add('visible');
 selectCalendarDate(calendarSelected);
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
function collapseDay(){
 const progress=Math.min(1,Math.max(0,$('dayScroll').scrollTop/($('dayHero').offsetHeight||1)));
 $('dayHeading').style.transform='scale('+(1-.42*progress)+')';
 $('dayHero').style.opacity=1-progress;
 $('dayCompact').style.opacity=Math.max(0,2*progress-1);
}
$('dayScroll').onscroll=collapseDay;

function renderDayPage(events,notes){
 const date=calendarSelected,key=dayKey(date),scroll=$('dayScroll');
 if(scroll.dataset.date!==key)scroll.scrollTop=0;
 scroll.dataset.date=key;
 $('dayCompact').textContent=calendarLabel.format(date);
 $('dayMonth').textContent=date.toLocaleDateString('ru-RU',{month:'long'})+' '+date.getFullYear();
 $('dayNumber').textContent=date.getDate();
 $('dayWeek').textContent=date.toLocaleDateString('ru-RU',{weekday:'long'});
 $('dayCards').replaceChildren(...events.map(event=>{
  const card=document.createElement('button');
  card.className='day-card';
  card.style.setProperty('--tint',calendarColor(event)||'transparent');
  const when=event.allDay||!event.time?'Весь день':event.time+(event.endTime?' – '+event.endTime:'');
  card.innerHTML='<span class="day-time">'+esc(when)+'<b hidden>Сейчас</b></span>'+
   '<strong>'+esc(event.title)+'</strong>'+
   (event.description?'<span class="day-description">'+esc(event.description)+'</span>':'');
  card.onclick=()=>editCalendarEvent(event.id);
  return card;
 }));
 $('dayNotes').innerHTML=notes.length?'<h3>Заметки</h3>'+calendarNotesMarkup(notes,key):'';
 $('dayNotes').querySelectorAll('[data-calendar-note]').forEach(b=>b.onclick=()=>viewNote(b.dataset.calendarNote));
 collapseDay();
 clearTimeout(dayTimer);
 function tick(){
  const now=new Date();
  const today=dayKey(now)===key;
  $('dayCards').querySelectorAll('b').forEach((badge,i)=>{
   badge.hidden=!today||!CalendarDates.isCurrent(events[i],now);
  });
  dayTimer=setTimeout(tick,60000-now.getTime()%60000);
 }
 tick();
}
document.addEventListener('visibilitychange',()=>{
 if(isDayOpen()&&!document.hidden)renderCalendar();
});
