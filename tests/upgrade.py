"""Upgrade a real 0.2.61 WebView page in a single isolated Chromium profile."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ASSET = "app/src/main/assets/index.html"
BASE = "caf0b92b2d4de2b5aea9515354f564d423d3a826"
OLD_HASH = "6e839663ddb13ea34e12036fd461538946d146349c29d93323a095e51ca23ddf"
URL = "http://localhost/index.html"


def baseline():
    if len(sys.argv) == 2:
        html = Path(sys.argv[1]).read_bytes()
    else:
        html = subprocess.check_output(["git", "show", f"{BASE}:{ASSET}"], cwd=ROOT)
    assert hashlib.sha256(html).hexdigest() == OLD_HASH, "Wrong 0.2.61 asset"
    return html


def open_app(context, html, errors):
    page = context.new_page()
    page.set_default_timeout(10000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8")
               if r.request.url == URL else r.abort())
    page.goto(URL)
    page.wait_for_function("location.hash === '#app'")
    return page


SEED = """async () => {
  const canvas = document.createElement('canvas');
  const image = canvas.toDataURL();
  const now = Date.now();
  localStorage.setItem('shkafchik_language', 'en');
  db.folders.push({id:'parent', parentId:null, name:'Дом'},
                  {id:'child', parentId:'parent', name:'Планы'});
  db.notes.push({id:'n', folderId:'child', title:'Тест', body:'Список',
    bodyHtml:'<b>Список</b>', attachments:[{name:'test.png',data:image}],
    createdAt:now,updatedAt:now});
  db.photos.push({id:'pic',parentId:null,name:'Кадр',data:image,size:1,createdAt:now});
  ensurePhotoNotes();
  db.notes.find(n=>n.photoId==='pic').body='Подпись';
  db.homeSlots.root={'photo:pic':{col:3,row:2}};
  db.events.push({id:'ev',date:'2099-01-03',time:'14:00',title:'Событие',repeat:'yearly'});
  db.noteColors.push('#112233');
  await save();
  window.AndroidAPI={saveBackup:(_,json)=>window.backup=json};
  await makeBackup();
  return JSON.parse(window.backup);
}"""


def check_data(page, expected):
    page.wait_for_function("storageReady")
    actual = page.evaluate("""() => {
      const snapshot = JSON.parse(JSON.stringify(db));
      for(const photo of snapshot.photos) delete photo.mediaKey;
      delete snapshot.language;
      return snapshot;
    }""")
    assert actual == expected
    assert page.evaluate("document.documentElement.lang") == "en"
    assert page.evaluate("!JSON.parse(localStorage.shkafchik_db).photos[0].data")


def run(browser):
    context = browser.new_context()
    errors = []
    old = open_app(context, baseline(), errors)
    backup = old.evaluate(SEED)
    assert backup["backupFormat"] == 2
    assert old.evaluate("!JSON.parse(localStorage.shkafchik_db).photos[0].mediaKey")
    old.close()

    current = (ROOT / ASSET).read_bytes()
    page = open_app(context, current, errors)
    check_data(page, backup["data"])
    # Stop after the new IndexedDB image is committed, before metadata is switched.
    page.evaluate("""() => {
      const read = idbRequest;
      idbRequest = async (...args) => {
        await read(...args);
        window.staged = true;
        return new Promise(()=>{});
      };
      db.photos[0].data=document.createElement('canvas').toDataURL('image/jpeg');
      db.notes[0].title='Незавершённое изменение';
      save();
    }""")
    page.wait_for_function("window.staged === true")
    page.close()
    page = open_app(context, current, errors)
    check_data(page, backup["data"])

    assert page.evaluate("""async () => {
      db.notes[0].title='Изменено';
      db.photos[0].data=document.createElement('canvas').toDataURL('image/jpeg');
      return await save();
    }""")
    page.reload()
    page.wait_for_function("storageReady")
    assert page.evaluate("db.notes[0].title") == "Изменено"
    assert page.evaluate("db.photos[0].data").startswith("data:image/jpeg")
    with page.expect_navigation():
        page.evaluate("""backup => {
          window.confirm=()=>true;
          window.alert=()=>{};
          const file=new File([JSON.stringify(backup)],'old.json');
          $('backupFileInput').onchange({target:{files:[file]}});
        }""", backup)
    check_data(page, backup["data"])
    assert not errors, errors
    context.close()
    print("PASS 0.2.61 upgrade, interrupted write, restart and legacy backup")


if __name__ == "__main__":
    with sync_playwright() as pw:
        executable = os.getenv("CHROME_BIN") or shutil.which("chromium")
        browser = pw.chromium.launch(executable_path=executable)
        run(browser)
        browser.close()
