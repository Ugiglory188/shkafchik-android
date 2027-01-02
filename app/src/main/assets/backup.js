async function fillBackupPhotos(photos){
 // Read through one transaction so export cannot mix replacement generations.
 const missing=photos.filter(p=>!p.data);
 if(missing.length){
  const idb=await openPhotoDB();
  const store=idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME);
  await Promise.all(missing.map(async p=>{
   const record=await idbRequest(store,'get',p.mediaKey);
   checkBackup(record?.data);
   p.data=record.data;
  }));
 }
 for(const p of photos){checkBackup(p.data);delete p.mediaKey}
}
async function makeBackup(){
 try{
  if(!storageReady||restoring)throw new Error('Хранилище недоступно');
  const snapshot=capture(db);
  delete snapshot.undoDeletes;
  await fillBackupPhotos(snapshot.photos);
  for(const note of snapshot.notes)for(const item of note.attachments||[]){
   if(!item.assetKey)continue;
   item.data=await asDataURL(await documentBytes(item));
   delete item.assetKey;
  }
  snapshot.language=db.language||localStorage.getItem('shkafchik_language')||'ru';
  const payload={
   app:'Шкафчик',backupFormat:3,createdAt:new Date().toISOString(),
   appVersion:window.AndroidAPI?.getAppVersion?.()||'0.2.89',
   sha256:await backupDigest(snapshot),data:snapshot
  };
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const filename='shkafchik-backup-'+stamp+'.json';
  const json=JSON.stringify(payload);
  if(window.AndroidAPI && typeof window.AndroidAPI.saveBackup==='function'){
   $('backupStatus').textContent='Выбери папку и имя файла для сохранения копии.';
   window.AndroidAPI.saveBackup(filename,json);
  }else{
   const blob=new Blob([json],{type:'application/json;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   const a=document.createElement('a');
   a.href=url;a.download=filename;
   document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),3000);
   $('backupStatus').textContent='Копия подготовлена для скачивания.';
  }
  
 }catch(err){
  console.error(err);
  $('backupStatus').textContent='Не удалось создать резервную копию. Проверь свободное место.';
  toast('Ошибка создания копии');
 }
}
window.nativeBackupSaveResult=function(success,message){
 const status=$('backupStatus');
 if(status)status.textContent=message;
 if(success)toast('Резервная копия сохранена');
 else if(message && message.indexOf('отменено')<0)toast('Не удалось сохранить копию');
};
// Checksum detects accidental edits and truncation, not the origin of the file.
async function backupDigest(data){
 const bytes=new TextEncoder().encode(JSON.stringify(data));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function checkBackup(condition){
 if(!condition)throw new Error('Некорректная резервная копия');
}
async function normalizeBackup(obj){
 const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
 checkBackup(record(obj)&&(!('app' in obj)||obj.app==='Шкафчик'));
 if('backupFormat' in obj)checkBackup([1,2,3].includes(obj.backupFormat)&&record(obj.data));
 const source='data' in obj?obj.data:obj;
 checkBackup(record(source)&&Array.isArray(source.folders)&&Array.isArray(source.notes));
 if('sha256' in obj)checkBackup(obj.backupFormat===3);
 if(obj.backupFormat===3){
  checkBackup(obj.sha256===await backupDigest(source));
  checkBackup(['photos','events','trash'].every(k=>Array.isArray(source[k])));
 }
 const result={events:[],photos:[],trash:[],noteColors:[],folderColors:[],eventColors:[],homeOrder:{},homeSlots:{},...source};
 delete result.undoDeletes;
 for(const field of ['events','photos','trash','folderColors','noteColors','eventColors'])checkBackup(Array.isArray(result[field]));
 checkBackup(record(result.homeOrder)&&record(result.homeSlots)&&Object.values(result.homeOrder).every(Array.isArray));
 checkBackup(result.trash.every(t=>record(t)&&typeof t.id==='string'&&['note','folder','photo'].includes(t.type)));
 for(const k of ['folderColors','noteColors','eventColors'])checkBackup(result[k].every(c=>typeof c==='string'));
 if(result.notificationSent!=null)checkBackup(Array.isArray(result.notificationSent));
 checkBackup(!('language' in result)||['ru','en'].includes(result.language));
 result.language??=db.language||localStorage.getItem('shkafchik_language')||'ru';
 function index(items){
  const map=new Map();
  for(const item of items){
   checkBackup(record(item)&&typeof item.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(item.id)&&!map.has(item.id));
   map.set(item.id,item);
  }
  return map;
 }
 const folders=index(result.folders),notes=index(result.notes),photos=index(result.photos);
 index(result.events);
 for(const folder of result.folders){
  checkBackup(typeof folder.name==='string');
  const seen=new Set();
  for(let f=folder;f.parentId!=null;f=folders.get(f.parentId)){
   checkBackup(!seen.has(f)&&folders.has(f.parentId));
   seen.add(f);
  }
 }
 const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&dayKey(new Date(value+'T12:00'))===value;
 const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
 for(const event of result.events){
  checkBackup(typeof event.date==='string'&&Number.isFinite(Date.parse(event.date+'T12:00:00')));
  if('until' in event)checkBackup(validDay(event.until)&&event.until>event.date);
  if('exceptions' in event){
   checkBackup(record(event.exceptions)&&CalendarSeries.repeats(event));
   for(const [key,item] of Object.entries(event.exceptions)){
    checkBackup(validDay(key));
    if(item===null)continue;
    checkBackup(record(item)&&validDay(item.date)&&validDay(item.endDate)&&validTime(item.time)&&validTime(item.endTime)
     &&typeof item.title==='string'&&typeof item.description==='string'&&typeof item.allDay==='boolean'
     &&Number.isFinite(item.reminder)&&item.reminder>=0&&!CalendarDates.rangeError(item)
     &&!('exceptions' in item)&&!('until' in item));
   }
  }
 }
 for(const note of result.notes){
  checkBackup(!('inlineMediaParts' in note));
  if('calendarDates' in note){
   checkBackup(Array.isArray(note.calendarDates)&&note.calendarDates.every(key=>
    typeof key==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(key)&&dayKey(new Date(key+'T12:00'))===key));
   note.calendarDates=[...new Set(note.calendarDates)];
  }
  checkBackup(note.folderId==null||folders.has(note.folderId));
  checkBackup(['title','body','bodyHtml'].every(k=>note[k]==null||typeof note[k]==='string'));
  if(note.attachments!=null)checkBackup(Array.isArray(note.attachments)&&note.attachments.every(a=>record(a)&&!('fileMediaKey' in a)&&!('assetKey' in a)&&typeof a.data==='string'&&a.data.startsWith('data:')));
  if(note.hiddenPhotoNote||note.photoId!=null)checkBackup(photos.has(note.photoId)&&(!photos.get(note.photoId).noteId||photos.get(note.photoId).noteId===note.id));
 }
 const linked=new Set();
 const owners=new Set();
 for(const n of result.notes)if(n.photoId!=null){checkBackup(!owners.has(n.photoId));owners.add(n.photoId)}
 for(const photo of result.photos){
  checkBackup(photo.parentId==null||folders.has(photo.parentId));
  if(photo.noteId!=null){
   const note=notes.get(photo.noteId);
   checkBackup(note&&!linked.has(note)&&(note.hiddenPhotoNote||note.photoId===photo.id)&&(!note.photoId||note.photoId===photo.id));
   linked.add(note);
  }
  delete photo.mediaKey;
  checkBackup(typeof photo.data==='string'&&/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(photo.data));
  const image=new Image();
  image.src=photo.data;
  await image.decode();
  image.removeAttribute('src');
 }
 const deletedPhotos=new Set();
 for(const t of result.trash.filter(t=>t.type==='photo')){
  const p=photos.get(t.id),n=notes.get(p?.noteId);
  checkBackup(!deletedPhotos.has(t.id)&&Number.isFinite(t.deletedAt)&&t.deletedAt>0&&
   p?.deletedAt===t.deletedAt&&n?.deletedAt===t.deletedAt&&n.photoId===p.id&&n.hiddenPhotoNote);
  deletedPhotos.add(t.id);
 }
 for(const p of result.photos)checkBackup(!p.deletedAt||deletedPhotos.has(p.id));
 ensurePhotoNotes(result);
 return result;
}
$('exportBackupBtn').onclick=makeBackup;
$('importBackupBtn').onclick=()=>{
 $('backupFileInput').value='';
 $('backupFileInput').click();
};
$('backupFileInput').onchange=async e=>{
 const file=e.target.files?.[0];
 if(!file||restoring)return;
 const status=$('backupStatus');
 let committed=false;
 restoring=true;
 document.body.inert=true;
 try{
  status.textContent='Проверка резервной копии…';
  await photoWriteQueue;
  const restored=await normalizeBackup(JSON.parse(await file.text()));
  const counts=[restored.folders.length+' папок',restored.notes.length+' заметок',restored.photos.length+' фотографий',restored.events.length+' событий'].join(', ');
  if(!confirm('Восстановить копию? '+counts+'. Текущие данные будут заменены. Используй только собственный файл.')){
   status.textContent='Восстановление отменено.';
   return;
  }
  status.textContent='Сохранение и проверка фотографий…';
  for(const note of restored.notes)for(const item of note.attachments||[]){
   if(!item.assetId)continue;
   const bytes=await documentBytes(item);
   if(item.size!=null)checkBackup(bytes.size===item.size);
   item.assetKey=await putDocumentAsset(bytes);
   delete item.data;
  }
  await commitSnapshot(restored);
  committed=true;
  db=restored;
  clearTimeout(autoSaveTimer);
  alert('Резервная копия восстановлена. Проверь записи и фотографии.');
  location.reload();
 }catch(error){
  status.textContent=committed?'Данные записаны. Перезапусти приложение.':
   'Восстановление не выполнено. Проверь файл и свободное место. Прежняя база сохранена.';
  toast(status.textContent);
 }finally{
  if(!committed){restoring=false;document.body.inert=false}
 }
};
