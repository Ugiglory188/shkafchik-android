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
    assert page.is_visible('#dayPage')
    assert page.locator('#dayNumber').inner_text() == '15'
    assert page.locator('.day-card strong').all_text_contents() == page.locator('.calendar-event strong').all_text_contents()
    assert page.locator('#dayNotes [data-calendar-note]').count() == 1
    page.click('#dayBack')
    cell(16).click()
    assert not page.is_visible('#dayPage')
    page.click('#openDay')
    assert not page.locator('.day-card').count()
    page.click('#dayCreate')
    assert js("draft.date==='2030-04-16'")
    page.click('#cancelEvent')
    page.click('#dayPrev')
    page.click('#dayNext')
    assert js("dayKey(calendarSelected)==='2030-04-16'")
    session = page.context.new_cdp_session(page)
    def swipe(start, end):
        for kind, x in [('touchStart',start),('touchMove',end),('touchEnd',None)]:
            session.send('Input.dispatchTouchEvent', {
                'type': kind, 'touchPoints': [] if x is None else [{'x':x, 'y':350}]
            })
    swipe(60,290)
    page.wait_for_function("dayKey(calendarSelected)==='2030-04-15'")
    page.click('#dayNotes [data-calendar-note]')
    page.wait_for_selector('#noteModal.show')
    js("handleEditorBack()")
    page.wait_for_selector('#noteModal.show',state='hidden')
    assert page.is_visible('#dayPage')
    js("""()=>{
      db.events[0].description='Подробности события. '.repeat(60);
      renderCalendar();
    }""")
    js("$('dayScroll').scrollTop=450")
    page.wait_for_function("$('dayCompact').style.opacity==='1'")
    assert js("$('dayHero').style.opacity==='0'")
    js("$('dayScroll').scrollTop=0")
    page.locator('.day-card').nth(2).click()
    assert js("editingCalendarEvent==='Повтор'")
    page.click('#saveEvent')
    page.wait_for_selector('#eventModal.show',state='hidden')
    assert js("dayKey(calendarSelected)==='2030-04-15'")
    js("selectCalendarDate(new Date(2030,3,30))")
    swipe(290,60)
    page.wait_for_function("dayKey(calendarSelected)==='2030-05-01'")
    page.click('#dayPrev')
    js("history.back()")
    page.wait_for_selector('#dayPage',state='hidden')
    assert js("dayKey(calendarSelected)==='2030-04-30' && $('calendarScreen').classList.contains('visible')")
    assert js("""()=>{
      const active=CalendarDates.isCurrent;
      const event={date:'2030-04-08',time:'23:30',endDate:'2030-04-09',endTime:'01:00',repeat:'weekly'};
      return active(event,new Date(2030,3,16,0,45)) &&
        !active(event,new Date(2030,3,16,1,0)) &&
        !active(event,new Date(2030,3,15,23,29)) &&
        active({...event,repeat:'daily'},new Date(2030,3,16,0,20)) &&
        active({...event,allDay:true},new Date(2030,3,16,18,0));
    }""")
    js("selectCalendarDate(new Date(2030,3,15));requestCalendarDay()")
    page.set_viewport_size({'width':320,'height':740})
    for theme in ['light','dark']:
        page.emulate_media(color_scheme=theme)
        page.wait_for_function(f"document.documentElement.classList.contains('home-dark')==={str(theme=='dark').lower()}")
        assert js("$('calendarScreen').scrollWidth===$('calendarScreen').clientWidth")
    page.click("#dayBack")
    cell(17).click()
    assert page.locator('.calendar-event strong').inner_text() == 'Без цвета'
    page.click('#calendarNext')
    page.click('#calendarToday')
    assert js("dayKey(calendarSelected)===dayKey(new Date())")
    assert page.locator('[aria-current=date][aria-pressed=true]').count() == 1
    assert not errors, errors
    print('PASS calendar fills, overflow, notes, order, recurrence, midnight, theme, today and day request')
    page.click('#calendarMonth')
    assert js("$('eventDateWheel').classList.contains('dark')")
    page.select_option('#pickYear','2222')
    page.select_option('#pickMonth','9')
    page.click('#confirmEventDate')
    assert js("dayKey(calendarSelected).startsWith('2222-09-')")
    assert page.locator('.month-start,.month-end').count()==2
    page.locator('.calendar-day.muted').first.click()
    page.click('#fab')
    assert js("draft.date===dayKey(calendarSelected) && draft.date.startsWith('2222-08-')")
    page.click('#cancelEvent')
    page.clock.set_fixed_time('2030-04-15T12:00:00')
    page.click('#calendarToday')
    assert page.locator('.calendar-event.elapsed').count()==2
    assert page.locator('.calendar-event b:visible').count()==1
    page.click('#openDay')
    assert page.locator('.day-card.elapsed').count()==2
    assert page.locator('.day-card b:visible').count()==1
    assert not errors, errors
    print('PASS month picker through 2222, adjacent day, plus, current and elapsed cards')
