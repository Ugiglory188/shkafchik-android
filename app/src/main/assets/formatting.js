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
   if(ordered)list.setAttribute('start',String(Number.isInteger(startNumber)?startNumber:1));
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
$('noteEditor').addEventListener('input',e=>{
 rememberEditorSelection();
 // Markdown-like shortcuts: "1. " starts an ordered list; "- " or "* " starts bullets.
 const sel=window.getSelection();
 if(sel && sel.rangeCount){
   const r=sel.getRangeAt(0), node=r.startContainer, offset=r.startOffset;
   if(node.nodeType===Node.TEXT_NODE && offset===node.length && offset>0 && /\s/.test(node.substringData(offset-1,1))){
     const prefix=node.substringData(Math.max(0,offset-64),Math.min(64,offset));
     const match=prefix.match(/(^|\n)(\s*)(\d+\.|[-*])\s$/);
     if(match&&!e.isComposing&&!node.parentElement.closest('li,.check-row')){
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
let caretFrame=0;
function scheduleCaretFollow(){
 if(caretFrame)return;
 caretFrame=requestAnimationFrame(()=>{caretFrame=0;nudgeCaretIntoView()});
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
 if(e.target.tagName==='IMG'&&!$('noteModal').classList.contains('reading')){
   if(selectedEditorImage)selectedEditorImage.classList.remove('selected-image');
   selectedEditorImage=e.target;selectedEditorImage.classList.add('selected-image');
   updateImageControls();
 }else if(selectedEditorImage){
   selectedEditorImage.classList.remove('selected-image');selectedEditorImage=null;updateImageControls();
 }
 rememberEditorSelection();
});
$('imageSize').onpointerdown=()=>textHistory.before();
$('imageSize').oninput=e=>{
 if(selectedEditorImage){
   selectedEditorImage.style.width=e.target.value+'%';
   selectedEditorImage.style.height='auto';
   $('imageSizeValue').textContent=e.target.value+'%';
   scheduleAutoSave();
 }
};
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
