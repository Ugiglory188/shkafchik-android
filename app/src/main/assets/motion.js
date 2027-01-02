// Navigation owns the live screens. Animations only add temporary visual layers.
const workspaceMotion=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const home=document.querySelector('.app');
 let current=null,source=null;
 function enabled(){
  const off=reduced.matches||window.AndroidAPI?.animationsEnabled?.()===false;
  document.documentElement.classList.toggle('no-motion',off);
  return !off&&!!Element.prototype.animate&&!document.hidden;
 }
 function stop(){
  if(!current)return;
  for(const animation of current.animations)animation.cancel();
  for(const layer of current.layers)layer.remove();
  if(current.day)$('dayPage').classList.remove('day-returning');
  home.classList.remove('revealing');
  document.body.classList.remove('photo-in-flight');
  $('noteModal').classList.remove('returning');
  current=null;
 }
 function begin(){
  stop();
  if(!enabled())return null;
  return current={animations:[],layers:[]};
 }
 function layer(node){
  node.inert=true;
  node.setAttribute('aria-hidden','true');
  document.body.append(node);
  current.layers.push(node);
  return node;
 }
 function visible(rect){
  return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<innerHeight&&rect.left<innerWidth&&rect.right>0;
 }
 function card(type,id){
  if(!id)return null;
  const node=home.querySelector('[data-'+type+'="'+CSS.escape(String(id))+'"]');
  const el=type==='note'?node?.closest('.note'):node;
  if(!el)return null;
  const rect=el.getBoundingClientRect();
  if(!visible(rect)||rect.top>=document.querySelector('.bottom').getBoundingClientRect().top)return null;
  return {el,rect,color:getComputedStyle(el).backgroundColor,image:el.querySelector('img')};
 }
 function bounds(rect){
  return {left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'};
 }
 function visualCopy(el){
   const copy=el.cloneNode(true);
   for(const child of [copy,...copy.querySelectorAll('[id],[data-folder],[data-photo],[data-note],[data-pin]')]){
    for(const attr of ['id','data-folder','data-photo','data-note','data-pin','data-layout-item'])child.removeAttribute(attr);
   }
   return copy;
 }
 // Keep only visible home rows behind a folder change, never clone the editor or the library.
 function freezeHome(){
  const frame=document.createElement('div');
  frame.className='app motion-frame';
  for(const el of home.querySelectorAll('header,.search,.breadcrumb,.section-head,[data-layout-item],.note')){
   const rect=el.getBoundingClientRect();
   if(!visible(rect))continue;
   const copy=visualCopy(el);
   Object.assign(copy.style,bounds(rect),{position:'absolute',margin:'0'});
   frame.append(copy);
  }
  return layer(frame);
 }
 function photoFlight(image,rect,play){
  const target=$('linkedPhotoEditorPreview').querySelector('img');
  if(!image?.naturalWidth||!target)return;
  const box=target.getBoundingClientRect();
  // A lazy gallery may still be resolving the editor preview from IndexedDB.
  if(!target.naturalWidth&&box.width){
   const limit=parseFloat(getComputedStyle(target).maxHeight)||innerHeight;
   box.height=Math.min(limit,box.width*image.naturalHeight/image.naturalWidth);
  }
  if(!visible(box))return;
  const ratio=Math.min(box.width/image.naturalWidth,box.height/image.naturalHeight);
  const width=image.naturalWidth*ratio,height=image.naturalHeight*ratio;
  const end={left:box.left+(box.width-width)/2,top:box.top+(box.height-height)/2,width,height};
  document.body.classList.add('photo-in-flight');
  const photo=layer(image.cloneNode(false));
  photo.loading='eager';
  photo.className='motion-photo';
  play(photo,[{...bounds(rect),borderRadius:'16px'},{...bounds(end),borderRadius:'8px'}]);
 }
 function reveal(surface,from,closing){
  const run=current;
  function play(el,frames){
   const animation=el.animate(frames,{duration:closing?200:240,direction:closing?'reverse':'normal',
    easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
   run.animations.push(animation);
   return animation;
  }
  let frames=[{opacity:0},{opacity:1}];
  if(from){
   const r=from.rect,b=surface.getBoundingClientRect();
   const clip='inset('+(r.top-b.top)+'px '+(b.right-r.right)+'px '+(b.bottom-r.bottom)+'px '+(r.left-b.left)+'px round 16px)';
   frames=[{clipPath:clip},{clipPath:'inset(0px 0px 0px 0px round 0px)'}];
   // Reveal real text at its final size. A separate cover keeps the source tint.
   const veil=layer(document.createElement('div'));
   veil.className='app motion-veil';
   if(!from.image){
    const face=visualCopy(from.el);
    Object.assign(face.style,{width:r.width+'px',height:r.height+'px',maxWidth:'none'});
    veil.append(face);
    play(face,[{opacity:1},{opacity:0,offset:.45},{opacity:0}]);
   }
   veil.style.background=from.color;
   const viewport=surface===home?{left:0,top:0,width:innerWidth,height:innerHeight}:b;
   play(veil,[{...bounds(r),borderRadius:'16px',opacity:1},{...bounds(viewport),borderRadius:'0px',opacity:0}]);
   if(from.image)photoFlight(from.image,r,play);
  }
  play(surface,frames).onfinish=()=>{if(current===run)stop()};
 }
 function folder(next){
  if(!begin())return;
  const prior=currentFolder;
  const from=card('folder',next);
  const back=!!prior&&folderPath(prior).some(f=>f.parentId===next);
  const run=current,frame=freezeHome();
  if(!back)home.classList.add('revealing');
  return ()=>{
   if(current!==run)return;
   if(back)reveal(frame,card('folder',prior),true);
   else reveal(home,from,false);
  };
 }
 function paper(closing){
  if(!closing){
   const note=db.notes.find(n=>n.id===editingNote);
   source={type:note?.hiddenPhotoNote?'photo':'note',id:note?.photoId||editingNote,y:scrollY};
  }
  const origin=source;
  if(closing)source=null;
  const run=begin();
  if(closing&&origin)window.scrollTo(0,origin.y);
  if(!run)return;
  const sheet=$('noteModal');
  if(closing){
   if(sheet.contains(document.activeElement))document.activeElement.blur();
   sheet.classList.add('returning');
  }
  // Resolve the destination after openPaper or the synchronous home render.
  queueMicrotask(()=>{
   if(current!==run)return;
   if(closing&&origin)window.scrollTo(0,origin.y);
   const from=origin&&card(origin.type,origin.id);
   if(closing&&from&&origin.type==='photo')from.image=$('linkedPhotoEditorPreview').querySelector('img')||from.image;
   reveal(sheet,from,closing);
  });
 }
 // Animate the live sheet. The cover carries only the cell's tints, never the day list.
 function day(closing){
  const page=$('dayPage');
  if(current?.day && current.closing!==closing && enabled()){
   current.closing=closing;
   page.classList.toggle('day-returning',closing);
   if(!current.animations[0].currentTime){stop();return}
   for(const animation of current.animations)animation.reverse();
   return;
  }
  const run=begin();
  if(!run)return;
  run.day=true;
  run.closing=closing;
  page.classList.toggle('day-returning',closing);
  const cell=$('calendarDays').querySelector('[aria-pressed=true]');
  const r=cell?.getBoundingClientRect(),box=page.getBoundingClientRect();
  const anchored=r&&visible(r)&&r.top<$('calendarScreen').getBoundingClientRect().bottom;
  const timing={duration:240,direction:closing?'reverse':'normal',fill:'both',easing:'cubic-bezier(.4,0,.2,1)'};
  const frames=anchored?[
   {transform:'translate('+(r.left-box.left)+'px,'+(r.top-box.top)+'px) scale('+r.width/box.width+','+r.height/box.height+')',opacity:0},
   {opacity:1,offset:.12},
   {transform:'none',opacity:1}
  ]:[{opacity:0},{opacity:1}];
  const flight=page.animate(frames,timing);
  run.animations.push(flight);
  if(anchored){
   const cover=layer(document.createElement('div'));
   cover.className='day-cover';
   cover.append(cell.querySelector('.calendar-fill').cloneNode(true));
   page.append(cover);
   run.animations.push(cover.animate([{opacity:1},{opacity:1,offset:.15},{opacity:0,offset:.85},{opacity:0}],timing));
  }
  // Prevent another tap from activating a card underneath the moving sheet.
  const guard=layer(document.createElement('div'));
  guard.inert=false;
  guard.className='day-motion-guard';
  flight.onfinish=()=>{if(current===run)stop()};
 }
 function syncPlus(){
  const open=$('createChoiceModal').classList.contains('show');
  $('fab').setAttribute('aria-expanded',String(open));
  $('fab').setAttribute('aria-label',open?'Закрыть':'Создать');
 }
 new MutationObserver(syncPlus).observe($('createChoiceModal'),{attributes:true,attributeFilter:['class']});
 function refresh(){if(!enabled())stop()}
 reduced.addEventListener('change',refresh);
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('resize',stop);
 window.addEventListener('pagehide',stop);
 // Ignore a second tap landing on a different card as the folder expands.
 home.addEventListener('click',event=>{
  if(current&&event.detail>0&&event.target.closest('[data-layout-item],[data-note],[data-pin]')){
   event.preventDefault();event.stopImmediatePropagation();
  }
 },true);
 refresh();
 return {folder,paper,day,stop,enabled};
})();
