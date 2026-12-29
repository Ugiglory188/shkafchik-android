// Keep navigation state outside editable HTML, undo snapshots and backups.
const documentGuide=(()=>{
 const page=$('paperScroll'),guide=$('guide'),input=$('findNoteText');
 const supportsHighlights=!!window.CSS?.highlights&&typeof Highlight==='function';
 let tab='',generation=0,positionTimer,searchTimer,frame=0,restoring=false;
 let matches=[],current=-1;
 const visible=()=>$('noteModal').classList.contains('show');
 function remember(){
  if(restoring||!editingNote||!visible())return;
  const position={y:page.scrollTop,rev:db.notes.find(n=>n.id===editingNote)?.updatedAt};
  const range=savedEditorRange;
  if(range&&textHost.contains(range.startContainer)){
   const path=[];
   for(let node=range.startContainer;node!==textHost;node=node.parentNode){
    path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes,node));
   }
   position.path=path;position.offset=range.startOffset;
   position.text=range.startContainer.nodeType===3;
  }
  if(durableAndroid)durablePut('editor:position',{id:editingNote,position}).catch(()=>{});
  try{localStorage.setItem('paper.position.'+editingNote,JSON.stringify(position))}catch{}
 }
 function later(){
  clearTimeout(positionTimer);
  positionTimer=setTimeout(remember,240);
 }
 function openNote(note){
  hide();input.value='';clearTimeout(positionTimer);
  restoring=true;
  let position;
  try{position=JSON.parse(localStorage.getItem('paper.position.'+note?.id))}catch{}
  if(!note||position?.rev!==note.updatedAt)position=null;
  if(position?.path){
   try{
    let node=position.path.reduce((n,index)=>n.childNodes[index],textHost);
    if(position.text&&node.nodeType===1)node=node.firstChild;
    const r=new Range();r.setStart(node,position.offset);r.collapse(true);
    savedEditorRange=r;
   }catch{savedEditorRange=null}
  }
  page.scrollTop=position?.y||0;
  restoring=false;
 }
 page.addEventListener('scroll',later,{passive:true});
 document.addEventListener('selectionchange',()=>{
  if(document.activeElement===textHost&&visible())later();
 });
 // Preserve the insertion point without summoning the keyboard on opening.
 let tapping=false;
 textHost.addEventListener('pointerdown',()=>{tapping=true;setTimeout(()=>tapping=false,350)});
 textHost.addEventListener('focus',()=>{
  if(!tapping&&savedEditorRange&&textHost.contains(savedEditorRange.startContainer)){
   const range=savedEditorRange.cloneRange();
   getSelection().removeAllRanges();getSelection().addRange(range);
  }
 });
 function clearMarks(){
  if(supportsHighlights){
   CSS.highlights.delete('note-results');CSS.highlights.delete('note-current');
  }
  page.querySelectorAll('.searchRect').forEach(el=>el.remove());
  $('noteTitle').classList.remove('searchTitle');$('readingTitle').classList.remove('searchTitle');
 }
 function invalidate(){
  generation++;clearTimeout(searchTimer);cancelAnimationFrame(frame);frame=0;
  if(tab==='find')clearMarks();
  matches=[];current=-1;
  if(tab==='find')searchTimer=setTimeout(search,200);
 }
 function hide(){
  if(guide.hidden)return false;
  guide.hidden=true;invalidate();clearTimeout(searchTimer);tab='';
  return true;
 }
 function jump(element){
  page.scrollTop+=element.getBoundingClientRect().top-page.getBoundingClientRect().top-14;
  later();
 }
 function outline(){
  const list=$('headingList');list.replaceChildren();
  const token=generation,nodes=textHost.querySelectorAll('h1,h2,h3,h4,h5,h6');
  let index=0;
  function batch(){
   if(generation!==token)return;
   const frag=document.createDocumentFragment(),end=Math.min(nodes.length,index+80);
   for(;index<end;index++){
    const heading=nodes[index],label=heading.textContent.trim();
    if(!label)continue;
    const btn=document.createElement('button');
    btn.style.paddingLeft=(6+14*(Number(heading.tagName[1])-1))+'px';
    btn.textContent=label;btn.title=label;
    btn.onclick=()=>{hide();jump(heading)};
    frag.append(btn);
   }
   list.append(frag);
   if(index<nodes.length)requestAnimationFrame(batch);
  }
  batch();
 }
 function counts(){
  const body=plainTextFromEditor();
  const words=(body.match(/[\p{L}\p{N}]+(?:[’'‑-][\p{L}\p{N}]+)*/gu)||[]).length;
  let chars=0,solid=0;
  for(const ch of body){chars++;if(!/\s/u.test(ch))solid++}
  const stats=$('guideStatistics');stats.replaceChildren();
  for(const [label,value] of [['Слов',words],['Символов с пробелами',chars],['Символов без пробелов',solid],['Чтение',words?'≈ '+Math.ceil(words/200)+' мин':'0 мин']]){
   const row=document.createElement('div'),strong=document.createElement('b');
   row.append(label);strong.textContent=typeof value==='number'?value.toLocaleString('ru-RU'):value;
   row.append(strong);stats.append(row);
  }
 }
 function show(name){
  paperMenu(false);paperTray();hideContentTools();document.activeElement?.blur();
  hide();tab=name;guide.hidden=false;guide.scrollTop=0;
  for(const [id,pageId,key] of [['guideIndex','guideContents','index'],['guideFind','guideSearch','find'],['guideCounts','guideStatistics','counts']]){
   $(id).setAttribute('aria-pressed',String(name===key));$(pageId).hidden=name!==key;
  }
  if(name==='index')outline();
  if(name==='counts')counts();
  if(name==='find'){input.focus();search()}
 }
 function locate(parts,offset,end){
  let lo=0,hi=parts.length-1;
  while(lo<hi){
   const mid=(lo+hi+1)>>1;
   if(parts[mid].at<offset||!end&&parts[mid].at===offset)lo=mid;
   else hi=mid-1;
  }
  return [parts[lo].node,offset-parts[lo].at];
 }
 function rangeOf(i){
  const hit=matches[i];if(!hit?.group)return null;
  const range=new Range(),parts=hit.group.parts;
  range.setStart(...locate(parts,hit.start,false));
  range.setEnd(...locate(parts,hit.end,true));return range;
 }
 function clearAndPaint(){
  frame=0;clearMarks();
  if(current<0||tab!=='find')return;
  const r=rangeOf(current);
  if(!r){
   $('noteTitle').classList.add('searchTitle');$('readingTitle').classList.add('searchTitle');
  }
  // Do not construct thousands of live ranges in large manuscripts.
  let center=current;
  if(matches.length>240){
   const rect=page.getBoundingClientRect();
   let lo=0,hi=matches.length;
   while(lo<hi){
    const i=(lo+hi)>>1;
    if((rangeOf(i)?.getBoundingClientRect().bottom??-1)<rect.top)lo=i+1;else hi=i;
   }
   center=lo;
  }
  const ranges=[];
  for(let i=Math.max(0,center-10);i<Math.min(matches.length,center+240);i++){
   if(i===current)continue;
   const other=rangeOf(i);if(other)ranges.push(other);
  }
  if(supportsHighlights){
   CSS.highlights.set('note-results',new Highlight(...ranges));
   if(r)CSS.highlights.set('note-current',new Highlight(r));
  }else{
   const box=page.getBoundingClientRect();
   for(const item of [...ranges,r])if(item)for(const rect of item.getClientRects()){
    if(rect.bottom<box.top||rect.top>box.bottom)continue;
    const mark=document.createElement('span');mark.className='searchRect';
    Object.assign(mark.style,{left:rect.left-box.left+'px',top:rect.top-box.top+page.scrollTop+'px',
     width:rect.width+'px',height:rect.height+'px',opacity:item===r?'1':'.55'});
    page.append(mark);
   }
  }
 }
 function move(delta){
  if(!matches.length)return;
  current=(current+delta+matches.length)%matches.length;
  $('matchCount').textContent=(current+1)+' / '+matches.length;
  const r=rangeOf(current);
  if(!r)page.scrollTop=0;
  else{
   const cell=r.startContainer.parentElement.closest('td');
   if(cell)cell.scrollIntoView({block:'nearest',inline:'nearest'});
   page.scrollTop+=r.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientHeight*.33;
  }
  clearAndPaint();
 }
 function search(){
  const token=++generation,term=input.value;
  clearMarks();matches=[];current=-1;
  $('matchCount').textContent=term?'…':'';
  if(!term)return;
  const pattern=new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
  const hits=[];
  function collect(value,group){
   pattern.lastIndex=0;
   for(let found;(found=pattern.exec(value));)hits.push({group,start:found.index,end:pattern.lastIndex});
  }
  collect($('noteTitle').value,null);
  const walker=document.createTreeWalker(textHost,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
  let group=null,value='',parent=null;
  function finish(){
   if(group)collect(value,group);
   group=null;value='';parent=null;
  }
  function batch(){
   if(token!==generation||tab!=='find')return;
   const start=performance.now();let n;
   while((n=walker.nextNode())){
    if(n.nodeType===1){
     if(n.matches('br,hr,figure,p,li,div,h1,h2,h3,blockquote,pre,td'))finish();
    }else if(n.length){
     const block=n.parentElement.closest('p,li,div,h1,h2,h3,h4,h5,h6,blockquote,pre,td,figcaption');
     if(block!==parent)finish();
     parent=block;
     if(!group)group={parts:[]};
     group.parts.push({node:n,at:value.length});value+=n.data;
    }
    if(performance.now()-start>8){requestAnimationFrame(batch);return}
   }
   finish();matches=hits;
   if(!hits.length)$('matchCount').textContent='0 / 0';
   else move(1);
  }
  batch();
 }
 page.addEventListener('scroll',()=>{
  if(tab==='find'&&current>=0&&!frame&&(matches.length>240||!supportsHighlights))frame=requestAnimationFrame(clearAndPaint);
 },{passive:true});
 input.oninput=()=>{invalidate();$('matchCount').textContent='…'};
 input.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();if(current<0){clearTimeout(searchTimer);search()}else move(e.shiftKey?-1:1)}
 };
 $('matchPrev').onclick=()=>move(-1);$('matchNext').onclick=()=>move(1);
 $('guideStart').onclick=()=>{hide();page.scrollTop=0;later()};
 $('guideEnd').onclick=()=>{hide();page.scrollTop=page.scrollHeight;later()};
 $('openGuide').onclick=$('guideIndex').onclick=$('guideRead').onclick=()=>show('index');
 $('guideFind').onclick=()=>show('find');
 $('quickCounts').onclick=$('openCounts').onclick=$('guideCounts').onclick=()=>show('counts');
 $('guideClose').onclick=hide;
 page.addEventListener('pointerdown',e=>{if(e.target.closest('#noteEditor,#noteTitle')&&tab!=='find')hide()});
 textHost.addEventListener('beforeinput',hide);
 $('noteTitle').addEventListener('beforeinput',hide);
 return {openNote,remember,hide,invalidate};
})();
