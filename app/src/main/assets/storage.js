let db=JSON.parse(localStorage.getItem('shkafchik_db')||'null')||{folders:[],notes:[],trash:[]};db.trash??=[];db.events=Array.isArray(db.events)?db.events:[];db.photos=Array.isArray(db.photos)?db.photos:[];db.homeOrder=db.homeOrder&&typeof db.homeOrder==='object'?db.homeOrder:{};db.homeSlots=db.homeSlots&&typeof db.homeSlots==='object'?db.homeSlots:{};db.noteColors=Array.isArray(db.noteColors)?db.noteColors:[];db.folderColors=Array.isArray(db.folderColors)?db.folderColors:[];db.eventColors=Array.isArray(db.eventColors)?db.eventColors:[];
// Фотографии хранятся отдельно в IndexedDB. В localStorage остаются только
// записи и ссылки на изображения, чтобы не упираться в лимит WebView.
const PHOTO_DB_NAME='shkafchik_media',PHOTO_STORE_NAME='photos';
let photoDbPromise=null,photoWriteQueue=Promise.resolve(true);
function openPhotoDB(){
 if(photoDbPromise)return photoDbPromise;
 photoDbPromise=new Promise((resolve,reject)=>{
  if(!window.indexedDB)return reject(new Error('Хранилище фотографий недоступно'));
  const request=indexedDB.open(PHOTO_DB_NAME,1);
  request.onupgradeneeded=()=>{const idb=request.result;if(!idb.objectStoreNames.contains(PHOTO_STORE_NAME))idb.createObjectStore(PHOTO_STORE_NAME,{keyPath:'id'});};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error('Не удалось открыть хранилище фотографий'));
 });
 return photoDbPromise;
}
function idbRequest(store,method,value){
 return new Promise((resolve,reject)=>{const req=method==='get'?store.get(value):method==='put'?store.put(value):store.delete(value);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('Ошибка хранилища фотографий'));});
}
// Keep each queued snapshot independent of subsequent edits. Images are immutable strings.
let committedPhotos=new Map(), restoring=false, storageReady=false;
function capture(source){
 const {photos,notes,...metadata}=source;
 const copies=notes.map(n=>{
  const copy={...n};
  if(n.attachments)copy.attachments=n.attachments.map(file=>({...file}));
  return copy;
 });
 return {...JSON.parse(JSON.stringify(metadata)),notes:copies,photos:photos.map(p=>({...p}))};
}
// Only persisted notes use references. The editor and portable JSON keep full data URLs.
let committedNoteMedia=new Map();
const inlineImage=/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/]+=*/gi;
function packNotes(notes,staged,next){
 function reference(data){
  if(typeof data!=='string'||!data.startsWith('data:'))throw new Error('Некорректное вложение');
  let key=next.get(data)||committedNoteMedia.get(data);
  if(!key){
   key='note:'+crypto.getRandomValues(new Uint32Array(4)).join('-');
   staged.push({id:key,data});
  }
  next.set(data,key);
  return key;
 }
 return notes.map(original=>{
  const note={...original};
  if(note.bodyHtml){
   // Preserve markup verbatim, including image position, size and surrounding text.
   const parts=[];
   let offset=0;
   for(const match of note.bodyHtml.matchAll(inlineImage)){
    parts.push(note.bodyHtml.slice(offset,match.index),reference(match[0]));
    offset=match.index+match[0].length;
   }
   if(parts.length){
    parts.push(note.bodyHtml.slice(offset));
    note.inlineMediaParts=parts;
    delete note.bodyHtml;
   }
  }
  if(note.attachments?.length){
   note.attachments=note.attachments.map(({data,...file})=>file.assetKey?file:{...file,fileMediaKey:reference(data)});
  }
  return note;
 });
}
async function unpackNotes(notes){
 const cache=new Map();
 async function read(key){
  if(typeof key!=='string'||!key.startsWith('note:'))throw new Error('Некорректная ссылка');
  if(cache.has(key))return cache.get(key);
  const idb=await openPhotoDB();
  const store=idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME);
  const record=await idbRequest(store,'get',key);
  if(!record?.data?.startsWith('data:'))throw new Error('Вложение не найдено');
  cache.set(key,record.data);
  committedNoteMedia.set(record.data,key);
  return record.data;
 }
 for(const note of notes){
  if('inlineMediaParts' in note){
   const parts=note.inlineMediaParts.slice();
   if(!Array.isArray(parts)||parts.length<3||parts.length%2!==1||!parts.every(p=>typeof p==='string'))
    throw new Error('Повреждена разметка заметки');
   for(let i=1;i<parts.length;i+=2)parts[i]=await read(parts[i]);
   note.bodyHtml=parts.join('');
   delete note.inlineMediaParts;
  }
  for(const file of note.attachments||[]){
   if('fileMediaKey' in file){
    file.data=await read(file.fileMediaKey);
    delete file.fileMediaKey;
   }
  }
 }
}
function writeMedia(idb,records,remove=[]){
 return new Promise((resolve,reject)=>{
  const tx=idb.transaction(PHOTO_STORE_NAME,'readwrite');
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error('Запись фотографий прервана'));
  const store=tx.objectStore(PHOTO_STORE_NAME);
  try{
   for(const item of records)store.add(item);
   for(const key of remove)store.delete(key);
  }catch(error){tx.abort();reject(error)}
 });
}
// Android WebView may buffer localStorage writes for several seconds. Keep
// one durable commit alongside the media it references. Keep the old key for
// upgrades. Never release previous media before the transaction completes.
const durableAndroid=typeof window.AndroidAPI?.getAppVersion==='function';
async function durablePut(id,value){
 const idb=await openPhotoDB();
 await new Promise((resolve,reject)=>{
  const tx=idb.transaction(PHOTO_STORE_NAME,'readwrite',{durability:'strict'});
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||new Error('Запись прервана'));
  tx.objectStore(PHOTO_STORE_NAME).put({id,value});
 });
}
async function recoverAndroid(){
 const idb=await openPhotoDB();
 const read=id=>idbRequest(idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME),'get',id);
 const saved=await read('editor:commit');
 if(saved && saved.value!==localStorage.getItem('shkafchik_db')){
  const recovered=JSON.parse(saved.value);
  localStorage.setItem('shkafchik_db',saved.value);
  db=recovered;
 }
 const last=(await read('editor:position'))?.value;
 if(last&&db.notes.some(n=>n.id===last.id&&n.updatedAt===last.position.rev)){
  try{localStorage.setItem('paper.position.'+last.id,JSON.stringify(last.position))}catch{}
 }
}
async function commitSnapshot(snapshot){
 const next=new Map(), staged=[];
 const photos=snapshot.photos.map(({data,mediaKey,...photo})=>{
  const prev=committedPhotos.get(photo.id);
  if(next.has(photo.id))throw new Error('Повторяющаяся фотография');
  if(!data){
   if(!prev||prev.key!==mediaKey)throw new Error('Проверь фотографии');
   next.set(photo.id,prev);
   return {...photo,mediaKey};
  }
  let key=prev?.key;
  if(!prev||prev.data!==data){
   // Never overwrite the image referenced by the current localStorage snapshot.
   key='media:'+crypto.getRandomValues(new Uint32Array(4)).join('-');
   staged.push({id:key,data});
  }
  next.set(photo.id,{key,data});
  return {...photo,mediaKey:key};
 });
 const nextFiles=new Map(),previousFiles=committedNoteMedia;
 const notes=packNotes(snapshot.notes,staged,nextFiles);
 const serialized=JSON.stringify({...snapshot,photos,notes});
 const previous=committedPhotos;
 let idb;
 if(staged.length){
  idb=await openPhotoDB();
  await writeMedia(idb,staged);
 }
 try{
  for(const record of staged){
   const store=idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME);
   const saved=await idbRequest(store,'get',record.id);
   if(saved?.data!==record.data)throw new Error('Ошибка проверки фотографии');
  }
  const old=localStorage.getItem('shkafchik_db');
  localStorage.setItem('shkafchik_db',serialized);
  if(durableAndroid){
   try{await durablePut('editor:commit',serialized)}
   catch(error){
    if(old===null)localStorage.removeItem('shkafchik_db');
    else localStorage.setItem('shkafchik_db',old);
    throw error;
   }
  }
 }catch(error){
  if(idb)await writeMedia(idb,[],staged.map(p=>p.id)).catch(()=>{});
  throw error;
 }
 committedPhotos=next;
 committedNoteMedia=nextFiles;
 // Cleanup is best effort. A cleanup failure must never roll back a committed snapshot.
 const obsolete=[];
 for(const [id,p] of previous)if(next.get(id)?.key!==p.key)obsolete.push(p.key);
 for(const [data,key] of previousFiles)if(!nextFiles.has(data))obsolete.push(key);
 if(obsolete.length){
  try{await writeMedia(await openPhotoDB(),[],obsolete)}catch(e){console.warn('Очистка отложена')}
 }
 syncNativeReminders(snapshot);
}
function save(){return saveDatabase(db)}
function saveDatabase(source){
 if(restoring||!storageReady){
  toast('Сохранение временно недоступно');
  return Promise.resolve(false);
 }
 const snapshot=capture(source);
 photoWriteQueue=photoWriteQueue.then(()=>commitSnapshot(snapshot)).then(()=>true).catch(err=>{
  toast(err.name==='QuotaExceededError'?'Недостаточно места для сохранения':'Изменения не сохранены. Проверь свободное место.');
  return false;
 });
 const pending=photoWriteQueue;
 return pending.then(ok=>{
  if(ok&&photoWriteQueue===pending)releaseStoredPhotos();
  return ok;
 });
}
function releaseStoredPhotos(){
 if(db.photos.length<=eagerPhotoLimit)return;
 for(const photo of db.photos){
  const stored=committedPhotos.get(photo.id);
  if(stored&&photo.data&&stored.data===photo.data){
   photo.mediaKey=stored.key;
   delete photo.data;
   delete stored.data;
  }
 }
}
async function initializePhotoStorage(){
 if(durableAndroid)await recoverAndroid();
 const legacy=db.photos.some(p=>p.data)||db.notes.some(n=>
  n.attachments?.some(a=>a.data)||/data:image\//i.test(n.bodyHtml||''));
 await unpackNotes(db.notes);
 await verifyDocumentAssets(db.notes);
 const deferred=db.photos.length>eagerPhotoLimit;
 let keys;
 if(deferred){
  const idb=await openPhotoDB();
  keys=await new Promise((resolve,reject)=>{
   const request=idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME).getAllKeys();
   request.onsuccess=()=>resolve(new Set(request.result));
   request.onerror=()=>reject(request.error);
  });
 }
 for(const ph of db.photos){
  if(ph.data)continue;
  const key=ph.mediaKey??ph.id;
  if(deferred){
   if(!keys.has(key))throw new Error('Фотография не найдена');
   ph.mediaKey=key;
   committedPhotos.set(ph.id,{key});
   continue;
  }
  const idb=await openPhotoDB();
  const saved=await idbRequest(idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME),'get',key);
  if(!saved?.data)throw new Error('Фотография не найдена');
  ph.data=saved.data;
  committedPhotos.set(ph.id,{key,data:ph.data});
 }
 if(legacy){
  try{await commitSnapshot(capture(db))}
  catch(error){
   // All original inline values remain available. Retry on the next save.
   toast('Перенос вложений отложен. Проверь свободное место.');
  }
 }
 releaseStoredPhotos();
 storageReady=true;
}

// Original document bytes are immutable. Only metadata and a key travel through
// editor history and ordinary saves. Reclaim unreferenced records on next launch
// so undo, trash and interrupted writes cannot lose the previous contents.
async function verifyDocumentAssets(notes){
 const idb=await openPhotoDB();
 const range=IDBKeyRange.bound('asset:','asset;',false,true);
 const request=idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME).getAllKeys(range);
 const keys=new Set(await new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 }));
 const used=new Set();
 for(const note of notes)for(const item of note.attachments||[]){
  if(!item.assetKey)continue;
  if(!keys.has(item.assetKey))throw Error('Файл отсутствует');
  used.add(item.assetKey);
 }
 const unused=[...keys].filter(k=>String(k).startsWith('asset:')&&!used.has(k));
 if(unused.length)await writeMedia(idb,[],unused).catch(()=>console.warn('Очистка отложена'));
}
async function putDocumentAsset(source){
 const id='asset:'+crypto.getRandomValues(new Uint32Array(4)).join('-');
 // A picked File may reference the source provider. Materialize private chunks.
 const parts=[];
 for(let i=0;i<source.size;i+=1048576)parts.push(new Blob([await source.slice(i,i+1048576).arrayBuffer()]));
 const bytes=new Blob(parts,{type:source.type||'application/octet-stream'});
 await writeMedia(await openPhotoDB(),[{id,bytes}]);
 const saved=await documentBytes({assetKey:id});
 if(saved.size!==source.size)throw Error('Неполная запись');
 return id;
}
async function documentBytes(item){
 if(item.assetKey){
  const idb=await openPhotoDB();
  const record=await idbRequest(idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME),'get',item.assetKey);
  if(!record?.bytes)throw Error('Вложение не найдено');
  return record.bytes;
 }
 if(!item.data?.startsWith('data:'))throw Error('Нет данных');
 return (await fetch(item.data)).blob();
}
function asDataURL(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=reader.onabort=()=>reject(Error('Не удалось прочитать файл'));
  reader.readAsDataURL(blob);
 });
}
