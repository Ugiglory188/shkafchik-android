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
    js("""()=>{
      calendarSelected=new Date(2030,3,15);
      calendarCursor=new Date(2030,3,1);
      const event=(id,time,color,date='2030-04-15')=>({id,title:id,date,time,color});
      db.events=[
        event('Вечер','19:00','#ff8961'),
        {...event('Повтор','10:15','#539ef7','2030-04-08'),repeat:'weekly'},
        {...event('Праздник','22:00','#4bb892'),allDay:true},
        event('Утро','08:00','#9870c8'),
        event('Встреча','14:00','#FF8961'),
        event('Без цвета','06:00','none','2030-04-17'),
        {...event('Поездка','23:30','#9870c8','2030-04-11'),endDate:'2030-04-13',endTime:'00:00'},
        event('Планы','09:00','#ff8961','2030-04-20'),
        event('Книги','12:00','#539ef7','2030-04-20')
      ];
      db.notes=[{id:'one',title:'Маршрут',createdAt:+calendarSelected,updatedAt:+calendarSelected}];
      renderCalendar();
    }""")
    cell = lambda day: page.locator(f'[data-day="2030-04-{day}"]')
    assert cell(15).locator('.calendar-fill i').count() == 3
    assert cell(15).locator('.calendar-more').inner_text() == '+2'
    assert cell(15).locator('.calendar-marker-note').count() == 1
    assert cell(17).locator('.calendar-fill i').count() == 0
    assert cell(20).locator('.calendar-fill i').count() == 2
    for day, count in [(11,1),(12,1),(13,0),(22,1)]:
        assert cell(day).locator('.calendar-fill i').count() == count
    assert page.locator('.calendar-event strong').all_text_contents() == [
        'Праздник','Утро','Повтор','Встреча','Вечер']
    assert page.locator('#calendarDayNotes > :last-child').get_attribute('data-calendar-note') == 'one'
    js("$('calendarScreen').addEventListener('calendar:open-day',e=>window.requested=e.detail.date)")
    cell(15).click()
    assert js("window.requested==='2030-04-15'")
    page.set_viewport_size({'width':320,'height':740})
    for theme in ['light','dark']:
        page.emulate_media(color_scheme=theme)
        page.wait_for_function(f"document.documentElement.classList.contains('home-dark')==={str(theme=='dark').lower()}")
        assert js("$('calendarScreen').scrollWidth===$('calendarScreen').clientWidth")
    cell(17).click()
    assert page.locator('.calendar-event strong').inner_text() == 'Без цвета'
    page.click('#calendarNext')
    page.click('#calendarToday')
    assert js("dayKey(calendarSelected)===dayKey(new Date())")
    assert page.locator('[aria-current=date][aria-pressed=true]').count() == 1
    assert not errors, errors
    print('PASS calendar fills, overflow, notes, order, recurrence, midnight, theme, today and day request')
