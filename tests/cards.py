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
    page.wait_for_function("document.querySelector('.brand-mark img').naturalWidth>0")
    page.set_viewport_size({"width": 360, "height": 860})
    js = page.evaluate
    js("""()=>{
      const names=['Мысли и идеи для дома','ФотографииИзПутешествийБезПробелов','Книги'];
      const make=(id,parentId,name)=>({id,parentId,name,icon:['🌿','📷','📚'][id%3],color:'#29875C'});
      db.folders=Array.from({length:21},(_,i)=>make(String(i),null,names[i%3]));
      db.folders.push(make('90','18',names[1]));
      const data=document.createElement('canvas').toDataURL();
      db.photos=[1,2,3,4].map(size=>({id:'p'+size,parentId:'90',data,size}));
      const long='Продолжение очень длинного названия без сокращений '.repeat(3);
      db.notes=Array.from({length:9},(_,i)=>({id:'n'+i,folderId:'18',title:i===1?'   ':i===2?'':long,
        body:i===1?' ':i===2?'Текст без заголовка':'Предварительный просмотр текста заметки. '.repeat(10),
        createdAt:1700000000000,color:i===0?'#339966':''}));
      render();
    }""")
    for width,height in [(320,568),(360,760),(412,892),(768,1024)]:
        page.set_viewport_size(dict(width=width,height=height))
        for theme in ('light','dark'):
            page.emulate_media(color_scheme=theme)
            page.wait_for_function("dark=>document.documentElement.classList.contains('home-dark')===dark",arg=theme=='dark')
            js("scrollTo(0,0)")
            if os.getenv('SHOTS'):
                page.screenshot(path=f'/tmp/root-{width}-{theme}.png')
            assert js("""()=>{
              const grid=getComputedStyle($('folderGrid'));
              const title=document.querySelector('.brand h1');
              return grid.gridTemplateColumns.split(' ').length===3 &&
                title.scrollWidth<=title.clientWidth && title.getBoundingClientRect().right<=$('layoutModeButton').getBoundingClientRect().left && $('settingsModal').contains($('appVersion')) &&
                Array.from(document.querySelectorAll('.folder')).every(f=>{
                  const label=f.querySelector('.folder-name'),meta=f.querySelector('.folder-meta');
                  return label.offsetHeight<=30 && label.offsetWidth<=f.clientWidth &&
                    meta.getBoundingClientRect().bottom<=f.getBoundingClientRect().bottom;
                });
            }"""),(width,theme)
            js('scrollTo(0,document.body.scrollHeight)')
            offset=js('scrollY')
            assert js("$('folderGrid').getBoundingClientRect().bottom<$('fab').getBoundingClientRect().top")
            page.click('[data-folder="18"]')
            page.wait_for_function("currentFolder==='18' && !document.querySelector('.motion-frame')")
            assert js('scrollY===0')
            if os.getenv('SHOTS'):
                page.screenshot(path=f'/tmp/folder-{width}-{theme}.png')
            assert js("""()=>{
              const notes=document.querySelectorAll('.note');
              return notes[1].querySelector('.note-title').innerText==='Без названия' &&
                notes[1].querySelector('.note-preview').innerText==='Пустая заметка' &&
                notes[2].querySelector('.note-preview').innerText==='Текст без заголовка' &&
                getComputedStyle(notes[0]).backgroundColor!==getComputedStyle(notes[1]).backgroundColor &&
                [...notes].every(n=>n.scrollWidth<=n.clientWidth &&
                  n.querySelector('.note-title').offsetHeight<=40 &&
                  n.querySelector('.note-preview').offsetHeight<=37);
            }"""),(width,theme)
            js('scrollTo(0,document.body.scrollHeight)')
            assert js("""$('notesList').getBoundingClientRect().bottom<document.querySelector('.bottom').getBoundingClientRect().top &&
                $('fab').getBoundingClientRect().bottom<=innerHeight &&
                $('calendarNav').getBoundingClientRect().right<$('fab').getBoundingClientRect().left &&
                [...document.querySelectorAll('.bottom button')].every(el=>el.scrollWidth<=el.clientWidth)""")
            js('openHomeFolder("90")')
            assert js("""()=>{
              const grid=getComputedStyle($('folderGrid'));
              const gap=parseFloat(grid.gap);
              return [...document.querySelectorAll('.photo-tile')].every((tile,i)=>{
                const r=tile.getBoundingClientRect();
                return getComputedStyle(tile).borderRadius==='16px' &&
                  Math.abs(r.width-((parseFloat(grid.gridTemplateColumns)+gap)*(1+i%2)-gap))<1 &&
                  Math.abs(r.height-((105+gap)*(i<2?1:2)-gap))<1;
              });
            }""")
            js('history.back()')
            page.wait_for_function("currentFolder==='18'")
            js('history.back()')
            page.wait_for_function("currentFolder===null && !document.querySelector('.motion-frame')")
            assert abs(js('scrollY')-offset)<2,(offset,js('scrollY'))
            print('PASS',width,theme)
    page.click('#fab')
    page.wait_for_selector('#createChoiceModal.show')
    page.click('#cancelCreateChoice')
    assert not errors,errors
    browser.close()
