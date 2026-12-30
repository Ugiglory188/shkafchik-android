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
    click('#addCalendarEvent')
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
    js("editCalendarEvent(db.events[0].id)")
    js("changeRange('date','2096-03-02')")
    assert page.is_disabled('#saveEvent')
    click('#cancelEvent')
    js("editCalendarEvent(db.events[0].id)")
    assert js("draft.date==='2096-02-29'")
    click('#allDay')
    assert not page.is_visible('#time')
    js("""async()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{await $('saveEvent').onclick()}finally{Storage.prototype.setItem=write}
    }""")
    assert js("!db.events[0].allDay && draft.allDay")
    click('#saveEvent')
    page.wait_for_function("db.events[0].allDay")
    assert not errors, errors
    print("PASS date/time controls, recurrence, overnight, backup, cancel, write failure, all day")
