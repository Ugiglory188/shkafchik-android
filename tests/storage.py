"""Run with Python, Playwright and Chromium. Uses a fresh profile and synthetic data."""
import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from web_assets import serve_app

page_file = Path(__file__).resolve().parents[1] / "app/src/main/assets/index.html"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"))
    page = browser.new_page(timezone_id="America/New_York")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    serve_app(page, page_file)
    page.goto("http://localhost/index.html")
    page.set_default_timeout(5000)
    js = page.evaluate
    page.wait_for_function("storageReady")
    assert js("""() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      return document.querySelector('link[href="app.css"]').sheet !== null &&
        style('body').marginTop === '0px' &&
        style('#noteModal .modal').flexDirection === 'column' &&
        style('#paperScroll').overflowY === 'auto' &&
        style('#noteEditor').overflowY === 'visible';
    }""")
    print("PASS stylesheet and note scrolling layout")
    assert js("""() => {
      const occurs = (date, repeat, target) =>
        eventOccursOn({date, repeat}, new Date(target+'T00:00:00'));
      return daysInMonth(2024,2)===29 && daysInMonth(2100,2)===28 &&
        dayKey(new Date(2222,0,1))==='2222-01-01' &&
        !occurs('2024-03-10','daily','2024-03-09') &&
        occurs('2024-03-03','weekly','2024-03-10') &&
        !occurs('2024-01-31','monthly','2024-02-29') &&
        occurs('2024-01-31','monthly','2024-03-31') &&
        !occurs('2024-02-29','yearly','2025-02-28') &&
        occurs('2024-02-29','yearly','2028-02-29');
    }""")
    print("PASS calendar dates, DST and recurrences")
    # Separate profile so the fake Android bridge cannot affect storage fixtures.
    probe = browser.new_page()
    serve_app(probe, page_file)
    probe.add_init_script("""window.AndroidAPI = {
      syncReminders: json => { window.schedule = JSON.parse(json); }
    }""")
    probe.goto("http://localhost/index.html")
    probe.wait_for_function("storageReady && location.hash==='#app'")
    probe.evaluate("""() => {
      $('calendarNav').click();
      $('addCalendarEvent').click();
      $('eventTitle').value='Встреча';
      changeRange('date','2096-02-29');
      changeRange('time','17:35');
      $('eventRepeat').value='weekly';
      $('saveEvent').click();
    }""")
    probe.wait_for_function("window.schedule?.[0]?.repeat==='weekly'")
    assert probe.evaluate("openReminderEvent(schedule[0].id)")
    probe.wait_for_function("editingCalendarEvent===schedule[0].id")
    assert probe.evaluate("""$('eventTitle').value==='Встреча' &&
        draft.date==='2096-02-29' && draft.time==='17:35' && draft.endTime==='18:35'""")
    probe.on("dialog", lambda dialog: dialog.accept())
    probe.evaluate("$('deleteEvent').click()")
    probe.click('[data-series-scope="all"]')
    probe.wait_for_function("schedule.length===0")
    probe.evaluate("""async () => {
      $('homeNav').click();
      editFolder();
      $('folderName').value='Архив';
      $('saveFolder').click();
      const key='folder:'+db.folders[0].id;
      startLayoutEditing();
      placeItem(key,3,2);
      await finishLayoutEditing();
      startLayoutEditing();
      placeItem(key,1,1);
      cancelLayoutEditing();
    }""")
    probe.wait_for_function("""() => {
      const saved=JSON.parse(localStorage.shkafchik_db);
      const slot=saved?.homeSlots?.root?.['folder:'+db.folders[0].id];
      return slot?.col===3 && slot.row===2;
    }""")
    probe.evaluate("save()")
    probe.reload()
    probe.wait_for_function("storageReady && location.hash==='#app'")
    assert probe.evaluate("""() => {
      const folder=db.folders[0];
      const slot=db.homeSlots.root['folder:'+folder.id];
      return folder.name==='Архив' && slot.col===3 && slot.row===2 &&
        getHomeItems().some(item=>item.key==='folder:'+folder.id);
    }""")
    print("PASS folder creation, grid placement, cancellation and reload")
    probe.evaluate("""async () => {
      editNote();
      const editor=$('noteEditor');
      editor.textContent='Путеводитель';
      editor.focus();
      const range=document.createRange();
      range.selectNodeContents(editor);
      const selection=window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      rememberEditorSelection();
      document.querySelector('#editorToolbar [data-cmd=bold]').click();
      await $('saveNote').onclick();
      $('settingsBtn').click();
      $('languageSelect').value='en';
      $('languageSelect').dispatchEvent(new Event('change'));
      $('applySettings').click();
      await save();
    }""")
    probe.reload()
    probe.wait_for_function("storageReady && location.hash==='#app'")
    assert probe.evaluate("""() => {
      if($('languageSelect').value!=='en')return false;
      $('searchToggle').click();
      $('searchInput').value='путеводитель';
      $('searchInput').dispatchEvent(new Event('input'));
      const result=$('notesList').querySelector('[data-note]');
      if(!result)return false;
      editNote(result.dataset.note);
      const bold=$('noteEditor').querySelector('b,strong');
      return bold?.textContent==='Путеводитель';
    }""")
    probe.go_back()
    probe.wait_for_function("!$('noteModal').classList.contains('show')")
    print("PASS formatting, language, search and back navigation after reload")
    # A single sheet for editing and reading, including an untitled chapter.
    probe.set_viewport_size({"width": 360, "height": 410})
    probe.evaluate("""() => {
      editNote();
      const host=$('noteEditor');
      host.innerHTML='<h2>Часть</h2><p>Начало</p><ol start="7"><li>Запись</li></ol>';
      host.focus();
      getSelection().selectAllChildren(host.querySelector('p'));
      rememberEditorSelection();
      document.querySelector('[data-panel=marker]').click();
      document.querySelector('[data-tray=marker] button').click();
    }""")
    probe.wait_for_function("editingNote && !editorDirty")
    paper_id = probe.evaluate("editingNote")
    assert probe.evaluate("""() => {
      const note=db.notes.find(n=>n.id===editingNote);
      const row=$('paperRow');
      return !note.title && note.bodyHtml.includes('data-block="heading"') &&
        note.bodyHtml.includes('background-color') && note.bodyHtml.includes('data-block="list"') &&
        row.scrollWidth<=row.clientWidth && row.getBoundingClientRect().bottom<=innerHeight;
    }""")
    probe.click('#readPaper')
    probe.wait_for_function("!$('noteEditor').isContentEditable")
    assert probe.evaluate("!$('paperDock').offsetHeight && $('noteTitle').readOnly")
    probe.click('#exitReading')
    probe.evaluate("""() => {
      $('noteEditor').append(' Конец');
      $('noteEditor').dispatchEvent(new Event('input'));
      savePaperOnPause();
    }""")
    probe.wait_for_function("!editorDirty")
    probe.reload()
    probe.wait_for_function("storageReady && location.hash==='#app'")
    probe.evaluate("id=>viewNote(id)", paper_id)
    assert probe.evaluate("""!$('noteTitle').value && $('noteEditor').isContentEditable &&
      $('noteEditor').querySelector('ol').start===7 && $('noteEditor').innerText.includes('Конец')""")
    print("PASS untitled blocks, marker, compact toolbar, reading and pause")
    probe.close()
    print("PASS calendar, schedule sync and reminder navigation")
    # Exercise native clipboard commands in an isolated, foreground Chromium page.
    typing = browser.new_page(viewport={"width": 360, "height": 410}, has_touch=True)
    typing.set_default_timeout(7000)
    typing.on("pageerror", lambda error: errors.append(str(error)))
    serve_app(typing, page_file)
    typing.goto("http://localhost/index.html")
    typing.wait_for_function("storageReady && location.hash==='#app'")
    act, tap, keys = typing.evaluate, typing.tap, typing.keyboard

    def tray(name):
        tap(f'[data-panel="{name}"]')

    act("editNote()")
    tap("#noteEditor")
    for cmd in ("bold", "italic", "underline"):
        tap(f"[data-cmd={cmd}]")
    tray("styles")
    tap("[data-cmd=strikeThrough]")
    keys.insert_text("Письмо")
    assert act("['bold','italic','underline','strikeThrough'].every(c=>document.queryCommandState(c))")
    keys.press("Control+a")
    tray("styles")
    typing.select_option("#typeSize", "5")
    tray("styles")
    tap("[data-style=h2]")
    tray("styles")
    tap("[data-cmd=justifyCenter]")
    assert act("""!!$('noteEditor').querySelector('h2') &&
        getComputedStyle($('noteEditor').querySelector('h2')).textAlign==='center'""")
    keys.press("Control+z")
    assert act("getComputedStyle($('noteEditor').querySelector('h2')).textAlign!=='center'")
    keys.press("Control+y")
    assert act("getComputedStyle($('noteEditor').querySelector('h2')).textAlign==='center'")
    act("""() => {
      const text=document.createTreeWalker($('noteEditor'),NodeFilter.SHOW_TEXT).nextNode();
      getSelection().setBaseAndExtent(text,1,text,4);
      rememberEditorSelection();
    }""")
    tray("ink")
    typing.fill("[data-tray=ink] input[type=text]", "#138842")
    tap("[data-tray=ink] .favorite")
    tap("[data-tray=ink] .applyColor")
    assert act("getSelection().toString()==='ись'")
    tray("marker")
    tap("[data-tray=marker] .swatches button:nth-child(2)")
    assert act("""$('noteEditor').innerHTML.includes('background-color') &&
        $('noteEditor').querySelector('font[color="#138842"]').textContent==='ись'""")
    tray("marker")
    tap("[data-tray=marker] .swatches button:last-child")
    assert act("""$('noteEditor').querySelector('font[color="#138842"]').textContent==='ись' &&
        !$('noteEditor').innerHTML.includes('rgb(255, 194, 149)')""")
    keys.press("Control+a")
    keys.press("Control+c")
    keys.press("End")
    keys.press("Enter")
    keys.press("Control+v")
    typing.wait_for_function("$('noteEditor').textContent.split('Письмо').length===3")
    act("finishNote(false)")
    first = act("editingNote")
    act("editNote()")
    tap("#noteEditor")
    tray("lists")
    typing.fill("#startAt", "37")
    tap("#setStart")
    keys.insert_text("Начало")
    keys.press("Enter")
    keys.insert_text("Продолжение")
    keys.press("Enter")
    keys.press("Enter")
    keys.insert_text("Задача")
    assert act("""$('noteEditor').querySelector('ol').start===37 &&
        $('noteEditor').querySelectorAll('li').length===2""")
    tray("lists")
    tap("#checklistBtn")
    keys.press("Enter")
    keys.insert_text("Проверка")
    keys.press("Enter")
    keys.press("Enter")
    keys.insert_text("Конец")
    tap("#noteEditor input[type=checkbox]")
    assert act("""$('noteEditor').querySelectorAll('.check-row').length===2 &&
        ![...$('noteEditor').querySelectorAll('.check-row')].some(n=>n.textContent.includes('Конец'))""")
    act("finishNote(false)")
    second = act("editingNote")
    typing.reload()
    typing.wait_for_function("storageReady && location.hash==='#app'")
    act("id=>editNote(id)", second)
    assert act("""$('noteEditor').querySelector('ol').start===37 &&
        $('noteEditor').querySelector('input').checked && $('noteEditor').textContent.includes('Конец')""")
    act("finishNote(false)")
    act("id=>editNote(id)", first)
    assert act("""$('noteEditor').querySelector('h2') &&
        $('noteEditor').querySelector('font[color="#138842"]') &&
        getComputedStyle($('noteEditor').querySelector('font[size]')).fontSize==='24px'""")
    tray("ink")
    tap("[data-tray=ink] [data-tab=stars]")
    assert typing.locator('[data-tray=ink] [aria-label="#138842"]').count() == 1
    assert not errors, errors
    typing.close()
    doc=browser.new_page(viewport={"width":360,"height":640},has_touch=True,is_mobile=True)
    doc.set_default_timeout(10000)
    doc.on('pageerror',lambda e: errors.append(str(e)))
    serve_app(doc,page_file)
    doc.goto("http://localhost/index.html")
    ready="storageReady && location.hash==='#app'"
    doc.wait_for_function(ready)
    ev,click,wait=doc.evaluate,doc.click,doc.wait_for_function
    ev("""()=>{editNote();const el=$('noteEditor');el.textContent='ДоПосле';el.focus();
        getSelection().collapse(el.firstChild,2);rememberEditorSelection()}""")
    click('[data-panel=add]')
    assert ev("$('paperPanels').scrollWidth<=$('paperPanels').clientWidth")
    click('#imageBtn',no_wait_after=True)
    ev("""async()=>{
      const cv=document.createElement('canvas');
      const blob=await new Promise(r=>cv.toBlob(r));
      await importDocuments([new File([blob],'first.png',{type:'image/png'}),
        new File([blob],'other.png',{type:'image/png'})],true);
      await importDocuments([new File(['original text'],'book.txt',{type:'text/plain'})],false)
    }""")
    wait("!editorDirty && $('noteEditor').querySelectorAll('figure img').length===2 && $('noteEditor').querySelector('img').naturalWidth>0")
    assert ev("textHost.firstChild.textContent==='До' && textHost.lastChild.textContent==='После'")
    click('#noteEditor figure img')
    click('[data-pic=center]')
    click('[data-pic=caption]')
    doc.fill('#objectFields input','Подпись')
    click('#objectForm [type=submit]')
    click('[data-pic=down]')
    assert ev("textHost.querySelectorAll('figure')[1].querySelector('figcaption').textContent==='Подпись'")
    click('[data-pic=zoom]')
    click('[data-zoom=in]')
    assert ev("large.style.transform.includes('1.5')")
    click('[data-zoom=close]')
    click('[data-pic=remove]')
    assert ev("textHost.querySelectorAll('figure').length===1")
    ev("textHistory.step(true)")
    assert ev("textHost.querySelectorAll('figure').length===2")
    ev("caret(textHost,true)")
    click('[data-panel=add]')
    click('#newTable')
    doc.locator('#objectFields input').nth(1).fill('6')
    click('#objectForm [type=submit]')
    click('[data-table="row+"]')
    click('[data-table="col+"]')
    assert ev("activeCell.closest('table').rows.length===4 && activeCell.parentNode.cells.length===7")
    ev("operateTable('width',183);operateTable('color','#448822')")
    ev("caret(activeCell);document.execCommand('insertText',false,'Ячейка');getSelection().selectAllChildren(activeCell);rememberEditorSelection()")
    click('[data-cmd=bold]')
    assert ev("!!textHost.querySelector('td b')")
    ev("operateTable('col+');textHistory.step(true);textHistory.step(false);textHistory.step(true)")
    assert ev("textHost.querySelector('.tableBox').scrollWidth>textHost.clientWidth")
    ev("localStorage.paperTheme='dark';paperTheme()")
    assert ev("$('noteModal').classList.contains('dark')")
    assert ev("finishNote(false)")
    doc.reload()
    wait(ready)
    ev("viewNote(db.notes[0].id)")
    assert ev("""textHost.querySelector('td b').textContent==='Ячейка' &&
        textHost.querySelector('col').style.width==='183px' && textHost.querySelector('td').style.backgroundColor &&
        textHost.querySelectorAll('figure').length===2 && textHost.querySelector('figcaption').textContent==='Подпись'""")
    assert ev("!localStorage.shkafchik_db.includes('blob:') && !localStorage.shkafchik_db.includes('base64,')")
    assert ev("finishNote(false)")
    archive=ev("""async()=>{window.AndroidAPI={saveBackup:(_,s)=>window.snapshot=s};
      await makeBackup();return JSON.parse(window.snapshot)}""")
    files=archive['data']['notes'][0]['attachments']
    assert len(files)==3 and all('assetKey' not in x for x in files)
    assert files[2]['data'].endswith('b3JpZ2luYWwgdGV4dA==')
    with doc.expect_navigation():
        ev("""backup=>{window.confirm=()=>true;window.alert=()=>{};
            $('backupFileInput').onchange({target:{files:[new File([JSON.stringify(backup)],'copy.json')]}})}""",archive)
    wait(ready)
    assert ev("""async()=>{const files=db.notes[0].attachments;
      return await (await documentBytes(files[2])).text()==='original text' &&
        await asDataURL(await documentBytes(files[0]))==='"""+files[0]['data']+"""'}""")
    assert not errors, errors
    doc.close()
    print("PASS original photos, movement, caption, zoom, table, formatting, undo and backup")

    print("PASS selection, clipboard, color, history, lists and reopening")
    # Regression checks for 0.2.65. Work in the clean profile before storage fixtures.
    assert js("$('foldersHeading').offsetHeight===0 && $('notesHeading').offsetHeight===0")
    assert js("""async()=>{
      db.folders=[{id:'top',name:'Дом',parentId:null},{id:'sub',name:'Этаж',parentId:'top'}];
      db.notes=[null,'top','sub'].map((folderId,i)=>({id:'n'+i,title:'Тест '+i,folderId,body:'Текст',attachments:[]}));
      if(!await save())return false;
      render();
      if(!$('foldersHeading').offsetHeight)return false;
      $('searchInput').value='тЕсТ';
      const count=()=>{render();return $('notesList').querySelectorAll('[data-note]').length};
      if(count()!==3)return false;
      currentFolder='top';
      if(count()!==2)return false;
      searchScope='all';
      if(count()!==3)return false;
      currentFolder=null;$('searchInput').value='';render();
      return true;
    }""")
    js("editNote('n0')")
    page.locator('#noteTitle').fill('Быстрая правка')
    js("""()=>{
      document.querySelector('[data-close=noteModal]').click();
      editNote('n1');
    }""")
    page.wait_for_function("editingNote==='n1' && !editorFlush")
    assert js("JSON.parse(localStorage.shkafchik_db).notes[0].title==='Быстрая правка'")
    page.locator('#noteTitle').fill('Тап по фону')
    js("$('noteModal').click()")
    page.wait_for_function("!$('noteModal').classList.contains('show')")
    assert js("JSON.parse(localStorage.shkafchik_db).notes[1].title==='Тап по фону'")
    js("editNote('n2')")
    page.locator('#noteTitle').fill('Назад')
    js("history.back()")
    page.wait_for_function("!$('noteModal').classList.contains('show')")
    assert js("JSON.parse(localStorage.shkafchik_db).notes[2].title==='Назад'")
    assert js("""async()=>{
      editNote('n0');
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{
        $('noteTitle').value='Повтор';
        $('noteTitle').dispatchEvent(new Event('input'));
        await requestClose('noteModal');
        if(!$('noteModal').classList.contains('show')||$('noteModal').inert||
           JSON.parse(localStorage.shkafchik_db).notes[0].title!=='Быстрая правка')return false;
      }finally{Storage.prototype.setItem=write}
      return await requestClose('noteModal');
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.notes[0].title==='Повтор'")
    assert js("""()=>{
      const day=new Date(2030,3,15,12);
      calendarCursor=day;
      const markers=(events,notes)=>{
        db.events=Array.from({length:events},(_,i)=>({id:'e'+i,title:'E',date:dayKey(day),time:'09:00'}));
        db.notes=Array.from({length:notes},(_,i)=>({id:'n'+i,title:'N',createdAt:+day}));
        renderCalendar();
        const cell=document.querySelector('[data-day="2030-04-15"]');
        return [cell.querySelectorAll(".calendar-fill i").length,
                cell.querySelectorAll(".calendar-marker-note").length,
                cell.querySelector(".calendar-more")?.textContent||""].join(",");
      };
      return markers(12,4)==="1,1,+11" && markers(0,12)==="0,1,"
        && markers(12,0)==="1,0,+11" && markers(1,2)==="1,1,";
    }""")
    js("localStorage.clear()")
    page.reload()
    page.wait_for_function("storageReady")
    print("PASS editor transitions, failed write, search, empty home and marker limit")
    image = js("document.createElement('canvas').toDataURL()")
    old = dict(folders=[], notes=[], photos=[dict(id="p1", data=image)])
    js("data=>localStorage.setItem('shkafchik_db', JSON.stringify(data))", old)
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    assert js("!JSON.parse(localStorage.shkafchik_db).photos[0].data")
    # 0.2.61 saved photos under the object id, without mediaKey.
    js("""async()=>{
      const saved=JSON.parse(localStorage.shkafchik_db);
      const p=saved.photos[0];
      await writeMedia(await openPhotoDB(),[{id:p.id,data:db.photos[0].data}],[p.mediaKey]);
      delete p.mediaKey;
      localStorage.setItem('shkafchik_db',JSON.stringify(saved));
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    js("""async()=>{
      window.AndroidAPI={saveBackup:(name,json)=>window.output=json};
      db.language='en';
      db.folders.push({id:'folder',name:'Тест',parentId:null});
      db.notes.push({id:'note',title:'Тест',body:'Привет',folderId:'folder'});
      db.events.push({id:'event',date:'2029-11-05',title:'Тест',time:'12:00'});
      await makeBackup();
    }""")
    backup = json.loads(js("window.output"))
    assert backup["backupFormat"] == 3 and backup["data"]["language"] == "en"
    baseline = js("localStorage.shkafchik_db")

    def restore(payload, accept=True, success=False):
        if success:
            with page.expect_navigation():
                page.evaluate("s=>{window.confirm=()=>true;window.alert=()=>{}; $('backupFileInput').onchange({target:{files:[new File([s],'test.json')]}})}",json.dumps(payload))
            page.wait_for_function("storageReady")
        else:
            js("""async ([s,ok])=>{
              window.confirm=()=>ok;
              await $('backupFileInput').onchange({target:{files:[new File([s],'test.json')]}});
            }""", [json.dumps(payload), accept])
            assert js("localStorage.shkafchik_db") == baseline
            assert js("!restoring && !document.body.inert")

    restore(old, False)
    restore(dict(old, events={}))
    restore(dict(old, photos=[dict(id="p1",data="data:image/jpeg;base64,AA==")]))
    restore(dict(old, folders=[dict(id="loop",name="F",parentId="loop")]))
    restore(dict(old, notes=[dict(id="n"),dict(id="n")]))
    restore(dict(backup, sha256="invalid"))
    restore(dict(backup, backupFormat=99))
    other = js("document.createElement('canvas').toDataURL('image/jpeg')")
    candidate = dict(old, photos=[dict(id="p1",data=other)])
    js("window.addOriginal=IDBObjectStore.prototype.add; IDBObjectStore.prototype.add=function(){this.transaction.abort()};true")
    restore(candidate)
    js("IDBObjectStore.prototype.add=window.addOriginal;true")
    js("window.original=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};true")
    restore(candidate)
    js("Storage.prototype.setItem=window.original;true")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    restore(dict(backupFormat=2,data=candidate), success=True)
    assert js("db.photos[0].data") == other
    restore(backup, success=True)
    assert js("db.photos[0].data") == image and js("db.language") == "en"
    assert js("db.notes[0].id===db.photos[0].noteId")
    assert js("db.notes[1].body==='Привет' && db.folders[0].name==='Тест' && db.events[0].id==='event'")
    # A home photo and its hidden note have one lifecycle, including in backups.
    assert js("""async()=>{
      db.photos[0].size=2;
      db.homeSlots.root={'photo:p1':{col:2,row:4}};
      db.notes[0].body='Подпись';
      db.notes[0].attachments=[{name:'a.txt',data:'data:text/plain;base64,QQ=='}];
      await save();
      openObjectActions('photo','p1');
      runObjectAction('delete');
      if(!$('deleteNoteConfirmModal').classList.contains('show'))return false;
      await $('confirmDeleteNote').onclick();
      return !!db.photos[0].deletedAt;
    }""")
    page.reload()
    page.wait_for_function("location.hash==='#app'")
    assert js("""()=>{
      renderTrash();
      return db.trash.length===1 && db.trash[0].type==='photo'
        && db.photos[0].deletedAt===db.notes[0].deletedAt
        && !$('folderGrid').querySelector('[data-photo="p1"]')
        && $('trashItems').querySelectorAll('[data-restore]').length===1;
    }""")
    copy = js("""async()=>{
      window.AndroidAPI={saveBackup:(_,json)=>window.output=json};
      await makeBackup();
      return JSON.parse(window.output);
    }""")
    restore(copy, success=True)
    assert js("""async()=>{
      renderTrash();
      await $('trashItems').querySelector('[data-restore]').onclick();
      return !db.trash.length && !db.photos[0].deletedAt && !db.notes[0].deletedAt
        && db.notes[0].body==='Подпись' && db.notes[0].attachments[0].name==='a.txt'
        && db.photos[0].size===2 && db.homeSlots.root['photo:p1'].row===4;
    }""")
    assert js("""async()=>{
      confirmNoteRemoval(db.photos[0].noteId);
      await $('confirmDeleteNote').onclick();
      const before=localStorage.shkafchik_db;
      const write=Storage.prototype.setItem;
      window.confirm=()=>true;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{await $('emptyTrash').onclick()}finally{Storage.prototype.setItem=write}
      return db.trash.length===1 && db.photos.length===1 && localStorage.shkafchik_db===before;
    }""")
    assert js("""async()=>{
      const old=db.photos[0].deletedAt;
      db.photos[0].parentId='folder';db.notes[0].folderId='folder';
      editingFolder='folder';
      await $('deleteContents').onclick();
      await restoreTrash('folder','folder');
      if(db.trash.length!==1||db.photos[0].deletedAt!==old)return false;
      await restoreTrash('photo','p1');
      await $('deleteContents').onclick();
      await restoreTrash('folder','folder');
      if(db.trash.length||db.photos[0].deletedAt||db.notes[0].deletedAt)return false;
      await $('moveContents').onclick();
      return db.photos[0].parentId===null && db.notes[0].folderId===null;
    }""")
    assert js("""async()=>{
      activePhotoId='p1';
      openObjectActions('photo',activePhotoId);runObjectAction('delete');
      await $('confirmDeleteNote').onclick();
      const stamp=Date.now()-29*86400000;
      db.photos[0].deletedAt=db.notes[0].deletedAt=db.trash.find(t=>t.type==='photo').deletedAt=stamp;
      await cleanupTrash();
      if(!db.photos.length)return false;
      db.photos[0].deletedAt=db.notes[0].deletedAt=db.trash.find(t=>t.type==='photo').deletedAt=stamp-86400000;
      await cleanupTrash();
      return db.photos.length===0 && !db.notes.some(n=>n.photoId==='p1') && db.notes.some(n=>n.id==='note');
    }""")
    restore(copy, success=True)
    assert js("""async()=>{
      window.confirm=()=>true;
      await $('emptyTrash').onclick();
      return !db.photos.length && !db.trash.length && db.notes.length===1;
    }""")
    restore(backup, success=True)
    print("PASS photo trash, restore, rollback, folders, expiration and purge")
    # A note with only an image, followed by an attachment above the localStorage quota.
    page.set_default_timeout(60000)
    js("""() => {
      editNote();
      $('noteEditor').innerHTML='<img src="'+db.photos[0].data+'" style="width: 47%;">';
    }""")
    assert js("persistNote(false)")
    js("""() => {
      const bytes=new Uint8Array(6*1024*1024);
      bytes[bytes.length-1]=42;
      const file=new File([bytes],'sample.bin',{type:'application/octet-stream'});
      $('fileInput').onchange({target:{files:[file]}});
    }""")
    page.wait_for_function("editorAttachments.length === 1")
    assert js("persistNote(false)")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("""async () => {
      const note=db.notes.find(n=>n.attachments?.length);
      const bytes=new Uint8Array(await (await documentBytes(note.attachments[0])).arrayBuffer());
      return note.bodyHtml.includes('width: 47%') && note.bodyHtml.includes(db.photos[0].data)
        && bytes.length===6*1024*1024 && bytes[bytes.length-1]===42 && !bytes.subarray(0,-1).some(Boolean)
        && note.attachments[0].size===6*1024*1024;
    }""")
    print("Metadata characters after adding 6 MiB:",js("localStorage.shkafchik_db.length"))
    assert js("localStorage.shkafchik_db.length<50000 && !localStorage.shkafchik_db.includes('base64,')")
    assert js("""async()=>{
      window.AndroidAPI={saveBackup:(_,json)=>window.output=json};
      await makeBackup();
      const snapshot=JSON.parse(window.output);
      const note=snapshot.data.notes.find(n=>n.attachments?.length);
      if(!note.bodyHtml.includes('data:image/')||!note.attachments[0].data.startsWith('data:'))return false;
      const persisted=()=>JSON.parse(localStorage.shkafchik_db).notes.find(n=>n.attachments?.length);
      const before=persisted();
      db.notes.find(n=>n.attachments?.length).title='Новое название';
      if(!await save())return false;
      const after=persisted();
      return before.inlineMediaParts[1]===after.inlineMediaParts[1]
        && before.attachments[0].assetKey && before.attachments[0].assetKey===after.attachments[0].assetKey;
    }""")
    # Failed metadata write must leave the previous document readable.
    assert js("""async()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{
        db.notes.find(n=>n.attachments?.length).attachments[0].assetKey=await putDocumentAsset(new Blob(['A']));
        return !await save();
      }finally{Storage.prototype.setItem=original}
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("""async()=>{
      const bytes=await documentBytes(db.notes.find(n=>n.attachments?.length).attachments[0]);
      return bytes.size===6*1024*1024 && (await bytes.slice(-1).text())==='*';
    }""")
    # A photo collection over the WebView localStorage limit.
    large = dict(old, photos=[dict(id=f"photo{i}",data=image) for i in range(12)])
    js("""async()=>{const c=document.createElement('canvas');c.width=c.height=480;
    const ctx=c.getContext('2d'), pixels=ctx.createImageData(480,480);
    for(let i=0;i<pixels.data.length;i++)pixels.data[i]=Math.random()*256;
    ctx.putImageData(pixels,0,0);window.bigImage=c.toDataURL()}""")
    for photo in large["photos"]:
        photo["data"] = js("bigImage")
    assert len(json.dumps(large)) > 10*1024*1024
    restore(large, success=True)
    assert js("db.photos.length===12 && localStorage.shkafchik_db.length<50000")
    # Exercise the actual input handler with a >100 MiB File entirely in the browser.
    with page.expect_navigation():
        size = js("""()=>{
          window.confirm=()=>true;window.alert=()=>{};
          const data=db.photos[0].data;
          const photos=Array.from({length:96},(_,i)=>({id:'big'+i,data}));
          const file=new File([JSON.stringify({folders:[],notes:[],photos})],'big.json');
          $('backupFileInput').onchange({target:{files:[file]}});
          return file.size;
        }""")
    page.wait_for_function("storageReady")
    assert size>100*1024*1024 and js("db.photos.length===96")
    assert js("""async()=>{
      const copy=capture(db);
      await fillBackupPhotos(copy.photos);
      return copy.photos.every(p=>p.data.length>1000000 && p.data===copy.photos[0].data && !p.mediaKey);
    }""")
    page.wait_for_function("document.querySelector('[data-photo=big0] img').naturalWidth>0")
    assert js("document.querySelectorAll('#folderGrid img[src]').length<96")
    page.locator('[data-photo=big95]').scroll_into_view_if_needed()
    page.wait_for_function("document.querySelector('[data-photo=big95] img').naturalWidth>0")
    page.wait_for_function("!document.querySelector('[data-photo=big0] img').hasAttribute('src')")
    assert js("""async()=>{
      const keys=db.photos.map(p=>p.mediaKey);
      if(!await save())return false;
      return db.photos.every((p,i)=>!p.data&&keys[i]===p.mediaKey);
    }""")
    # Distinguishable files verify ordering, hidden photos and non-visible preview paths.
    gallery=dict(folders=[],notes=[],photos=[dict(id=f"tile{i}",data=other if i==17 else image,size=i%4+1) for i in range(30)])
    restore(gallery,success=True)
    assert js("trashPhoto('tile17')")
    js("openPhotoActions('tile29')")
    page.wait_for_function("$('photoActionsPreview').naturalWidth>0")
    js("closeModal('photoActionsModal')")
    js("viewNote(db.photos[28].noteId)")
    page.wait_for_function("$('linkedPhotoEditorPreview').querySelector('img').naturalWidth>0")
    js("closeModal('noteModal')")
    exported=js("""async()=>{
      window.AndroidAPI={saveBackup:(_,json)=>window.output=json};
      await makeBackup();
      return JSON.parse(window.output);
    }""")
    assert [p["data"] for p in exported["data"]["photos"]]==[p["data"] for p in gallery["photos"]]
    restore(exported,success=True)
    assert js("""() => {
      const entry=db.trash.find(t=>t.type==='photo' && t.id==='tile17');
      const photo=db.photos.find(p=>p.id==='tile17');
      const linked=db.notes.find(n=>n.id===photo.noteId);
      return entry?.deletedAt>0 && photo.deletedAt===entry.deletedAt &&
        linked.photoId===photo.id && linked.deletedAt===entry.deletedAt;
    }""")
    assert js("restoreTrash('photo','tile17')")
    assert js("""() => {
      const photo=db.photos.find(p=>p.id==='tile17');
      return !photo.deletedAt && !db.notes.find(n=>n.id===photo.noteId).deletedAt &&
        !db.trash.some(t=>t.type==='photo' && t.id===photo.id);
    }""")
    print("PASS backup preserves trashed photo and linked note until restore")
    assert js("readPhoto(db.photos[17])")==other
    # Offscreen replacement must be durable without rewriting adjacent images.
    assert js("""async()=>{
      const old=db.photos[17].mediaKey,neighbor=db.photos[18].mediaKey;
      db.photos[17].data=await readPhoto(db.photos[18]);
      return await save() && db.photos[17].mediaKey!==old && db.photos[18].mediaKey===neighbor;
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("readPhoto(db.photos[17])")==image
    print("PASS deferred gallery, scroll, previews, backup, trash and replacement")
    print("Restored bytes:",size)
    assert not errors, errors
    print("PASS migration, export, validation, cancellation, rollback and v2/v3 restore")
    browser.close()
