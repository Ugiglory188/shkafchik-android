const trashLifetime=30*86400000;
function trashObject(state,type,id){
 const list=type==='photo'?state.photos:type==='note'?state.notes:state.folders;
 return list.find(item=>item.id===id);
}
// Work on a separate snapshot so a failed write cannot leave a pending permanent deletion.
async function changeTrash(change,message){
 if(restoring||!storageReady)return false;
 restoring=true;
 document.body.inert=true;
 try{
  await photoWriteQueue;
  const next=capture(db);
  if(change(next)===false)return false;
  await commitSnapshot(next);
  db=next;
 }catch(error){
  toast('Корзина не изменена. Проверь свободное место.');
  return false;
 }finally{
  restoring=false;
  document.body.inert=false;
 }
 if(message)toast(message);
 return true;
}
function markTrash(state,type,item,deletedAt,batch){
 if(!item||item.deletedAt)return false;
 const entry={type,id:item.id,deletedAt,batch};
 if(type==='note')delete item.calendarDates;
 if(type==='photo'){
  const note=trashObject(state,'note',item.noteId);
  if(!note||note.photoId!==item.id||!note.hiddenPhotoNote)throw new Error('Нет связанной заметки');
  note.deletedAt=deletedAt;
  entry.slot=state.homeSlots[item.parentId||'root']?.['photo:'+item.id];
 }
 item.deletedAt=deletedAt;
 state.trash.push(entry);
 return true;
}
async function trashPhoto(id){
 const saved=await changeTrash(s=>markTrash(s,'photo',trashObject(s,'photo',id),Date.now()),'Фото и заметка в корзине на 30 дней');
 if(saved)render();
 return saved;
}
$('confirmDeleteNote').onclick=async()=>{
 const n=trashObject(db,'note',viewingNote);
 if(!n)return;
 const ok=n.hiddenPhotoNote?await trashPhoto(n.photoId):
  await changeTrash(s=>markTrash(s,'note',trashObject(s,'note',n.id),Date.now()),'Перемещено в корзину');
 if(ok){closeModal('deleteNoteConfirmModal');render()}
};
function descendants(id){let ids=[id];db.folders.filter(f=>f.parentId===id).forEach(f=>ids.push(...descendants(f.id)));return ids}
$('moveContents').onclick=async()=>{
 const id=editingFolder;
 const ok=await changeTrash(s=>{
  const f=trashObject(s,'folder',id);
  if(!f||f.deletedAt)return false;
  for(const child of [...s.folders,...s.photos])if(child.parentId===id)child.parentId=f.parentId;
  for(const n of s.notes)if(n.folderId===id)n.folderId=f.parentId;
  return markTrash(s,'folder',f,Date.now());
 },'Содержимое перенесено');
 if(ok){
  if(currentFolder===id)currentFolder=trashObject(db,'folder',id).parentId??null;
  closeModal('confirmModal');render();
 }
};
$('deleteContents').onclick=async()=>{
 const ids=new Set(descendants(editingFolder)),now=Date.now(),batch=uid();
 const ok=await changeTrash(s=>{
  for(const f of s.folders)if(ids.has(f.id))markTrash(s,'folder',f,now,batch);
  for(const p of s.photos)if(ids.has(p.parentId))markTrash(s,'photo',p,now,batch);
  for(const n of s.notes)if(!n.hiddenPhotoNote&&ids.has(n.folderId))markTrash(s,'note',n,now,batch);
 },'Перемещено в корзину');
 if(ok){closeModal('confirmModal');if(ids.has(currentFolder))currentFolder=null;render()}
};
async function restoreTrash(type,id){
 const ok=await changeTrash(s=>{
  const target=s.trash.find(t=>t.type===type&&t.id===id);
  if(!target||Date.now()-target.deletedAt>=trashLifetime)return false;
  const folders=type==='folder'&&target.batch?new Set(descendants(id)):new Set();
  const restored=[];
  s.trash=s.trash.filter(t=>{
   const item=trashObject(s,t.type,t.id);
   if(!item||item.deletedAt!==t.deletedAt)return true;
   const owner=t.type==='folder'?item.id:t.type==='photo'?item.parentId:item.folderId;
   if(t!==target&&!(folders.has(owner)&&target.batch===t.batch&&target.deletedAt===t.deletedAt))return true;
   delete item.deletedAt;
   restored.push([t,item]);
   return false;
  });
  for(const [t,item] of restored){
   const field=t.type==='note'?'folderId':'parentId';
   const parent=trashObject(s,'folder',item[field]);
   if(!parent||parent.deletedAt)item[field]=null;
   if(t.type==='photo'){
    const note=trashObject(s,'note',item.noteId);
    delete note.deletedAt;
    note.folderId=item.parentId;
    const key=item.parentId||'root';
    if(t.slot)(s.homeSlots[key]??={})['photo:'+item.id]=t.slot;
   }
  }
  return restored.length>0;
 },'Восстановлено');
 if(ok){renderTrash();render()}
 return ok;
}
function renderTrash(){
 const items=db.trash.filter(t=>Date.now()-t.deletedAt<trashLifetime);
 $('trashItems').innerHTML=items.map(t=>{
  const obj=trashObject(db,t.type,t.id);
  if(!obj)return '';
  const icon=t.type==='photo'?'🖼️':t.type==='note'?'▤':'📁';
  const title=t.type==='photo'?(obj.name||'Фотография')+' · с заметкой':obj.title||obj.name;
  return `<div class="note"><span>${icon}</span><span style="flex:1">${esc(title)}</span><button class="small-action" data-restore="${esc(t.type+':'+t.id)}">Восстановить</button></div>`;
 }).join('')||'<div class="empty">Корзина пуста</div>';
 $('trashItems').querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>restoreTrash(...b.dataset.restore.split(':')));
}
function purgeTrash(s,cutoff){
 const photos=new Set(),notes=new Set(),folders=new Set();
 s.trash=s.trash.filter(t=>{
  if(t.deletedAt>cutoff)return true;
  const item=trashObject(s,t.type,t.id);
  if(!item||!item.deletedAt||item.deletedAt!==t.deletedAt)return false;
  if(t.type==='photo'){
   photos.add(item.id);notes.add(item.noteId);
  }else if(t.type==='folder')folders.add(item.id);
  else if(!item.hiddenPhotoNote)notes.add(item.id);
  return false;
 });
 s.photos=s.photos.filter(p=>!photos.has(p.id));
 s.notes=s.notes.filter(n=>!notes.has(n.id));
 s.folders=s.folders.filter(f=>!folders.has(f.id));
 for(const item of [...s.photos,...s.folders])if(folders.has(item.parentId))item.parentId=null;
 for(const n of s.notes)if(folders.has(n.folderId))n.folderId=null;
 const removed=new Set([...Array.from(photos,id=>'photo:'+id),...Array.from(folders,id=>'folder:'+id)]);
 for(const id of folders){delete s.homeOrder[id];delete s.homeSlots[id]}
 for(const [key,order] of Object.entries(s.homeOrder))s.homeOrder[key]=order.filter(k=>!removed.has(k));
 for(const slots of Object.values(s.homeSlots))for(const key of removed)delete slots[key];
}
$('emptyTrash').onclick=async()=>{
 if(!confirm('Удалить содержимое корзины окончательно?'))return;
 if(await changeTrash(s=>purgeTrash(s,Infinity),'Корзина очищена')){renderTrash();render()}
};
async function cleanupTrash(){
 const cutoff=Date.now()-trashLifetime;
 if(db.trash.some(t=>t.deletedAt<=cutoff))await changeTrash(s=>purgeTrash(s,cutoff));
}
