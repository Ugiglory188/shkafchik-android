"""Run with Python, Playwright and Chromium. Uses a fresh profile and synthetic data."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from web_assets import serve_app

page_file = Path(__file__).resolve().parents[1] / "app/src/main/assets/index.html"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"))
    page = browser.new_page(is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    serve_app(page, page_file)
    page.goto("http://localhost/index.html")
    page.set_default_timeout(5000)
    page.wait_for_function("storageReady")
    page.set_viewport_size({"width": 360, "height": 860})
    js = page.evaluate
    click = page.click
    page.on('dialog',lambda dialog: dialog.accept())
    js("""async()=>{
      db.folders=[{id:'p',name:'Проекты',parentId:null},{id:'a',name:'Архив',parentId:'p'},
                  {id:'private',name:'Закрыто',parentId:null,locked:true}];
      const createdAt=+new Date(2030,3,15,12), updatedAt=+new Date(2030,3,16,12);
      db.notes=[{id:'first',folderId:'a',title:'План',body:'Апрель',createdAt,updatedAt},
                {id:'other',title:'Другое',folderId:null,createdAt,updatedAt},
                {id:'privateNote',title:'Скрыто',folderId:'private',createdAt,updatedAt}];
      await save();
    }""")
    click('#calendarNav')
    js("selectCalendarDate(new Date(2030,3,15))")
    click('#openDay')
    assert page.locator('#createdNotes .note').count()==2
    click('#createdGroup summary')
    assert not page.is_visible('#createdNotes')
    click('#linkDayNote')
    page.select_option('#linkFolder','a')
    click('#linkResults [data-calendar-note=first]')
    page.wait_for_selector('#manualNotes .note')
    assert page.locator('#createdNotes .note').count()==1
    assert page.locator('#manualNotes .note-path').inner_text()=='Главная › Проекты › Архив'
    click('#dayNext')
    assert page.locator('#dayNotes .note').count()==0
    assert not page.locator('[data-day="2030-04-16"] .calendar-marker-note').count()
    click('#linkDayNote')
    assert page.locator('#linkResults .note').count()==2
    page.fill('#linkSearch','апрель')
    page.wait_for_function("$('linkResults').querySelectorAll('.note').length===1")
    click('#linkResults [data-calendar-note=first]')
    page.wait_for_function("db.notes[0].calendarDates.length===2")
    click('#manualNotes [data-calendar-note]')
    assert js("editingNote==='first'")
    page.fill('#noteTitle','Новый план')
    click('#noteModal [data-close=noteModal]')
    page.wait_for_selector('#noteModal.show',state='hidden')
    js("openMoveDialog('note','first')")
    click('[data-move-destination=__root__]')
    click('#confirmMove')
    assert page.locator('#manualNotes .note-path').inner_text()=='Главная'
    assert page.locator('#manualNotes .note-title').inner_text()=='Новый план'
    click('#newDayNote')
    click('[data-calendar-note-folder=a]')
    click('#confirmCalendarNoteFolder')
    page.fill('#noteTitle','Созданная')
    click('#noteModal [data-close=noteModal]')
    page.wait_for_function("db.notes.length===4 && !editorDirty")
    assert js("db.notes[3].folderId==='a' && db.notes[3].calendarDates[0]==='2030-04-16'")
    click('#newDayNote')
    click('#confirmCalendarNoteFolder')
    page.fill('#noteTitle','На главной')
    click('#noteModal [data-close=noteModal]')
    page.wait_for_function("db.notes.length===5 && !editorDirty")
    assert js("db.notes[4].folderId===null && db.notes[4].calendarDates.length===1")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.notes[0].calendarDates.length===2 && db.notes.length===5")
    archive=js("""async()=>{
      window.AndroidAPI={saveBackup:(_,s)=>window.copy=s};
      await makeBackup();return JSON.parse(window.copy);
    }""")
    click('#calendarNav')
    js("selectCalendarDate(new Date(2030,3,15))")
    click('#openDay')
    assert js("""async()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{await setNoteLink('first','2030-04-15',false)}finally{Storage.prototype.setItem=write}
      return db.notes[0].calendarDates.length===2;
    }""")
    click('.unlink-note')
    page.wait_for_function("db.notes[0].calendarDates.length===1")
    assert js("db.notes[0].calendarDates[0]==='2030-04-16' && db.notes[0].title==='Новый план'")
    assert page.locator('#createdNotes .note').count()==2
    js("confirmNoteRemoval('first')")
    click('#confirmDeleteNote')
    page.wait_for_function("db.notes[0].deletedAt && !db.notes[0].calendarDates")
    with page.expect_navigation():
        js("""data=>{$('backupFileInput').onchange({target:{files:[
          new File([JSON.stringify(data)],'test.json')]}})}""",archive)
    page.wait_for_function("storageReady")
    assert js("""db.notes.length===5 && db.notes[0].calendarDates.join()==='2030-04-15,2030-04-16'
       && !db.notes[0].deletedAt && db.notes[0].folderId===null && db.notes[0].title==='Новый план'""")
    assert js("""async()=>{
      const old={folders:[],notes:[{id:'old',title:'Раньше'}]};
      if((await normalizeBackup(old)).notes[0].calendarDates)return false;
      old.notes[0].calendarDates=['2030-02-31'];
      try{await normalizeBackup(old);return false}catch{return true}
    }""")
    click('#calendarNav')
    js("""()=>{
      db.notes=Array.from({length:5000},(_,i)=>({id:'n'+i,title:'Текст '+i,folderId:null}));
      db.notes.push({id:'secret',hiddenPhotoNote:true,title:'Текст'});
      selectCalendarDate(new Date(2030,3,15));requestCalendarDay();
    }""")
    click('#linkDayNote')
    assert page.locator('#linkResults .note').count()==40
    page.fill('#linkSearch','текст 4999')
    page.wait_for_selector('#linkResults [data-calendar-note=n4999]')
    assert page.locator('#linkResults .note').count()==1
    js("handleEditorBack();handleEditorBack()")
    js("db.notes.forEach(n=>n.createdAt=+calendarSelected);renderCalendar()")
    assert page.locator("#calendarDayNotes [data-calendar-note]").count()==40
    click("#allDayNotes")
    click("#createdNotes .secondary")
    assert page.locator("#createdNotes .note").count()==80
    assert not errors, errors
    print('PASS creation, links, folder, search, privacy, moving, rollback, trash, restart and backup')
