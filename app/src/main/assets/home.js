function renderBreadcrumb(){
 let p=folderPath(currentFolder);
 let html=`<button class="crumb ${!currentFolder?'current':''}" data-go="root">Главная</button>`;
 p.forEach((f,i)=>html+=`<span>›</span><button class="crumb ${i===p.length-1?'current':''}" data-go="${f.id}">${esc(f.name)}</button>`);
 $('breadcrumb').innerHTML=html;
 $('breadcrumb').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{currentFolder=b.dataset.go==='root'?null:b.dataset.go;allMode=false;render();pushNavigation()});
 const banner=$('locationBanner');
 const active=p[p.length-1];
 if(active && !allMode){
   banner.classList.remove('hidden');
   banner.style.setProperty('--folder-accent',active.color);
   banner.innerHTML=`<div class="folder-view-label">СЕЙЧАС ОТКРЫТА ПАПКА</div><div class="location-title"><span class="location-icon" style="background:${active.color}22;color:${active.color}">${active.icon}</span><span>${esc(active.name)}</span></div><div class="location-caption">Содержимое этой папки</div>`;
 } else { banner.classList.add('hidden'); banner.innerHTML=''; }
}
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
function render(){
 renderBreadcrumb();
 let q=$('searchInput').value.trim().toLowerCase();
 let folders=db.folders.filter(f=>f.parentId===currentFolder&&!f.deletedAt);
 let notes=db.notes.filter(n=>n.folderId===currentFolder&&!n.deletedAt&&!n.hiddenPhotoNote);
 if(allMode){folders=[];notes=db.notes.filter(n=>!n.deletedAt&&!n.hiddenPhotoNote)}
 if(q){
   const scopeIds=getSearchFolderIds();
   folders=db.folders.filter(f=>!f.deletedAt && scopeIds.has(f.id) && f.name.toLowerCase().includes(q));
   notes=db.notes.filter(n=>!n.deletedAt&&!n.hiddenPhotoNote && scopeIds.has(n.folderId??null) && ((n.title||'')+' '+(n.body||'')).toLowerCase().includes(q));
 }
 const foldersHeading=$('foldersHeading').parentElement;
 const notesHeading=$('notesHeading').parentElement;
 $('foldersHeading').textContent=q?'Найденные папки':'Папки и фотографии';
 const photos=(!q&&!allMode)?db.photos.filter(ph=>(ph.parentId??null)===currentFolder&&!ph.deletedAt):[];
 const orderKey=currentFolder||'root';
 const savedOrder=Array.isArray(db.homeOrder[orderKey])?db.homeOrder[orderKey]:[];
 const photoById=new Map(photos.map(p=>[p.id,p]));
 const folderById=new Map(folders.map(f=>[f.id,f]));
 const order=new Map(savedOrder.map((key,i)=>[key,i]));
 const folderCounts=new Map(),noteCounts=new Map();
 if(folders.length){
  for(const f of db.folders)if(!f.deletedAt)folderCounts.set(f.parentId,(folderCounts.get(f.parentId)||0)+1);
  for(const n of db.notes)if(!n.deletedAt&&!n.hiddenPhotoNote)noteCounts.set(n.folderId,(noteCounts.get(n.folderId)||0)+1);
 }
 const combined=[...folders.map(f=>({type:'folder',id:f.id,createdAt:f.createdAt||0})),...photos.map(ph=>({type:'photo',id:ph.id,createdAt:ph.createdAt||0}))];
 combined.sort((a,b)=>{const ai=order.get(a.type+':'+a.id)??-1,bi=order.get(b.type+':'+b.id)??-1;if(ai>=0||bi>=0)return (ai<0?999999:ai)-(bi<0?999999:bi);return a.type===b.type?(a.createdAt-b.createdAt):(a.type==='folder'?-1:1)});
 $('folderGrid').innerHTML=combined.map(item=>{
   if(item.type==='photo'){
    const ph=photoById.get(item.id);if(!ph)return '';
    return `<div class="photo-tile size-${[1,2,3,4].includes(Number(ph.size))?ph.size:1}" data-photo="${ph.id}" data-layout-item="photo:${ph.id}"><img decoding="async" alt="${esc(ph.name||'Фотография')}" loading="lazy"></div>`;
   }
   const f=folderById.get(item.id);if(!f)return '';
   const path=q?folderPath(f.id).map(x=>x.name):[];
   const location=path.length>1?'Главная › '+path.slice(0,-1).map(esc).join(' › '):'Главная';
   return `<div class="folder ${Number(f.tileWidth||1)===2?'wide':''}" data-folder="${f.id}" data-folder-width="${Number(f.tileWidth||1)}" data-layout-item="folder:${f.id}"><div class="folder-icon" style="background:${f.color}22;color:${f.color}">${f.icon}</div><div class="folder-name">${esc(f.name)}</div><div class="folder-meta">${folderCounts.get(f.id)||0} папок · ${noteCounts.get(f.id)||0} заметок</div>${q?`<div class="folder-path">Расположение: ${location}</div>`:''}</div>`;
 }).join('');
 if(!q&&!allMode)applyHomePositions();
 observePhotos(photoById);
 $('notesHeading').textContent=q?'Найденные заметки':(allMode?'Все заметки':'Заметки');
 notes.sort((a,b)=>(Number(!!b.pinned)-Number(!!a.pinned)) || ((b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0)));
 $('notesList').innerHTML=notes.map(n=>{
   const path=q?folderPath(n.folderId).map(x=>x.name):[];
   const location=path.length?'Главная › '+path.map(esc).join(' › '):'Главная';
   return `<div class="note" ${/^#[0-9a-fA-F]{6}$/.test(n.color||'')?`style="background-color:${softNoteColor(n.color)}"`:'' }><button style="flex:1;min-width:0;border:0;background:transparent;text-align:left;padding:0;color:inherit" data-note="${n.id}"><span class="note-content"><span class="note-title">${esc(n.title||'Без названия')}</span><span class="note-preview">${esc(n.body||'Пустая заметка')}</span><span class="note-date">Изменена: ${formatDate(n.updatedAt||n.createdAt)}</span>${q?`<span class="note-path">Расположение: ${location}</span>`:''}</span></button><button class="pin-btn ${n.pinned?'pinned':''}" data-pin="${n.id}" aria-label="Закрепить заметку">${n.pinned?'★':'☆'}</button></div>`;
 }).join('');
 const showFolders=folders.length>0||photos.length>0;
 const showNotes=notes.length>0;
 foldersHeading.style.display=showFolders||layoutEditing?'':'none';
 $('folderGrid').style.display=showFolders?'':'none';
 notesHeading.style.display=showNotes?'':'none';
 $('notesList').style.display=showNotes?'':'none';
 if(q && !showFolders && !showNotes){
   notesHeading.style.display='';
   $('notesHeading').textContent='Ничего не найдено';
 }
 $('folderGrid').querySelectorAll('[data-folder]').forEach(el=>{
  let hold=null,didHold=false,moved=false;
  const cancelHold=()=>{if(hold){clearTimeout(hold);hold=null}};
  el.addEventListener('touchstart',()=>{if(layoutEditing)return;didHold=false;moved=false;hold=setTimeout(()=>{hold=null;didHold=true;folderMenu(el.dataset.folder)},560)},{passive:true});
  el.addEventListener('touchmove',()=>{moved=true;cancelHold()},{passive:true});
  ['touchend','touchcancel'].forEach(ev=>el.addEventListener(ev,cancelHold,{passive:true}));
  el.addEventListener('contextmenu',e=>{e.preventDefault();if(!layoutEditing){didHold=true;folderMenu(el.dataset.folder)}});
  el.addEventListener('click',e=>{if(didHold){didHold=false;e.preventDefault();e.stopPropagation();return}if(layoutEditing||moved){moved=false;return}currentFolder=el.dataset.folder;allMode=false;render();pushNavigation()});
 });
 // Photo actions are opened only by long-press on the photo tile.
 // No separate three-dot control is rendered or bound.
 $('folderGrid').querySelectorAll('[data-photo]').forEach(el=>{
  let hold=null,didHold=false,moved=false;
  el.addEventListener('touchstart',e=>{
   if(layoutEditing)return;
   didHold=false;moved=false;
   hold=setTimeout(()=>{
    hold=null;didHold=true;
    openObjectActions('photo',el.dataset.photo);
   },560);
  },{passive:true});
  el.addEventListener('touchmove',()=>{
   moved=true;
   if(hold){clearTimeout(hold);hold=null}
  },{passive:true});
  ['touchend','touchcancel'].forEach(ev=>el.addEventListener(ev,()=>{
   if(hold){clearTimeout(hold);hold=null}
  },{passive:true}));
  el.addEventListener('contextmenu',e=>{
   e.preventDefault();
   if(!layoutEditing)openObjectActions('photo',el.dataset.photo);
  });
  el.onclick=e=>{
   if(didHold){didHold=false;e.preventDefault();e.stopPropagation();return}
   if(moved){moved=false;return}
   if(layoutEditing)return;
   const ph=db.photos.find(x=>x.id===el.dataset.photo);
   if(ph){if(!ph.noteId){ensurePhotoNotes();save()}viewNote(ph.noteId)}
  };
 });
 $('folderGrid').classList.toggle('editing',layoutEditing);
 document.body.classList.toggle('layout-mode-active',layoutEditing);
$('layoutDoneBar').hidden=true;
$('layoutDoneBar').classList.remove('visible');
$('layoutDoneButton').hidden=!layoutEditing;
 $('layoutCancelButton').hidden=!layoutEditing;
 $('layoutEditToggle').textContent=layoutEditing?'Готово':'Изменить';
 $('layoutEditToggle').title=layoutEditing?'Перетащи папки и фотографии, затем нажми «Готово»':'Изменить расположение папок и фотографий';
 $('layoutModeButton').textContent=layoutEditing?'✓':'↔';
 $('layoutModeButton').setAttribute('aria-label',layoutEditing?'Готово':'Изменить расположение');
 $('layoutModeButton').title=layoutEditing?'Завершить изменение расположения':'Изменить расположение';
 $('layoutModeButton').classList.toggle('active',layoutEditing);
 $('layoutModeButton').setAttribute('aria-pressed',String(layoutEditing));
 if(layoutEditing)bindHomeDrag();
 $('fab').textContent='＋ Создать';$('fab').onclick=()=>showCreateChoices();
}
// Keep one set of gesture handlers, independent of the number of notes.
function bindNoteList(list){
 let timer,held;
 const cancel=()=>clearTimeout(timer);
 function actions(button){
  cancel();
  if(!layoutEditing&&button.isConnected&&held!==button){
   held=button;
   openObjectActions('note',button.dataset.note);
  }
 }
 list.addEventListener('touchstart',event=>{
  cancel();held=null;
  const button=event.target.closest('[data-note]');
  if(button)timer=setTimeout(()=>actions(button),550);
 },{passive:true});
 for(const type of ['touchend','touchmove','touchcancel'])list.addEventListener(type,cancel,{passive:true});
 list.addEventListener('contextmenu',event=>{
  const button=event.target.closest('[data-note]');
  if(button){event.preventDefault();actions(button)}
 });
 list.addEventListener('click',event=>{
  if(layoutEditing)return;
  const button=event.target.closest('[data-note],[data-pin]');
  if(!button)return;
  if(held===button){held=null;event.preventDefault();return}
  if(button.dataset.note){viewNote(button.dataset.note);return}
  const note=db.notes.find(n=>n.id===button.dataset.pin);
  if(note){note.pinned=!note.pinned;save();render()}
 });
}
bindNoteList($('notesList'));

function showCreateChoices(){openModal('createChoiceModal')}

$('createFolderChoice').onclick=()=>{closeModal('createChoiceModal');editFolder()};
$('createNoteChoice').onclick=()=>{closeModal('createChoiceModal');editNote()};
$('createPhotoChoice').onclick=()=>{closeModal('createChoiceModal');photoReplaceTarget=null;$('homePhotoInput').value='';$('homePhotoInput').click()};
$('cancelCreateChoice').onclick=()=>closeModal('createChoiceModal');


function currentHomeOrder(){return db.homeOrder[currentFolder||'root']||[]}

function homeItemSize(el){
 if(el.dataset.photo)return {
  w:el.classList.contains('size-2')||el.classList.contains('size-4')?2:1,
  h:el.classList.contains('size-3')||el.classList.contains('size-4')?2:1
 };
 return {w:el.classList.contains('wide')?2:1,h:1};
}
function homeKey(){return currentFolder||'root'}
function getHomeItems(){
 return [...$('folderGrid').querySelectorAll('[data-layout-item]')].map(el=>({el,key:el.dataset.layoutItem,...homeItemSize(el)}));
}
function homeFits(occ,col,row,w,h,ignoreKey=null){
 if(col<1||col+w-1>3||row<1)return false;
 for(let y=row;y<row+h;y++)for(let x=col;x<col+w;x++){
  const k=occ[y+':'+x];if(k&&k!==ignoreKey)return false;
 }
 return true;
}
function occupyHome(occ,col,row,w,h,key){
 for(let y=row;y<row+h;y++)for(let x=col;x<col+w;x++)occ[y+':'+x]=key;
}
function homePositions(items){
 const saved=db.homeSlots&&db.homeSlots[homeKey()]||{};
 const occ={},pos={};
 // Preserve all valid saved positions, including intentionally empty cells.
 items.forEach(it=>{
  const p=saved[it.key];
  if(p&&homeFits(occ,Number(p.col),Number(p.row),it.w,it.h)){
   pos[it.key]={col:Number(p.col),row:Number(p.row)};
   occupyHome(occ,pos[it.key].col,pos[it.key].row,it.w,it.h,it.key);
  }
 });
 // Occupancy only increases. Earlier rejected cells cannot fit the same shape later.
 const firstFree=new Map();
 items.forEach(it=>{
  if(pos[it.key])return;
  const shape=it.w+'x'+it.h;
  let cell=firstFree.get(shape)||0;
  while(!homeFits(occ,cell%3+1,Math.floor(cell/3)+1,it.w,it.h))cell++;
  firstFree.set(shape,cell+1);
  const col=cell%3+1,row=Math.floor(cell/3)+1;
  pos[it.key]={col,row};
  occupyHome(occ,col,row,it.w,it.h,it.key);
 });
 return pos;
}
function nearestHomeCell(occ,w,h,fromCol=1,fromRow=1,maxRows=120){
 // Search outward from the displaced object's previous cell, rather than
 // sending every collision back to the top of the grid.
 const candidates=[];
 for(let row=1;row<=maxRows;row++){
  for(let col=1;col<=4-w;col++){
   if(!homeFits(occ,col,row,w,h))continue;
   const distance=Math.abs(col-fromCol)+Math.abs(row-fromRow);
   candidates.push({col,row,distance});
  }
 }
 candidates.sort((a,b)=>a.distance-b.distance||a.row-b.row||a.col-b.col);
 return candidates[0]?{col:candidates[0].col,row:candidates[0].row}:{col:1,row:maxRows+1};
}
function placeItem(key,col,row){
 const items=getHomeItems();
 const moving=items.find(it=>it.key===key);
 if(!moving)return;
 col=Math.max(1,Math.min(4-moving.w,Math.round(Number(col)||1)));
 row=Math.max(1,Math.round(Number(row)||1));
 const current=homePositions(items),occ={},next={};
 const oldRects=new Map(items.filter(it=>it.key!==key).map(it=>[it.key,it.el.getBoundingClientRect()]));
 // Reserve the requested destination first. Objects in that footprint are
 // moved to the nearest available grid footprint; unrelated positions stay put.
 next[key]={col,row};
 occupyHome(occ,col,row,moving.w,moving.h,key);
 items.filter(it=>it.key!==key).forEach(it=>{
  const p=current[it.key];
  if(p&&homeFits(occ,p.col,p.row,it.w,it.h)){
   next[it.key]={col:p.col,row:p.row};
   occupyHome(occ,p.col,p.row,it.w,it.h,it.key);
  }else{
   const dest=nearestHomeCell(occ,it.w,it.h,p?.col||1,p?.row||1);
   next[it.key]=dest;
   occupyHome(occ,dest.col,dest.row,it.w,it.h,it.key);
  }
 });
 db.homeSlots=db.homeSlots||{};
 db.homeSlots[homeKey()]=next;
 db.homeOrder=db.homeOrder||{};
 db.homeOrder[homeKey()]=items.map(it=>it.key);
 save();
 render();
 // FLIP-style motion for items displaced by the drop.
 const movedItems=getHomeItems();
 movedItems.forEach(it=>{
  if(it.key===key||!oldRects.has(it.key))return;
  const before=oldRects.get(it.key),after=it.el.getBoundingClientRect();
  const dx=before.left-after.left,dy=before.top-after.top;
  if(Math.abs(dx)<1&&Math.abs(dy)<1)return;
  it.el.style.transition='none';
  it.el.style.transform=`translate(${dx}px,${dy}px)`;
  it.el.getBoundingClientRect();
  requestAnimationFrame(()=>{
   it.el.style.transition='transform 240ms cubic-bezier(.2,.75,.25,1)';
   it.el.style.transform='';
   setTimeout(()=>{if(it.el.isConnected){it.el.style.transition='';it.el.style.transform=''}},270);
  });
 });
}
function applyHomePositions(){
 const grid=$('folderGrid'),items=getHomeItems(),pos=homePositions(items);
 grid.style.gridAutoFlow='row';
 items.forEach(it=>{
  const p=pos[it.key];it.el.style.gridColumn=`${p.col} / span ${it.w}`;
  it.el.style.gridRow=`${p.row} / span ${it.h}`;
 });
}
function persistHomeOrder(){
 const items=getHomeItems(),pos=homePositions(items);
 db.homeSlots=db.homeSlots||{};
 db.homeSlots[homeKey()]=pos;
 db.homeOrder=db.homeOrder||{};
 db.homeOrder[homeKey()]=items.map(it=>it.key);
 save();
}
function bindHomeDrag(){
 const grid=$('folderGrid');
 let active=null,timer=null,dragging=false,resizing=false,pointerId=null,offsetX=0,offsetY=0,ghost=null,preview=null,startX=0,startY=0,resizeStartWidth=1;
 const stopTimer=()=>{if(timer){clearTimeout(timer);timer=null}};
 const removeListeners=()=>{
  document.removeEventListener('pointermove',onMove,true);
  document.removeEventListener('pointerup',onUp,true);
  document.removeEventListener('pointercancel',onCancel,true);
 };
 const clear=()=>{
  stopTimer();removeListeners();
  if(active){active.el.classList.remove('dragging','resizing');active.el.style.visibility=''}
  if(ghost)ghost.remove();
  if(preview)preview.remove();
  document.body.classList.remove('home-layout-dragging');
  ghost=null;preview=null;active=null;dragging=false;resizing=false;pointerId=null;
 };
 const createGhost=(el,r)=>{
  ghost=el.cloneNode(true);
  ghost.removeAttribute('data-layout-item');ghost.removeAttribute('data-folder');ghost.removeAttribute('data-photo');
  ghost.querySelectorAll('button').forEach(b=>b.remove());
  ghost.querySelectorAll('img').forEach(img=>{img.loading='eager';img.decoding='sync';});
  if(el.dataset.photo){
   const ph=db.photos.find(x=>x.id===el.dataset.photo);
   const img=ghost.querySelector('img');
   if(img&&ph){displayPhoto(img,ph);img.style.cssText='display:block;width:100%;height:100%;object-fit:cover;pointer-events:none'}
  }
  ghost.style.cssText=`position:fixed;z-index:99999;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;pointer-events:none;opacity:.9;transform:none;box-shadow:0 12px 30px rgba(0,0,0,.24);border-radius:18px;outline:2px solid rgba(201,71,71,.55);will-change:left,top`;
  document.body.appendChild(ghost);
  preview=document.createElement('div');preview.className='layout-drop-preview';
  grid.appendChild(preview);
 };
 const targetAt=(x,y)=>{
  const r=grid.getBoundingClientRect(),cs=getComputedStyle(grid);
  const gap=parseFloat(cs.columnGap)||10,rowGap=parseFloat(cs.rowGap)||10;
  const cols=3,cellW=(r.width-gap*(cols-1))/cols;
  const cellH=parseFloat(cs.gridAutoRows)||105;
  const pitchX=cellW+gap,pitchY=cellH+rowGap;
  const sz=homeItemSize(active.el);
  const centerX=x-offsetX+ghost.offsetWidth/2;
  const centerY=y-offsetY+ghost.offsetHeight/2;
  let col=Math.floor((centerX-r.left)/pitchX)+1;
  let row=Math.floor((centerY-r.top)/pitchY)+1;
  col=Math.max(1,Math.min(cols-sz.w+1,col));row=Math.max(1,row);
  return {col,row,w:sz.w,h:sz.h};
 };
 const showTarget=target=>{
  if(!preview||!target)return;
  preview.style.gridColumn=`${target.col} / span ${target.w}`;
  preview.style.gridRow=`${target.row} / span ${target.h}`;
 };
 const onMove=e=>{
  if(!active||e.pointerId!==pointerId)return;
  if(resizing){
   e.preventDefault();
   const dx=e.clientX-startX;
   const nextWidth=resizeStartWidth===1?(dx>22?2:1):(dx< -22?1:2);
   active.el.classList.toggle('wide',nextWidth===2);
   active.el.style.setProperty('--folder-cols',String(nextWidth));
   active.el.style.gridColumn=`span ${nextWidth}`;
   active.previewWidth=nextWidth;return;
  }
  if(!dragging){
   // Ignore tiny touch jitter while the long-press timer is running.
   if(Math.hypot(e.clientX-startX,e.clientY-startY)>34){stopTimer();clear()}
   return;
  }
  e.preventDefault();
  ghost.style.left=(e.clientX-offsetX)+'px';ghost.style.top=(e.clientY-offsetY)+'px';
  active.target=targetAt(e.clientX,e.clientY);showTarget(active.target);
 };
 const onUp=e=>{
  if(!active||e.pointerId!==pointerId)return;
  e.preventDefault();stopTimer();
  const key=active.key,target=active.target,wasDragging=dragging,wasResizing=resizing,previewWidth=active.previewWidth;
  const oldPos=homePositions(getHomeItems())[key];
  if(wasResizing&&previewWidth){const folder=db.folders.find(x=>x.id===active.el.dataset.folder);if(folder){folder.tileWidth=previewWidth;save()}}
  clear();
  if(wasDragging&&target)placeItem(key,target.col,target.row);
  else if(wasResizing&&previewWidth){if(oldPos)placeItem(key,oldPos.col,oldPos.row);else render()}
 };
 const onCancel=()=>clear();
 grid.querySelectorAll('[data-layout-item]').forEach(el=>{
  if(el.dataset.dragBound==='launcher-v3'||el.dataset.dragBound==='launcher-v4')return;
  el.dataset.dragBound='launcher-v4';
  el.addEventListener('contextmenu',e=>{if(layoutEditing){e.preventDefault();e.stopPropagation()}});
  el.addEventListener('pointerdown',e=>{
   if(!layoutEditing||e.target.closest('button'))return;
   if(e.pointerType==='mouse'&&e.button!==0)return;
   e.preventDefault();
   const r=el.getBoundingClientRect(),isFolder=!!el.dataset.folder;
   const folder=db.folders.find(x=>x.id===el.dataset.folder),currentWidth=folder&&Number(folder.tileWidth||1)===2?2:1;
   const onResizeEdge=isFolder&&e.clientX>=r.right-26;
   active={el,key:el.dataset.layoutItem,target:null};
   pointerId=e.pointerId;offsetX=e.clientX-r.left;offsetY=e.clientY-r.top;startX=e.clientX;startY=e.clientY;
   if(onResizeEdge){resizing=true;resizeStartWidth=currentWidth;el.classList.add('resizing')}
   document.addEventListener('pointermove',onMove,true);
   document.addEventListener('pointerup',onUp,true);
   document.addEventListener('pointercancel',onCancel,true);
   if(resizing)return;
   timer=setTimeout(()=>{
    timer=null;if(!active)return;
    dragging=true;document.body.classList.add('home-layout-dragging');
    el.classList.add('dragging');el.style.visibility='hidden';
    createGhost(el,r);active.target=targetAt(startX,startY);showTarget(active.target);
   },380);
  },{passive:false});
 });
}
let objectActionType=null,objectActionId=null;
function openObjectActions(type,id){
 if(layoutEditing)return;
 objectActionType=type;objectActionId=id;
 const isPhoto=type==='photo';
 const item=isPhoto?db.photos.find(x=>x.id===id):db.notes.find(x=>x.id===id);
 if(!item)return;
 const linked=isPhoto?db.notes.find(n=>n.id===item.noteId):item;
 const iconEl=$('objectActionIcon');
 iconEl.style.background=isPhoto?'#e9eef7':'#edf1e9';
 iconEl.style.color='#555';
 if(isPhoto){iconEl.innerHTML='';const thumb=document.createElement('img');displayPhoto(thumb,item);thumb.alt='';iconEl.appendChild(thumb)}
 else iconEl.textContent='📝';
 $('objectActionName').textContent=isPhoto?(linked?.title||item.name||'Фотография'):(item.title||'Без названия');
 $('objectActionCaption').textContent=isPhoto?'Действия с фотографией':'Действия с заметкой';
 const actions=isPhoto?[
  ['✏️','Редактировать заметку','Открыть связанную заметку','edit'],
  ['🔀','Переместить','Изменить расположение','move'],
  ['▧','Изменить размер','Выбрать размер фотографии','resize'],
  ['🗑️','Фото и заметку в корзину','Восстановить можно в течение 30 дней','delete']
 ]:[
  ['✏️','Редактировать заметку','Изменить содержимое','edit'],
  ['🔀','Переместить','Выбрать папку','move'],
  ['🎨','Изменить цвет','Выбрать цвет заметки','color'],
  ['🗑️','Удалить','Переместить заметку в корзину','delete']
 ];
 $('objectActionList').innerHTML=actions.map(([icon,title,sub,action])=>`<button class="folder-action-option ${action==='delete'?'folder-action-delete':''}" data-object-action="${action}"><span class="folder-action-emoji">${icon}</span><span><b>${title}</b><small>${sub}</small></span><span class="folder-action-arrow">›</span></button>`).join('');
 $('objectActionList').querySelectorAll('[data-object-action]').forEach(b=>b.onclick=()=>runObjectAction(b.dataset.objectAction));
 openModal('objectActionsModal');
}
function runObjectAction(action){
 const type=objectActionType,id=objectActionId;
 const photo=type==='photo'?db.photos.find(p=>p.id===id):null;
 const note=type==='note'?db.notes.find(n=>n.id===id):(photo?db.notes.find(n=>n.id===photo.noteId):null);
 closeModal('objectActionsModal');
 if(!note&&!photo)return;
 if(action==='edit'){if(note)viewNote(note.id);return}
 if(action==='move'){
  if(type==='note'){openMoveDialog('note',id);return}
  if(photo){activePhotoId=id;currentFolder=photo.parentId??null;layoutEditing=true;render();toast('Перемести фотографию пальцем по сетке и нажми «Готово»')}return;
 }
 if(action==='color'&&note){editNote(note.id);openNoteColorPicker('note',note.color||'#B7DDBB');return}
 if(action==='resize'&&photo){openPhotoActions(id);return}
 if(action==='delete'){
  if(type==='note'){confirmNoteRemoval(id);return}
  if(photo)return trashPhoto(photo.id);
 }
}

function startLayoutEditing(){
 if(layoutEditing)return;
 layoutBeforeSnapshot={
  homeSlots:JSON.parse(JSON.stringify(db.homeSlots||{})),
  homeOrder:JSON.parse(JSON.stringify(db.homeOrder||{})),
  folderWidths:db.folders.map(f=>[f.id,f.tileWidth||1]),
  photoSizes:db.photos.map(p=>[p.id,p.size||1])
 };
 layoutEditing=true;render();toast('Перетаскивай объекты и нажми «Готово»');
}
function finishLayoutEditing(){
 if(!layoutEditing)return;
 layoutEditing=false;layoutBeforeSnapshot=null;persistHomeOrder();render();toast('Расположение сохранено');
}
function requestCancelLayoutEditing(){if(layoutEditing)openModal('layoutCancelConfirmModal')}
function cancelLayoutEditing(){
 if(!layoutBeforeSnapshot){layoutEditing=false;render();return}
 db.homeSlots=JSON.parse(JSON.stringify(layoutBeforeSnapshot.homeSlots));
 db.homeOrder=JSON.parse(JSON.stringify(layoutBeforeSnapshot.homeOrder));
 layoutBeforeSnapshot.folderWidths.forEach(([id,width])=>{const f=db.folders.find(x=>x.id===id);if(f)f.tileWidth=width});
 layoutBeforeSnapshot.photoSizes.forEach(([id,size])=>{const p=db.photos.find(x=>x.id===id);if(p)p.size=size});
 layoutEditing=false;layoutBeforeSnapshot=null;save();closeModal('layoutCancelConfirmModal');render();toast('Исходное расположение восстановлено');
}
$('layoutModeButton').onclick=()=>layoutEditing?finishLayoutEditing():startLayoutEditing();
$('layoutEditToggle').onclick=()=>layoutEditing?finishLayoutEditing():startLayoutEditing();
$('layoutDoneButton').onclick=finishLayoutEditing;
$('layoutCancelButton').onclick=requestCancelLayoutEditing;
$('layoutCancelContinue').onclick=()=>closeModal('layoutCancelConfirmModal');
$('layoutCancelConfirm').onclick=cancelLayoutEditing;
