// Local calendar dates. Months in daysInMonth are numbered 1 through 12.
const CalendarDates = (() => {
function dayKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

function eventOccursOn(ev,date){
 return occursAtNoon(ev,new Date(ev.date+'T12:00:00'),new Date(date.getFullYear(),date.getMonth(),date.getDate(),12));
}
function occursAtNoon(ev,base,target){
 if(target<base)return false;
 if(ev.exceptions||ev.until){
  const key=dayKey(target);
  if(key>=ev.until||Object.prototype.hasOwnProperty.call(ev.exceptions||{},key))return false;
 }
 const diff=Math.round((target-base)/86400000);
 if(ev.repeat==='daily')return true;
 if(ev.repeat==='weekly')return diff%7===0;
 if(ev.repeat==='monthly')return target.getDate()===base.getDate();
 if(ev.repeat==='yearly')return target.getDate()===base.getDate()&&target.getMonth()===base.getMonth();
 return diff===0;
}

function daysInMonth(y,m){return new Date(y,m,0).getDate()}

// UTC here is a coordinate for wall-clock arithmetic only. Alarms use local time.
function stamp(date,time='00:00'){return Date.parse(date+'T'+time+':00Z')}
function duration(e){
 return e.allDay?stamp(e.endDate)-stamp(e.date):stamp(e.endDate,e.endTime)-stamp(e.date,e.time);
}
function setDuration(e,ms){
 const iso=new Date(stamp(e.date,e.allDay?'00:00':e.time)+ms).toISOString();
 e.endDate=iso.slice(0,10);
 if(!e.allDay)e.endTime=iso.slice(11,16);
}
function eventRange(ev,date,time){
 const e={date:ev?.date||date,time:ev?ev.time||'09:00':time,
  allDay:ev?.allDay??(!!ev&&!ev.time),endManual:!!ev?.endManual,
  endDate:ev?.endDate,endTime:ev?.endTime||'10:00'};
 if(!e.endDate)setDuration(e,e.allDay?0:Math.min(3600000,stamp('2222-12-31','23:59')-stamp(e.date,e.time)));
 return e;
}
function changeRange(old,key,value){
 const e={...old,[key]:value};
 if(key==='endDate'||key==='endTime'){
  if(old[key]!==value)e.endManual=true;
  if(key==='endTime'&&e.endDate===e.date&&value<e.time)setDuration(e,86400000+duration(e));
 }else if(!e.endManual&&key!=='allDay'){
  setDuration(e,duration(old));
 }else if(key==='allDay'&&!value&&!e.endManual&&duration(e)<0){
  setDuration(e,86400000+duration(e));
 }
 return e;
}
function rangeError(e){
 if(!Number.isFinite(duration(e))||e.date<'1900-01-01'||e.endDate>'2222-12-31')return 'Выбери даты с 1900 по 2222 год';
 return duration(e)<0?'Окончание раньше начала. Измени дату или время.':'';
}
// Check the latest possible start, without expanding a long series day by day.
function startOnDay(ev,base,target,daysBack){
 if(occursAtNoon(ev,base,target))return dayKey(target);
 if(!ev.endDate||target<base||ev.endDate===ev.date)return null;
 const span=daysBack??((stamp(ev.endDate)-stamp(ev.date))/86400000-(!ev.allDay&&ev.endTime==='00:00'?1:0));
 if(!ev.repeat||ev.repeat==='none')return Math.round((target-base)/86400000)<=span?ev.date:null;
 const d=new Date(target);
 const gap=ev.repeat==='daily'?1:ev.repeat==='weekly'?7:ev.repeat==='monthly'?62:8*366;
 if(ev.until&&dayKey(d)>=ev.until)d.setTime(new Date(ev.until+'T12:00').getTime());
 const skipped=Math.round((target-d)/86400000);
 const limit=Math.min(span-skipped,gap*(1+Object.keys(ev.exceptions||{}).length));
 for(let i=1;i<=limit;i++){
  d.setDate(d.getDate()-1);
  if(d<base)break;
  if(occursAtNoon(ev,base,d))return dayKey(d);
 }
 return null;
}
function coversDay(ev,base,target,daysBack){return !!startOnDay(ev,base,target,daysBack)}
// Compare the local clock with each possible start, including overnight repeats.
function isCurrent(event,now){
 const range=eventRange(event);
 const today=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
 const base=new Date(event.date+'T12:00');
 if(range.allDay)return coversDay(event,base,today);
 const span=(stamp(range.endDate)-stamp(range.date))/86400000;
 const time=now.getHours()*60+now.getMinutes();
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const first=time<minutes(range.time)?1:0;
 const last=span-(time>=minutes(range.endTime)?1:0);
 if(first>last)return false;
 const latest=new Date(today);
 latest.setDate(latest.getDate()-first);
 // Search for a recurrence in [today-last, today-first] using the day index logic.
 return coversDay(event,base,latest,last-first);
}
return Object.freeze({startOnDay,isCurrent,dayKey,eventOccursOn,occursAtNoon,daysInMonth,eventRange,changeRange,rangeError,coversDay});
})();
