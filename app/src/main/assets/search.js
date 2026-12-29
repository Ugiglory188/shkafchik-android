let searchScope='current';
function getSearchFolderIds(){
 const scope=searchScope;
 if(scope==='all' || currentFolder===null)return new Set([null,...db.folders.filter(f=>!f.deletedAt).map(f=>f.id)]);
 const ids=new Set([currentFolder]);
 let changed=true;
 while(changed){
   changed=false;
   db.folders.forEach(f=>{
     if(!f.deletedAt && ids.has(f.parentId) && !ids.has(f.id)){ids.add(f.id);changed=true;}
   });
 }
 return ids;
}
function filterHomeEntries(){
 let q=$('searchInput').value.trim().toLowerCase();
 let folders=db.folders.filter(f=>f.parentId===currentFolder&&!f.deletedAt);
 let notes=db.notes.filter(n=>n.folderId===currentFolder&&!n.deletedAt&&!n.hiddenPhotoNote);
 if(allMode){folders=[];notes=db.notes.filter(n=>!n.deletedAt&&!n.hiddenPhotoNote)}
 if(q){
   const scopeIds=getSearchFolderIds();
   folders=db.folders.filter(f=>!f.deletedAt && scopeIds.has(f.id) && f.name.toLowerCase().includes(q));
   notes=db.notes.filter(n=>!n.deletedAt&&!n.hiddenPhotoNote && scopeIds.has(n.folderId??null) && ((n.title||'')+' '+(n.body||'')).toLowerCase().includes(q));
 }
 return {q,folders,notes};
}
$('searchInput').oninput=render;
function updateScopePicker(){
 $('scopeLabel').textContent=searchScope==='all'?'Во всех папках':'В этой области';
 $('scopeMenu').querySelectorAll('[data-scope]').forEach(b=>b.classList.toggle('active',b.dataset.scope===searchScope));
}
$('scopeTrigger').onclick=e=>{
 e.stopPropagation();
 const menu=$('scopeMenu'),opening=menu.classList.contains('hidden');
 menu.classList.toggle('hidden');
 $('scopeTrigger').setAttribute('aria-expanded',String(opening));
};
$('scopeMenu').querySelectorAll('[data-scope]').forEach(b=>b.onclick=e=>{
 e.stopPropagation();searchScope=b.dataset.scope;updateScopePicker();
 $('scopeMenu').classList.add('hidden');$('scopeTrigger').setAttribute('aria-expanded','false');render();
});
document.addEventListener('click',e=>{
 if(!e.target.closest('#scopePicker')){$('scopeMenu').classList.add('hidden');$('scopeTrigger').setAttribute('aria-expanded','false')}
});
$('searchToggle').onclick=()=>{const bar=$('searchBar');bar.classList.toggle('hidden');if(!bar.classList.contains('hidden'))$('searchInput').focus();else{$('searchInput').value='';searchScope='current';updateScopePicker();render()}};
