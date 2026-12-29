// Local calendar dates. Months in daysInMonth are numbered 1 through 12.
const CalendarDates = (() => {
function dayKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}

function eventOccursOn(ev,date){
 return occursAtNoon(ev,new Date(ev.date+'T12:00:00'),new Date(date.getFullYear(),date.getMonth(),date.getDate(),12));
}
function occursAtNoon(ev,base,target){
 if(target<base)return false;
 const diff=Math.round((target-base)/86400000);
 if(ev.repeat==='daily')return true;
 if(ev.repeat==='weekly')return diff%7===0;
 if(ev.repeat==='monthly')return target.getDate()===base.getDate();
 if(ev.repeat==='yearly')return target.getDate()===base.getDate()&&target.getMonth()===base.getMonth();
 return diff===0;
}

function daysInMonth(y,m){return new Date(y,m,0).getDate()}

return Object.freeze({ dayKey, eventOccursOn, occursAtNoon, daysInMonth });
})();
