"""Editor workload with deterministic synthetic chapters; run separately from storage.py."""
from pathlib import Path
from statistics import median
import shutil, os, sys
from playwright.sync_api import sync_playwright
from web_assets import serve_app

root=Path(__file__).resolve().parents[1]
asset=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'app/src/main/assets/index.html'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"))
    for words in (10000,50000,100000):
        page=browser.new_page(viewport={"width":360,"height":720},is_mobile=True,has_touch=True)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.set_default_timeout(30000)
        page.add_init_script("window.AndroidAPI={getAppVersion:()=> '0.2.78'}")
        serve_app(page,asset)
        page.goto("http://localhost/index.html")
        ready="storageReady && location.hash==='#app'"
        page.wait_for_function(ready)
        js,wait,click=page.evaluate,page.wait_for_function,page.click
        guide=js("typeof documentGuide!=='undefined'")
        js("""words=>{
          editNote();
          const paras='<p>'+('ветер '.repeat(19))+'море</p>';
          const chapter=idx=>'<h2>Глава '+idx+'</h2><p>Путе<b>водитель</b> '+('строка '.repeat(17))+'</p>'+paras.repeat(49);
          textHost.innerHTML=Array.from({length:words/1000},(_,i)=>chapter(i+1)).join('');
          textHost.dispatchEvent(new Event('input'));
        }""",words)
        wait("editingNote && !editorDirty")
        assert js("db.notes[0].body.trim().split(/\\s+/).length")==words
        page.reload()
        wait(ready)
        opened=js("""()=>{const t=performance.now();viewNote(db.notes[0].id);
            void textHost.offsetHeight;return performance.now()-t}""")
        if guide:
            click('#quickCounts')
            assert int(''.join(page.locator('#guideStatistics b').first.inner_text().split()))==words
            click('#guideIndex')
            assert page.locator('#headingList button').count()==words//1000
            page.locator('#headingList button').last.click()
            assert js("$('paperScroll').scrollTop>5000")
            click('#paperMore');click('#openGuide');click('#guideFind')
            page.fill('#findNoteText','ПУТЕВОДИТЕЛЬ')
            wait(f"$('matchCount').textContent==='1 / {words//1000}'")
            click('#matchPrev')
            assert js("$('paperScroll').scrollTop>5000")
            assert js("CSS.highlights.get('note-current').values().next().value.toString()==='Путеводитель'")
            page.fill('#findNoteText','ветер')
            wait(f"$('matchCount').textContent==='1 / {words//1000*19*49}'")
            click('#matchNext');click('#guideClose')
            click('#paperMore');click('#openGuide');click('#guideEnd')
            assert js("$('paperScroll').scrollHeight-$('paperScroll').clientHeight-$('paperScroll').scrollTop<2")
        js("caret(textHost.lastElementChild,true)")
        # Separate typing groups, measuring editing work synchronously through layout.
        times=js("""async()=>{
           const delays=[];
           for(let i=0;i<8;i++){
             await new Promise(requestAnimationFrame);
             const start=performance.now();
             document.execCommand('insertText',false,'я');
             void textHost.offsetHeight;
             delays.push(performance.now()-start);
           }
           return delays;
        }""")
        page.keyboard.insert_text("конец")
        wait("!editorDirty && db.notes[0].body.endsWith('конец')")
        js("""()=>{getSelection().selectAllChildren(textHost.lastElementChild);rememberEditorSelection()}""")
        formatted=js("""()=>{const start=performance.now();document.querySelector('[data-cmd=italic]').click();
             void textHost.offsetHeight;return performance.now()-start}""")
        wait("!editorDirty && db.notes[0].bodyHtml.includes('<i>')")
        js("caret(textHost.lastElementChild,true);$('paperScroll').scrollTop=$('paperScroll').scrollHeight")
        assert js("finishNote(false)")
        # Simulate WebView losing buffered writes after a successful save.
        js("localStorage.removeItem('shkafchik_db')")
        page.reload();wait(ready)
        js("viewNote(db.notes[0].id)")
        if guide:
            assert js("$('paperScroll').scrollTop>5000 && textHost.lastElementChild.contains(savedEditorRange.startContainer)")
            click('#readPaper');click('#guideRead');click('#guideStart')
            assert js("$('paperScroll').scrollTop===0")
            click('#exitReading')
        assert js("finishNote(false)")
        js("""async()=>{window.AndroidAPI={saveBackup:(_,s)=>window.copy=JSON.parse(s)};await makeBackup()}""")
        with page.expect_navigation():
            js("""()=>{window.confirm=()=>true;window.alert=()=>{};
                $('backupFileInput').onchange({target:{files:[new File([JSON.stringify(window.copy)],'copy.json')]}})}""")
        wait(ready)
        assert js("db.notes[0].body.endsWith('конец') && db.notes[0].bodyHtml.includes('<i>')")
        assert js("db.notes[0].body.trim().split(/\\s+/).length")==words
        assert not errors,errors
        print(words,'open_ms',round(opened,1),'insert_median_ms',round(median(times),1),
              'max_ms',round(max(times),1),'format_ms',round(formatted,1),'backup OK',flush=True)
        page.close()
    browser.close()
