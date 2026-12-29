// Keep small collections immediately available. For large ones, resolve the
// persisted keys on demand without embedding every image in the grid markup.
const eagerPhotoLimit=12;
const photoRequests=new WeakMap();
let gridObserver=null;
async function readPhoto(photo){
 if(photo.data)return photo.data;
 const idb=await openPhotoDB();
 const key=committedPhotos.get(photo.id)?.key;
 if(!key||key!==photo.mediaKey)throw new Error('Не найдена ссылка на фото');
 const record=await idbRequest(idb.transaction(PHOTO_STORE_NAME).objectStore(PHOTO_STORE_NAME),'get',key);
 if(!record?.data)throw new Error('Фотография не найдена');
 return record.data;
}
async function displayPhoto(img,photo){
 const token={};
 photoRequests.set(img,token);
 img.removeAttribute('src');
 try{
  const data=photo.data||await readPhoto(photo);
  if(photoRequests.get(img)===token)img.src=data;
 }catch(error){
  if(img.isConnected&&photoRequests.get(img)===token)toast('Не удалось загрузить фотографию');
 }
}
function observePhotos(byId){
 gridObserver?.disconnect();
 gridObserver=null;
 if(!byId.size)return;
 if('IntersectionObserver' in window){
  gridObserver=new IntersectionObserver((entries,observer)=>{
   if(observer!==gridObserver)return;
   for(const {target,isIntersecting} of entries){
    if(isIntersecting)displayPhoto(target,byId.get(target.parentElement.dataset.photo));
    else{
     photoRequests.delete(target);
     target.removeAttribute('src');
    }
   }
  },{rootMargin:'360px 0px'});
 }
 for(const img of $('folderGrid').querySelectorAll('[data-photo] img')){
  if(gridObserver)gridObserver.observe(img);
  else displayPhoto(img,byId.get(img.parentElement.dataset.photo));
 }
}

// Every home photo is represented by one hidden note record. The image data stays
// in db.photos only; the note stores a stable link to avoid duplicating large base64 data.
function ensurePhotoNotes(target=db){
 if(!target.photos.length)return;
 const byId=new Map(),byPhoto=new Map();
 for(const n of target.notes){
  byId.set(n.id,n);
  if(n.photoId)byPhoto.set(n.photoId,n);
 }
 target.photos.forEach(ph=>{
  let note=byId.get(ph.noteId)||byPhoto.get(ph.id);
  if(!note){
   note={id:uid(),photoId:ph.id,hiddenPhotoNote:true,folderId:ph.parentId??null,title:ph.name||'Фотография',body:'',bodyHtml:'',attachments:[],createdAt:ph.createdAt||Date.now(),updatedAt:ph.createdAt||Date.now()};
   target.notes.push(note);
  }
  note.photoId=ph.id;note.hiddenPhotoNote=true;note.folderId=ph.parentId??null;
  if(!note.title||note.title==='Фотография')note.title=ph.name||'Фотография';
  ph.noteId=note.id;
  // Older folder deletions could mark only the hidden note. Keep the photo intact.
  if(!ph.deletedAt&&note.deletedAt){
   delete note.deletedAt;
   target.trash=target.trash.filter(t=>t.type!=='note'||t.id!==note.id);
  }
 });
}

function openPhotoActions(id){const ph=db.photos.find(x=>x.id===id);if(!ph)return;activePhotoId=id;$('photoActionsTitle').textContent=ph.name||'Фотография';displayPhoto($('photoActionsPreview'),ph);document.querySelectorAll('[data-photo-size]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.photoSize)===Number(ph.size||1)));openModal('photoActionsModal')}
function readAndCompressImage(file){return new Promise((resolve,reject)=>{if(!file||!file.type.startsWith('image/'))return reject(new Error('Выбери изображение'));const reader=new FileReader();reader.onerror=()=>reject(new Error('Не удалось прочитать фото'));reader.onload=()=>{const img=new Image();img.onerror=()=>reject(new Error('Не удалось открыть фото'));img.onload=()=>{const max=900,scale=Math.min(1,max/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');if(!ctx)return reject(new Error('Не удалось подготовить фотографию'));ctx.drawImage(img,0,0,canvas.width,canvas.height);try{resolve(canvas.toDataURL('image/jpeg',.62))}catch(err){reject(new Error('Не удалось сжать фотографию'))}};img.src=reader.result};reader.readAsDataURL(file)})}
$('addPhotoTop').onclick=()=>{photoReplaceTarget=null;$('homePhotoInput').value='';$('homePhotoInput').click()};
$('homePhotoInput').onchange=async e=>{
 const input=e.target,files=[...(input.files||[])];input.value='';
 if(!files.length)return;
 if(photoReplaceTarget){
  const file=files[0],target=photoReplaceTarget;photoReplaceTarget=null;
  const ph=db.photos.find(x=>x.id===target);if(!ph)return;
  const oldData=ph.data,oldName=ph.name;
  const original=db.notes.find(n=>n.id===ph.noteId),prior=original&&{...original};
  try{
   const data=await readAndCompressImage(file);
   ph.data=data;ph.name=file.name.replace(/\\.[^.]+$/,'');
   const linked=db.notes.find(n=>n.id===ph.noteId);
   if(linked){if(!linked.title||linked.title===oldName)linked.title=ph.name;linked.updatedAt=Date.now()}
   if(!await save())throw new Error('Фотография не сохранена');
   render();openObjectActions('photo',ph.id);toast('Фотография заменена');
  }catch(err){
   ph.data=oldData;ph.name=oldName;if(original)Object.assign(original,prior);
   toast(err&&err.name==='QuotaExceededError'?'Недостаточно места для фотографии. Удали несколько старых фото или добавь изображение меньшего размера.':(err.message||'Не удалось заменить фотографию'));
  }
  return;
 }
 let added=0,failed=0;
 for(const file of files){
  let ph=null;
  try{
   const data=await readAndCompressImage(file);
   ph={id:uid(),parentId:currentFolder??null,name:file.name.replace(/\\.[^.]+$/,''),data,size:1,createdAt:Date.now()};
   db.photos.push(ph);ensurePhotoNotes();if(!await save())throw new Error('Фотография не сохранена');added++;
  }catch(err){
   failed++;
   if(ph){db.photos=db.photos.filter(x=>x.id!==ph.id);db.notes=db.notes.filter(n=>n.photoId!==ph.id)}
   if(err&&err.name==='QuotaExceededError'){
    toast('Недостаточно места для хранения фотографий. Удали несколько старых фото или добавляй их по одной.');
    break;
   }
   toast(err.message||'Не удалось добавить фотографию');
  }
 }
 render();
 if(added&&failed===0)toast(added===1?'Фотография добавлена':`Добавлено фотографий: ${added}`);
 else if(added)toast(`Добавлено: ${added}. Не удалось добавить: ${failed}`);
};
document.querySelectorAll('[data-photo-size]').forEach(b=>b.onclick=()=>{const ph=db.photos.find(x=>x.id===activePhotoId);if(!ph)return;ph.size=Number(b.dataset.photoSize);try{save();render();openPhotoActions(ph.id)}catch(e){toast('Не удалось сохранить размер')}});
$('movePhotoBtn').onclick=()=>{
 if(!activePhotoId)return;
 const ph=db.photos.find(x=>x.id===activePhotoId);if(!ph)return;
 currentFolder=ph.parentId??null;
 closeModal('photoActionsModal');
 layoutEditing=true;render();
 toast('Перемести фотографию пальцем по сетке и нажми «Готово»');
};
$('replacePhotoBtn').onclick=()=>{photoReplaceTarget=activePhotoId;$('homePhotoInput').value='';$('homePhotoInput').click()};
$('removePhotoBtn').onclick=async()=>{
 if(activePhotoId&&await trashPhoto(activePhotoId))closeModal('photoActionsModal');
};

$('closePhotoLightbox').onclick=()=>$('photoLightbox').classList.remove('show');$('photoLightbox').onclick=e=>{if(e.target===$('photoLightbox'))$('photoLightbox').classList.remove('show')};
