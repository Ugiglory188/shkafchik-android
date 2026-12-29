"""Upgrade previous WebView pages in a single isolated Chromium profile."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from web_assets import serve_app

ROOT = Path(__file__).resolve().parents[1]
ASSET = "app/src/main/assets/index.html"
BASE = "caf0b92b2d4de2b5aea9515354f564d423d3a826"
OLD_HASH = "6e839663ddb13ea34e12036fd461538946d146349c29d93323a095e51ca23ddf"
URL = "http://localhost/index.html"


NEXT_BASE = "098303b43e84633d0be72ec11954b8a50272ef8b"
NEXT_HASH = "00d7812e83743256678083101be9fd4a12f8e5a93f8901d455e58e72992e9ca8"


def baseline(commit, digest, arg):
    if len(sys.argv) > arg:
        html = Path(sys.argv[arg]).read_bytes()
    else:
        html = subprocess.check_output(["git", "show", f"{commit}:{ASSET}"], cwd=ROOT)
    assert hashlib.sha256(html).hexdigest() == digest, f"Wrong baseline asset for {commit}"
    return html


def open_app(context, html, errors, asset=ROOT / ASSET):
    page = context.new_page()
    page.set_default_timeout(10000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    serve_app(page, asset, html)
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
    bodyHtml:'<b>Список</b><img src="'+image+'" style="width: 40%;">Конец', attachments:[{name:'test.png',data:image}],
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
    assert actual == {k: v for k, v in expected.items() if k != "language"}
    assert page.evaluate("!localStorage.shkafchik_db.includes('base64,')")
    assert page.evaluate("document.documentElement.lang") == "en"
    assert page.evaluate("!JSON.parse(localStorage.shkafchik_db).photos[0].data")


def run(browser, html, version, backup_format, old_asset=ROOT / ASSET):
    context = browser.new_context()
    errors = []
    old = open_app(context, html, errors, old_asset)
    backup = old.evaluate(SEED)
    assert backup["backupFormat"] == backup_format
    assert old.evaluate("Boolean(JSON.parse(localStorage.shkafchik_db).photos[0].mediaKey)") == (backup_format == 3)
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
    print(f"PASS {version} upgrade, interrupted write, restart and legacy backup")


if __name__ == "__main__":
    with sync_playwright() as pw:
        executable = os.getenv("CHROME_BIN") or shutil.which("chromium")
        browser = pw.chromium.launch(executable_path=executable)
        run(browser, baseline(BASE, OLD_HASH, 1), "0.2.61", 2)
        run(browser, baseline(NEXT_BASE, NEXT_HASH, 2), "0.2.62", 3)
        run(browser, baseline("db66f1fa3b489b0f220a99d38065e01be9e9aae4",
                              "0578182797aa08ab45e1efe15faedc843bccca1fecdd8d64ce78f46f3cd87d83", 3),
            "0.2.65", 3)
        # Use the full previous asset set so old code never loads current scripts.
        revision = "af8632a02b5229fe1deb4504be59b5e7b00a5346"
        with TemporaryDirectory() as tmp:
            old_asset = Path(tmp) / "index.html"
            folder = str(Path(ASSET).parent)
            paths = subprocess.check_output(
                ["git", "ls-tree", "-r", "--name-only", revision, "--", folder],
                cwd=ROOT, text=True)
            for path in paths.splitlines():
                if Path(path).parent == Path(folder) and path.endswith((".html", ".js", ".css")):
                    (Path(tmp) / Path(path).name).write_bytes(subprocess.check_output(
                        ["git", "show", f"{revision}:{path}"], cwd=ROOT))
            run(browser, old_asset.read_bytes(), "0.2.72", 3, old_asset)
        browser.close()
