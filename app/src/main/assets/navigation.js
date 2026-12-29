let restoringNavigation=false;
function navSnapshot(){return {folder:currentFolder,all:allMode,music:$('musicScreen').classList.contains('visible'),modal:[...document.querySelectorAll('.modal-wrap.show')].map(x=>x.id)}}
function pushNavigation(){if(!restoringNavigation)history.pushState({shkafchik:navSnapshot()},'','#app')}
function openModal(id){$(id).classList.add('show');pushNavigation()}
function closeModal(id){$(id).classList.remove('show');if(!restoringNavigation)history.replaceState({shkafchik:navSnapshot()},'','#app')}
window.addEventListener('popstate',async e=>{
 if(handleLayoutBack()){
  history.replaceState({shkafchik:navSnapshot()},'','#app');
  return;
 }
 const previousFolder=currentFolder;
 const st=e.state?.shkafchik;
 if($('noteModal').classList.contains('show')&&!(st?.modal||[]).includes('noteModal')){
  if(dismissPaperControls()||!await flushEditor()){
   pushNavigation();
   return;
  }
 }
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
 restoringNavigation=false;
});
// All dimmed modal overlays close when tapping outside their dialog.
document.querySelectorAll('.modal-wrap').forEach(overlay=>{
 overlay.addEventListener('click',e=>{
  if(e.target===overlay) requestClose(overlay.id);
 });
});

function setBottomTab(tab){
 document.body.classList.toggle('home-active',tab==='home');
 const music=tab==='music',calendar=tab==='calendar';
 $('musicScreen').classList.toggle('visible',music);
 $('calendarScreen').classList.toggle('visible',calendar);
 $('fab').style.display=(music||calendar)?'none':'';
 $('homeNav').classList.toggle('active',tab==='home');
 $('musicNav').classList.toggle('active',music);
 $('calendarNav').classList.toggle('active',calendar);
}

$('homeNav').onclick=()=>{setBottomTab('home');allMode=false;currentFolder=null;render();pushNavigation()};
$('musicNav').onclick=()=>{setBottomTab('music');pushNavigation()};

document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>requestClose(b.dataset.close));
function openHomeFolder(id){
 if(id===currentFolder&&!allMode)return;
 // Save the parent offset before the shorter child grid can clamp it.
 history.replaceState({shkafchik:{...navSnapshot(),folderScroll:window.scrollY}},'','#app');
 currentFolder=id;allMode=false;
 pushNavigation();
 render();
 window.scrollTo(0,0);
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
