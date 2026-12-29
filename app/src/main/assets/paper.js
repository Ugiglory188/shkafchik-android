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
    if(kind)node.dataset.block=kind[0];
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
   const copy=root.cloneNode(true);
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
 const count=((note?.body??plainTextFromEditor()).match(/\S+/g)||[]).length;
 const words=count%100>=11&&count%100<=14?'слов':count%10===1?'слово':[2,3,4].includes(count%10)?'слова':'слов';
 $('wordCount').textContent=count+' '+words;
}
const paperSystem=matchMedia('(prefers-color-scheme: dark)');
function paperTheme(){
 const theme=localStorage.getItem('paperTheme')||'auto';
 const dark=theme==='dark'||(theme==='auto'&&(window.AndroidAPI?.systemDark?.()??paperSystem.matches));
 $('noteModal').classList.toggle('dark',dark);
 $('paperTheme').textContent='Тема · '+({auto:'системная',dark:'тёмная',light:'светлая'}[theme]);
}
paperSystem.addListener(paperTheme);
$('paperTheme').onclick=()=>{
 const next={auto:'dark',dark:'light',light:'auto'};
 localStorage.setItem('paperTheme',next[localStorage.getItem('paperTheme')||'auto']);
 paperTheme();
};
function paperMenu(open){
 $('paperMenu').hidden=!open;
 $('paperMore').setAttribute('aria-expanded',String(open));
}
function paperTray(name){
 const dock=$('paperPanels');
 dock.hidden=!name;
 for(const tray of dock.children)tray.hidden=tray.dataset.tray!==name;
 for(const b of $('paperRow').querySelectorAll('[data-panel]'))b.setAttribute('aria-pressed',String(b.dataset.panel===name));
 if(name)scheduleCaretFollow();
}
function setReading(on){
 const modal=$('noteModal');
 if(modal.classList.contains('reading')===on)return;
 paperMenu(false);paperTray();
 if(on){document.activeElement?.blur();getSelection()?.removeAllRanges()}
 modal.classList.toggle('reading',on);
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
 if(!$('paperMenu').hidden)paperMenu(false);
 else if(!$('paperPanels').hidden)paperTray();
 else if($('noteModal').classList.contains('reading'))setReading(false);
 else return false;
 return true;
}
function openPaper(n){
 setReading(false);paperTheme();paperMenu(false);paperTray();
 paperStatus(n?'Сохранено ✓':'Новая заметка');
 paperStats(n);keepNoteEditorAboveKeyboard();
 $('paperScroll').scrollTop=0;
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
$('editorToolbar').addEventListener('mousedown',e=>e.preventDefault());
$('editorToolbar').addEventListener('pointerdown',()=>rememberEditorSelection());
for(const b of $('paperRow').querySelectorAll('[data-panel]')){
 b.onclick=()=>{paperMenu(false);paperTray(b.getAttribute('aria-pressed')==='true'?null:b.dataset.panel)};
}
for(const b of $('paperPanels').querySelectorAll('[data-style]')){
 b.onclick=()=>applyBlockFormat(b.dataset.style);
}
$('paperPanels').addEventListener('click',()=>paperTray());
$('addDivider').onclick=()=>{
 restoreEditorSelection();
 document.execCommand('insertHorizontalRule',false,null);
 rememberEditorSelection();scheduleAutoSave();
};
for(const [name,command,indicator,colors] of [
 ['ink','foreColor','paperInk',['#bf4953','#be7028','#368664','#347dc4','#9263bf','#b4548a']],
 ['marker','hiliteColor','paperMarker',['#ffe999','#ffc295','#f9b5ce','#bce6b7','#badffa','#dac5f7']]
]){
 const tray=document.querySelector('[data-tray="'+name+'"]');
 for(const color of [...colors,null]){
  const b=document.createElement('button'),dot=document.createElement('span');
  dot.className='dot';
  if(color)dot.style.background=color;
  else dot.textContent='⊘';
  b.append(dot);
  b.setAttribute('aria-label',color||'Убрать цвет');
  b.onclick=()=>{
   restoreEditorSelection();
   const value=color||(name==='marker'?'transparent':getComputedStyle($('noteEditor')).color);
   document.execCommand(command,false,value);
   $(indicator).style.setProperty('--swatch',color||'currentColor');
   for(const option of tray.children)option.setAttribute('aria-pressed',String(option===b));
   rememberEditorSelection();scheduleAutoSave();
  };
  tray.append(b);
 }
}
document.addEventListener('selectionchange',()=>{
 if(!$('noteModal').classList.contains('show'))return;
 for(const b of $('paperRow').querySelectorAll('[data-cmd]')){
  b.setAttribute('aria-pressed',String(document.queryCommandState(b.dataset.cmd)));
 }
});
