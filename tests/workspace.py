"""Run with Python, Playwright and Chromium. Uses a fresh profile and synthetic data."""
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
    page.wait_for_function("storageReady")
    page.set_viewport_size({"width": 360, "height": 740})
    js = page.evaluate
    js("""()=>{
      db.folders=[{id:'f',name:'Тест',icon:'🌿',color:'#338855',parentId:null}];
      db.notes=[{id:'n',title:'Текст',folderId:'f',color:'#337755'}];
      db.photos=[{id:'p',name:'Фото',data:document.createElement('canvas').toDataURL(),size:1,parentId:'f'}];
      currentFolder='f';render();
    }""")
    for theme in ('light', 'dark'):
        page.emulate_media(color_scheme=theme)
        for kind in ('folder', 'note', 'photo'):
            js("kind=>openObjectActions(kind,kind[0])", kind)
            rows = page.locator('#objectActionList b').all_text_contents()
            assert rows[:2] == ['Редактировать', 'Переместить'] and rows[-1] == 'Удалить'
            assert js("getComputedStyle($('objectActionList').firstChild).backgroundColor") == (
                'rgb(243, 244, 245)' if theme == 'light' else 'rgb(48, 52, 59)')
            page.locator('#objectActionList button').nth(2).click()
            if kind == 'folder':
                page.fill('#folderName', 'Черновик')
                page.click('#folderCustomColorBtn')
                page.click('#addNoteColor')
                page.mouse.click(5, 5)
                assert js("$('folderModal').classList.contains('show')")
            elif kind == 'note':
                page.click('#addNoteColor')
            else:
                page.click('[data-photo-size="4"]')
            page.mouse.click(5, 5)
            assert js("""!document.querySelector('.workspace.show') &&
                db.photos[0].size===1 && db.folders[0].name==='Тест' &&
                db.notes[0].color==='#337755'""")
        for action in ('showCreateChoices()', "openMoveDialog('note','n')",
                       "$('settingsBtn').click()", "openModal('confirmModal')"):
            js(action)
            assert js("""Array.from(document.querySelectorAll('.workspace.show .modal'))
                .every(m=>m.scrollWidth<=m.clientWidth)"""), action
            page.mouse.click(5, 5)
        print('PASS', theme)
    js("openPhotoActions('p')")
    page.click('[data-photo-size="3"]')
    page.click('#applyPhotoSize')
    page.wait_for_function("db.photos[0].size===3 && !$('photoActionsModal').classList.contains('show')")
    assert not errors, errors
    browser.close()
