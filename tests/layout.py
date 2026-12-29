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
    cdp = page.context.new_cdp_session(page)
    def touch(kind, x=0, y=0):
        points = [] if kind in ('End', 'Cancel') else [dict(x=x, y=y, id=1)]
        cdp.send('Input.dispatchTouchEvent', dict(type='touch'+kind, touchPoints=points))

    def box(selector):
        return page.locator(selector).bounding_box()

    def grab(selector):
        r = box(selector)
        x, y = r['x']+22, r['y']+35
        touch('Start', x, y)
        page.wait_for_selector('.dragging')
        assert box(selector) == r
        return x, y

    def move(x, y):
        touch('Move', x, y)
        page.wait_for_timeout(60)

    def slot(key):
        return js('key=>layoutDraft.positions[key]', key)

    preview = '.layout-drop-preview'
    assert js("""async ()=>{
      db.folders=['parent','child','block'].map((id,i)=>({
        id,name:id,icon:'🌱',color:'#446655',parentId:i?'parent':null
      }));
      const data=document.createElement('canvas').toDataURL();
      db.photos=[1,2,3,4].map(size=>({id:'p'+size,size,data,name:'pic',parentId:'parent'}));
      ensurePhotoNotes();
      db.homeSlots={root:{'folder:parent':{col:1,row:1}},parent:{
        'folder:child':{col:1,row:1},'folder:block':{col:3,row:1},
        'photo:p1':{col:1,row:2},'photo:p2':{col:1,row:3},
        'photo:p3':{col:1,row:4},'photo:p4':{col:1,row:6}
      }};
      render();return await save();
    }""")
    folder = '[data-folder="parent"]'
    page.click('#layoutModeButton')
    x, y = grab(folder)
    pitch = box(folder)['width']+10
    move(x+pitch, y+115)
    assert abs(box(folder)['x']+22-x-pitch)<1 and abs(box(folder)['y']+35-y-115)<1
    assert box(preview) is not None
    move(x+pitch*1.51, y+115)
    before = box(preview)
    move(x+pitch*1.49, y+115)
    assert box(preview)==before
    move(x+2*pitch, y+230)
    touch('End')
    assert slot('folder:parent')==dict(col=3,row=3)
    assert js("db.homeSlots.root['folder:parent'].col===1")
    page.click('#layoutDoneButton')
    page.wait_for_function('!layoutEditing')
    page.reload()
    page.wait_for_function('storageReady')
    assert js("db.homeSlots.root['folder:parent'].row===3")
    page.click(folder)
    js("openObjectActions('photo','p1');runObjectAction('move')")
    print('PASS root, grip, jitter, right edge, Done, reload')
    for i in range(1,5):
        selector='[data-photo="p%d"]'%i
        js("s=>document.querySelector(s).scrollIntoView({block:'center'})",selector)
        x,y=grab(selector)
        original=box(selector)
        move(x+pitch,y)
        target=box(preview)
        assert target and all(abs(target[k]-box(selector)[k])<1 for k in original), (target,box(selector))
        touch('End')
        assert slot('photo:p%d'%i)['col']==2
        assert abs(box(selector)['x']-target['x'])<1
    assert js("db.homeSlots.parent['photo:p4'].col===1")
    js("scrollTo(0,0)")
    x,y=grab('[data-folder="child"]')
    move(x+2*pitch,y)
    assert box(preview) is None
    touch('End')
    assert slot('folder:child')==dict(col=1,row=1)
    assert slot('folder:block')==dict(col=3,row=1)
    assert js('handleLayoutBack()')
    page.click('#layoutCancelContinue')
    assert slot('photo:p4')['col']==2
    page.click('#layoutCancelButton')
    page.click('#layoutCancelConfirm')
    assert js("!layoutEditing && db.homeSlots.parent['photo:p4'].col===1")
    print('PASS nested, all four sizes, occupied, Back, Cancel')
    page.click('#layoutModeButton')
    x,y=grab('[data-folder="child"]')
    move(x,800)
    page.wait_for_function('scrollY>220')
    low=js('scrollY')
    assert abs(box('.dragging')['y']-765)<1
    move(x,44)
    page.wait_for_function('scrollY<'+str(low-100))
    touch('Cancel')
    assert slot('folder:child')==dict(col=1,row=1)
    assert not js('abortHomeGesture!==null')
    js('scrollTo(0,0)')
    x,y=grab('[data-folder="child"]')
    move(x+2*pitch,800)
    page.wait_for_function('scrollY>720')
    move(x+2*pitch,620)
    target=box(preview)
    assert target and abs(target['y']-585)<60
    touch('End')
    assert slot('folder:child')['row']>7, (target,slot('folder:child'),js("scrollY"))
    assert abs(box('[data-folder="child"]')['y']-target['y'])<1
    js('cancelLayoutEditing();scrollTo(0,0);startLayoutEditing()')
    assert js('edgeSpeed(250,859)>edgeSpeed(250,810) && edgeSpeed(250,810)>0')
    print('PASS autoscroll both directions, scrolling drop and gesture cancellation')
    js('scrollTo(0,0)')
    r=box('[data-photo="p2"]')
    touch('Start',r['x']+40,r['y']+55)
    for delta in range(20,140,20):
        move(r['x']+40,r['y']+55-delta)
    touch('End')
    page.wait_for_function('scrollY>20')
    assert not js("document.querySelector('.dragging') || abortHomeGesture")
    js('scrollTo(0,0)')
    grip=box('[data-folder="child"] .folder-resize-grip')
    touch('Start',grip['x']+10,grip['y']+10)
    move(grip['x']+55,grip['y']+10)
    touch('End')
    assert js("layoutDraft.widths.get('child')===2")
    assert js("!placeItem('photo:p4',3,8) && !placeItem('photo:p4',2,1)")
    assert js("placeItem('photo:p4',2,11)")
    assert js("""async ()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{await finishLayoutEditing()}finally{Storage.prototype.setItem=original}
      return layoutEditing && !layoutDraft.saving &&
       db.homeSlots.parent['photo:p4'].row===6 && !db.folders[1].tileWidth &&
       layoutDraft.positions['photo:p4'].row===11;
    }""")
    js('finishLayoutEditing()')
    page.reload()
    page.wait_for_function('storageReady')
    assert js("""async ()=>{
      window.AndroidAPI={saveBackup:(_,json)=>window.copy=JSON.parse(json)};
      await makeBackup();
      const restored=await normalizeBackup(copy);
      return restored.homeSlots.parent['photo:p4'].row===11 &&
       restored.homeSlots.parent['photo:p4'].col===2 &&
       restored.homeSlots.root['folder:parent'].row===3 &&
       restored.folders[1].tileWidth===2 &&
       restored.photos.length===4 && restored.notes.length===4 &&
       restored.photos.every((p,i)=>p.size===i+1 &&
         restored.notes.some(n=>n.photoId===p.id && n.id===p.noteId && n.hiddenPhotoNote));
    }""")
    print('PASS normal swipe, resize, collision, failed save, retry, restart, backup and photo links')
    assert not errors, errors
    browser.close()
