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
    page.click('#calendarNav')
    click=page.click
    page.on('dialog',lambda dialog:dialog.accept())
    js("""async()=>{
      window.AndroidAPI={syncReminders:s=>window.schedule=JSON.parse(s),saveBackup:(_,s)=>window.copy=s};
      db.events=[{id:'work',date:'2096-03-01',time:'09:00',endDate:'2096-03-01',endTime:'17:00',
          reminder:30,repeat:'daily',title:'Работа',description:'Смена',color:'#123456',allDay:false}];
      await save();
      selectCalendarDate(new Date(2096,2,3));
    }""")
    click('[data-calendar-event=work]')
    assert page.input_value('#date')=='03.03.2096'
    page.fill('#eventTitle','Вечер')
    page.fill('#eventDescription','Особая смена')
    page.select_option('#eventReminder','60')
    click('[data-event-color=none]')
    js("changeRange('date','2096-03-04');changeRange('time','23:30')")
    click('#saveEvent')
    click('[data-series-scope=one]')
    page.wait_for_function('schedule.length===2')
    assert js("""()=>{
      const [root,extra]=schedule;
      return !eventOccursOn(root,new Date(2096,2,3)) && extra.repeat==='none' &&
        extra.date==='2096-03-04' && extra.time==='23:30' && extra.endDate==='2096-03-05' &&
        extra.endTime==='07:30' && extra.reminder===60 && extra.color==='none' &&
        extra.description==='Особая смена' && root.title==='Работа' && db.events.length===1;
    }""")
    assert page.locator('.calendar-event').count()==2
    js("openCalendarEventActions(schedule[1].id)")
    click('#calendarDuplicate')
    assert js("""!editingCalendarEvent && $('eventRepeat').value==='none' &&
      $('eventTitle').value==='Вечер' && draft.endTime==='07:30' && $('eventReminder').value==='60'""")
    page.fill('#eventTitle','Копия')
    click('#saveEvent')
    page.wait_for_function('db.events.length===2')
    assert js("db.events[1].repeat==='none' && schedule[1].title==='Вечер'")
    js("selectCalendarDate(new Date(2096,2,6))")
    click('[data-calendar-event=work]')
    click('#deleteEvent')
    click('[data-series-scope=one]')
    page.wait_for_function("db.events[0].exceptions['2096-03-06']===null")
    assert not page.locator('.calendar-event').count()
    js("selectCalendarDate(new Date(2096,2,7))")
    click('[data-calendar-event=work]')
    click('#deleteEvent')
    click('[data-series-scope=future]')
    page.wait_for_function("db.events[0].until==='2096-03-07'")
    page.reload()
    page.wait_for_function('storageReady')
    click('#undoDelete')
    page.wait_for_function("!db.events[0].until")
    click('#undoDelete')
    page.wait_for_function("!('2096-03-06' in db.events[0].exceptions)")
    assert js("db.events[0].exceptions['2096-03-03'].title==='Вечер'")
    click('#calendarNav')
    js("selectCalendarDate(new Date(2096,2,7))")
    click('[data-calendar-event=work]')
    page.fill('#eventTitle','Новый график')
    page.select_option('#eventRepeat','weekly')
    click('#saveEvent')
    click('[data-series-scope=future]')
    page.wait_for_function("db.events.length===3")
    assert js("""()=>{
      const [first,second]=db.events;
      return first.until==='2096-03-07' && second.repeat==='weekly' &&
       !eventOccursOn(first,new Date(2096,2,7)) && eventOccursOn(second,new Date(2096,2,14))
       && !eventOccursOn(second,new Date(2096,2,15)) && second.title==='Новый график';
    }""")
    assert page.locator('.calendar-event').count()==1
    click('.calendar-event')
    click('#deleteEvent')
    click('[data-series-scope=all]')
    page.wait_for_function('db.events.length===2')
    click('#undoDelete')
    page.wait_for_function('db.events.length===3')
    assert js("""async()=>{
      window.AndroidAPI={saveBackup:(_,s)=>window.archive=s};
      await makeBackup();
      const backup=JSON.parse(archive), restored=await normalizeBackup(backup);
      return !('undoDeletes' in backup.data) && restored.events[0].exceptions['2096-03-03'].time==='23:30' &&
        restored.events[0].until==='2096-03-07';
    }""")
    assert js("""()=>{
      for(const [repeat,first,excluded,next] of [
        ['daily','2096-01-01','2096-01-02','2096-01-03'],
        ['weekly','2096-01-01','2096-01-08','2096-01-15'],
        ['monthly','2096-01-31','2096-03-31','2096-05-31'],
        ['yearly','2096-02-29','2104-02-29','2108-02-29']]){
         const root={id:'r',repeat,date:first,allDay:true,endDate:first,title:'A'};
         const ctx=CalendarSeries.resolve([root],'r',new Date(excluded+'T12:00'));
         const [changed]=CalendarSeries.change(ctx,'one',null);
         if(eventOccursOn(changed,new Date(excluded+'T12:00'))||
             !eventOccursOn(changed,new Date(next+'T12:00')))return false;
      }
      return true;
    }""")
    assert not errors,errors
    print('PASS recurrence, moved override, midnight, projection, duplicate, split, undo after reload, backup')
    js("""async()=>{
      db.notes=[{id:'n',title:'Текст',folderId:null,calendarDates:['2096-03-02']}];
      db.photos=[{id:'p',parentId:null,name:'Фото',size:2,data:document.createElement('canvas').toDataURL()}];
      db.homeSlots={root:{'photo:p':{col:2,row:4}}};
      ensurePhotoNotes();
      db.notes[1].body='Подпись';
      await save();
      viewingNote='n';await $('confirmDeleteNote').onclick();
      await trashPhoto('p');
    }""")
    page.reload()
    page.wait_for_function('storageReady')
    click('#undoDelete')
    page.wait_for_function("!db.photos[0].deletedAt")
    assert js("db.notes[1].body==='Подпись' && !db.notes[1].deletedAt && db.homeSlots.root['photo:p'].row===4")
    assert js("""async()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{await $('undoDelete').onclick()}finally{Storage.prototype.setItem=write}
      return db.notes[0].deletedAt && activeDeletes(db).length===1;
    }""")
    click('#undoDelete')
    page.wait_for_function("!db.notes[0].deletedAt")
    assert js("db.notes[0].calendarDates[0]==='2096-03-02' && !db.trash.length")
    assert not errors,errors
    print('PASS undo queue, photo and caption, slot, calendar link and failed write retry')
    # Restore a real format-3 file with both a split and an edited instance.
    js("window.AndroidAPI={saveBackup:(_,s)=>window.saved=s};makeBackup()")
    page.wait_for_function("!!window.saved")
    js("db.events=[];save()")
    with page.expect_navigation():
        js("""()=>{$('backupFileInput').onchange({target:{files:[new File([saved],'saved.json')]}})}""")
    page.wait_for_function("storageReady")
    assert js("""db.events.length===3 && db.events[0].until==='2096-03-07' &&
        db.events[0].exceptions['2096-03-03'].date==='2096-03-04' &&
        db.notes[0].calendarDates[0]==='2096-03-02' && db.notes[1].body==='Подпись'""")
    assert js("""async()=>{
      const root=db.events[0], context=CalendarSeries.resolve(db.events,root.id,new Date(2096,2,2));
      const [edited]=CalendarSeries.change(context,'all',{...context.item,title:'Общий заголовок',reminder:5});
      return edited.date===root.date && edited.title==='Общий заголовок' &&
        edited.exceptions['2096-03-03'].title==='Вечер' &&
        edited.exceptions['2096-03-03'].reminder===60 && edited.reminder===5;
    }""")
    js("trashPhoto('p')")
    page.wait_for_selector('#undoBar')
    js("window.confirm=()=>true;$('emptyTrash').onclick()")
    assert js("db.photos.length===1 && db.trash.length===1")
    page.wait_for_selector('#undoBar',state='hidden',timeout=9500)
    assert js("!activeDeletes(db).length && db.photos.length===1")
    assert not errors,errors
    print('PASS real backup import, series edit, trash protection and expiry')
