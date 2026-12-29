function folderPath(id){let a=[],f=db.folders.find(x=>x.id===id);while(f){a.unshift(f);f=db.folders.find(x=>x.id===f.parentId)}return a}

let folderActionTarget=null;
function folderMenu(id){
 const f=db.folders.find(x=>x.id===id);if(!f)return;
 folderActionTarget=id;
 $('folderActionIcon').textContent=f.icon;
 $('folderActionIcon').style.background=f.color+'22';
 $('folderActionIcon').style.color=f.color;
 $('folderActionName').textContent=f.name;
 openModal('folderActionsModal');
}
$('folderActionEdit').onclick=()=>{
 if(!folderActionTarget)return;
 const id=folderActionTarget;closeModal('folderActionsModal');editFolder(id);
};
$('folderActionMove').onclick=()=>{
 if(!folderActionTarget)return;
 const id=folderActionTarget;closeModal('folderActionsModal');
 openMoveDialog('folder',id);
};
$('folderActionColor').onclick=()=>{
 if(!folderActionTarget)return;
 const id=folderActionTarget;closeModal('folderActionsModal');editFolder(id);
};
$('folderActionDelete').onclick=()=>{
 if(!folderActionTarget)return;
 editingFolder=folderActionTarget;closeModal('folderActionsModal');openModal('confirmModal');
};

function editFolder(id=null){editingFolder=id;let f=id?db.folders.find(x=>x.id===id):null;$('folderModalTitle').textContent=f?'Настроить папку':'Новая папка';$('folderName').value=f?.name||'';selectedIcon=f?.icon||'📁';selectedColor=f?.color||colors[2];renderIconPicker();renderPalette();openModal('folderModal')}
function renderIconPicker(){$('iconTabs').innerHTML=Object.keys(iconGroups).map(t=>`<button class="tab ${t===activeIconTab?'active':''}" data-tab="${t}">${t}</button>`).join('');$('iconTabs').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{activeIconTab=b.dataset.tab;renderIconPicker()});$('iconGrid').innerHTML=iconGroups[activeIconTab].map(i=>`<button class="icon-choice ${i===selectedIcon?'selected':''}" data-icon="${i}">${i}</button>`).join('');$('iconGrid').querySelectorAll('[data-icon]').forEach(b=>b.onclick=()=>{selectedIcon=b.dataset.icon;renderIconPicker()})}
function renderPalette(){
 $('palette').innerHTML=colors.map(c=>`<button type="button" class="swatch ${c.toLowerCase()===selectedColor.toLowerCase()?'selected':''}" style="background:${c}" data-color="${c}"></button>`).join('');
 $('palette').querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{selectedColor=b.dataset.color;renderPalette()});
 const saved=$('folderSavedColors');saved.innerHTML=(db.folderColors||[]).map((c,i)=>`<span class="saved-color-item"><button type="button" class="swatch ${c.toLowerCase()===selectedColor.toLowerCase()?'selected':''}" style="background:${c}" data-folder-saved-color="${c}" aria-label="Применить цвет"></button><button type="button" class="saved-color-remove" data-folder-color-remove="${i}" aria-label="Удалить сохранённый цвет">×</button></span>`).join('')||'<span class="saved-color-empty">Сохранённых цветов пока нет</span>';
 saved.querySelectorAll('[data-folder-saved-color]').forEach(b=>b.onclick=()=>{selectedColor=b.dataset.folderSavedColor;renderPalette()});
 saved.querySelectorAll('[data-folder-color-remove]').forEach(b=>b.onclick=()=>{db.folderColors.splice(Number(b.dataset.folderColorRemove),1);save();renderPalette()});
 $('folderCustomColorPreview').style.background=selectedColor;
}
$('saveFolder').onclick=()=>{let name=$('folderName').value.trim();if(!name){toast('Укажи название папки');return}if(editingFolder){let f=db.folders.find(x=>x.id===editingFolder);Object.assign(f,{name,icon:selectedIcon,color:selectedColor})}else db.folders.push({id:uid(),parentId:currentFolder,name,icon:selectedIcon,color:selectedColor,createdAt:Date.now()});save();closeModal('folderModal');render();toast('Папка сохранена')};
