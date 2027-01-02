let restoringNavigation=false;
function navSnapshot(){return {folder:currentFolder,all:allMode,music:$('musicScreen').classList.contains('visible'),modal:[...document.querySelectorAll('.modal-wrap.show')].map(x=>x.id)}}
function pushNavigation(){if(!restoringNavigation)history.pushState({shkafchik:navSnapshot()},'','#app')}
function openModal(id){
 workspaceMotion.stop();
 $(id).classList.add('show');
 if(id==='noteModal')workspaceMotion.paper(false);
 pushNavigation();
}
function closeModal(id){
 if(id==='noteModal'&&$(id).classList.contains('show'))workspaceMotion.paper(true);
 $(id).classList.remove('show');
 if(id==='linkNoteModal')clearNoteSearch();
 if($('calendarScreen').classList.contains('visible')&&['noteModal','moveModal','deleteNoteConfirmModal'].includes(id))renderCalendar();
 if(!restoringNavigation)history.replaceState({shkafchik:navSnapshot()},'','#app');
}
window.addEventListener('popstate',async e=>{
 if(dismissPicker()){pushNavigation();return}
 if(handleEventBack()){
  if($('eventModal').classList.contains('show')&&!(e.state?.shkafchik?.modal||[]).includes('eventModal'))pushNavigation();
  return;
 }
 if(dismissCalendarNotePicker())return;
 if(closeCalendarDay())return;
 if(isDayOpen()&&$('noteModal').classList.contains('show')&&!document.querySelector('.modal-wrap.show:not(#noteModal)')){
  handleEditorBack();return;
 }
 if(handleLayoutBack()){
  history.replaceState({shkafchik:navSnapshot()},'','#app');
  return;
 }
 const previousFolder=currentFolder;
 const st=e.state?.shkafchik;
 const closingPaper=$('noteModal').classList.contains('show')&&!(st?.modal||[]).includes('noteModal');
 if(closingPaper){
  if(dismissPaperControls()||!await flushEditor()){
   pushNavigation();
   return;
  }
 }
 const next=st?st.folder:db.folders.find(f=>f.id===currentFolder)?.parentId??null;
 const transition=!closingPaper&&previousFolder!==next?workspaceMotion.folder(next):null;
 if(closingPaper)workspaceMotion.paper(true);
 restoringNavigation=true;
 if(st){
  currentFolder=st.folder && db.folders.some(f=>f.id===st.folder&&!f.deletedAt)?st.folder:null;
  allMode=!!st.all;
  document.querySelectorAll('.modal-wrap').forEach(m=>m.classList.toggle('show',(st.modal||[]).includes(m.id)));
  setBottomTab(st.music?'music':'home');render();
 }else{
  document.querySelectorAll('.modal-wrap').forEach(m=>m.classList.remove('show'));
  if(currentFolder){const path=folderPath(currentFolder);currentFolder=path.length>1?path[path.length-2].id:null}
  else currentFolder=null;
  allMode=false;setBottomTab('home');render();
 }
 if(previousFolder!==currentFolder)window.scrollTo(0,st?.folderScroll||0);
 transition?.();
 restoringNavigation=false;
});
// All dimmed modal overlays close when tapping outside their dialog.
document.querySelectorAll('.modal-wrap').forEach(overlay=>{
 overlay.addEventListener('click',e=>{
  if(e.target===overlay) requestClose(overlay.id);
 });
});

const strip=document.querySelector('.tab-strip');
function alignTab(){
 const tab=strip.querySelector('.active');
 strip.style.setProperty('--tab-offset',tab.offsetLeft+'px');
 strip.style.setProperty('--tab-width',tab.offsetWidth+'px');
}
new ResizeObserver(alignTab).observe(strip);
function setBottomTab(tab){
 if($('createChoiceModal').classList.contains('show'))closeModal('createChoiceModal');
 document.body.classList.toggle('home-active',tab==='home');
 const music=tab==='music',calendar=tab==='calendar';
 $('musicScreen').classList.toggle('visible',music);
 $('calendarScreen').classList.toggle('visible',calendar);
 $('fab').style.display=(music||calendar)?'none':'';
 $('homeNav').classList.toggle('active',tab==='home');
 $('musicNav').classList.toggle('active',music);
 $('calendarNav').classList.toggle('active',calendar);
 alignTab();
 for(const button of strip.children){
  if(button.classList.contains('active'))button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
}

$('homeNav').onclick=()=>{
 if(currentFolder&&document.body.classList.contains('home-active'))return openHomeFolder(null);
 setBottomTab('home');allMode=false;currentFolder=null;render();pushNavigation();
};
$('musicNav').onclick=()=>{setBottomTab('music');pushNavigation()};

document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>requestClose(b.dataset.close));
const parentOffsets=new Map();
function openHomeFolder(id){
 if(id===currentFolder&&!allMode)return;
 const back=folderPath(currentFolder).some(f=>f.parentId===id);
 const offset=back?parentOffsets.get(id)||0:0;
 if(!back)parentOffsets.set(currentFolder,scrollY);
 const transition=workspaceMotion.folder(id);
 // Save the parent offset before the shorter child grid can clamp it.
 history.replaceState({shkafchik:{...navSnapshot(),folderScroll:window.scrollY}},'','#app');
 currentFolder=id;allMode=false;
 pushNavigation();
 render();
 window.scrollTo(0,offset);
 transition?.();
}
function renderBreadcrumb(){
 const path=folderPath(currentFolder);
 const root=document.createElement('button');
 root.className='crumb'+(currentFolder?'':' current');
 root.textContent='Главная';root.dataset.go='root';
 root.onclick=()=>openHomeFolder(null);
 const trail=$('breadcrumb');
 trail.replaceChildren(root);
 for(const folder of path){
  const crumb=document.createElement('button');
  crumb.className='crumb';crumb.dataset.go=folder.id;
  crumb.onclick=()=>openHomeFolder(folder.id);
  if(folder.id===currentFolder){
   crumb.classList.add('current');
   const icon=document.createElement('span');
   icon.className='location-icon';
   icon.style.background=folder.color+'22';icon.style.color=folder.color;
   icon.textContent=folder.icon;crumb.append(icon);
  }
  const label=document.createElement('span');
  label.textContent=folder.name;crumb.append(label);
  trail.append('›',crumb);
 }
}
