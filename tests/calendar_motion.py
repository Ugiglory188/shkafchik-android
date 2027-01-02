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
      const date=dayKey(new Date());
      db.notes=Array.from({length:5000},(_,i)=>({id:'n'+i,title:'Заметка '+i,createdAt:Date.now()}));
      db.events=Array.from({length:2000},(_,i)=>({
        id:'e'+i,title:'Встреча '+i,time:'12:00',endTime:'13:00',color:'#A960CF',
        date:i<30?date:'2020-03-01',endDate:i<30?date:'2020-03-01',
        repeat:i<30?'daily':'none'
      }));
      renderCalendar();
    }""")
    print("Grid ms (5000 notes, 2000 events)",js("""()=>{
      const elapsed=[];
      for(let i=0;i<5;i++){
       const start=performance.now();renderCalendar();$('calendarDays').getBoundingClientRect();
       elapsed.push(Math.round(performance.now()-start));
      }
      return elapsed;
    }"""))
    assert js("""()=>{
      requestCalendarDay();
      const effect=$('dayPage').getAnimations()[0].effect;
      return effect.getTiming().duration===240 && effect.getKeyframes()[0].transform.includes('scale')
       && $('dayCards').children.length===30 && $('createdNotes').querySelectorAll('.note').length===40;
    }""")
    page.wait_for_selector('.day-motion-guard',state='detached')
    assert page.is_visible('#dayPage')
    js("closeCalendarDay()")
    page.wait_for_selector('.day-motion-guard',state='detached')
    assert not page.is_visible('#dayPage')
    print("Frame intervals ms",js("""async()=>{
      const intervals=[];
      for(let i=0;i<6;i++){
       let last=await new Promise(requestAnimationFrame);
       if(i%2)closeCalendarDay();else requestCalendarDay();
       while(document.querySelector('.day-motion-guard')){
        const t=await new Promise(requestAnimationFrame);
        intervals.push(t-last);last=t;
       }
      }
      intervals.sort((a,b)=>a-b);
      return {count:intervals.length,median:intervals[Math.floor(intervals.length*.5)],
       p95:intervals[Math.floor(intervals.length*.95)],max:intervals.at(-1)};
    }"""))
    js("requestCalendarDay()")
    page.wait_for_timeout(70)
    js("handleEditorBack()")
    page.wait_for_selector('.day-motion-guard',state='detached')
    assert not page.is_visible('#dayPage')
    assert js("""()=>{
      for(let i=0;i<6;i++){requestCalendarDay();closeCalendarDay()}
      return !isDayOpen()&&!document.querySelector('.day-cover,.day-motion-guard,.day-returning');
    }""")
    page.emulate_media(reduced_motion='reduce')
    assert js("""()=>{
      requestCalendarDay();
      const opened=isDayOpen()&&!$('dayPage').getAnimations().length;
      closeCalendarDay();
      return opened&&!$('dayPage').getAnimations().length;
    }""")
    page.emulate_media(reduced_motion='no-preference')
    assert js("""()=>{
      window.AndroidAPI={animationsEnabled:()=>false};
      requestCalendarDay();
      return isDayOpen()&&!document.querySelector('.day-motion-guard');
    }""")
    assert not errors,errors
    print("PASS calendar transitions, rapid back, cleanup, reduced motion")
