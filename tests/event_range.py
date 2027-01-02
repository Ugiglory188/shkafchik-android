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
    click('#calendarNav')
    js("calendarSelected=new Date(2096,1,29);renderCalendar()")
    click('#fab')
    assert js("draft.date==='2096-02-29'")
    page.fill('#eventTitle', 'Проверка')
    click('#date')
    page.select_option('#pickYear', '2222')
    assert page.locator('#pickDays button').count() == 28
    click('#pickTomorrow')
    click('#cancelEventDate')
    assert js("draft.date==='2096-02-29'")
    click('#time')
    page.fill('#pickHour', '24')
    click('#confirmEventTime')
    assert page.is_visible('#pickHour')
    page.fill('#pickHour', '23')
    page.fill('#pickMinute', '35')
    click('#confirmEventTime')
    assert js("draft.endDate==='2096-03-01' && draft.endTime==='00:35'")
    before = js('JSON.stringify(draft)')
    click('#endTime')
    page.fill('#pickMinute','18')
    click('#cancelEventTime')
    click('#endTime')
    click('#confirmEventTime')
    click('#endDate')
    click('#confirmEventDate')
    assert js('JSON.stringify(draft)') == before
    click('#endTime')
    js("$('timeMinuteWheel').scrollTop=44*40")
    click('#confirmEventTime')
    assert js("draft.endManual && draft.endTime==='00:40'")
    page.select_option('#eventRepeat', 'weekly')
    click('#saveEvent')
    page.wait_for_function("db.events.length===1")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("""async()=>{
      const data=JSON.parse(localStorage.shkafchik_db);
      const copy=await normalizeBackup({backupFormat:3,data,sha256:await backupDigest(data)});
      const ev=copy.events[0],day=new Date(2096,2,8,12);
      return ev.endManual && ev.endTime==='00:40' &&
       CalendarDates.coversDay(ev,new Date(2096,1,29,12),day) && !eventOccursOn(ev,day);
    }""")
    js("selectCalendarDate(new Date(2096,1,29));editCalendarEvent(db.events[0].id)")
    js("changeRange('date','2096-03-02')")
    assert page.is_disabled('#saveEvent')
    page.once('dialog', lambda d: d.accept())
    click('#cancelEvent')
    js("selectCalendarDate(new Date(2096,1,29));editCalendarEvent(db.events[0].id)")
    assert js("draft.date==='2096-02-29'")
    click('#allDay')
    assert not page.is_visible('#time')
    js("""async()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{$('saveEvent').onclick();await document.querySelector('[data-series-scope=all]').onclick()}finally{Storage.prototype.setItem=write}
    }""")
    assert js("!db.events[0].allDay && draft.allDay")
    click('#saveEvent')
    click("[data-series-scope=all]")
    page.wait_for_function("db.events[0].allDay")
    assert not errors, errors
    print("PASS date/time controls, recurrence, overnight, backup, cancel, write failure, all day")

    # Full-screen event editor, shared theme and nested Back handling.
    click('#calendarNav')
    js("localStorage.paperTheme='dark'; selectCalendarDate(new Date(2096,1,29)); editCalendarEvent(db.events[0].id)")
    page.set_viewport_size({"width": 320, "height": 640})
    assert js("""()=>{
      const editor=$('eventModal'),scroll=$('eventScroll');
      return getComputedStyle(editor).colorScheme==='dark' &&
       editor.offsetHeight===innerHeight && scroll.scrollWidth===scroll.clientWidth;
    }""")
    page.fill('#eventDescription', 'Первый абзац.\nВторой абзац.')
    page.fill('#eventTitle', 'Длинное название для проверки переноса строки')
    assert js("$('eventTitle').scrollHeight <= $('eventTitle').clientHeight+1")
    click('[data-event-color=none]')
    click('#eventCustomColorBtn')
    click('#addNoteColor')
    js("handleEditorBack()")
    assert js("!eventPalette.length && selectedEventColor==='none'")
    click('#eventCustomColorBtn')
    click('#addNoteColor')
    click('#applyNoteColor')
    assert js("eventPalette.length===1 && !db.eventColors.length")
    page.once('dialog', lambda d: d.dismiss())
    js("handleEditorBack()")
    assert page.is_visible('#eventModal')
    page.once('dialog', lambda d: d.dismiss())
    js("history.back()")
    page.wait_for_function("history.state.shkafchik.modal.includes('eventModal')")
    assert page.is_visible('#eventModal')
    page.select_option('#eventReminder', '30')
    click('#saveEvent')
    click("[data-series-scope=all]")
    page.wait_for_function("db.events[0].reminder===30")
    page.reload()
    page.wait_for_function("storageReady")
    js("localStorage.paperTheme='light'; selectCalendarDate(new Date(2096,1,29)); editCalendarEvent(db.events[0].id)")
    assert js("""getComputedStyle($('eventModal')).colorScheme==='light' &&
      db.eventColors[0]===selectedEventColor && $('eventRepeat').value==='weekly' &&
      $('eventReminder').value==='30' && $('allDay').checked""")
    assert page.input_value('#eventDescription') == 'Первый абзац.\nВторой абзац.'
    js("handleEditorBack()")
    assert not page.is_visible('#eventModal')
    assert not errors, errors
    print("PASS full-screen, theme, back, palette, edit and restart")

    js("editCalendarEvent(db.events[0].id)")
    assert page.is_visible('#eventSavedColors [aria-pressed=true]')
    page.set_viewport_size({'width':320,'height':350})
    long_text='Проверка длинного описания. ' * 200
    page.fill('#eventDescription',long_text)
    page.press('#eventDescription','Control+End')
    page.keyboard.type('!')
    assert page.input_value('#eventDescription') == long_text+'!'
    assert js("""()=>{
      const el=$('eventDescription');
      return el.scrollHeight>el.clientHeight && el.getBoundingClientRect().bottom<=innerHeight &&
        $('saveEvent').getBoundingClientRect().top>=0 && $('eventScroll').scrollWidth===$('eventScroll').clientWidth;
    }""")
    for action in ['#duplicateEvent','#deleteEvent']:
        page.once('dialog',lambda dialog:dialog.dismiss())
        click(action)
        assert page.input_value('#eventDescription') == long_text+'!'
    page.once('dialog',lambda dialog:dialog.accept())
    click('#duplicateEvent')
    assert js("!editingOccurrence && $('eventRepeat').value==='none' && db.events.length===1 && $('eventDescription').value===db.events[0].description")
    click('#cancelEvent')
    assert not errors, errors
    print('PASS unchanged picker, small viewport, long text, protected draft and duplicate')
