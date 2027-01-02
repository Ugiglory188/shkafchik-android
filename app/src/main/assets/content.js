// Large originals never enter editable HTML or the undo stack.
paperBlocks.register('table','.tableBox');
let activeCell=null,activePicture=null;
const pauseUI=()=>new Promise(resolve=>setTimeout(resolve,0));
function cleanContent(host){
 const copy=host.cloneNode(true);
 copy.querySelectorAll('img[data-asset]').forEach(img=>img.removeAttribute('src'));
 copy.querySelectorAll('.activeCell,.selected-image').forEach(el=>el.classList.remove('activeCell','selected-image'));
 return copy;
}
function contentMarkup(){
 if(!textHost.querySelector('img[data-asset],.activeCell,.selected-image'))return textHost.innerHTML;
 return cleanContent(textHost).innerHTML;
}
function activeAttachments(){
 if(!editorAttachments.some(f=>f.inline))return editorAttachments.slice();
 const keep=new Set([...textHost.querySelectorAll('img[data-asset]')].map(img=>img.dataset.asset));
 return editorAttachments.filter(item=>!item.inline||keep.has(item.assetId));
}
function imageSource(img){
 const item=editorAttachments.find(a=>a.assetId===img.dataset.asset&&a.inline);
 if(item)return item;
 if(img.src.startsWith('data:image/'))return {data:img.src,name:img.alt||'Фото'};
 throw Error('Нет оригинала');
}
const shown=new Map(),visiblePics=new Set(),nearPage=new Set();
let loadingPics=false;
function unloadImage(img){
 visiblePics.delete(img);nearPage.delete(img);
 if(shown.has(img)){
  URL.revokeObjectURL(shown.get(img));shown.delete(img);
  img.removeAttribute('src');
 }
}
async function loadVisible(){
 if(loadingPics)return;
 loadingPics=true;
 while(visiblePics.size){
  const img=visiblePics.values().next().value;
  visiblePics.delete(img);
  if(!img.isConnected||shown.has(img))continue;
  try{
   const bytes=await documentBytes(imageSource(img));
   if(!nearPage.has(img)||!img.isConnected||!$('noteModal').classList.contains('show'))continue;
   const url=URL.createObjectURL(bytes);
   shown.set(img,url);
   img.src=url;
   await img.decode();
   if(img.naturalWidth)img.style.aspectRatio=img.naturalWidth+' / '+img.naturalHeight;
  }catch{if(img.isConnected)img.alt='Не удалось показать фото'}
 }
 loadingPics=false;
}
const picObserver=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(isIntersecting){nearPage.add(target);visiblePics.add(target)}else unloadImage(target);
 }
 loadVisible();
},{root:$('paperScroll'),rootMargin:'420px 0px'});
function watchImages(){
 for(const img of shown.keys())if(!textHost.contains(img))unloadImage(img);
 textHost.querySelectorAll('img[data-asset]').forEach(img=>picObserver.observe(img));
}
function releaseDocumentImages(){
 picObserver.disconnect();visiblePics.clear();nearPage.clear();
 for(const img of shown.keys())unloadImage(img);
}
new MutationObserver(()=>{
 if(!$('noteModal').classList.contains('show'))releaseDocumentImages();
}).observe($('noteModal'),{attributes:true,attributeFilter:['class']});
function refreshContent(){
 hideContentTools();releaseDocumentImages();
 watchImages();
}
function hideContentTools(){
 activeCell?.classList.remove('activeCell');activeCell=null;activePicture=null;
 $('objectStrip').hidden=true;
 selectedEditorImage?.classList.remove('selected-image');selectedEditorImage=null;updateImageControls();
}
function dismissContent(){
 if(!$('original').hidden){closeOriginal();return true}
 if(!$('objectDialog').hidden){cancelForm();return true}
 if(!$('objectStrip').hidden){hideContentTools();return true}
 return false;
}
function caret(node,end=false){
 textHost.focus({preventScroll:true});
 const range=new Range();range.selectNodeContents(node);range.collapse(!end);
 getSelection().removeAllRanges();getSelection().addRange(range);
 rememberEditorSelection();
}
function insertBlocks(nodes){
 const range=getSelection().rangeCount?getSelection().getRangeAt(0):null;
 let parent=textHost,next=null;
 if(range&&textHost.contains(range.commonAncestorContainer)){
  range.collapse(true);
  const cell=rangeElement(range)?.closest('td');
  if(cell)parent=cell;
  let block=range.startContainer;
  if(block===parent)next=parent.childNodes[range.startOffset]||null;
  else{
   while(block.parentNode!==parent&&block.parentNode)block=block.parentNode;
   if(block.parentNode===parent){
    if(block.matches?.('figure,.tableBox,[contenteditable=false]'))next=block.nextSibling;
    else{
     const tail=range.cloneRange();tail.setEndAfter(block);
     const after=tail.extractContents();
     next=block.nextSibling;
     if(after.textContent||after.querySelector('img,hr,table')){
      const first=after.firstChild;parent.insertBefore(after,next);next=first;
     }
     if(!block.textContent&&!block.querySelector?.('img,hr,table'))block.remove();
    }
   }
  }
 }
 for(const node of nodes)parent.insertBefore(node,next);
 const p=document.createElement('p');p.append(document.createElement('br'));
 parent.insertBefore(p,next);caret(p);
}
function figureFor(item){
 const fig=document.createElement('figure');fig.contentEditable='false';
 const img=document.createElement('img');img.dataset.asset=item.assetId;
 img.alt=item.name;img.decoding='async';img.style.width='100%';img.style.aspectRatio='4 / 3';
 fig.append(img);return fig;
}
async function importDocuments(files,photos){
 if(!files.length||pendingFiles)return;
 pendingFiles++;
 const saved=savedEditorRange?.cloneRange();
 const items=[];
 try{
  for(const file of files){
   paperStatus('Загрузка '+(items.length+1)+' / '+files.length);
   const inline=photos||file.type.startsWith('image/');
   const item={name:file.name,type:file.type||'application/octet-stream',size:file.size,
    assetId:crypto.getRandomValues(new Uint32Array(4)).join('-'),inline};
   item.assetKey=await putDocumentAsset(file);
   items.push(item);await pauseUI();
  }
  savedEditorRange=saved;
  textHistory.change(()=>{
   editorAttachments.push(...items);
   const figures=items.filter(i=>i.inline).map(figureFor);
   if(figures.length)insertBlocks(figures);
   renderAttachments();watchImages();
  });
 }catch(e){toast('Не удалось добавить файлы. Проверь свободное место.');paperStatus('Файлы не добавлены')}
 finally{pendingFiles--}
 if(editorDirty)await persistNote(true);
}
for(const [button,field] of [['imageBtn','imageInput'],['attachBtn','fileInput']]){
 $(button).onclick=()=>{rememberEditorSelection();paperTray();$(field).click()};
 $(field).onchange=e=>{
  const files=Array.from(e.target.files||[]);e.target.value='';
  importDocuments(files,field==='imageInput');
 };
}
function renderAttachments(){
 const list=$('attachmentList');list.replaceChildren();
 editorAttachments.forEach((item,i)=>{
  if(item.inline)return;
  const row=document.createElement('div'),title=document.createElement('span'),info=document.createElement('small');
  row.className='docFile';title.textContent=item.name;
  const size=item.size??Math.floor((item.data?.split(',')[1]?.length||0)*.75);
  const type=item.name?.includes('.')?item.name.split('.').pop().toUpperCase():item.type;
  info.textContent=(type||'Файл')+' · '+(size>=1048576?(size/1048576).toFixed(1)+' МБ':size>=1024?Math.ceil(size/1024)+' КБ':size+' Б');
  title.append(info);row.append(title);
  for(const [action,label] of [['open','Открыть'],['save','Скачать'],['remove','×']]){
   const b=document.createElement('button');b.dataset.file=action;b.textContent=label;
   b.setAttribute('aria-label',action==='remove'?'Удалить файл':label);
   b.onclick=()=>{
    if(action==='remove')textHistory.change(()=>{editorAttachments.splice(i,1);renderAttachments()});
    else sendDocument(item,action);
   };
   row.append(b);
  }
  list.append(row);
 });
}
let sending=false;
async function sendDocument(item,action){
 if(sending)return;
 sending=true;let started=false;
 try{
  const bytes=await documentBytes(item);
  if(!window.AndroidAPI?.startFile){
   const a=document.createElement('a');a.download=item.name;a.href=URL.createObjectURL(bytes);
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return;
  }
  if(!AndroidAPI.startFile(item.name,bytes.type||item.type))throw Error();
  started=true;
  for(let i=0;i<bytes.size;i+=196608){
   const chunk=await asDataURL(bytes.slice(i,i+196608));
   if(!AndroidAPI.fileChunk(chunk.split(',')[1]))throw Error();
  }
  AndroidAPI.finishFile(action);
 }catch{if(started)AndroidAPI.finishFile('cancel');toast('Не удалось передать файл')}
 finally{sending=false}
}
let formAction=null;
function cancelForm(){
 $('objectDialog').hidden=true;formAction=null;
}
function askObject(title,fields,callback){
 rememberEditorSelection();paperTray();
 $('objectTitle').textContent=title;
 $('objectFields').replaceChildren();
 for(const [name,value,type='text'] of fields){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=name;input.type=type;input.value=value;
  if(type==='number'){input.required=true;input.min=1;input.step=1}
  label.append(input);$('objectFields').append(label);
 }
 formAction=callback;$('objectDialog').hidden=false;
}
$('objectCancel').onclick=cancelForm;
$('objectForm').onsubmit=e=>{
 e.preventDefault();
 const values=[...$('objectFields').querySelectorAll('input')].map(i=>i.type==='number'?i.valueAsNumber:i.value.trim());
 const fn=formAction;cancelForm();fn(...values);
};

function makeCell(row,index=-1){
 const td=row.insertCell(index);td.append(document.createElement('br'));return td;
}
function tableWidth(table){
 table.style.width=[...table.querySelectorAll(':scope > colgroup > col')].reduce((sum,col)=>sum+parseFloat(col.style.width),0)+'px';
}
function newColumn(width=132){
 const col=document.createElement('col');col.style.width=width+'px';return col;
}
$('newTable').onclick=()=>askObject('Новая таблица',[['Строки',3,'number'],['Столбцы',3,'number']],async(rows,cols)=>{
 if(!Number.isSafeInteger(rows*cols)||rows*cols>100000||rows<1||cols<1){toast('Таблица слишком велика для редактора');return}
 if(rows*cols>3000&&!confirm('Большая таблица может замедлить ввод. Продолжить?'))return;
 const box=document.createElement('div'),t=document.createElement('table'),group=document.createElement('colgroup');
 box.className='tableBox';box.append(t);t.append(group);
 pendingFiles++;
 try{
  for(let i=0;i<cols;i++)group.append(newColumn());
  for(let r=0;r<rows;r++){
   const row=t.insertRow();
   for(let i=0;i<cols;i++)makeCell(row);
   if(r%50===49)await pauseUI();
  }
  tableWidth(t);
  textHistory.change(()=>{insertBlocks([box]);caret(t.rows[0].cells[0])});
  selectObject(t.rows[0].cells[0]);
 }finally{pendingFiles--}
});
function selectObject(target){
 const cell=target.closest('td'),picture=target.closest('img');
 hideContentTools();
 if($('noteModal').classList.contains('reading'))return;
 if(!picture&&!cell)return;
 activePicture=picture;activeCell=picture?null:cell;
 activeCell?.classList.add('activeCell');
 if(picture){
  selectedEditorImage=picture;picture.classList.add('selected-image');updateImageControls();
 }
 $('objectStrip').hidden=false;
 $('pictureOps').hidden=!picture;$('tableOps').hidden=!!picture;
 if(picture)$('pictureOps').scrollLeft=0;
}
$('objectStrip').onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()};
function operateTable(action,value){
 const cell=activeCell;
 if(!cell?.isConnected)return;
 const row=cell.parentElement,t=row.closest('table'),box=t.closest('.tableBox')||t,i=cell.cellIndex,j=row.rowIndex;
 if(action==='width'&&!value){
  askObject('Ширина столбца',[['Пиксели',Math.round(cell.getBoundingClientRect().width),'number']],v=>operateTable('width',Math.max(36,v)));
  return;
 }
 const remove=action==='remove'||action==='row-'&&t.rows.length===1||action==='col-'&&row.cells.length===1;
 if((remove||action.endsWith('-'))&&!confirm(remove?'Удалить таблицу?':'Удалить вместе с содержимым?'))return;
 textHistory.change(()=>{
  if(remove){box.remove();hideContentTools();return}
  let group=t.querySelector(':scope > colgroup');
  if(!group){group=document.createElement('colgroup');t.prepend(group)}
  while(group.children.length<row.cells.length)group.append(newColumn());
  if(action==='row+'){
   const added=t.insertRow(j+1);
   for(let k=0;k<row.cells.length;k++)makeCell(added);
  }
  if(action==='row-')t.deleteRow(j);
  if(action==='col+'){
   group.children[i].after(newColumn());
   for(const r of t.rows)makeCell(r,i+1);
  }
  if(action==='col-'){group.children[i].remove();for(const r of t.rows)r.deleteCell(i)}
  if(action==='width')group.children[i].style.width=value+'px';
  if(action==='color'||action==='clear'){
   cell.style.backgroundColor=value||'';
   const rgb=value?.slice(1).match(/../g).map(s=>parseInt(s,16));
   cell.style.color=rgb?(.299*rgb[0]+.587*rgb[1]+.114*rgb[2]>145?'#151515':'#fff'):'';
  }
  tableWidth(t);
  const next=t.rows[Math.min(j,t.rows.length-1)].cells[Math.min(i,t.rows[0].cells.length-1)];
  selectObject(next);caret(next);
 });
}
$('tableOps').onclick=e=>{const action=e.target.closest('button')?.dataset.table;if(action)operateTable(action)};
$('cellColor').onchange=e=>operateTable('color',e.target.value);
function figureWrapper(img){
 if(img.closest('figure'))return img.closest('figure');
 const fig=document.createElement('figure');fig.contentEditable='false';img.before(fig);fig.append(img);return fig;
}
$('pictureOps').onclick=e=>{
 const action=e.target.closest('button')?.dataset.pic,img=activePicture;
 if(!img?.isConnected||!action)return;
 if(action==='zoom')return showOriginal(img);
 if(action==='caption')return askObject('Подпись к фото',[['Текст',img.closest('figure')?.querySelector('figcaption')?.textContent||'']],value=>{
  textHistory.change(()=>{
   const fig=figureWrapper(img);
   fig.querySelector('figcaption')?.remove();
   if(value){const el=document.createElement('figcaption');el.textContent=value;fig.append(el)}
  });
 });
 textHistory.change(()=>{
  const fig=figureWrapper(img);
  if(action==='remove'){fig.remove();hideContentTools();watchImages();return}
  if(action==='up')fig.previousSibling?.before(fig);
  else if(action==='down')fig.nextSibling?.after(fig);
  else fig.style.textAlign=action;
  fig.scrollIntoView({block:'nearest'});
 });
};
textHost.addEventListener('click',e=>{
 const link=e.target.closest('a');
 if(link){
  e.preventDefault();
  if(/^https?:$/i.test(link.protocol)&&confirm('Открыть ссылку? '+link.href)){
   if(window.AndroidAPI?.visitLink)AndroidAPI.visitLink(link.href);
   else window.open(link.href,'_blank','noopener,noreferrer');
  }
  return;
 }
 if(e.target.tagName==='IMG'&&$('noteModal').classList.contains('reading'))return showOriginal(e.target);
 selectObject(e.target);
});
textHost.addEventListener('dblclick',e=>{if(e.target.tagName==='IMG')showOriginal(e.target)});
$('addDivider').onclick=()=>textCommand('insertHorizontalRule');
for(const [id,tag] of [['addQuote','blockquote'],['addCode','pre']]){
 $(id).onclick=()=>{paperTray();textCommand('formatBlock',tag)};
}
$('addLink').onclick=()=>askObject('Гиперссылка',[['Адрес','https://'],['Текст',savedEditorRange?.toString()||'']],(address,label)=>{
 let url;
 try{url=new URL(address);if(!['http:','https:'].includes(url.protocol))throw Error()}
 catch{toast('Укажи адрес http или https');return}
 textHistory.change(()=>{
  const a=document.createElement('a');a.href=url.href;a.textContent=label||address;
  const range=getSelection().getRangeAt(0);
  range.deleteContents();range.insertNode(a);
  range.setStartAfter(a);range.collapse(true);getSelection().removeAllRanges();getSelection().addRange(range);
 });
});
const viewer=$('original'),large=viewer.querySelector('img'),pointers=new Map();
let zoom=1,panX=0,panY=0,viewItem=null;
function scaleImage(factor){
 zoom=Math.max(1,Math.min(10,zoom*factor));
 const x=viewer.clientWidth*(zoom-1)/2,y=viewer.clientHeight*(zoom-1)/2;
 panX=Math.max(-x,Math.min(x,panX));panY=Math.max(-y,Math.min(y,panY));
 large.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoom+')';
}
async function showOriginal(img){
 try{
  if(!viewer.hidden)return;
  const item=imageSource(img);viewItem=item;
  const blob=await documentBytes(item);
  if(viewItem!==item||!$('noteModal').classList.contains('show'))return;
  document.activeElement?.blur();
  large.src=URL.createObjectURL(blob);viewer.hidden=false;
  zoom=1;scaleImage(1);window.AndroidAPI?.readingMode?.(true);
 }catch{toast('Не удалось открыть фото')}
}
function closeOriginal(){
 viewer.hidden=true;viewItem=null;pointers.clear();URL.revokeObjectURL(large.src);large.removeAttribute('src');
 window.AndroidAPI?.readingMode?.($('noteModal').classList.contains('reading'));
}
viewer.onclick=e=>{
 const cmd=e.target.dataset.zoom;
 if(cmd==='close')closeOriginal();
 if(cmd==='in'||cmd==='out')scaleImage(cmd==='in'?1.5:1/1.5);
 if(cmd==='save'&&viewItem)sendDocument(viewItem,'save');
};
viewer.onpointerdown=e=>{
 if(e.target.closest('button'))return;
 viewer.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);
};
viewer.onpointermove=e=>{
 const prev=pointers.get(e.pointerId);if(!prev)return;
 const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
 if(other){
  const distance=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
  scaleImage(distance(e)/Math.max(1,distance(prev)));
 }else{panX+=e.clientX-prev.clientX;panY+=e.clientY-prev.clientY;scaleImage(1)}
 pointers.set(e.pointerId,e);
};
viewer.onpointerup=viewer.onpointercancel=e=>pointers.delete(e.pointerId);
