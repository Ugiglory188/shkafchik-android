// All editing commands act on the same WebView editing host.
const textHost=$('noteEditor');
const textHistory=(()=>{
 const past=[],future=[];
 let typing=0,applying=false;
 function position(node,offset){
  const path=[];
  while(node!==textHost){
   if(!node?.parentNode)return null;
   path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes,node));
   node=node.parentNode;
  }
  return {path,offset};
 }
 function snapshot(){
  const r=savedEditorRange;
  return {html:contentMarkup(),files:editorAttachments.slice(),top:$('paperScroll').scrollTop,
    start:r&&position(r.startContainer,r.startOffset),end:r&&position(r.endContainer,r.endOffset)};
 }
 function same(a,b){
  return a?.html===b.html&&a.files.length===b.files.length&&a.files.every((file,i)=>file===b.files[i]);
 }
 function update(){
  for(const b of document.querySelectorAll('[data-history]')){
   b.disabled=!(b.dataset.history==='undo'?past:future).length;
  }
 }
 function push(stack,state){
  stack.push(state);
  let size=0;
  for(let i=stack.length-1;i>=0;i--){
   size+=stack[i].html.length;
   if(i<stack.length-1&&(size>6000000||stack.length-i>50)){stack.splice(0,i+1);break}
  }
 }
 function before(group=false){
  if(applying)return;
  const now=Date.now(),skip=group&&now-typing<800;
  typing=group?now:0;
  if(skip)return;
  rememberEditorSelection();
  const state=snapshot();
  if(!same(past[past.length-1],state))push(past,state);
  future.length=0;update();
 }
 function change(fn){
  restoreEditorSelection();
  rememberEditorSelection();
  const old=snapshot();
  typing=0;applying=true;
  // Only the pre-command state belongs in undo history. Observe synchronous
  // DOM changes instead of serializing a second copy of the entire book.
  const observer=new MutationObserver(()=>{});
  observer.observe(textHost,{subtree:true,childList:true,characterData:true,attributes:true});
  let changed=false;
  try{fn()}finally{
   changed=observer.takeRecords().length>0;
   observer.disconnect();applying=false;
  }
  rememberEditorSelection();
  if(changed||old.files.length!==editorAttachments.length||old.files.some((f,i)=>f!==editorAttachments[i])){
   push(past,old);future.length=0;update();scheduleAutoSave();
  }
  scheduleCaretFollow();
 }
 function point(p){
  const node=p.path.reduce((n,i)=>n.childNodes[i],textHost);
  return [node,p.offset];
 }
 function step(undo){
  const stack=undo?past:future;
  if(!stack.length)return;
  typing=0;
  const current=snapshot();
  let state=stack.pop();
  while(stack.length&&same(state,current))state=stack.pop();
  if(same(state,current)){update();return}
  push(undo?future:past,current);
  editorAttachments=state.files.slice();
  textHost.innerHTML=state.html;
  renderAttachments();refreshContent();
  selectedEditorImage=null;updateImageControls();
  const range=new Range();
  try{range.setStart(...point(state.start));range.setEnd(...point(state.end))}
  catch{range.selectNodeContents(textHost);range.collapse(false)}
  savedEditorRange=range;
  restoreEditorSelection();$('paperScroll').scrollTop=state.top;
  rememberEditorSelection();scheduleAutoSave();update();scheduleCaretFollow();
 }
 return {before,change,step,reset(){past.length=future.length=typing=0;update()}};
})();
function resetTextTools(){
 textHistory.reset();
 $('typeSize').value='';
 $('startAt').value=1;
}
function normalizeListBlock(){
 const heading=rangeElement()?.closest('h1,h2,h3');
 if(heading&&textHost.contains(heading)){
  document.execCommand('formatBlock',false,'p');
  rememberEditorSelection();
 }
}
function textCommand(command,value=null){
 textHistory.change(()=>{
  if(command==='insertUnorderedList')normalizeListBlock();
  document.execCommand(command,false,value);
 });
}
for(const b of document.querySelectorAll('[data-history]')){
 b.onclick=()=>{paperMenu(false);textHistory.step(b.dataset.history==='undo')};
}
for(const b of $('editorToolbar').querySelectorAll('[data-cmd]')){
 b.onclick=()=>{textCommand(b.dataset.cmd);paperTray()};
}
for(const b of $('paperPanels').querySelectorAll('[data-style]')){
 b.onclick=()=>{textCommand('formatBlock',b.dataset.style);paperTray()};
}
$('typeSize').onchange=e=>{
 if(e.target.value)textCommand('fontSize',e.target.value);
 e.target.value='';paperTray();
};
function rangeElement(range=savedEditorRange){
 const node=range?.startContainer;
 return node?.nodeType===3?node.parentElement:node;
}
function orderedList(){
 const start=Number($('startAt').value);
 if(!$('startAt').value||!Number.isInteger(start)||Math.abs(start)>2147483647){
  toast('Введи целое число');return;
 }
 textHistory.change(()=>{
  let list=rangeElement()?.closest('ol');
  if(!list){
   normalizeListBlock();
   const previous=new Set(textHost.querySelectorAll('ol'));
   document.execCommand('insertOrderedList',false,null);
   rememberEditorSelection();
   list=rangeElement()?.closest('ol');
   if(!list)list=[...textHost.querySelectorAll('ol')].find(el=>!previous.has(el));
   if(!list&&savedEditorRange)list=[...textHost.querySelectorAll('ol')].find(n=>savedEditorRange.intersectsNode(n));
  }
  if(list)list.start=start;
 });
 paperTray();
}
$('setStart').onclick=orderedList;
$('numberList').onclick=()=>{
 if(rangeElement()?.closest('ol')){textCommand('insertOrderedList');paperTray()}
 else orderedList();
};
$('checklistBtn').onclick=()=>{
 textHistory.change(()=>{
  const range=getSelection().rangeCount?getSelection().getRangeAt(0):null;
  const current=rangeElement()?.closest('.check-row');
  if(current){
   const row=makeChecklistRow();
   current.after(row);focusChecklistText(row.lastChild);return;
  }
  normalizeListBlock();
  // Use the browser to split paragraphs, keeping unselected text and inline styles.
  const existing=new Set(textHost.querySelectorAll('ul'));
  if(!rangeElement()?.closest('ul'))document.execCommand('insertUnorderedList');
  const selection=getSelection();
  const active=selection.rangeCount?selection.getRangeAt(0):range;
  const lists=[...textHost.querySelectorAll('ul')].filter(list=>!existing.has(list)||active?.intersectsNode(list));
  const chosen=new Set([...textHost.querySelectorAll('li')].filter(li=>active?.intersectsNode(li)));
  if(!chosen.size)for(const list of lists)for(const child of list.children)chosen.add(child);
  let last;
  for(const list of lists.filter(el=>!el.parentElement.closest('ul'))){
   const out=document.createDocumentFragment();
   let rest=null;
   for(const child of [...list.children]){
    if(!chosen.has(child)){
     if(!rest){rest=list.cloneNode(false);out.append(rest)}
     rest.append(child);continue;
    }
    const row=makeChecklistRow();
    row.lastChild.append(...child.childNodes);
    out.append(row);last=row;rest=null;
   }
   list.replaceWith(out);
  }
  if(!last){last=makeChecklistRow();textHost.append(last)}
  focusChecklistText(last.lastChild);
 });
 paperTray();
};
function taskEnter(e){
 const sel=getSelection();
 if(!sel.rangeCount||e.isComposing)return false;
 const range=sel.getRangeAt(0),text=rangeElement(range)?.closest('.check-text');
 if(!text||!textHost.contains(text)||!text.contains(range.endContainer))return false;
 if(!e.cancelable)return false;
 e.preventDefault();
 textHistory.change(()=>{
  const row=text.closest('.check-row');
  if(!text.textContent.trim()&&!text.querySelector('img')){
   const p=document.createElement('p');p.append(document.createElement('br'));row.replaceWith(p);
   const r=new Range();r.setStart(p,0);r.collapse(true);sel.removeAllRanges();sel.addRange(r);
  }else{
   range.deleteContents();
   const tail=range.cloneRange();tail.setEnd(text,text.childNodes.length);
   const next=makeChecklistRow();
   next.lastChild.append(tail.extractContents());
   row.after(next);
   const r=new Range();r.setStart(next.lastChild,0);r.collapse(true);sel.removeAllRanges();sel.addRange(r);
  }
 });
 return true;
}
textHost.addEventListener('beforeinput',e=>{
 if(e.inputType==='insertParagraph'&&taskEnter(e))return;
 if(['historyUndo','historyRedo'].includes(e.inputType)&&e.cancelable){
  e.preventDefault();textHistory.step(e.inputType==='historyUndo');return;
 }
 textHistory.before(['insertText','deleteContentBackward','insertCompositionText'].includes(e.inputType));
});
textHost.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey)taskEnter(e);
 if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
  e.preventDefault();textHistory.step(e.key.toLowerCase()==='z'&&!e.shiftKey);
 }
});
textHost.addEventListener('click',e=>{
 if(e.target.matches('input[type=checkbox]'))textHistory.before();
},true);

const paperPalettes={};
function prepareTextTray(name){
 if(paperPalettes[name])paperPalettes[name]();
 if(name==='lists')$('startAt').value=rangeElement()?.closest('ol')?.start??1;
}
for(const [name,cmd,indicator,defaults] of [
 ['ink','foreColor','paperInk',['#bf4953','#be7028','#368664','#347dc4','#9263bf','#b4548a']],
 ['marker','hiliteColor','paperMarker',['#ffe999','#ffc295','#f9b5ce','#bce6b7','#badffa','#dac5f7']]
]){
 const tray=document.querySelector('[data-tray="'+name+'"]');
 const key='paper.palette.'+name;
 const valid=color=>/^#[\da-f]{6}$/i.test(color);
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
 const colors={base:defaults};
 for(const group of ['stars','recent']){
  colors[group]=Array.isArray(saved[group])?saved[group].filter(valid):[];
 }
 let tab='base',color=colors.recent[0]||defaults[0];
 function saveColors(){
  try{localStorage.setItem(key,JSON.stringify({stars:colors.stars,recent:colors.recent}))}
  catch{toast('Не удалось сохранить палитру')}
 }
 tray.innerHTML=`
  <div class="formatRow swatches"></div>
  <div class="formatRow paletteTabs"><button data-tab="base">Палитра</button><button data-tab="stars">Избранные</button><button data-tab="recent">Недавние</button></div>
  <div class="formatRow paletteEdit">
   <input type="color" aria-label="Выбрать оттенок">
   <input type="text" maxlength="7" placeholder="#123ABC" aria-label="Код HEX" spellcheck="false" autocomplete="off">
   <button class="favorite" aria-label="Избранное"></button><button class="applyColor">Применить</button>
  </div>`;
 const swatches=tray.querySelector('.swatches'),picker=tray.querySelector('[type=color]'),
       hex=tray.querySelector('[type=text]'),favorite=tray.querySelector('.favorite');
 function refresh(){
  picker.value=hex.value=color;
  favorite.textContent=colors.stars.includes(color)?'★':'☆';
  for(const b of tray.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  swatches.replaceChildren();
  if(!colors[tab].length){
   const help=document.createElement('small');
   help.textContent=tab==='stars'?'Выбери цвет и нажми ☆':'Здесь появятся цвета';
   swatches.append(help);
  }
  for(const item of [...colors[tab],null]){
   const b=document.createElement('button'),dot=document.createElement('span');
   dot.className='dot';
   if(item)dot.style.background=item;
   else dot.textContent='⊘';
   b.append(dot);
   b.setAttribute('aria-label',item||'Сбросить');
   b.setAttribute('aria-pressed',String($(indicator).dataset.color===item));
   b.onclick=()=>apply(item);
   swatches.append(b);
  }
 }
 function apply(value){
  if(value){
   color=value;
   colors.recent=[value,...colors.recent.filter(v=>v!==value)].slice(0,6);
   saveColors();
  }
  textCommand(cmd,value||(name==='marker'?'transparent':getComputedStyle(textHost).color));
  $(indicator).style.setProperty('--swatch',value||'currentColor');
  $(indicator).dataset.color=value||'';
  refresh();paperTray();
 }
 for(const b of tray.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;refresh()};
 picker.oninput=()=>{color=picker.value;refresh()};
 function readHex(){
  const code=hex.value.trim().toLowerCase().replace(/^#?/,'#');
  if(!valid(code)){toast('Укажи цвет в формате #123ABC');return false}
  color=code;return true;
 }
 hex.oninput=()=>{
  const code=hex.value.toLowerCase().replace(/^#?/,'#');
  if(valid(code)){picker.value=color=code;favorite.textContent=colors.stars.includes(color)?'★':'☆'}
 };
 favorite.onclick=()=>{
  if(!readHex())return;
  if(colors.stars.includes(color))colors.stars=colors.stars.filter(v=>v!==color);
  else colors.stars.unshift(color);
  saveColors();tab='stars';refresh();
 };
 tray.querySelector('.applyColor').onclick=()=>{if(readHex())apply(color)};
 paperPalettes[name]=refresh;refresh();
}
