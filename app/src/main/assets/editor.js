let editorAttachments=[];
let selectedEditorImage=null;
let autoSaveTimer=null,editorDirty=false,editorRevision=0,editorFlush=null,pendingFiles=0;
function handleEditorBack(){
 if(!$('noteModal').classList.contains('show'))return false;
 // Let the usual history handler dismiss nested controls first.
 if(document.querySelector('.modal-wrap.show:not(#noteModal)'))return false;
 if(!editorFlush)finishNote(false);
 return true;
}
function requestClose(id){
 if(id!=='noteModal')return closeModal(id);
 return finishNote(false);
}
function flushEditor(force=false){
 if(editorFlush)return editorFlush;
 if(pendingFiles){
  toast('Дождись загрузки вложений');
  return Promise.resolve(false);
 }
 clearTimeout(autoSaveTimer);
 if(!force&&!editorDirty)return Promise.resolve(true);
 if(!force&&!db.notes.some(n=>n.id===editingNote&&n.hiddenPhotoNote)&&!$('noteTitle').value.trim()&&!plainTextFromEditor()&&
    !$('noteEditor').querySelector('img')&&!editorAttachments.length){
  if(editingNote)toast('Пустая правка не сохранена. Прежняя запись оставлена.');
  editorDirty=false;
  return Promise.resolve(true);
 }
 const modal=$('noteModal');
 modal.inert=true;
 editorFlush=persistNote(false).then(ok=>Boolean(ok)&&!editorDirty).finally(()=>{
  modal.inert=false;
  editorFlush=null;
 });
 return editorFlush;
}
async function finishNote(explicit){
 if(!await flushEditor(explicit))return false;
 closeModal('noteModal');
 render();
 if(explicit)toast('Заметка сохранена');
 return true;
}
let savedEditorRange=null;

function plainTextFromEditor(){
 return $('noteEditor').innerText.replace(/\u00a0/g,' ').trim();
}
function rememberEditorSelection(){
 const sel=window.getSelection();
 if(sel && sel.rangeCount && $('noteEditor').contains(sel.anchorNode)){
   savedEditorRange=sel.getRangeAt(0).cloneRange();
 }
}
function restoreEditorSelection(){
 const sel=window.getSelection();
 $('noteEditor').focus();
 if(savedEditorRange){
   sel.removeAllRanges();
   sel.addRange(savedEditorRange);
 }
}
function renderAttachments(){
 $('attachmentList').innerHTML=editorAttachments.map((a,i)=>`<div class="attachment-chip"><span>📎</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${esc(a.name)}</span><button type="button" data-remove-attachment="${i}">✕</button></div>`).join('');
 $('attachmentList').querySelectorAll('[data-remove-attachment]').forEach(b=>b.onclick=()=>{
   editorAttachments.splice(Number(b.dataset.removeAttachment),1);
   renderAttachments();scheduleAutoSave();
 });
}
function updateImageControls(){
 const slider=$('imageSize'), label=$('imageSizeValue'), controls=$('imageSizeControls');
 if(selectedEditorImage && selectedEditorImage.isConnected){
   controls.hidden=false;
   let w=parseInt(selectedEditorImage.style.width||'100%');
   slider.disabled=false;slider.value=Math.min(100,Math.max(20,w));label.textContent=slider.value+'%';
 } else {
   controls.hidden=true;slider.disabled=true;label.textContent='—';
 }
}
function scheduleAutoSave(){
 editorDirty=true;
 editorRevision++;
 $('autosaveStatus').textContent='Сохранение…';
 clearTimeout(autoSaveTimer);
 autoSaveTimer=setTimeout(()=>persistNote(true),700);
}
let pendingNewNoteFolderId=undefined;
async function persistNote(silent=false){
 const revision=editorRevision;
 const title=$('noteTitle').value.trim();
 const htmlBody=$('noteEditor').innerHTML.trim();
 const body=plainTextFromEditor();
 if(!title && !body && !$('noteEditor').querySelector('img') && !editorAttachments.length && !db.notes.some(x=>x.id===editingNote&&x.hiddenPhotoNote))return;
 const now=Date.now();
 let n=editingNote?db.notes.find(x=>x.id===editingNote):null;
 if(!n){
   n={id:uid(),folderId:pendingNewNoteFolderId!==undefined?pendingNewNoteFolderId:currentFolder,title:title||'Без названия',body,bodyHtml:htmlBody,attachments:editorAttachments.slice(),color:selectedNoteColor||'',createdAt:now,updatedAt:now};
   db.notes.push(n);editingNote=n.id;pendingNewNoteFolderId=undefined;
 }else{
   if(!n.createdAt)n.createdAt=n.updatedAt||now;
   Object.assign(n,{title:title||'Без названия',body,bodyHtml:htmlBody,attachments:editorAttachments.slice(),color:selectedNoteColor||'',updatedAt:now});
 }
 try{
   if(!await save())throw new Error();
   if(editorRevision===revision){
    editorDirty=false;
    $('autosaveStatus').textContent='Сохранено автоматически';
   }
   return true;
 }catch(e){
   if(editorRevision!==revision)return false;
   editorDirty=true;
   $('autosaveStatus').textContent='Не удалось сохранить — возможно, недостаточно памяти';
   if(!silent)toast('Не удалось сохранить изменения');
 }
}
function editNote(id=null,targetFolderId=undefined){
 if(editorFlush||editorDirty||pendingFiles)return flushEditor().then(ok=>{if(ok)editNote(id,targetFolderId)});
 editorRevision++;
 clearTimeout(autoSaveTimer);
 editingNote=id;
 pendingNewNoteFolderId=id?undefined:targetFolderId;
 let n=id?db.notes.find(x=>x.id===id):null;
 if(id && !n){toast('Не удалось найти заметку');return}
 $('noteModalTitle').textContent=n?'Редактировать заметку':'Новая заметка';
 $('noteTitle').value=n?.title||'';
 const linkedPhoto=n?.hiddenPhotoNote?db.photos.find(p=>p.id===n.photoId):null;
 const photoPreview=$('linkedPhotoEditorPreview');
 photoPreview.hidden=!linkedPhoto;
 photoPreview.innerHTML=linkedPhoto?`<img alt="${esc(linkedPhoto.name||'Фотография')}">`:'';
 if(linkedPhoto)displayPhoto(photoPreview.firstElementChild,linkedPhoto);
 selectedNoteColor=/^#[0-9a-fA-F]{6}$/.test(n?.color||'')?n.color:'';
 if(n?.bodyHtml){$('noteEditor').innerHTML=n.bodyHtml}
 else{$('noteEditor').innerHTML=esc(n?.body||'').replace(/\n/g,'<br>')}
 $('noteEditor').querySelectorAll('input[type=checkbox]').forEach(box=>{box.checked=box.hasAttribute('checked')});
 editorAttachments=Array.isArray(n?.attachments)?n.attachments.slice():[];
 savedEditorRange=null;selectedEditorImage=null;updateImageControls();renderAttachments();
 $('autosaveStatus').textContent='Автосохранение включено';
 closeModal('viewModal');openModal('noteModal');
}

$('noteTitle').addEventListener('input',scheduleAutoSave);

$('attachBtn').onclick=()=>{
 rememberEditorSelection();
 $('fileInput').click();
};
$('fileInput').onchange=e=>{
 const files=Array.from(e.target.files||[]);e.target.value='';
 files.forEach(file=>{
   // Images are always embedded inline, even if selected through the generic
   // Android file picker. Only non-image documents become attachment chips.
   if(file.type.startsWith('image/')){
     insertImageFile(file);
     return;
   }
   if(file.size>15*1024*1024){toast('Файл слишком большой (максимум 15 МиБ)');return}
   const reader=new FileReader();
   pendingFiles++;
   reader.onerror=reader.onabort=()=>{pendingFiles--;toast('Не удалось прочитать файл')};
   reader.onload=()=>{pendingFiles--;editorAttachments.push({name:file.name,type:file.type,data:reader.result,size:file.size});renderAttachments();scheduleAutoSave()};
   reader.readAsDataURL(file);
 });
};
$('saveNote').onclick=async()=>{
 const title=$('noteTitle').value.trim(),body=plainTextFromEditor();
 if(!title&&!body&&!$('noteEditor').querySelector('img')&&!editorAttachments.length){toast('Добавь текст или файл');return}
 return finishNote(true);
};

function viewNote(id){
 viewingNote=id;let n=db.notes.find(x=>x.id===id);if(!n)return;
 const linkedPhoto=n.hiddenPhotoNote?db.photos.find(p=>p.id===n.photoId):null;
 $('viewTitle').textContent=n.title||linkedPhoto?.name||'Без названия';
 $('viewDates').innerHTML=`<div>Создана: <strong style="color:#555;font-weight:600">${formatDate(n.createdAt||n.updatedAt)}</strong></div><div>Изменена: <strong style="color:#555;font-weight:600">${formatDate(n.updatedAt||n.createdAt)}</strong></div>`;
 if(linkedPhoto){
  const photoHtml=`<img alt="${esc(linkedPhoto.name||'Фотография')}" style="display:block;width:100%;height:auto;max-height:none;object-fit:contain;border-radius:14px">`;
  const textHtml=n.bodyHtml||(n.body?`<div>${esc(n.body).replace(/\n/g,'<br>')}</div>`:'');
  $('viewBody').innerHTML=photoHtml+(textHtml?`<div style="margin-top:12px;line-height:1.65;color:#555">${textHtml}</div>`:'');
  displayPhoto($('viewBody').firstElementChild,linkedPhoto);
 }else if(n.bodyHtml)$('viewBody').innerHTML=n.bodyHtml;else $('viewBody').textContent=n.body||'Пустая заметка';
 $('viewAttachments').innerHTML=(n.attachments||[]).map(a=>`<a href="${a.data}" download="${esc(a.name)}">📎 ${esc(a.name)} · Скачать</a>`).join('');
 $('viewBody').querySelectorAll('input[type="checkbox"]').forEach(box=>{box.disabled=true;box.tabIndex=-1;});
 $('viewScroll').scrollTop=0;
 openModal('viewModal');
}
$('closeView').onclick=()=>closeModal('viewModal');
// Close the note preview when the user taps the dimmed area outside the card.
$('viewModal').addEventListener('click',e=>{
 if(e.target===$('viewModal')) closeModal('viewModal');
});
$('editNote').onclick=()=>editNote(viewingNote);
$('moveNote').onclick=()=>openMoveDialog('note',viewingNote);
function confirmNoteRemoval(id){
 const note=db.notes.find(n=>n.id===id);
 if(!note||note.deletedAt)return;
 viewingNote=id;
 const modal=$('deleteNoteConfirmModal');
 modal.querySelector('h3').textContent=note.hiddenPhotoNote?'Переместить фото и заметку в корзину?':'Переместить заметку в корзину?';
 modal.querySelector('p').textContent=note.hiddenPhotoNote?'Фотографию и заметку можно восстановить вместе в течение 30 дней.':'Заметка будет перемещена в корзину. Её можно будет восстановить в течение 30 дней.';
 openModal('deleteNoteConfirmModal');
}
$('deleteNote').onclick=()=>confirmNoteRemoval(viewingNote);
