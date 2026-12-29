function convertTypedMarkerToList(ordered,startNumber=1){
 const editor=$('noteEditor'),sel=window.getSelection();
 if(!sel || !sel.rangeCount)return;
 let node=sel.getRangeAt(0).startContainer;
 let block=node.nodeType===Node.TEXT_NODE?node.parentElement:node;
 block=block.closest('#noteEditor p,#noteEditor div');
 if(!block && (node===editor || editor.contains(node))){
   block=document.createElement('div');
   if(node===editor){while(editor.firstChild)block.appendChild(editor.firstChild);editor.appendChild(block);}
   else{node.parentNode.insertBefore(block,node);block.appendChild(node);}
 }
 if(!block || block.classList.contains('check-row'))return;
 const listTag=ordered?'OL':'UL',prev=block.previousElementSibling;
 let list=null;
 if(prev && prev.tagName===listTag)list=prev;
 else{
   list=document.createElement(listTag);
   if(ordered)list.setAttribute('start',String(Math.max(1,startNumber||1)));
   block.parentNode.insertBefore(list,block);
 }
 const li=document.createElement('li');
 while(block.firstChild)li.appendChild(block.firstChild);
 list.appendChild(li);block.remove();
 if(list.nextElementSibling && list.nextElementSibling.tagName===listTag){
   const following=list.nextElementSibling;
   while(following.firstChild)list.appendChild(following.firstChild);
   following.remove();
 }
 const r=document.createRange();r.selectNodeContents(li);r.collapse(false);
 sel.removeAllRanges();sel.addRange(r);savedEditorRange=r.cloneRange();
}
$('noteEditor').addEventListener('input',()=>{
 rememberEditorSelection();
 // Markdown-like shortcuts: "1. " starts an ordered list; "- " or "* " starts bullets.
 const sel=window.getSelection();
 if(sel && sel.rangeCount){
   const r=sel.getRangeAt(0), node=r.startContainer, offset=r.startOffset;
   if(node.nodeType===Node.TEXT_NODE && offset===node.textContent.length){
     const prefix=node.textContent.slice(0,offset);
     const match=prefix.match(/(^|\n)(\s*)(\d+\.|[-*])\s$/);
     if(match){
       const marker=match[0];
       node.deleteData(offset-marker.length,marker.length);
       const ordered=/\d+\.$/.test(match[3]);
       const startNumber=ordered?parseInt(match[3],10):1;
       convertTypedMarkerToList(ordered,startNumber);
       rememberEditorSelection();
     }
   }
 }
 scheduleAutoSave();
});
// Keep checkbox state in the editor HTML itself; innerHTML is what autosave persists.
$('noteEditor').addEventListener('change',e=>{
 const box=e.target;
 if(box&&box.matches('input[type=checkbox]')){
  if(box.checked)box.setAttribute('checked','checked');else box.removeAttribute('checked');
  scheduleAutoSave();
 }
},true);
$('noteEditor').addEventListener('click',e=>{
 const box=e.target;
 if(box&&box.matches('input[type=checkbox]')){
  box.toggleAttribute('checked',box.checked);
  scheduleAutoSave();
 }
});
$('noteEditor').addEventListener('keyup',rememberEditorSelection);
$('noteEditor').addEventListener('mouseup',rememberEditorSelection);
$('noteEditor').addEventListener('touchend',()=>setTimeout(rememberEditorSelection,0));
function keepNoteEditorAboveKeyboard(){
 const modal=$('noteModal');if(!modal)return;
 const vv=window.visualViewport;
 const visible=vv?Math.round(vv.height):window.innerHeight;
 const viewportTop=vv?Math.max(0,Math.round(vv.offsetTop||0)):0;
 modal.style.setProperty('--note-visible-height',Math.max(220,visible)+'px');
 modal.style.setProperty('--note-viewport-top',viewportTop+'px');
 const active=document.activeElement;
 const isTitle=active===$('noteTitle');
 const editor=$('noteEditor');
 const isEditor=active===editor||editor.contains(active)||!!window.getSelection()?.anchorNode&&editor.contains(window.getSelection().anchorNode);
 const editing=modal.classList.contains('show')&&(isEditor||isTitle);
 const keyboardVisible=visible<Math.round((window.screen?.height||window.innerHeight)*0.78);
 modal.classList.toggle('keyboard-open',editing&&keyboardVisible);
}
function nudgeCaretIntoView(){
 const editor=$('noteEditor');
 if(!editor||document.activeElement!==editor||!editor.contains(window.getSelection()?.anchorNode))return;
 const sel=window.getSelection();
 if(!sel||!sel.rangeCount)return;
 const range=sel.getRangeAt(0).cloneRange();range.collapse(true);
 let caret=range.getBoundingClientRect();
 const node=sel.anchorNode;
 const el=node?(node.nodeType===Node.ELEMENT_NODE?node:node.parentElement):null;
 const line=el?.closest?.('p,li,div,h1,h2,h3,blockquote')||el;
 const lineRect=line&&editor.contains(line)?line.getBoundingClientRect():null;
 const scroller=$('paperScroll');
 const er=scroller.getBoundingClientRect(),vv=window.visualViewport;
 const visibleBottom=Math.min(er.bottom,vv?vv.offsetTop+vv.height:window.innerHeight)-24;
 const visibleTop=Math.max(er.top,vv?vv.offsetTop:0)+14;
 if(!caret||(!caret.height&&!caret.width))caret=line===editor?null:lineRect;
 if(!caret||(!caret.height&&!caret.width))return;
 if(caret.bottom>visibleBottom){
  scroller.scrollTop+=caret.bottom-visibleBottom+20;
 }else if(caret.top<visibleTop){
  scroller.scrollTop-=visibleTop-caret.top+14;
 }
}
function scheduleCaretFollow(){
 requestAnimationFrame(()=>requestAnimationFrame(nudgeCaretIntoView));
 setTimeout(nudgeCaretIntoView,45);
}
const noteEditor=$('noteEditor');
if(noteEditor){
 noteEditor.addEventListener('input',()=>{
  // Run after the browser has inserted the character or new paragraph and moved the caret.
  scheduleCaretFollow();
 });
 noteEditor.addEventListener('keyup',e=>{
  if(e.key==='Enter'||e.key==='ArrowDown')scheduleCaretFollow();
 });
 noteEditor.addEventListener('beforeinput',e=>{
  if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak'){
   setTimeout(scheduleCaretFollow,0);
  }
 });
}
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',keepNoteEditorAboveKeyboard);
 window.visualViewport.addEventListener('scroll',keepNoteEditorAboveKeyboard);
}
document.addEventListener('focusin',e=>{if(e.target.closest?.('#noteModal'))setTimeout(keepNoteEditorAboveKeyboard,100)});
['input','keyup','click','touchend'].forEach(type=>editorEventBind(type));
function editorEventBind(type){
 const editor=$('noteEditor');if(!editor)return;
 editor.addEventListener(type,()=>requestAnimationFrame(keepNoteEditorAboveKeyboard),{passive:true});
}
document.addEventListener('selectionchange',()=>{
 if(document.activeElement===$('noteEditor'))rememberEditorSelection();
});
document.addEventListener('focusout',e=>{if(e.target.closest?.('#noteModal'))setTimeout(keepNoteEditorAboveKeyboard,120)});

$('noteEditor').addEventListener('click',e=>{
 if(e.target.tagName==='IMG'){
   if(selectedEditorImage)selectedEditorImage.classList.remove('selected-image');
   selectedEditorImage=e.target;selectedEditorImage.classList.add('selected-image');
   updateImageControls();
 }else if(selectedEditorImage){
   selectedEditorImage.classList.remove('selected-image');selectedEditorImage=null;updateImageControls();
 }
 rememberEditorSelection();
});
$('imageSize').oninput=e=>{
 if(selectedEditorImage){
   selectedEditorImage.style.width=e.target.value+'%';
   selectedEditorImage.style.height='auto';
   $('imageSizeValue').textContent=e.target.value+'%';
   scheduleAutoSave();
 }
};
document.querySelectorAll('#editorToolbar [data-cmd]').forEach(b=>{
 b.addEventListener('mousedown',e=>e.preventDefault());
 b.onclick=()=>{
   restoreEditorSelection();
   document.execCommand(b.dataset.cmd,false,null);
   rememberEditorSelection();scheduleAutoSave();
 };
});
function currentEditorBlock(){
 const sel=window.getSelection();
 if(!sel || !sel.rangeCount)return null;
 let el=sel.getRangeAt(0).startContainer;
 if(el.nodeType===Node.TEXT_NODE)el=el.parentElement;
 return el && el.closest('#noteEditor p,#noteEditor h1,#noteEditor h2,#noteEditor h3,#noteEditor div,#noteEditor li');
}
function applyBlockFormat(tag){
 restoreEditorSelection();
 const block=currentEditorBlock();
 if(!block){document.execCommand('formatBlock',false,tag);rememberEditorSelection();scheduleAutoSave();return}
 // Keep list item semantics intact so numbering never restarts at every row.
 if(block.tagName==='LI'){
   if(tag==='h2'){block.style.fontSize='1.35em';block.style.fontWeight='700'}
   else if(tag==='h3'){block.style.fontSize='1.15em';block.style.fontWeight='650'}
   else{block.style.fontSize='';block.style.fontWeight=''}
 }else{
   const target=tag==='p'?'p':tag;
   if(block.tagName.toLowerCase()!==target){
     const replacement=document.createElement(target);
     while(block.firstChild)replacement.appendChild(block.firstChild);
     block.replaceWith(replacement);
     const sel=window.getSelection(),r=document.createRange();
     r.selectNodeContents(replacement);r.collapse(false);
     sel.removeAllRanges();sel.addRange(r);
   }
 }
 rememberEditorSelection();scheduleAutoSave();
}

function makeChecklistRow(){
 const row=document.createElement('div');row.className='check-row';
 const box=document.createElement('input');box.type='checkbox';box.setAttribute('contenteditable','false');
 const text=document.createElement('span');text.className='check-text';text.setAttribute('contenteditable','true');
 row.append(box,text);
 return row;
}
function focusChecklistText(text){
 const sel=window.getSelection(),range=document.createRange();
 range.selectNodeContents(text);range.collapse(false);
 sel.removeAllRanges();sel.addRange(range);
 $('noteEditor').focus();rememberEditorSelection();
}
$('checklistBtn').onclick=()=>{
 const editor=$('noteEditor');restoreEditorSelection();
 const sel=window.getSelection();
 let current=sel&&sel.rangeCount?sel.getRangeAt(0).startContainer:null;
 let node=current&&current.nodeType===Node.TEXT_NODE?current.parentElement:current;
 const currentRow=node&&node.closest?node.closest('.check-row'):null;
 const row=makeChecklistRow();
 if(currentRow&&editor.contains(currentRow)){
   currentRow.insertAdjacentElement('afterend',row);
 }else{
   const range=sel&&sel.rangeCount?sel.getRangeAt(0):null;
   if(range&&editor.contains(range.startContainer)){
     range.deleteContents();range.insertNode(row);
   }else editor.append(row);
 }
 focusChecklistText(row.querySelector('.check-text'));scheduleAutoSave();
};
// Enter creates the next checkbox row; Shift+Enter adds a line within the same item.
$('noteEditor').addEventListener('keydown',e=>{
 if(e.key!=='Enter')return;
 const sel=window.getSelection();if(!sel||!sel.rangeCount)return;
 let node=sel.getRangeAt(0).startContainer;
 if(node.nodeType===Node.TEXT_NODE)node=node.parentElement;
 const text=node&&node.closest?node.closest('.check-text'):null;
 if(!text||!$('noteEditor').contains(text))return;
 e.preventDefault();
 if(e.shiftKey){
   document.execCommand('insertLineBreak',false,null);
   rememberEditorSelection();scheduleAutoSave();return;
 }
 const row=text.closest('.check-row'),next=makeChecklistRow();
 row.insertAdjacentElement('afterend',next);
 focusChecklistText(next.querySelector('.check-text'));scheduleAutoSave();
});
function insertImageFile(file){
 if(!file)return;
 if(!file.type.startsWith('image/')){toast('Это не изображение');return}
 if(file.size>15*1024*1024){toast('Фото слишком большое (максимум 15 МБ)');return}
 const reader=new FileReader();
 pendingFiles++;
 reader.onload=()=>{
   const source=reader.result,image=new Image();
   image.onload=()=>{
     pendingFiles--;
     const maxSide=1800,scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
     const canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
     canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
     canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
     const dataUrl=file.type==='image/png'?canvas.toDataURL('image/png'):canvas.toDataURL('image/jpeg',0.84);
     const editor=$('noteEditor');editor.focus();
     const img=document.createElement('img');img.src=dataUrl;img.alt=file.name;img.style.width='100%';
     let range=null;const sel=window.getSelection();
     if(savedEditorRange && editor.contains(savedEditorRange.startContainer))range=savedEditorRange.cloneRange();
     else if(sel && sel.rangeCount && editor.contains(sel.anchorNode))range=sel.getRangeAt(0).cloneRange();
     if(range){
       range.deleteContents();range.insertNode(img);
       const after=document.createElement('div');after.appendChild(document.createElement('br'));img.after(after);
       const nextRange=document.createRange();nextRange.setStart(after,0);nextRange.collapse(true);
       if(sel){sel.removeAllRanges();sel.addRange(nextRange)}savedEditorRange=nextRange.cloneRange();
     }else{
       editor.appendChild(img);
       const after=document.createElement('div');after.appendChild(document.createElement('br'));editor.appendChild(after);
       const nextRange=document.createRange();nextRange.setStart(after,0);nextRange.collapse(true);
       if(sel){sel.removeAllRanges();sel.addRange(nextRange)}savedEditorRange=nextRange.cloneRange();
     }
     if(selectedEditorImage)selectedEditorImage.classList.remove('selected-image');
     selectedEditorImage=img;img.classList.add('selected-image');
     updateImageControls();scheduleAutoSave();toast('Фотография вставлена в текст');
   };
   image.onerror=()=>{pendingFiles--;toast('Не удалось обработать фотографию')};image.src=source;
 };
 reader.onerror=reader.onabort=()=>{pendingFiles--;toast('Не удалось прочитать фотографию')};reader.readAsDataURL(file);
}
$('imageBtn').onclick=()=>{
 rememberEditorSelection();
 $('imageInput').click();
};
$('imageInput').onchange=e=>{
 const file=e.target.files && e.target.files[0];
 e.target.value='';
 insertImageFile(file);
};
