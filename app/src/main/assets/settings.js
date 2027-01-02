const translations={
 'Создать папку':'Create folder','Создать заметку':'Create note','Добавить фотографию':'Add photo',
 'Цвет и иконка':'Color and icon','Цвет':'Color','Размер':'Size','Заменить':'Replace','Готово':'Done',
 'Переместить':'Move','Удалить':'Delete','Фотография':'Photo',
 'Шкафчик':'Cabinet','Всё важное — в одном месте':'Everything important in one place',
 'Главная':'Home','Все заметки':'All notes','Музыка':'Music','В разработке':'Under development','Корзина':'Trash',
 'Мои папки':'My folders','Папки':'Folders','Заметки':'Notes',
 '＋ Папка':'+ Folder','＋ Заметка':'+ Note','＋ Создать':'+ Create',
 'Папка':'Folder','Заметка':'Note','Поиск':'Search','Настройки':'Settings',
 'Найти заметку или папку':'Find a note or folder',
 'Что создаём?':'What would you like to create?',
 'Новую папку':'New folder','Новую заметку':'New note',
 'Для заметок и других папок':'For notes and other folders',
 'Записать мысль или важную информацию':'Write down a thought or important information',
 'Отмена':'Cancel','Закрыть':'Close','Сохранить':'Save','Назад':'Back',
 'Название':'Title','Название папки':'Folder name','Название заметки':'Note title',
 'Содержание':'Content','Обычный текст':'Normal text','Заголовок':'Heading',
 'Подзаголовок':'Subheading','Размер выбранного фото':'Selected image size',
 'Фото':'Photo','Файл':'File','Автосохранение включено':'Autosave is on',
 'Сохранено автоматически':'Saved automatically',
 'В корзину':'Move to trash','Редактировать':'Edit',
 'Создана:':'Created:','Изменена:':'Modified:',
 'Выбрать любой оттенок':'Choose any color',
 'Цвет папки':'Folder color','Иконка':'Icon',
 'Удалить папку?':'Delete folder?',
 'Что сделать с её содержимым? Можно переместить заметки и вложенные папки в текущую папку. Сама папка попадёт в корзину.':'What should happen to its contents? You can move notes and subfolders to the current folder. The folder itself will be moved to the trash.',
 'Перенести содержимое':'Move contents','Удалить всё':'Delete all',
 'Резервное копирование':'Backup','Язык приложения':'App language',
 'Сохрани все папки, заметки, фотографии и вложения в один файл. Его можно будет использовать для восстановления данных.':'Save all folders, notes, photos and attachments in one file. You can use it to restore your data.',
 'Создать резервную копию':'Create backup','Скачать файл со всеми данными':'Download a file with all your data',
 'Восстановить из копии':'Restore from backup','Заменить текущие данные данными из файла':'Replace current data with data from the file',
 'Рекомендуем периодически сохранять резервную копию в отдельное место.':'We recommend keeping a backup in a separate location.',
 'В копию войдут все папки, заметки, фотографии и вложения.':'The backup will include all folders, notes, photos and attachments.',
 'Все заметки':'All notes','Поиск заметки или папки':'Search notes or folders',
 '0 папок':'0 folders','заметок':'notes','папок':'folders'
};
const originalTextNodes=new WeakMap();
function applyLanguage(){
 const lang=db.language||localStorage.getItem('shkafchik_language')||'ru';
 const select=$('languageSelect');
 if(select && select.value!==lang)select.value=lang;
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 nodes.forEach(node=>{
  const parent=node.parentElement;
  if(!parent || parent.closest('#noteEditor,#viewBody,.note-card,.folder-card,input,textarea,script,style'))return;
  if(!originalTextNodes.has(node))originalTextNodes.set(node,node.nodeValue);
  const original=originalTextNodes.get(node);
  if(lang==='ru'){node.nodeValue=original;return;}
  const trim=original.trim();
  if(translations[trim])node.nodeValue=original.replace(trim,translations[trim]);
  else if(trim.startsWith('Изменена:'))node.nodeValue=original.replace('Изменена:','Modified:');
  else if(trim.startsWith('Создана:'))node.nodeValue=original.replace('Создана:','Created:');
  else node.nodeValue=original;
 });
 document.querySelectorAll('input[placeholder],textarea[placeholder]').forEach(el=>{
  if(!el.dataset.originalPlaceholder)el.dataset.originalPlaceholder=el.placeholder;
  if(lang==='ru')el.placeholder=el.dataset.originalPlaceholder;
  else{
   const map={'Название заметки':'Note title','Например, Дневник':'e.g. Journal','Начни записывать здесь…':'Start writing here…'};
   el.placeholder=map[el.dataset.originalPlaceholder]||el.dataset.originalPlaceholder;
  }
 });
 document.documentElement.lang=lang;
}
$('languageSelect').value=db.language||localStorage.getItem('shkafchik_language')||'ru';
$('applySettings').onclick=()=>{
 closeModal('settingsModal');
 if(db.language===$('languageSelect').value)return;
 db.language=$('languageSelect').value;save();
 applyLanguage();
 toast(db.language==='en'?'Language changed to English':'Язык изменён на русский');
};


applyLanguage();

function hslToHex(h,s,l){
 s/=100;l/=100;const k=n=>(n+h/30)%12;
 const a=s*Math.min(l,1-l);
 const f=n=>Math.round(255*(l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)))));
 return '#'+[f(0),f(8),f(4)].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
}
function hexToRgb(hex){
 const x=parseInt(hex.slice(1),16);return {r:(x>>16)&255,g:(x>>8)&255,b:x&255};
}
function softNoteColor(hex){
 const {r,g,b}=hexToRgb(hex),mix=v=>Math.round(v*.20+255*.80);
 return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}
function currentPickerColor(){
 return hslToHex(Number($('noteHue').value),Number($('noteSaturation').value),Number($('noteLightness').value));
}
function updateNoteColorPreview(){
 const c=currentPickerColor();if(paletteDraft)workspaceColor=c;$('noteColorPreview').style.background=c;
 $('noteColorPreview').title=c;
}
let sharedColorTarget='note',paletteDraft=null,workspaceColor=null;
function commitWorkspaceColor(value){
 if(sharedColorTarget==='event'){
  eventPalette=paletteDraft;
  setEventColor(value);
  closeModal('noteColorModal');
  return;
 }
 if(sharedColorTarget==='folder'){
  folderPaletteDraft=paletteDraft;selectedColor=value;renderPalette();
 }else{
  const note=db.notes.find(n=>n.id===objectActionId);
  if(!note)return;
  db.noteColors=paletteDraft;
  note.color=value;note.updatedAt=Date.now();save();render();
 }
 closeModal('noteColorModal');
}
function getSharedColor(){
 if(paletteDraft)return workspaceColor;
 if(sharedColorTarget==='folder')return selectedColor||'#399B68';
 if(sharedColorTarget==='event')return selectedEventColor&&selectedEventColor!=='none'?selectedEventColor:'#D69B45';
 return selectedNoteColor||'#B7DDBB';
}
function setSharedColor(value){
 if(paletteDraft){workspaceColor=value;return}
 if(sharedColorTarget==='folder')selectedColor=value;
 else if(sharedColorTarget==='event')selectedEventColor=value;
 else selectedNoteColor=value;
}
function getSharedColorList(){
 if(paletteDraft)return paletteDraft;
 if(sharedColorTarget==='folder')return db.folderColors;
 if(sharedColorTarget==='event')return db.eventColors;
 return db.noteColors;
}
function renderNoteColorPalette(){
 const list=$('noteColorSwatches');if(!list)return;
 const colors=getSharedColorList()||[],current=getSharedColor();
 list.innerHTML=colors.map((c,i)=>`<button type="button" class="note-color-swatch ${c.toLowerCase()===current.toLowerCase()?'selected':''}" style="background:${c}" data-shared-color="${c}" aria-label="Применить цвет ${c}"><span class="swatch-remove" data-remove-shared-color="${i}">×</span></button>`).join('');
 list.querySelectorAll('[data-shared-color]').forEach(b=>b.onclick=e=>{
  if(e.target.closest('[data-remove-shared-color]'))return;
  setSharedColor(b.dataset.sharedColor);
  const v=hexToHsl(b.dataset.sharedColor);
  $('noteHue').value=v.h;$('noteSaturation').value=v.s;$('noteLightness').value=Math.max(15,Math.min(92,v.l));
  $('noteColorPreview').style.background=b.dataset.sharedColor;
  renderNoteColorPalette();
 });
 list.querySelectorAll('[data-remove-shared-color]').forEach(b=>b.onclick=e=>{
  e.stopPropagation();const i=Number(b.dataset.removeSharedColor);
  getSharedColorList().splice(i,1);
  if(!paletteDraft)save();renderNoteColorPalette();
 });
}
function openNoteColorPicker(target='note',initial=null){
 sharedColorTarget=target;
 paletteDraft=target==='event'?[...eventPalette]:target==='folder'?[...folderPaletteDraft]:target==='workspaceNote'?[...(db.noteColors||[])]:null;
 workspaceColor=initial||(target==='folder'?selectedColor:'#B7DDBB');
 $('noteColorModal').classList.toggle('workspace',!!paletteDraft);
 $('applyNoteColor').textContent=paletteDraft?'Готово':'Применить';
 const current=initial||getSharedColor();
 const v=hexToHsl(current);
 $('noteColorModal').querySelector('h3').textContent=target==='folder'?'Цвет папки':target==='event'?'Цвет события':'Цвет заметки';
 $('clearNoteColor').textContent='Без цвета';
 $('noteHue').value=v.h;$('noteSaturation').value=v.s;$('noteLightness').value=Math.max(15,Math.min(92,v.l));
 updateNoteColorPreview();if(paletteDraft)workspaceColor=current;renderNoteColorPalette();openModal('noteColorModal');
}
['noteHue','noteSaturation','noteLightness'].forEach(id=>$(id).addEventListener('input',updateNoteColorPreview));
$('noteColorBtn').onclick=()=>openNoteColorPicker('note');
$('addNoteColor').onclick=()=>{
 const c=currentPickerColor(),list=getSharedColorList();
 if(!list.includes(c)){list.push(c);if(!paletteDraft)save()}
 setSharedColor(c);renderNoteColorPalette();updateNoteColorPreview();toast('Цвет добавлен в выбранные');
};
$('clearNoteColor').onclick=()=>{
 if(paletteDraft)return commitWorkspaceColor(sharedColorTarget==='event'?'none':sharedColorTarget==='folder'?colors[2]:'');
 if(sharedColorTarget==='event')setSharedColor('none');
 else if(sharedColorTarget==='folder')setSharedColor(colors[2]);
 else setSharedColor('');
 if(sharedColorTarget==='folder')renderPalette();
 if(sharedColorTarget==='event')setEventColor('none');
 closeModal('noteColorModal');
 if(sharedColorTarget==='note')scheduleAutoSave();
};
$('applyNoteColor').onclick=()=>{
 if(paletteDraft)return commitWorkspaceColor(workspaceColor);
 setSharedColor(currentPickerColor());
 if(sharedColorTarget==='folder')renderPalette();
 if(sharedColorTarget==='event')setEventColor(selectedEventColor);
 closeModal('noteColorModal');
 if(sharedColorTarget==='note')scheduleAutoSave();
};

let colorPickerTarget='folder',colorPickerValue='#399B68';
function hexToHsl(hex){let r=parseInt(hex.slice(1,3),16)/255,g=parseInt(hex.slice(3,5),16)/255,b=parseInt(hex.slice(5,7),16)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),h=0,s=0,l=(max+min)/2,d=max-min;if(d){s=d/(1-Math.abs(2*l-1));switch(max){case r:h=((g-b)/d)%6;break;case g:h=(b-r)/d+2;break;default:h=(r-g)/d+4}h*=60;if(h<0)h+=360}return{h:Math.round(h),s:Math.round(s*100),l:Math.round(l*100)}}
function hslHex(h,s,l){s/=100;l/=100;let c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2,r=0,g=0,b=0;if(h<60){r=c;g=x}else if(h<120){r=x;g=c}else if(h<180){g=c;b=x}else if(h<240){g=x;b=c}else if(h<300){r=x;b=c}else{r=c;b=x}return '#'+[r,g,b].map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase()}
function updateCustomColorUI(){let h=+$('colorHue').value,s=+$('colorSat').value,l=+$('colorLight').value;colorPickerValue=hslHex(h,s,l);$('customColorPreview').style.background=colorPickerValue;$('hueValue').textContent=h+'°';$('satValue').textContent=s+'%';$('lightValue').textContent=l+'%'}
function openCustomColorPicker(target,initial){openNoteColorPicker(target,initial)}
['colorHue','colorSat','colorLight'].forEach(id=>$(id).addEventListener('input',updateCustomColorUI));
$('cancelCustomColor').onclick=()=>{$('customColorModal').classList.remove('open');$('customColorModal').setAttribute('aria-hidden','true')};
$('confirmCustomColor').onclick=()=>{if(colorPickerTarget==='folder'){selectedColor=colorPickerValue;renderPalette()}else setEventColor(colorPickerValue);$('customColorModal').classList.remove('open');$('customColorModal').setAttribute('aria-hidden','true')};
$('saveCustomColor').onclick=()=>{
 const list=colorPickerTarget==='folder'?db.folderColors:db.eventColors;
 if(!list.includes(colorPickerValue))list.push(colorPickerValue);
 save();
 if(colorPickerTarget==='folder')renderPalette();else renderEventSavedColors();
 toast('Цвет сохранён');
};
$('folderCustomColorBtn').onclick=()=>openCustomColorPicker('folder',selectedColor);

$('openTrashSettings').onclick=()=>{closeModal('settingsModal');renderTrash();openModal('trashModal')};

$('settingsBtn').onclick=()=>{ $('backupStatus').textContent='В копию войдут все папки, заметки, фотографии и вложения.'; $('languageSelect').value=db.language||localStorage.getItem('shkafchik_language')||'ru'; openModal('settingsModal'); applyLanguage() };
