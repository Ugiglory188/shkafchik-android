// One editing host keeps native selection, IME and undo across block boundaries.
// Persist the block tree only in bodyHtml. Legacy HTML is normalized on a copy.
const paperBlocks=(()=>{
 const types=new Map([
  ['heading','h1,h2,h3,h4,h5,h6'],['list','ul,ol'],['task','.check-row'],
  ['image','img,figure'],['divider','hr'],['quote','blockquote'],['paragraph','p,div,pre']
 ]);
 function normalize(root){
  const rules=[...types];
  let paragraph=null;
  for(const node of [...root.childNodes]){
   const kind=node.nodeType===1 && rules.find(([,selector])=>node.matches(selector));
   if(kind || node.nodeType===1 && node.matches('table,section,[data-block]')){
    paragraph=null;
    if(kind&&node.dataset.block!==kind[0])node.dataset.block=kind[0];
    continue;
   }
   if(!paragraph){
    paragraph=document.createElement('p');
    paragraph.dataset.block='paragraph';
    node.before(paragraph);
   }
   paragraph.append(node);
  }
 }
 return {
  register(name,selector){
   const others=[...types];types.clear();types.set(name,selector);
   for(const [key,rule] of others)if(key!==name)types.set(key,rule);
  },
  load(root,note){
   root.innerHTML=note?.bodyHtml||esc(note?.body||'').replace(/\n/g,'<br>');
   normalize(root);
  },
  serialize(root){
   // Normalized paragraph documents need no detached clone on subsequent saves.
   if(!root.querySelector('img[data-asset],.activeCell,.selected-image') &&
      [...root.childNodes].every(node=>node.nodeType===1 && node.dataset.block))return root.innerHTML;
   const copy=cleanContent(root);
   copy.querySelectorAll('.selected-image').forEach(img=>img.classList.remove('selected-image'));
   normalize(copy);
   return copy.innerHTML;
  }
 };
})();
function paperStatus(message,failed=false){
 const status=$('autosaveStatus');
 status.textContent=message;
 status.classList.toggle('failed',failed);
 status.disabled=!failed;
}
$('autosaveStatus').onclick=()=>persistNote(true);
function savePaperOnPause(){
 documentGuide.remember();
 if(editorDirty && !editorFlush && !pendingFiles && $('noteModal').classList.contains('show')){
  clearTimeout(autoSaveTimer);
  persistNote(true);
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)savePaperOnPause()});
window.addEventListener('pagehide',savePaperOnPause);
function paperStats(note){
 const created=note?.createdAt||note?.updatedAt||Date.now();
 const changed=note?.updatedAt||created;
 $('paperDate').textContent=new Date(created).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
 $('paperDates').textContent=note?'Создана '+formatDate(created)+'\nИзменена '+formatDate(changed):'';
 $('paperTime').textContent=note?'Изменено в '+new Date(changed).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'';

}
const paperSystem=matchMedia('(prefers-color-scheme: dark)');
function paperTheme(){
 const theme=localStorage.getItem('paperTheme')||'auto';
 const dark=theme==='dark'||(theme==='auto'&&(window.AndroidAPI?.systemDark?.()??paperSystem.matches));
 $('noteModal').classList.toggle('dark',dark);
 $('eventModal').classList.toggle('dark',dark);
 $('paperTheme').textContent='Тема · '+({auto:'системная',dark:'тёмная',light:'светлая'}[theme]);
}
paperSystem.addListener(paperTheme);
$('paperTheme').onclick=()=>{
 const next={auto:'dark',dark:'light',light:'auto'};
 localStorage.setItem('paperTheme',next[localStorage.getItem('paperTheme')||'auto']);
 paperTheme();
};
function paperMenu(open){
 if(open)documentGuide.hide();
 $('paperMenu').hidden=!open;
 $('paperMore').setAttribute('aria-expanded',String(open));
}
function paperTray(name){
 const dock=$('paperPanels');
 dock.hidden=!name;
 for(const tray of dock.children)tray.hidden=tray.dataset.tray!==name;
 for(const b of $('paperRow').querySelectorAll('[data-panel]'))b.setAttribute('aria-pressed',String(b.dataset.panel===name));
 if(name){prepareTextTray(name);dock.scrollTop=0;scheduleCaretFollow()}
}
function setReading(on){
 const modal=$('noteModal');
 if(modal.classList.contains('reading')===on)return;
 documentGuide.hide();
 paperMenu(false);paperTray();
 if(on){document.activeElement?.blur();getSelection()?.removeAllRanges()}
 modal.classList.toggle('reading',on);hideContentTools();
 $('readingTitle').textContent=on?$('noteTitle').value:'';
 $('noteTitle').readOnly=on;
 $('noteEditor').contentEditable=String(!on);
 $('noteEditor').querySelectorAll('.check-text').forEach(el=>el.contentEditable=String(!on));
 $('noteEditor').querySelectorAll('input[type=checkbox]').forEach(el=>el.disabled=on);
 selectedEditorImage?.classList.remove('selected-image');
 selectedEditorImage=null;updateImageControls();
 window.AndroidAPI?.readingMode?.(on);
}
function dismissPaperControls(){
 if(documentGuide.hide())return true;
 if(dismissContent())return true;
 if(!$('paperMenu').hidden)paperMenu(false);
 else if(!$('paperPanels').hidden)paperTray();
 else if($('noteModal').classList.contains('reading'))setReading(false);
 else return false;
 return true;
}
function openPaper(n){
 resetTextTools();refreshContent();
 setReading(false);paperTheme();paperMenu(false);paperTray();
 paperStatus(n?'Сохранено ✓':'Новая заметка');
 paperStats(n);keepNoteEditorAboveKeyboard();
 documentGuide.openNote(n);
 $('noteTitle').scrollLeft=0;
}
$('readPaper').onclick=async()=>{if(await flushEditor())setReading(true)};
$('exitReading').onclick=()=>setReading(false);
$('paperMore').onclick=()=>{
 paperTray();paperMenu($('paperMenu').hidden);
 for(const id of ['moveNote','deleteNote'])$(id).hidden=!editingNote&&!editorDirty;
};
$('paperMenu').addEventListener('click',e=>{if(e.target.id!=='paperTheme')paperMenu(false)});
$('paperScroll').addEventListener('pointerdown',()=>{paperMenu(false);paperTray()});
$('noteTitle').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('noteEditor').focus()}};
$('editorToolbar').addEventListener('mousedown',e=>{if(!e.target.closest('input,select,label'))e.preventDefault()});
$('editorToolbar').addEventListener('pointerdown',()=>rememberEditorSelection());
for(const b of $('paperRow').querySelectorAll('[data-panel]')){
 b.onclick=()=>{paperMenu(false);paperTray(b.getAttribute('aria-pressed')==='true'?null:b.dataset.panel)};
}
$('paperPanels').addEventListener('click',e=>{
 if(e.target.closest('#imageBtn,#attachBtn,#addDivider'))paperTray();
});
document.addEventListener('selectionchange',()=>{
 if(!$('noteModal').classList.contains('show'))return;
 for(const b of $('paperRow').querySelectorAll('[data-cmd]')){
  b.setAttribute('aria-pressed',String(document.queryCommandState(b.dataset.cmd)));
 }
});
