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
  if(!['daily','weekly','monthly','yearly'].includes(event.repeat)){
   days.get(event.date)?.events.push(event);
   continue;
  }
  const base=new Date(event.date+'T12:00:00');
  for(const day of days.values())if(occursAtNoon(event,base,day.noon))day.events.push(event);
 }
 $('calendarDays').innerHTML=dates.map(d=>{
   const key=dayKey(d),dayNotes=days.get(key).notes;
   const dayEvents=days.get(key).events;
   // Share ten slots across both rows, using free space from the shorter row.
   const visibleEventMarkers=dayEvents.filter(ev=>ev.color!=='none').slice(0,10-Math.min(5,dayNotes.length));
   const visibleNoteMarkers=dayNotes.slice(0,10-visibleEventMarkers.length);
   const eventMarkers=visibleEventMarkers.map(ev=>`<i class="calendar-marker-event" style="background:${/^#[0-9a-f]{6}$/i.test(ev.color||'')?ev.color:'#D69B45'}"></i>`).join('');
   const noteMarkers=visibleNoteMarkers.map(()=>'<i class="calendar-marker-note"></i>').join('');
   const markers=`<span class="calendar-markers"><span class="calendar-marker-row">${eventMarkers}</span><span class="calendar-marker-row">${noteMarkers}</span></span>`;
   return `<button class="calendar-day ${d.getMonth()!==m?'muted':''} ${key===today?'today':''} ${key===selected?'selected':''}" data-day="${key}">${d.getDate()}${markers}</button>`;
 }).join('');
 $('calendarDays').querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{
   const [yy,mm,dd]=b.dataset.day.split('-').map(Number);calendarSelected=new Date(yy,mm-1,dd);calendarCursor=new Date(yy,mm-1,1);renderCalendar();
 });
 const key=dayKey(calendarSelected);
 const matches=days.get(key).notes;
 const dayEvents=days.get(key).events.sort((a,b)=>(a.time||'').localeCompare(b.time||''));
 $('calendarDayNotes').innerHTML=`<div class="calendar-day-title">${calendarSelected.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</div>`+
 (dayEvents.length?dayEvents.map(ev=>`<button class="calendar-event" data-calendar-event="${ev.id}"><i class="event-dot" style="--event-color:${ev.color==="none"?"transparent":(/^#[0-9a-f]{6}$/i.test(ev.color||"")?ev.color:"#D69B45")}"></i><span class="event-main"><strong>${esc(ev.title)}</strong><small>${esc(ev.time||'Весь день')}${ev.repeat&&ev.repeat!=='none'?' · '+({daily:'ежедневно',weekly:'еженедельно',monthly:'ежемесячно',yearly:'ежегодно'}[ev.repeat]):''}</small></span></button>`).join(''):'')+
 (matches.length?matches.map(n=>`<button class="calendar-note" data-calendar-note="${n.id}"><span>📝 ${esc(n.title||'Без названия')}</span><small>${n.updatedAt&&dayKey(new Date(n.updatedAt))===key?'Изменена':'Создана'}</small></button>`).join(''):'')+
 (!dayEvents.length&&!matches.length?'<div class="empty">На эту дату заметок и событий нет</div>':'');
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
  $('calendarEventDeleteAction').onclick=()=>{
   const selected=calendarActionEventId;
   const item=(db.events||[]).find(x=>String(x.id)===String(selected));
   if(!item)return;
   if(!confirm('Удалить напоминание «'+(item.title||'Без названия')+'»?'))return;
   db.events=db.events.filter(x=>String(x.id)!==String(selected));
   save();closeModal('calendarEventActions');renderCalendar();toast('Напоминание удалено');
  };
  wrap.addEventListener('click',e=>{if(e.target===wrap)closeModal('calendarEventActions');});
 }
 $('calendarEventActionsTitle').textContent=ev.title||'Без названия';
 openModal('calendarEventActions');
}
let editingCalendarEvent=null;
let selectedEventColor='#D69B45';
function setEventColor(color){
 selectedEventColor=color;
 $('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>b.classList.toggle('selected',b.dataset.eventColor===color));
 if(typeof renderEventSavedColors==='function')renderEventSavedColors();
}
$('eventColorPicker').querySelectorAll('[data-event-color]').forEach(b=>b.onclick=()=>setEventColor(b.dataset.eventColor));
function renderEventSavedColors(){
 const box=$('eventSavedColors');if(!box)return;
 box.innerHTML=(db.eventColors||[]).map((c,i)=>`<span class="saved-color-item"><button type="button" class="event-color-swatch ${selectedEventColor===c?'selected':''}" style="--swatch:${c}" data-event-saved-color="${c}" aria-label="Применить цвет"></button><button type="button" class="saved-color-remove" data-event-color-remove="${i}" aria-label="Удалить сохранённый цвет">×</button></span>`).join('')||'<span class="saved-color-empty">Сохранённых цветов пока нет</span>';
 box.querySelectorAll('[data-event-saved-color]').forEach(b=>b.onclick=()=>{setEventColor(b.dataset.eventSavedColor);renderEventSavedColors()});
 box.querySelectorAll('[data-event-color-remove]').forEach(b=>b.onclick=()=>{db.eventColors.splice(Number(b.dataset.eventColorRemove),1);save();renderEventSavedColors()});
}
renderEventSavedColors();


function currentClockValue(){
 const d=new Date();
 return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
}
let timeWheelValue={hour:0,minute:0};
function buildTimeWheel(id,max,value){
 const el=$(id);
 const items=['<div class="time-wheel-spacer"></div>'];
 for(let i=0;i<max;i++){
  const label=String(i).padStart(2,'0');
  items.push(`<div class="time-wheel-option" data-wheel-value="${i}">${label}</div>`);
 }
 items.push('<div class="time-wheel-spacer"></div>');
 el.innerHTML=items.join('');
 el.style.scrollSnapType='none';
 el.scrollTop=0;
 el.querySelectorAll('[data-wheel-value]').forEach(item=>item.onclick=()=>{
  const target=Number(item.dataset.wheelValue)*44;
  el.style.scrollSnapType='none';
  el.scrollTo({top:target,behavior:'smooth'});
 });
 el.onscroll=()=>updateTimeWheelSelection(id);
}
function updateTimeWheelSelection(id){
 const el=$(id);if(!el)return;
 const value=Math.max(0,Math.min(el.querySelectorAll('[data-wheel-value]').length-1,Math.round(el.scrollTop/44)));
 el.querySelectorAll('[data-wheel-value]').forEach(item=>item.classList.toggle('selected',Number(item.dataset.wheelValue)===value));
 if(id==='timeHourWheel')timeWheelValue.hour=value;else timeWheelValue.minute=value;
}
function openEventTimePicker(){
 const field=$('eventTime');
 const raw=(field&&/^([01]\\d|2[0-3]):[0-5]\\d$/.test(field.value||''))?field.value:currentClockValue();
 const parts=raw.split(':').map(Number);
 timeWheelValue={
  hour:Number.isFinite(parts[0])?Math.max(0,Math.min(23,parts[0])):0,
  minute:Number.isFinite(parts[1])?Math.max(0,Math.min(59,parts[1])):0
 };
 const overlay=$('eventTimeWheel');
 if(!overlay)return;
 buildTimeWheel('timeHourWheel',24,timeWheelValue.hour);
 buildTimeWheel('timeMinuteWheel',60,timeWheelValue.minute);
 overlay.classList.add('open');
 overlay.style.display='flex';
 overlay.setAttribute('aria-hidden','false');
 document.documentElement.classList.add('time-picker-open');
 document.body.classList.add('time-picker-open');
 // Wait for the overlay and wheel columns to be laid out before setting scroll positions.
 const placeWheels=()=>{
  const h=$('timeHourWheel'),m=$('timeMinuteWheel');
  if(!h||!m)return;
  h.style.scrollSnapType='none';m.style.scrollSnapType='none';
  h.scrollTop=timeWheelValue.hour*44;
  m.scrollTop=timeWheelValue.minute*44;
  requestAnimationFrame(()=>{
   h.scrollTop=timeWheelValue.hour*44;
   m.scrollTop=timeWheelValue.minute*44;
   updateTimeWheelSelection('timeHourWheel');
   updateTimeWheelSelection('timeMinuteWheel');
   requestAnimationFrame(()=>{
    h.style.scrollSnapType='y mandatory';
    m.style.scrollSnapType='y mandatory';
   });
  });
 };
 requestAnimationFrame(()=>requestAnimationFrame(placeWheels));
}
function closeEventTimePicker(){
 const overlay=$('eventTimeWheel');
 if(!overlay)return;
 overlay.classList.remove('open');
 overlay.style.display='none';
 overlay.setAttribute('aria-hidden','true');
 document.body.classList.remove('time-picker-open');
 document.documentElement.classList.remove('time-picker-open');
}
const cancelTimeButton=$('cancelEventTime');
if(cancelTimeButton)cancelTimeButton.addEventListener('click',e=>{
 e.preventDefault();e.stopPropagation();closeEventTimePicker();
});
const confirmTimeButton=$('confirmEventTime');
if(confirmTimeButton)confirmTimeButton.addEventListener('click',e=>{
 e.preventDefault();e.stopPropagation();
 const field=$('eventTime');
 if(field){
  field.value=String(timeWheelValue.hour).padStart(2,'0')+':'+String(timeWheelValue.minute).padStart(2,'0');
  field.dispatchEvent(new Event('input',{bubbles:true}));
  field.dispatchEvent(new Event('change',{bubbles:true}));
 }
 closeEventTimePicker();
});
const timeWheelOverlay=$('eventTimeWheel');
if(timeWheelOverlay)timeWheelOverlay.addEventListener('click',e=>{
 if(e.target===timeWheelOverlay)closeEventTimePicker();
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape' && $('eventTimeWheel')?.classList.contains('open'))closeEventTimePicker();
});


const dateWheelState={day:1,month:1,year:new Date().getFullYear()};
const monthNames=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
function buildDateWheel(id,values,selected,fmt){const el=$(id);el.innerHTML='<div class="date-spacer"></div>'+values.map(v=>`<div class="date-option" data-value="${v}">${fmt?fmt(v):v}</div>`).join('')+'<div class="date-spacer"></div>';el.querySelectorAll('[data-value]').forEach(o=>o.onclick=()=>el.scrollTo({top:(Number(o.dataset.value)-values[0])*44,behavior:'smooth'}));const target=Math.max(0,(selected-values[0])*44);el.style.scrollSnapType='none';el.scrollTop=target;requestAnimationFrame(()=>{el.scrollTop=target;requestAnimationFrame(()=>{el.scrollTop=target;el.style.scrollSnapType='y mandatory';updateDateWheel(id);});});updateDateWheel(id);el.onscroll=()=>updateDateWheel(id)}
function updateDateWheel(id){const el=$(id),opts=[...el.querySelectorAll('[data-value]')];if(!opts.length)return;const i=Math.max(0,Math.min(opts.length-1,Math.round(el.scrollTop/44)));opts.forEach((o,n)=>o.classList.toggle('selected',i===n));const v=Number(opts[i].dataset.value);if(id==='dateDayWheel')dateWheelState.day=v;if(id==='dateMonthWheel')dateWheelState.month=v;if(id==='dateYearWheel')dateWheelState.year=v}
function refreshDateWheel(){dateWheelState.day=Math.min(dateWheelState.day,daysInMonth(dateWheelState.year,dateWheelState.month));buildDateWheel('dateDayWheel',Array.from({length:daysInMonth(dateWheelState.year,dateWheelState.month)},(_,i)=>i+1),dateWheelState.day,v=>String(v).padStart(2,'0'));buildDateWheel('dateMonthWheel',Array.from({length:12},(_,i)=>i+1),dateWheelState.month,v=>monthNames[v-1]);const y=dateWheelState.year;buildDateWheel('dateYearWheel',Array.from({length:323},(_,i)=>1900+i),y,v=>String(v))}
function openEventDatePicker(){const now=new Date(),raw=$('eventDate').value||dayKey(now),p=raw.split('-').map(Number);dateWheelState.year=(p.length===3&&p[0]>=1900&&p[0]<=2222)?p[0]:now.getFullYear();dateWheelState.month=(p.length===3&&p[1]>=1&&p[1]<=12)?p[1]:now.getMonth()+1;dateWheelState.day=(p.length===3&&p[2]>=1&&p[2]<=31)?p[2]:now.getDate();refreshDateWheel();const overlay=$('eventDateWheel');overlay.classList.add('open');overlay.setAttribute('aria-hidden','false');requestAnimationFrame(()=>requestAnimationFrame(()=>{[['dateDayWheel',dateWheelState.day-1],['dateMonthWheel',dateWheelState.month-1],['dateYearWheel',dateWheelState.year-1900]].forEach(([id,index])=>{const el=$(id);if(el){el.style.scrollSnapType='none';el.scrollTop=index*44;requestAnimationFrame(()=>{el.scrollTop=index*44;el.style.scrollSnapType='y mandatory';updateDateWheel(id);});}});}));}
function closeEventDatePicker(){$('eventDateWheel').classList.remove('open');$('eventDateWheel').setAttribute('aria-hidden','true')}
$('cancelEventDate').onclick=closeEventDatePicker;
$('confirmEventDate').onclick=()=>{dateWheelState.day=Math.min(dateWheelState.day,daysInMonth(dateWheelState.year,dateWheelState.month));const iso=dateWheelState.year+'-'+String(dateWheelState.month).padStart(2,'0')+'-'+String(dateWheelState.day).padStart(2,'0');$('eventDate').value=iso;$('eventDateDisplay').value=String(dateWheelState.day).padStart(2,'0')+'.'+String(dateWheelState.month).padStart(2,'0')+'.'+dateWheelState.year;closeEventDatePicker()};
$('eventDateWheel').addEventListener('click',e=>{if(e.target===$('eventDateWheel'))closeEventDatePicker()});
$('dateMonthWheel').addEventListener('touchend',()=>setTimeout(()=>{const max=daysInMonth(dateWheelState.year,dateWheelState.month);if(dateWheelState.day>max){dateWheelState.day=max;buildDateWheel('dateDayWheel',Array.from({length:max},(_,i)=>i+1),max,v=>String(v).padStart(2,'0'))}},100),{passive:true});
$('eventCustomColorBtn').onclick=()=>openCustomColorPicker('event',selectedEventColor);

function editCalendarEvent(id){
 const ev=id?db.events.find(x=>x.id===id):null;editingCalendarEvent=id||null;
 $('eventModalTitle').textContent=ev?'Изменить событие':'Новое событие';
 $('eventTitle').value=ev?.title||'';
 const nowForNewEvent=new Date();
 const initialEventDate=ev?.date||dayKey(nowForNewEvent);
 $('eventDate').value=initialEventDate;
 const initialDateParts=initialEventDate.split('-').map(Number);
 $('eventDateDisplay').value=initialDateParts.length===3
  ?String(initialDateParts[2]).padStart(2,'0')+'.'+String(initialDateParts[1]).padStart(2,'0')+'.'+initialDateParts[0]
  :'';
 $('eventTime').value=ev?.time||currentClockValue();
 $('eventDescription').value=ev?.description||'';
 $('eventRepeat').value=ev?.repeat||'none';
 $('eventReminder').value=String(ev?.reminder??0);
 setEventColor(ev?.color??'#D69B45');renderEventSavedColors();
 $('deleteEvent').style.display=ev?'block':'none';
 openModal('eventModal');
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
$('cancelEvent').onclick=()=>closeModal('eventModal');
$('saveEvent').onclick=()=>{
 const title=$('eventTitle').value.trim(),date=$('eventDate').value;
 if(!title){toast('Введи название события');$('eventTitle').focus();return}
 if(!date){toast('Выбери дату события');return}
 const data={title,date,time:$('eventTime').value,description:$('eventDescription').value.trim(),repeat:$('eventRepeat').value,reminder:Number($('eventReminder').value),color:selectedEventColor};
 if(editingCalendarEvent){const ev=db.events.find(x=>x.id===editingCalendarEvent);if(ev)Object.assign(ev,data)}
 else db.events.push({id:uid(),...data,createdAt:Date.now()});
 save();scanCalendarReminders();const [yy,mm,dd]=date.split('-').map(Number);calendarSelected=new Date(yy,mm-1,dd);calendarCursor=new Date(yy,mm-1,1);
 closeModal('eventModal');renderCalendar();toast('Событие сохранено');
};
$('deleteEvent').onclick=()=>{
 if(!editingCalendarEvent||!confirm('Удалить это событие?'))return;
 db.events=db.events.filter(x=>x.id!==editingCalendarEvent);save();closeModal('eventModal');renderCalendar();toast('Событие удалено');
};
$('calendarPrev').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar()};
$('calendarNext').onclick=()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar()};
$('calendarNav').onclick=()=>{setBottomTab('calendar');renderCalendar();pushNavigation()};
