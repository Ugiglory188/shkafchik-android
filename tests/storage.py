"""Run with Python, Playwright and Chromium. Uses a fresh profile and synthetic data."""
import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

page_file = Path(__file__).resolve().parents[1] / "app/src/main/assets/index.html"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", lambda route: route.fulfill(path=page_file) if route.request.url.endswith("/index.html") else route.abort())
    page.goto("http://localhost/index.html")
    page.set_default_timeout(5000)
    js = page.evaluate
    page.wait_for_function("storageReady")
    image = js("document.createElement('canvas').toDataURL()")
    old = dict(folders=[], notes=[], photos=[dict(id="p1", data=image)])
    js("data=>localStorage.setItem('shkafchik_db', JSON.stringify(data))", old)
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    assert js("!JSON.parse(localStorage.shkafchik_db).photos[0].data")
    # 0.2.61 saved photos under the object id, without mediaKey.
    js("""async()=>{
      const saved=JSON.parse(localStorage.shkafchik_db);
      const p=saved.photos[0];
      await writeMedia(await openPhotoDB(),[{id:p.id,data:db.photos[0].data}],[p.mediaKey]);
      delete p.mediaKey;
      localStorage.setItem('shkafchik_db',JSON.stringify(saved));
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    js("""async()=>{
      window.AndroidAPI={saveBackup:(name,json)=>window.output=json};
      db.language='en';
      db.folders.push({id:'folder',name:'Тест',parentId:null});
      db.notes.push({id:'note',title:'Тест',body:'Привет',folderId:'folder'});
      db.events.push({id:'event',date:'2029-11-05',title:'Тест',time:'12:00'});
      await makeBackup();
    }""")
    backup = json.loads(js("window.output"))
    assert backup["backupFormat"] == 3 and backup["data"]["language"] == "en"
    baseline = js("localStorage.shkafchik_db")

    def restore(payload, accept=True, success=False):
        if success:
            with page.expect_navigation():
                page.evaluate("s=>{window.confirm=()=>true;window.alert=()=>{}; $('backupFileInput').onchange({target:{files:[new File([s],'test.json')]}})}",json.dumps(payload))
            page.wait_for_function("storageReady")
        else:
            js("""async ([s,ok])=>{
              window.confirm=()=>ok;
              await $('backupFileInput').onchange({target:{files:[new File([s],'test.json')]}});
            }""", [json.dumps(payload), accept])
            assert js("localStorage.shkafchik_db") == baseline
            assert js("!restoring && !document.body.inert")

    restore(old, False)
    restore(dict(old, events={}))
    restore(dict(old, photos=[dict(id="p1",data="data:image/jpeg;base64,AA==")]))
    restore(dict(old, folders=[dict(id="loop",name="F",parentId="loop")]))
    restore(dict(old, notes=[dict(id="n"),dict(id="n")]))
    restore(dict(backup, sha256="invalid"))
    restore(dict(backup, backupFormat=99))
    other = js("document.createElement('canvas').toDataURL('image/jpeg')")
    candidate = dict(old, photos=[dict(id="p1",data=other)])
    js("window.addOriginal=IDBObjectStore.prototype.add; IDBObjectStore.prototype.add=function(){this.transaction.abort()};true")
    restore(candidate)
    js("IDBObjectStore.prototype.add=window.addOriginal;true")
    js("window.original=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};true")
    restore(candidate)
    js("Storage.prototype.setItem=window.original;true")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.photos[0].data") == image
    restore(dict(backupFormat=2,data=candidate), success=True)
    assert js("db.photos[0].data") == other
    restore(backup, success=True)
    assert js("db.photos[0].data") == image and js("db.language") == "en"
    assert js("db.notes[0].id===db.photos[0].noteId")
    assert js("db.notes[1].body==='Привет' && db.folders[0].name==='Тест' && db.events[0].id==='event'")
    # A note with only an image, followed by an attachment above the localStorage quota.
    page.set_default_timeout(60000)
    js("""() => {
      editNote();
      $('noteEditor').innerHTML='<img src="'+db.photos[0].data+'" style="width: 47%;">';
    }""")
    assert js("persistNote(false)")
    js("""() => {
      const bytes=new Uint8Array(6*1024*1024);
      bytes[bytes.length-1]=42;
      const file=new File([bytes],'sample.bin',{type:'application/octet-stream'});
      $('fileInput').onchange({target:{files:[file]}});
    }""")
    page.wait_for_function("editorAttachments.length === 1")
    assert js("persistNote(false)")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("""() => {
      const note=db.notes.find(n=>n.attachments?.length);
      return note.bodyHtml.includes('width: 47%') && note.bodyHtml.includes(db.photos[0].data)
        && atob(note.attachments[0].data.split(',')[1]).endsWith('*')
        && note.attachments[0].size===6*1024*1024;
    }""")
    print("Metadata characters after adding 6 MiB:",js("localStorage.shkafchik_db.length"))
    assert js("localStorage.shkafchik_db.length<50000 && !localStorage.shkafchik_db.includes('base64,')")
    assert js("""async()=>{
      window.AndroidAPI={saveBackup:(_,json)=>window.output=json};
      await makeBackup();
      const snapshot=JSON.parse(window.output);
      const note=snapshot.data.notes.find(n=>n.attachments?.length);
      if(!note.bodyHtml.includes('data:image/')||!note.attachments[0].data.startsWith('data:'))return false;
      const persisted=()=>JSON.parse(localStorage.shkafchik_db).notes.find(n=>n.attachments?.length);
      const before=persisted();
      db.notes.find(n=>n.attachments?.length).title='Новое название';
      if(!await save())return false;
      const after=persisted();
      return before.inlineMediaParts[1]===after.inlineMediaParts[1]
        && before.attachments[0].fileMediaKey===after.attachments[0].fileMediaKey;
    }""")
    # Failed metadata write must leave the previous document readable.
    assert js("""async()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
      try{
        db.notes.find(n=>n.attachments?.length).attachments[0].data='data:text/plain;base64,QQ==';
        return !await save();
      }finally{Storage.prototype.setItem=original}
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert js("db.notes.find(n=>n.attachments?.length).attachments[0].data.length>8000000")
    # A photo collection over the WebView localStorage limit.
    large = dict(old, photos=[dict(id=f"photo{i}",data=image) for i in range(12)])
    js("""async()=>{const c=document.createElement('canvas');c.width=c.height=480;
    const ctx=c.getContext('2d'), pixels=ctx.createImageData(480,480);
    for(let i=0;i<pixels.data.length;i++)pixels.data[i]=Math.random()*256;
    ctx.putImageData(pixels,0,0);window.bigImage=c.toDataURL()}""")
    for photo in large["photos"]:
        photo["data"] = js("bigImage")
    assert len(json.dumps(large)) > 10*1024*1024
    restore(large, success=True)
    assert js("db.photos.length===12 && localStorage.shkafchik_db.length<50000")
    # Exercise the actual input handler with a >100 MiB File entirely in the browser.
    with page.expect_navigation():
        size = js("""()=>{
          window.confirm=()=>true;window.alert=()=>{};
          const data=db.photos[0].data;
          const photos=Array.from({length:96},(_,i)=>({id:'big'+i,data}));
          const file=new File([JSON.stringify({folders:[],notes:[],photos})],'big.json');
          $('backupFileInput').onchange({target:{files:[file]}});
          return file.size;
        }""")
    page.wait_for_function("storageReady")
    assert size>100*1024*1024 and js("db.photos.length===96 && db.photos.every(p=>p.data)")
    print("Restored bytes:",size)
    assert not errors, errors
    print("PASS migration, export, validation, cancellation, rollback and v2/v3 restore")
    browser.close()
