// A series owns sparse exceptions indexed by the original local start day.
// null skips the start. Only edited occurrences have a replacement.
const CalendarSeries=(()=>{
 const repeats=e=>['daily','weekly','monthly','yearly'].includes(e.repeat);
 const fields=['title','description','color','reminder','time','endDate','endTime','allDay','endManual','date'];
 function shift(key,days){
  const d=new Date(key+'T12:00');
  d.setDate(d.getDate()+days);
  return dayKey(d);
 }
 function distance(a,b){return (Date.parse(b)-Date.parse(a))/86400000}
 function at(root,key){
  const range=CalendarDates.eventRange(root);
  return {...root,...range,date:key,endDate:shift(key,distance(range.date,range.endDate))};
 }
 function* entries(events){
  for(const root of events){
   yield root;
   for(const [key,override] of Object.entries(root.exceptions||{})){
    if(override)yield {...override,id:root.id+'@'+key,repeat:'none'};
   }
  }
 }
 function resolve(events,id,selected){
  const [rootId,original]=String(id).split('@');
  const root=events.find(e=>e.id===rootId);
  if(!root)return null;
  if(original){
   const item=root.exceptions?.[original];
   return item?{root,key:original,item:{...item,repeat:root.repeat}}:null;
  }
  const key=repeats(root)?CalendarDates.startOnDay(root,new Date(root.date+'T12:00'),new Date(dayKey(selected)+'T12:00')):root.date;
  if(!key)return null;
  return {root,key,item:at(root,key)};
 }
 function snapshot(data){
  return Object.fromEntries(fields.map(k=>[k,data[k]]));
 }
 function change(context,scope,data,newId){
  const {root,key,item}=context;
  if(!repeats(root))return data?[{...root,...data}]:[];
  const exceptions={...root.exceptions};
  if(scope==='one'){
   if(data&&data.repeat!==root.repeat)throw Error('Для смены повтора выбери серию или будущие события');
   exceptions[key]=data?snapshot(data):null;
   const updated={...root,exceptions};
   checkConflicts(updated);
   return [updated];
  }
  const split=scope==='future'&&key!==root.date;
  const before={},after={};
  for(const [date,value] of Object.entries(exceptions)){
   if(split&&date<key)before[date]=value;
   else after[date]=value;
  }
  const result=split?[{...root,until:key,exceptions:before}]:[];
  if(!data)return result;

  // Preserve the series defaults when editing a different field from a moved instance.
  const base=split?key:root.date;
  const delta=distance(item.date,data.date);
  const date=shift(base,delta);
  const next=at(root,date);
  next.repeat=data.repeat;
  if(split)next.id=newId;
  for(const field of fields){
   if(field!=='date'&&field!=='endDate'&&data[field]!==item[field])next[field]=data[field];
  }
  if(distance(item.date,item.endDate)!==distance(data.date,data.endDate)){
   next.endDate=shift(date,distance(data.date,data.endDate));
  }
  if(CalendarDates.rangeError(next)||(root.until&&next.date>=root.until)||(split&&date<key))
   throw Error('Проверь границы серии и продолжительность');
  if(!repeats(data)){
   // Explicitly ending repetition keeps independently edited future appointments.
   result.push({...snapshot(data),id:next.id,createdAt:root.createdAt,repeat:'none'});
   for(const [k,v] of Object.entries(after)){
    if(v&&k!==key)result.push({...v,id:next.id+'_'+k,repeat:'none'});
   }
   return result;
  }
  next.exceptions={};
  for(const [k,v] of Object.entries(after)){
   const moved=shift(k,delta);
   if(!v){next.exceptions[moved]=null;continue}
   const updated={...v,date:shift(v.date,delta),endDate:shift(v.endDate,delta)};
   // Explicit individual values win, other fields follow the edited series.
   const prior=at(root,k),fresh=at(next,moved);
   for(const field of fields){
    if(field!=='date'&&field!=='endDate'&&(v[field]===prior[field]||k===key&&data[field]!==item[field]))
     updated[field]=fresh[field];
   }
   if(distance(v.date,v.endDate)===distance(prior.date,prior.endDate)||k===key&&data.endDate!==item.endDate)
    updated.endDate=shift(updated.date,distance(fresh.date,fresh.endDate));
   if(CalendarDates.rangeError(updated))throw Error('Проверь время изменённых повторов');
   next.exceptions[moved]=updated;
  }
  checkConflicts(next);
  result.push(next);
  return result;
 }
 function checkConflicts(root){
  const starts=new Set();
  for(const item of Object.values(root.exceptions||{})){
   if(!item)continue;
   const start=item.date+' '+(item.allDay?'day':item.time);
   if(starts.has(start)||(eventOccursOn(root,new Date(item.date+'T12:00'))&&
     (item.allDay?'day':item.time)===(root.allDay?'day':root.time)))
    throw Error('В серии уже есть событие с таким началом');
   starts.add(start);
  }
 }
 return {entries,resolve,repeats,change,snapshot};
})();
