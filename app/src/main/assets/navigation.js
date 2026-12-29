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
 restoringNavigation=false;
});
// All dimmed modal overlays close when tapping outside their dialog.
document.querySelectorAll('.modal-wrap').forEach(overlay=>{
 overlay.addEventListener('click',e=>{
  if(e.target===overlay) requestClose(overlay.id);
 });
});

function setBottomTab(tab){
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
function renderBreadcrumb(){
 let p=folderPath(currentFolder);
 let html=`<button class="crumb ${!currentFolder?'current':''}" data-go="root">Главная</button>`;
 p.forEach((f,i)=>html+=`<span>›</span><button class="crumb ${i===p.length-1?'current':''}" data-go="${f.id}">${esc(f.name)}</button>`);
 $('breadcrumb').innerHTML=html;
 $('breadcrumb').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{currentFolder=b.dataset.go==='root'?null:b.dataset.go;allMode=false;render();pushNavigation()});
 const banner=$('locationBanner');
 const active=p[p.length-1];
 if(active && !allMode){
   banner.classList.remove('hidden');
   banner.style.setProperty('--folder-accent',active.color);
   banner.innerHTML=`<div class="folder-view-label">СЕЙЧАС ОТКРЫТА ПАПКА</div><div class="location-title"><span class="location-icon" style="background:${active.color}22;color:${active.color}">${active.icon}</span><span>${esc(active.name)}</span></div><div class="location-caption">Содержимое этой папки</div>`;
 } else { banner.classList.add('hidden'); banner.innerHTML=''; }
}
