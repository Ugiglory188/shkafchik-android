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
    js("""()=>{
      db.folders=[{id:'f',name:'Книги',icon:'📚',color:'#825599',parentId:null}];
      db.notes=[{id:'n',folderId:null,title:'Путешествие',body:'Список вещей'}];
      const canvas=document.createElement('canvas');
      canvas.width=480;canvas.height=270;
      const c=canvas.getContext('2d');
      c.fillStyle='#c2d9e4';c.fillRect(0,0,480,270);
      c.beginPath();c.arc(240,135,95,0,7);c.fillStyle='#da8f4b';c.fill();
      db.photos=[{id:'p',name:'Лето',size:2,parentId:null,data:canvas.toDataURL()}];
      ensurePhotoNotes();render();
    }""")
    def shot(name):
        if os.getenv('SHOTS'):
            page.screenshot(path='/tmp/'+name+'.png')

    def settled():
        page.wait_for_function("""!document.querySelector('.returning,.revealing,.motion-frame,.motion-veil,.motion-photo')
                                  && !$('noteModal').getAnimations().length""")

    def transition(action, target, duration, photo=False):
        check=js("""async ([action,target])=>{
          await (0,eval)(action);
          await Promise.resolve();
          const surface=document.querySelector(target);
          const a=surface?.getAnimations()[0];
          if(!a)return null;
          const duration=a.effect.getTiming().duration;
          for(const item of document.getAnimations()){
            if(item.effect.getTiming().duration===duration){
              item.pause();item.currentTime=duration/2;
            }
          }
          const fit=document.querySelector('.motion-photo');
          return [duration,a.effect.getKeyframes()[0].clipPath,
            fit&&getComputedStyle(fit).objectFit, getComputedStyle(surface).transform];
        }""",[action,target])
        assert check and check[0]==duration and check[1].startswith('inset(') and check[3]=='none',(action,check)
        if photo:
            assert check[2]=='cover',check
        shot('motion'+str(duration)+('photo' if photo else target[1:]))
        js("document.getAnimations().forEach(a=>a.play())")
        settled()

    for theme in ('light','dark'):
        page.emulate_media(color_scheme=theme)
        page.wait_for_function("t=>document.documentElement.classList.contains('home-dark')===(t==='dark')",arg=theme)
        assert js("document.querySelectorAll('.tab-strip button').length===2")
        plus = page.locator('#fab').bounding_box()
        for tab in ('calendar','home'):
            page.click('#'+tab+'Nav')
            page.wait_for_timeout(220)
            assert page.locator('#fab').bounding_box()==plus
            assert js("""tab=>{
              const bar=document.querySelector('.tab-strip');
              const style=getComputedStyle(bar,'::before');
              const active=$(tab+'Nav').getBoundingClientRect();
              return Math.abs(new DOMMatrix(style.transform).m41+bar.getBoundingClientRect().x-active.x)<1 &&
                  +$('calendarNavDay').textContent===new Date().getDate() &&
                  document.querySelectorAll('.nav.active').length===1;
            }""",tab)
        page.click('#fab')
        page.wait_for_timeout(220)
        assert js("""$('fab').ariaExpanded==='true' &&
            Math.abs(new DOMMatrix(getComputedStyle($('fab').firstElementChild).transform).a-Math.SQRT1_2)<.01""")
        shot('bar'+theme)
        page.click('#fab')
        page.wait_for_timeout(210)
        assert js("$('fab').ariaExpanded==='false' && !$('createChoiceModal').classList.contains('show')")
        print('PASS tabs, date and plus',theme)
    transition("openHomeFolder('f')",'.revealing',240)
    transition('openHomeFolder(null)','.motion-frame',200)
    transition("viewNote('n')",'#noteModal',240)
    transition('finishNote(false)','#noteModal',200)
    page.wait_for_function("document.querySelector('[data-photo] img').naturalWidth>0")
    transition("document.querySelector('[data-photo]').click()",'#noteModal',240,True)
    transition('finishNote(false)','#noteModal',200,True)
    print('PASS folder, note and photo geometry and timing')
    assert js("""()=>{
      openHomeFolder('f');openHomeFolder(null);
      const tile=document.querySelector('[data-folder="f"]');
      const click=new MouseEvent('click',{bubbles:true,cancelable:true,detail:2});
      return !tile.dispatchEvent(click)&&currentFolder===null;
    }""")
    settled()
    page.click('[data-folder="f"]')
    assert js("currentFolder==='f'")
    js('openHomeFolder(null)')
    settled()
    print('PASS duplicate tap blocked, next tap accepted after return')
    js("openHomeFolder('f');openHomeFolder(null);viewNote('n');handleEditorBack()")
    settled()
    assert js("currentFolder===null && !$('noteModal').classList.contains('show')")
    assert js("""async ()=>{editNote();await Promise.resolve();return $('noteModal').getAnimations()[0]?.effect.getKeyframes()[0].opacity==='0'}""")
    js("finishNote(false)")
    settled()
    js("""()=>{
      db.notes.push(...Array.from({length:25},(_,i)=>({id:'scroll'+i,title:'N'+i,body:'Пример',folderId:null})));
      render();document.querySelector('[data-note="scroll18"]').scrollIntoView({block:'center'});
    }""")
    y=js('scrollY')
    assert y>0
    page.click('[data-note="scroll18"]')
    settled()
    js('history.back()')
    page.wait_for_function("!$('noteModal').classList.contains('show')")
    settled()
    assert abs(js('scrollY')-y)<2
    print('PASS return to scrolled list')
    page.emulate_media(reduced_motion='reduce')
    page.wait_for_selector('html.no-motion')
    assert js("""()=>{openHomeFolder('f');openHomeFolder(null);viewNote('n');
      return !$('noteModal').getAnimations().length&&!document.querySelector('.motion-frame,.motion-veil')}""")
    js('finishNote(false)')
    assert not errors,errors
    print('PASS interruption, fallback and reduced motion')
    browser.close()
