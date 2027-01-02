// The undo journal is committed in the same snapshot as the deletion.
// Photos and notes stay in the trash; no media is copied into the journal.
let undoTimer;
function activeDeletes(state){
 const now=Date.now();
 return (state.undoDeletes||[]).filter(op=>op.expires>now);
}
function withDelete(state,op){
 return [...activeDeletes(state),{...op,token:uid(),expires:Date.now()+8000}];
}
function showUndo(){
 clearTimeout(undoTimer);
 const live=activeDeletes(db);
 if(live.length)db.undoDeletes=live;else delete db.undoDeletes;
 const bar=$('undoBar');
 bar.hidden=!live.length;
 if(!live.length)return;
 const op=live[live.length-1];
 $('undoLabel').textContent=op.label+(live.length>1?' · '+live.length:'');
 $('undoDelete').onclick=()=>undoRemoval(op);
 undoTimer=setTimeout(showUndo,Math.max(1,Math.min(...live.map(x=>x.expires))-Date.now()));
}
async function undoRemoval(op){
 if(document.body.inert||!activeDeletes(db).some(x=>x.token===op.token))return;
 clearTimeout(undoTimer);
 let ok;
 if(op.type==='event'){
  const events=db.events.slice(),i=events.findIndex(e=>e.id===op.before.id);
  if(i<0&&!op.after)events.splice(op.index,0,op.before);
  else if(i>=0&&JSON.stringify(events[i])===JSON.stringify(op.after))events[i]=op.before;
  else if(i>=0&&op.key&&events[i].exceptions?.[op.key]===null){
   const exceptions={...events[i].exceptions};
   if(op.before.exceptions?.[op.key])exceptions[op.key]=op.before.exceptions[op.key];
   else delete exceptions[op.key];
   events[i]={...events[i],exceptions};
  }else{
   toast('Серия уже изменена. Отмена затронет новые правки.');
   showUndo();return;
  }
  ok=await storeEvents(events,db.eventColors,db.undoDeletes.filter(x=>x.token!==op.token));
 }else ok=await restoreTrash(op.type,op.id,op);
 if(ok){
  if($('calendarScreen').classList.contains('visible'))renderCalendar();
  toast('Восстановлено');
 }else{
  // A failed write leaves both the deleted object and its recovery record intact.
  op.expires=Date.now()+8000;
 }
 showUndo();
}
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
 showUndo();
 if(message&&!activeDeletes(db).length)toast(message);
 return true;
}
function markTrash(state,type,item,deletedAt,batch){
 if(!item||item.deletedAt)return false;
 const entry={type,id:item.id,deletedAt,batch};
 if(!batch&&(type==='note'||type==='photo')){
  state.undoDeletes=withDelete(state,{type,id:item.id,deletedAt,dates:item.calendarDates,
   label:type==='note'?'Заметка удалена':'Фото удалено'});
 }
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
async function restoreTrash(type,id,undo=null){
 const ok=await changeTrash(s=>{
  const target=s.trash.find(t=>t.type===type&&t.id===id);
  if(!target||Date.now()-target.deletedAt>=trashLifetime)return false;
  if(undo&&target.deletedAt!==undo.deletedAt)return false;
  const recovery=undo||activeDeletes(s).find(x=>x.type===type&&x.id===id&&x.deletedAt===target.deletedAt);
  if(s.undoDeletes)s.undoDeletes=s.undoDeletes.filter(x=>x.type!==type||x.id!==id);
  if(!s.undoDeletes?.length)delete s.undoDeletes;
  const folders=type==='folder'&&target.batch?new Set(descendants(id)):new Set();
  const restored=[];
  s.trash=s.trash.filter(t=>{
   const item=trashObject(s,t.type,t.id);
   if(!item||item.deletedAt!==t.deletedAt)return true;
   const owner=t.type==='folder'?item.id:t.type==='photo'?item.parentId:item.folderId;
   if(t!==target&&!(folders.has(owner)&&target.batch===t.batch&&target.deletedAt===t.deletedAt))return true;
   delete item.deletedAt;
   if(t===target&&type==='note'&&recovery?.dates)item.calendarDates=recovery.dates;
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
 if(activeDeletes(db).some(op=>op.type!=='event')){toast('Дождись завершения отмены удаления');return}
 if(!confirm('Удалить содержимое корзины окончательно?'))return;
 if(await changeTrash(s=>purgeTrash(s,Infinity),'Корзина очищена')){renderTrash();render()}
};
async function cleanupTrash(){
 const cutoff=Date.now()-trashLifetime;
 if(db.trash.some(t=>t.deletedAt<=cutoff))await changeTrash(s=>purgeTrash(s,cutoff));
}
