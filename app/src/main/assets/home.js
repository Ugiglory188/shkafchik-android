// Android consumes system insets outside the WebView. Measure the remaining controls.
const homeBar=document.querySelector('.bottom');
function measureHomeControls(){
 const root=document.documentElement.style;
 root.setProperty('--home-bar',homeBar.offsetHeight+'px');
}
const homeControlsObserver=new ResizeObserver(measureHomeControls);
homeControlsObserver.observe(homeBar);
measureHomeControls();

function cardPreview(n){
 const text=(n.body||'').trim();
 if(text)return text;
 if(n.attachments?.length)return n.attachments[0].name||'Вложение';
 if(/<img\b/i.test(n.bodyHtml||''))return 'Фотография';
 if(/<table\b/i.test(n.bodyHtml||''))return 'Таблица';
 return n.title?.trim()?'':'Пустая заметка';
}
function render(){
 abortHomeGesture?.();
 renderBreadcrumb();
 const {q,folders,notes}=filterHomeEntries();
 $('folderGrid').classList.toggle('search-results',!!q);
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
   const location=path.length>1?'Заметки › '+path.slice(0,-1).map(esc).join(' › '):'Заметки';
   return `<div class="folder ${Number(f.tileWidth||1)===2?'wide':''}" data-folder="${f.id}" data-folder-width="${Number(f.tileWidth||1)}" data-layout-item="folder:${f.id}"><div class="folder-icon" style="background:${f.color}22;color:${f.color}">${f.icon}</div><div class="folder-name">${esc(f.name)}</div><div class="folder-meta"><span aria-label="Папок: ${folderCounts.get(f.id)||0}">${serviceIcon('folder')}${folderCounts.get(f.id)||0}</span><span aria-label="Заметок: ${noteCounts.get(f.id)||0}">${serviceIcon('note')}${noteCounts.get(f.id)||0}</span></div>${q?`<div class="folder-path">Расположение: ${location}</div>`:''}</div>`;
 }).join('');
 if(!q&&!allMode)applyHomePositions();
 observePhotos(photoById);
 $('notesHeading').textContent=q?'Найденные заметки':(allMode?'Все заметки':'Заметки');
 notes.sort((a,b)=>(Number(!!b.pinned)-Number(!!a.pinned)) || ((b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0)));
 $('notesList').innerHTML=notes.map(n=>{
   const path=q?folderPath(n.folderId).map(x=>x.name):[];
   const location=path.length?'Заметки › '+path.map(esc).join(' › '):'Заметки';
   return `<div class="note" ${/^#[0-9a-fA-F]{6}$/.test(n.color||'')?`style="--note-tint:${softNoteColor(n.color)};--note-color:${n.color}"`:'' }><button style="flex:1;min-width:0;border:0;background:transparent;text-align:left;padding:0;color:inherit" data-note="${n.id}"><span class="note-content"><span class="note-title">${esc((n.title||'').trim()||'Без названия')}</span><span class="note-preview">${esc(cardPreview(n))}</span><span class="note-date">Изменена: ${formatDate(n.updatedAt||n.createdAt)}</span>${q?`<span class="note-path">Расположение: ${location}</span>`:''}</span></button><button class="pin-btn ${n.pinned?'pinned':''}" data-pin="${n.id}" aria-label="Закрепить заметку">${n.pinned?'★':'☆'}</button></div>`;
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
  el.addEventListener('click',e=>{if(didHold){didHold=false;e.preventDefault();e.stopPropagation();return}if(layoutEditing||moved){moved=false;return}openHomeFolder(el.dataset.folder)});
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
 $('layoutModeButton').innerHTML=serviceIcon(layoutEditing?'done':'move');
 $('layoutModeButton').setAttribute('aria-label',layoutEditing?'Готово':'Изменить расположение');
 $('layoutModeButton').title=layoutEditing?'Завершить изменение расположения':'Изменить расположение';
 $('layoutModeButton').classList.toggle('active',layoutEditing);
 $('layoutModeButton').setAttribute('aria-pressed',String(layoutEditing));
 if(layoutEditing)addFolderResizeGrips();
 $('fab').onclick=()=>$('calendarScreen').classList.contains('visible')?editCalendarEvent(null):$('createChoiceModal').classList.contains('show')?closeModal('createChoiceModal'):showCreateChoices();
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

const servicePaths={
 done:'M4 12l5 5L20 6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 folder:'M3 6h7l2 2h9v12H3z M3 11h18',
 note:'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3',
 photo:'M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 8h.1',
 edit:'M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4',
 move:'M12 2v20 M2 12h20 M8 6l4-4 4 4 M8 18l4 4 4-4 M6 8l-4 4 4 4 M18 8l4 4-4 4',
 color:'M12 2Q5 11 5 15a7 7 0 0 0 14 0Q19 11 12 2Z M9 15q0 3 3 3',
 resize:'M4 10V4h6 M4 4l16 16 M14 20h6v-6',
 replace:'M4 8h16l-4-4 M20 16H4l4 4',
 delete:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
 bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 21h4',
 time:'M12 3a9 9 0 1 0 .01 0 M12 7v5l3 2',
 down:'M12 3v13 M7 11l5 5 5-5 M4 20h16',
 up:'M12 16V3 M7 8l5-5 5 5 M4 20h16'
};
function serviceIcon(name){
 return `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${servicePaths[name]}"/></svg>`;
}
$('searchToggle').innerHTML=serviceIcon('search');
$('settingsBtn').innerHTML=serviceIcon('settings');
function workspaceList(id,items,run){
 const list=$(id);
 list.replaceChildren();
 for(const [key,title,hint] of items){
  const button=document.createElement('button');
  button.className='workspace-row';
  button.dataset.objectAction=key;
  if(run)button.onclick=()=>run(key);
  else button.id='create'+key[0].toUpperCase()+key.slice(1)+'Choice';
  button.innerHTML=serviceIcon(key)+`<span><b>${title}</b>${hint?'<small>'+hint+'</small>':''}</span>`;
  list.append(button);
 }
}
workspaceList('creationList',[
 ['folder','Создать папку','Для заметок и других папок'],
 ['note','Создать заметку','Записать мысль или важную информацию'],
 ['photo','Добавить фотографию','Добавить снимок из галереи']
]);
for(const [id,key] of Object.entries({exactAlarmBtn:'time',notificationSettingsBtn:'bell',testNotificationBtn:'bell',openTrashSettings:'delete',exportBackupBtn:'down',importBackupBtn:'up'})){
 $(id).firstElementChild.innerHTML=serviceIcon(key);
}
$('deleteNoteConfirmModal').querySelector('.delete-confirm-symbol').innerHTML=serviceIcon('delete');

function showCreateChoices(){openModal('createChoiceModal')}

$('createFolderChoice').onclick=()=>{closeModal('createChoiceModal');editFolder()};
$('createNoteChoice').onclick=()=>{closeModal('createChoiceModal');editNote()};
$('createPhotoChoice').onclick=()=>{closeModal('createChoiceModal');photoReplaceTarget=null;$('homePhotoInput').value='';$('homePhotoInput').click()};
$('cancelCreateChoice').onclick=()=>closeModal('createChoiceModal');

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
function homeFits(occ,col,row,w,h){
 if(!Number.isInteger(col)||!Number.isInteger(row)||col<1||col+w-1>3||row<1)return false;
 for(let y=row;y<row+h;y++)for(let x=col;x<col+w;x++){
  if(occ[y+':'+x])return false;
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
function setHomeCell(el,{col,row},w,h){
 el.style.gridColumn=col+' / span '+w;
 el.style.gridRow=row+' / span '+h;
}
function applyHomePositions(){
 if(layoutDraft?.widths.size){
  for(const el of $('folderGrid').querySelectorAll('[data-folder]')){
   const width=layoutDraft.widths.get(el.dataset.folder);
   if(width)el.classList.toggle('wide',width===2);
  }
 }
 const items=getHomeItems();
 const positions=layoutDraft?.positions||homePositions(items);
 for(const item of items){
  if(positions[item.key])setHomeCell(item.el,positions[item.key],item.w,item.h);
 }
}
function otherCells(items,key){
 const occupied={};
 for(const item of items){
  if(item.key===key)continue;
  const {col,row}=layoutDraft.positions[item.key];
  occupyHome(occupied,col,row,item.w,item.h,item.key);
 }
 return occupied;
}
function placeItem(key,col,row,width){
 if(!layoutDraft||layoutDraft.saving)return false;
 const items=getHomeItems(),item=items.find(it=>it.key===key);
 if(!item)return false;
 const w=width??item.w;
 if(!homeFits(otherCells(items,key),col,row,w,item.h))return false;
 layoutDraft.positions[key]={col,row};
 if(width){
  layoutDraft.widths.set(item.el.dataset.folder,width);
  item.el.classList.toggle('wide',width===2);
 }
 setHomeCell(item.el,{col,row},w,item.h);
 return true;
}

// Retain the last cell slightly beyond its midpoint to absorb finger jitter.
function snapHomeAxis(value,previous){
 return Math.abs(value-previous)<.58?previous:Math.round(value);
}
function edgeSpeed(top,bottom){
 const distance=Math.min(top,innerHeight-bottom);
 const proximity=Math.max(0,Math.min(1,1-distance/76));
 return (top<innerHeight-bottom?-1:1)*620*proximity*proximity;
}
let abortHomeGesture=null;
function addFolderResizeGrips(){
 const grid=$('folderGrid');
 for(const el of grid.querySelectorAll('[data-folder]')){
  const handle=document.createElement('span');
  handle.className='folder-resize-grip';
  handle.setAttribute('aria-label','Изменить ширину папки');
  el.append(handle);
 }
}
function beginHomeGesture(event){
 const el=event.target.closest('[data-layout-item]');
 if(!layoutDraft||layoutDraft.saving||!el||abortHomeGesture)return;
 const touch=event.type==='touchstart';
 if(touch?event.touches.length!==1:event.pointerType==='touch'||event.button!==0)return;
 const first=touch?event.touches[0]:event;
 const grid=$('folderGrid'),key=el.dataset.layoutItem;
 const origin=layoutDraft.positions[key],size=homeItemSize(el);
 if(!origin)return;
 const resize=!!event.target.closest('.folder-resize-grip');
 const listeners=new AbortController();
 const listen=(type,fn)=>window.addEventListener(type,fn,{capture:true,passive:false,signal:listeners.signal});
 let x=first.clientX,y=first.clientY,frame,timer,drag=null;
 function clear(){
  clearTimeout(timer);cancelAnimationFrame(frame);listeners.abort();
  abortHomeGesture=null;
  if(!drag)return;
  drag.preview.remove();
  el.classList.remove('dragging');
  el.style.transform='';
  // Keep the viewport anchored if the last tile would shorten the document.
  grid.style.minHeight=drag.keepHeight;
 }
 function update(time,scroll){
  const d=drag;
  const dx=x-first.clientX,dy=y-first.clientY;
  const top=d.rect.top+dy;
  const speed=resize||!scroll||Math.hypot(dx,dy)<5?0:edgeSpeed(top,top+d.rect.height);
  if(speed){
   // Keep empty rows reachable even when dragging the last tile.
   const bounds=grid.getBoundingClientRect();
   if(speed>0&&bounds.bottom<innerHeight+d.pitchY){
    grid.style.minHeight=(bounds.height+2*d.pitchY)+'px';
   }
   d.remainder+=speed*Math.min(40,time-d.last)/1000;
   const step=Math.trunc(d.remainder);
   d.remainder-=step;
   if(step)window.scrollBy(0,step);
  }
  d.last=time;
  const shift=d.gridTop-grid.getBoundingClientRect().top;
  if(resize){
   d.w=size.w===1?(dx>22?2:1):(dx< -22?1:2);
  }else{
   el.style.transform='translate3d('+dx+'px,'+(dy+shift)+'px,0)';
   d.col=snapHomeAxis(origin.col+dx/d.pitchX,d.col);
   d.row=snapHomeAxis(origin.row+(dy+shift)/d.pitchY,d.row);
  }
  if(d.col===d.lastCol&&d.row===d.lastRow&&d.w===d.lastWidth)return;
  d.lastCol=d.col;d.lastRow=d.row;d.lastWidth=d.w;
  d.valid=homeFits(d.occupied,d.col,d.row,d.w,size.h);
  d.preview.hidden=!d.valid;
  if(d.valid)setHomeCell(d.preview,d,d.w,size.h);
 }
 function tick(time){
  update(time,true);
  frame=requestAnimationFrame(tick);
 }
 function start(){
  if(!el.isConnected||!layoutDraft)return clear();
  const css=getComputedStyle(grid);
  const preview=document.createElement('div');
  preview.className='layout-drop-preview';
  drag={...origin,keepHeight:grid.style.minHeight,w:size.w,occupied:otherCells(getHomeItems(),key),preview,
   rect:el.getBoundingClientRect(),gridTop:grid.getBoundingClientRect().top,
   pitchX:parseFloat(css.gridTemplateColumns)+parseFloat(css.columnGap),
   pitchY:parseFloat(css.gridAutoRows)+parseFloat(css.rowGap),
   last:performance.now(),remainder:0};
  if(!resize)el.classList.add('dragging');
  grid.append(preview);
  update(drag.last,false);
  frame=requestAnimationFrame(tick);
 }
 function point(e){
  return touch?Array.from(e.changedTouches).find(t=>t.identifier===first.identifier):
   e.pointerId===first.pointerId?e:null;
 }
 function move(e){
  const p=point(e);if(!p)return;
  x=p.clientX;y=p.clientY;
  if(!drag){
   if(Math.hypot(x-first.clientX,y-first.clientY)>8)clear();
   return;
  }
  if(!e.cancelable&&touch)return clear();
  e.preventDefault();
 }
 function end(e){
  const p=point(e);if(!p)return;
  if(drag){
   e.preventDefault();
   x=p.clientX;y=p.clientY;
   update(performance.now(),false);
   if(drag.valid&&placeItem(key,drag.col,drag.row,resize?drag.w:undefined)){
    drag.keepHeight=Math.max(0,innerHeight-grid.getBoundingClientRect().top)+'px';
   }
  }
  clear();
 }
 abortHomeGesture=clear;
 listen(touch?'touchmove':'pointermove',move);
 listen(touch?'touchend':'pointerup',end);
 listen(touch?'touchcancel':'pointercancel',clear);
 listen('blur',clear);
 listen('pagehide',clear);
 listen('resize',clear);
 listen('touchstart',clear);
 if(resize)start();
 else timer=setTimeout(start,280);
}
$('folderGrid').addEventListener('touchstart',beginHomeGesture,{passive:true});
$('folderGrid').addEventListener('pointerdown',beginHomeGesture);
$('folderGrid').addEventListener('dragstart',e=>{if(layoutEditing)e.preventDefault()});

let objectActionType=null,objectActionId=null;
function openObjectActions(type,id){
 if(layoutEditing)return;
 objectActionType=type;objectActionId=id;
 const folder=type==='folder',photo=type==='photo';
 const item=(folder?db.folders:photo?db.photos:db.notes).find(x=>x.id===id);
 if(!item)return;
 const linked=photo&&db.notes.find(n=>n.id===item.noteId);
 const icon=$('objectActionIcon');
 icon.style.background=folder?item.color+'22':'var(--line)';
 if(photo){
  const thumb=document.createElement('img');thumb.alt='';displayPhoto(thumb,item);icon.replaceChildren(thumb);
 }else if(folder)icon.textContent=item.icon;
 else icon.innerHTML=serviceIcon('note');
 $('objectActionName').textContent=folder?item.name:photo?(linked?.title||item.name||'Фотография'):(item.title||'Без названия');
 $('objectActionCaption').textContent=folder?'Папка':photo?'Фотография':'Заметка';
 const actions=[
  ['edit','Редактировать',photo?'Открыть связанную заметку':''],
  ['move','Переместить',photo?'Изменить расположение':'Выбрать папку'],
  photo?['resize','Размер']:['color',folder?'Цвет и иконка':'Цвет']
 ];
 if(photo)actions.push(['replace','Заменить']);
 actions.push(['delete','Удалить',photo?'Фото и заметку в корзину':'']);
 workspaceList('objectActionList',actions,runObjectAction);
 applyLanguage();openModal('objectActionsModal');
}
function runObjectAction(action){
 const type=objectActionType,id=objectActionId;
 const photo=type==='photo'?db.photos.find(p=>p.id===id):null;
 const note=type==='note'?db.notes.find(n=>n.id===id):(photo?db.notes.find(n=>n.id===photo.noteId):null);
 closeModal('objectActionsModal');
 if(type==='folder'){
  if(action==='move')openMoveDialog(type,id);
  if(action==='delete'){editingFolder=id;openModal('confirmModal')}
  if(action==='edit'||action==='color'){
   editFolder(id);
   if(action==='color')$('iconTabs').scrollIntoView({block:'nearest'});
  }
  return;
 }
 if(!note&&!photo)return;
 if(action==='replace'){photoReplaceTarget=id;$('homePhotoInput').value='';$('homePhotoInput').click();return}
 if(action==='edit'){if(note)viewNote(note.id);return}
 if(action==='move'){
  if(type==='note'){openMoveDialog('note',id);return}
  if(photo){activePhotoId=id;currentFolder=photo.parentId??null;startLayoutEditing()}return;
 }
 if(action==='color'&&note){openNoteColorPicker('workspaceNote',note.color||'#B7DDBB');return}
 if(action==='resize'&&photo){openPhotoActions(id);return}
 if(action==='delete'){
  if(type==='note'){confirmNoteRemoval(id);return}
  if(note)return confirmNoteRemoval(note.id);
  if(photo)return trashPhoto(photo.id);
 }
}

function setLayoutMode(active){
 layoutEditing=active;
 for(const control of document.querySelectorAll('#breadcrumb,#searchBar,#searchToggle,#settingsBtn,#notesList,#fab,.bottom')){
  control.inert=layoutEditing;
 }
 render();
}
function startLayoutEditing(){
 if(layoutEditing||!storageReady)return;
 if(allMode||$('searchInput').value.trim()||$('calendarScreen').classList.contains('visible')){
  toast('Открой папку или раздел «Заметки» без поиска');return;
 }
 setLayoutMode(true);
 layoutDraft={positions:homePositions(getHomeItems()),widths:new Map(),saving:false};
 toast('Удерживай объект и перетаскивай. Для сохранения нажми «Готово»');
}
function leaveLayout(){
 abortHomeGesture?.();
 layoutDraft=null;
 $('folderGrid').style.minHeight='';
 closeModal('layoutCancelConfirmModal');
 setLayoutMode(false);
}
async function finishLayoutEditing(){
 if(!layoutDraft||layoutDraft.saving)return;
 abortHomeGesture?.();
 layoutDraft.saving=true;
 const key=homeKey(),slots=db.homeSlots,order=db.homeOrder;
 const originals=[];
 for(const folder of db.folders){
  if(!layoutDraft.widths.has(folder.id))continue;
  originals.push([folder,folder.tileWidth]);
  folder.tileWidth=layoutDraft.widths.get(folder.id);
 }
 db.homeSlots={...slots,[key]:{...slots?.[key],...layoutDraft.positions}};
 db.homeOrder={...order,[key]:getHomeItems().map(item=>item.key)};
 let saved=false;
 try{saved=await save()}catch(e){console.error('Layout save failed',e)}
 if(!saved){
  db.homeSlots=slots;db.homeOrder=order;
  for(const [folder,width] of originals){
   if(width===undefined)delete folder.tileWidth;
   else folder.tileWidth=width;
  }
  layoutDraft.saving=false;
  toast('Не удалось сохранить расположение. Повтори попытку');return;
 }
 leaveLayout();toast('Расположение сохранено');
}
function requestCancelLayoutEditing(){
 if(!layoutDraft||layoutDraft.saving)return;
 abortHomeGesture?.();
 openModal('layoutCancelConfirmModal');
}
function cancelLayoutEditing(){
 if(!layoutDraft||layoutDraft.saving)return;
 leaveLayout();toast('Исходное расположение восстановлено');
}
function handleLayoutBack(){
 if(!layoutEditing)return false;
 if(abortHomeGesture)abortHomeGesture();
 else if($('layoutCancelConfirmModal').classList.contains('show'))closeModal('layoutCancelConfirmModal');
 else requestCancelLayoutEditing();
 return true;
}
$('layoutModeButton').onclick=()=>layoutEditing?finishLayoutEditing():startLayoutEditing();
$('layoutEditToggle').onclick=()=>layoutEditing?finishLayoutEditing():startLayoutEditing();
$('layoutDoneButton').onclick=finishLayoutEditing;
$('layoutCancelButton').onclick=requestCancelLayoutEditing;
$('layoutCancelContinue').onclick=()=>closeModal('layoutCancelConfirmModal');
$('layoutCancelConfirm').onclick=cancelLayoutEditing;
