"""Compare WebView assets with the same isolated Chromium fixtures."""
from pathlib import Path
from statistics import median
import os
import shutil
import sys
from playwright.sync_api import sync_playwright


def benchmark(browser, asset):
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True)
    page.set_default_timeout(60000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", lambda r: r.fulfill(path=asset) if r.request.url.endswith("index.html") else r.abort())
    page.goto("http://localhost/index.html")
    js = page.evaluate
    page.wait_for_function("storageReady && location.hash==='#app'")
    js("""()=> {
      const now=Date.now();
      db.notes=Array.from({length:1000},(_,i)=>({id:'n'+i,title:'Заметка '+i,
        body:'Запись для проверки',createdAt:now-i*3600000,updatedAt:now-i*3600000,folderId:null}));
      db.events=Array.from({length:300},(_,i)=>({id:'e'+i,title:'Встреча '+i,
        date:'2020-01-01',time:'13:00',repeat:'weekly'}));
    }""")
    def measure(code):
        return round(median(js("()=>{const t=performance.now();"+code+";document.body.offsetHeight;return performance.now()-t}") for _ in range(5)), 1)
    home = measure("render()")
    assert js("document.querySelectorAll('[data-note]').length===1000")
    scrolling = js("""async()=>{
      const elapsed=[];
      let last=await new Promise(requestAnimationFrame);
      for(let i=0;i<36;i++){
        window.scrollBy(0,180);
        const now=await new Promise(requestAnimationFrame);
        elapsed.push(Math.round(now-last));last=now;
      }
      return elapsed.sort((a,b)=>a-b)[34];
    }""")
    page.locator('[data-note="n999"]').scroll_into_view_if_needed()
    page.locator('[data-note="n999"]').click()
    assert js("viewingNote==='n999'")
    js("closeModal('viewModal');window.scrollTo(0,0);setBottomTab('calendar')")
    calendar = measure("renderCalendar()")
    js("""async()=>{
      db.notes=[];db.events=[];setBottomTab('home');
      const cv=document.createElement('canvas');cv.width=cv.height=512;
      const ctx=cv.getContext('2d'),im=ctx.createImageData(512,512);
      let seed=123;
      for(let i=0;i<im.data.length;i++)im.data[i]=i%4===3?255:((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>24);
      ctx.putImageData(im,0,0);
      for(let i=0;i<100;i++){
        ctx.fillText('pic'+i,10,10+i);
        db.photos.push({id:'p'+i,parentId:null,size:1,name:'pic'+i,data:cv.toDataURL('image/jpeg',0.62)});
      }
      ensurePhotoNotes();if(!await save())throw Error('fixture failed');
    }""")
    cdp = page.context.new_cdp_session(page)
    times, heaps = [], []
    for _ in range(3):
        page.reload()
        page.wait_for_function("""location.hash==='#app' && storageReady && db.photos.length===100 &&
          [...document.querySelectorAll('.photo-tile img')].filter(el=>el.getBoundingClientRect().top<innerHeight)
          .every(el=>el.naturalWidth>0) && document.querySelector('.photo-tile img')!==null""")
        times.append(round(js("performance.now()")))
        page.wait_for_timeout(300)
        cdp.send("HeapProfiler.collectGarbage")
        heaps.append(round(cdp.send("Runtime.getHeapUsage")["usedSize"]/1048576, 2))
    print(asset.name, "list_ms",home,"scroll_p95_ms",scrolling,"calendar_ms",calendar,"photos_ms",times,"JS_MiB",heaps,flush=True)
    assert not errors, errors
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"))
    for name in sys.argv[1:] or ["app/src/main/assets/index.html"]:
        benchmark(browser, Path(name).resolve())
    browser.close()
