package com.shkafchik.app.test;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import java.io.File;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Runs inside a fresh emulator only. Each invocation starts a new app process. */
public final class UpgradeRunner extends Instrumentation {
    private String phase;
    private WebView web;
    private File backup;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        phase = args.getString("phase");
        start();
    }

    private WebView find(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView child = find(group.getChildAt(i));
                if (child != null) return child;
            }
        }
        return null;
    }

    private void await(String condition) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 45000;
        while (SystemClock.elapsedRealtime() < deadline) {
            CountDownLatch done = new CountDownLatch(1);
            boolean[] passed = {false};
            runOnMainSync(() -> web.evaluateJavascript("Boolean(" + condition + ")", value -> {
                passed[0] = "true".equals(value);
                done.countDown();
            }));
            if (!done.await(10, TimeUnit.SECONDS)) throw new AssertionError("WebView timeout");
            if (passed[0]) return;
            SystemClock.sleep(200);
        }
        throw new AssertionError("Timeout checking " + condition);
    }

    private void execute(String js) {
        runOnMainSync(() -> web.evaluateJavascript("(async()=>{" + js + "})()", null));
    }

    private void verify() throws Exception {
        await("db.folders.some(f=>f.id==='sub' && f.parentId==='root1')");
        await("db.notes.some(n=>n.id==='n' && n.folderId==='sub' && n.body==='Запись')");
        await("db.notes[0].bodyHtml==='До<img src=\\\"'+localStorage.testImage+'\\\" style=\\\"width: 50%;\\\">После'");
        await("db.notes[0].attachments[0].data==='data:text/plain;base64,QUJD'");
        await("!localStorage.shkafchik_db.includes('base64,')");
        await("db.photos.length===1 && db.photos[0].data===localStorage.testImage");
        await("db.notes.some(n=>n.hiddenPhotoNote && n.id===db.photos[0].noteId && n.body==='Подпись')");
        await("db.events.some(e=>e.id==='event1' && e.date==='2099-03-01')");
        await("db.homeSlots.root['photo:pic'].col===3 && document.documentElement.lang==='en'");
    }

    private void export(int format) throws Exception {
        // Return a private file instead of asking a human to operate DocumentsUI.
        IntentFilter filter = new IntentFilter(Intent.ACTION_CREATE_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("application/json");
        Intent result = new Intent().setData(Uri.fromFile(backup));
        ActivityMonitor monitor = addMonitor(filter, new ActivityResult(Activity.RESULT_OK, result), true);
        execute("window.nativeBackupSaveResult=ok=>window.exportDone=ok; await makeBackup();");
        await("window.exportDone===true");
        removeMonitor(monitor);
        JSONObject data = new JSONObject(new String(Files.readAllBytes(backup.toPath()), java.nio.charset.StandardCharsets.UTF_8));
        if (data.getInt("backupFormat") != format ||
            data.getJSONObject("data").getJSONArray("photos").length() != 1)
            throw new AssertionError("Unexpected exported backup");
    }

    private void checkOldRepeats() throws Exception {
        Class<?> receiver = Class.forName("com.shkafchik.app.ReminderReceiver");
        java.lang.reflect.Method next = receiver.getDeclaredMethod("nextReminder", JSONObject.class);
        next.setAccessible(true);
        java.time.LocalDate start = java.time.LocalDate.now().plusDays(3);
        JSONObject skips = new JSONObject();
        for (int i=0; i<5; i++) skips.put(start.plusDays(i).toString(), JSONObject.NULL);
        JSONObject daily = new JSONObject().put("date", start.toString()).put("repeat","daily")
            .put("exceptions", skips).put("allDay",true).put("time","18:00").put("reminder",30);
        long expected = start.plusDays(5).atTime(8,30).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli();
        if ((long) next.invoke(null,daily) != expected) throw new AssertionError("Skipped five days");
        daily.put("until",start.plusDays(5).toString());
        if ((long) next.invoke(null,daily) != -1) throw new AssertionError("Series cutoff");
        for (String repeat : new String[]{"daily", "weekly", "monthly", "yearly", "none"}) {
            JSONObject event = new JSONObject().put("date", "2000-02-29")
                    .put("time", "09:00").put("repeat", repeat).put("reminder", 1440);
            long alarm = (long) next.invoke(null, event);
            if ("none".equals(repeat)) {
                if (alarm != -1) throw new AssertionError("Past one-off event");
                continue;
            }
            if (alarm <= System.currentTimeMillis()) throw new AssertionError(repeat);
            java.util.Calendar occurrence = java.util.Calendar.getInstance();
            occurrence.setTimeInMillis(alarm + 86400000L);
            if ("yearly".equals(repeat) && (occurrence.get(java.util.Calendar.MONTH) != 1 ||
                    occurrence.get(java.util.Calendar.DAY_OF_MONTH) != 29))
                throw new AssertionError("Leap day");
        }
    }

    // Run last on the disposable emulator, with the real Android bridge and receiver.
    private void checkBackgroundReminder(Activity activity) throws Exception {
        android.app.NotificationManager nm = activity.getSystemService(android.app.NotificationManager.class);
        if (!nm.areNotificationsEnabled()) throw new AssertionError("Notifications not granted");
        execute("""
            const due=new Date(Math.ceil((Date.now()+15000)/60000)*60000);
            const time=String(due.getHours()).padStart(2,'0')+':'+String(due.getMinutes()).padStart(2,'0');
            db.events.push({id:'bg_test',date:dayKey(due),time,title:'Calendar background check',repeat:'daily',reminder:0});
            const key=dayKey(due);
            const test={id:'bg_modified',date:key,time,title:'Original occurrence',repeat:'daily',reminder:0};
            db.events.push(test);
            await save();
            test.exceptions={[key]:{date:key,time,title:'Changed occurrence',reminder:0,allDay:false}};
            window.bgScheduled=await save();
            """);
        await("window.bgScheduled===true");
        CountDownLatch stopped = new CountDownLatch(1);
        activity.registerActivityLifecycleCallbacks(new android.app.Application.ActivityLifecycleCallbacks() {
            public void onActivityStopped(Activity a) { if (a == activity) stopped.countDown(); }
            public void onActivityCreated(Activity a, Bundle b) {}
            public void onActivityStarted(Activity a) {}
            public void onActivityResumed(Activity a) {}
            public void onActivityPaused(Activity a) {}
            public void onActivitySaveInstanceState(Activity a, Bundle b) {}
            public void onActivityDestroyed(Activity a) {}
        });
        runOnMainSync(() -> activity.moveTaskToBack(true));
        if (!stopped.await(10, TimeUnit.SECONDS)) throw new AssertionError("Activity did not stop");
        long backgroundAt = System.currentTimeMillis();
        long deadline = SystemClock.elapsedRealtime() + 100000;
        boolean regular=false, modified=false;
        while (SystemClock.elapsedRealtime() < deadline) {
            for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) {
                if (n.getPostTime() < backgroundAt) continue;
                String title = n.getNotification().extras.getString(android.app.Notification.EXTRA_TITLE);
                if ("Original occurrence".equals(title)) throw new AssertionError("Replaced alarm was delivered");
                if ("Calendar background check".equals(title)) regular=true;
                if ("Changed occurrence".equals(title)) modified=true;
            }
            if (regular && modified) { nm.cancelAll(); return; }
            SystemClock.sleep(500);
        }
        throw new AssertionError("No matching notification while in background");
    }

    @Override public void onStart() {
        Bundle output = new Bundle();
        try {
            String pkg = getTargetContext().getPackageName();
            Intent launch = new Intent().setClassName(pkg, pkg + ".MainActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Activity activity = startActivitySync(launch);
            runOnMainSync(() -> web = find(activity.getWindow().getDecorView()));
            backup = new File(activity.getFilesDir(), "upgrade-test.json");
            await("location.hash==='#app' && typeof AndroidAPI.getAppVersion==='function'");
            if ("seed".equals(phase)) {
                await("AndroidAPI.getAppVersion().startsWith('0.2.61 ')");
                execute("""
                    const image=document.createElement('canvas').toDataURL();
                    localStorage.testImage=image;
                    localStorage.shkafchik_language='en';
                    db.folders.push({id:'root1',name:'Дом',parentId:null},{id:'sub',name:'Планы',parentId:'root1'});
                    db.notes.push({id:'n',title:'Тест',body:'Запись',folderId:'sub',
                        bodyHtml:'До<img src="'+image+'" style="width: 50%;">После',
                        attachments:[{name:'test.txt',data:'data:text/plain;base64,QUJD'}]});
                    db.events.push({id:'event1',title:'Тест',date:'2099-03-01',time:'12:00',repeat:'yearly'});
                    db.photos.push({id:'pic',name:'Фото',data:image,parentId:null,size:1});
                    ensurePhotoNotes();
                    db.notes.find(n=>n.photoId==='pic').body='Подпись';
                    db.homeSlots.root={'photo:pic':{col:3,row:2}};
                    await save();
                    window.seedDone=true;
                    """);
                await("window.seedDone && JSON.parse(localStorage.shkafchik_db).photos.length===1");
                export(2);
            } else {
                await("storageReady");
                verify();
                if ("upgrade".equals(phase) || "restore".equals(phase)) {
                    int format = "upgrade".equals(phase) ? 2 : 3;
                    String json = new String(Files.readAllBytes(backup.toPath()), java.nio.charset.StandardCharsets.UTF_8);
                    if (new JSONObject(json).getInt("backupFormat") != format)
                        throw new AssertionError("Wrong restore fixture");
                    execute("""
                        db.notes.find(n=>n.id==='n').body='Изменено';
                        db.notes[0].bodyHtml='Другая запись';
                        db.notes[0].attachments=[];
                        db.photos[0].data=document.createElement('canvas').toDataURL('image/jpeg');
                        window.changed=await save();
                        """);
                    await("window.changed && JSON.parse(localStorage.shkafchik_db).notes[0].body==='Изменено'");
                    execute("const file=new File([" + JSONObject.quote(json) + "],'test.json');" +
                        "window.confirm=()=>true;window.alert=()=>{};window.beforeReload=true;" +
                        "await $('backupFileInput').onchange({target:{files:[file]}});");
                    await("!window.beforeReload && location.hash==='#app' && storageReady && db.notes[0].body==='Запись'");
                    verify();
                    if (format == 2) export(3);
                    else {
                        execute("window.pendingTrashReload=true;if(await trashPhoto('pic')) location.reload();");
                        await("!window.pendingTrashReload && location.hash==='#app' && storageReady && db.trash.some(t=>t.type==='photo' && t.id==='pic') && db.photos[0].deletedAt===db.notes.find(n=>n.photoId==='pic').deletedAt && !restoring");
                        execute("window.restoredPair=await restoreTrash('photo','pic');");
                        await("window.restoredPair && !db.photos[0].deletedAt && !db.notes.find(n=>n.photoId==='pic').deletedAt");
                        verify();
                    }
                } else if ("interrupt".equals(phase)) {
                    // Save a manuscript via the actual debounce before the external force-stop.
                    execute("""
                        editNote();
                        $('noteTitle').value='Книга';
                        textHost.innerHTML=('<p>'+'слово '.repeat(19)+'маяк</p>').repeat(5000);
                        textHost.dispatchEvent(new Event('input'));
                        $('paperScroll').scrollTop=$('paperScroll').scrollHeight;
                        """);
                    await("editingNote && !editorDirty && db.notes.some(n=>n.title==='Книга' && n.body.endsWith('маяк'))");
                    execute("""
                        $('paperScroll').scrollTop=$('paperScroll').scrollHeight;
                        documentGuide.remember();
                        window.manuscriptClosed=await finishNote(false);
                        """);
                    await("window.manuscriptClosed===true");
                    await("JSON.parse(localStorage.getItem('paper.position.'+db.notes.find(n=>n.title==='Книга').id))?.y>10000");
                    execute("""
                        const read=idbRequest;
                        idbRequest=async (...args)=>{
                          await read(...args);
                          window.staged=true;
                          return new Promise(()=>{});
                        };
                        db.photos[0].data=document.createElement('canvas').toDataURL('image/jpeg');
                        db.notes[0].body='Не завершено';
                        db.notes[0].attachments[0].data='data:text/plain;base64,REVG';
                        save();
                        """);
                    await("window.staged===true");
                    getTargetContext().getFileStreamPath("staged.flag").createNewFile();
                    SystemClock.sleep(120000);
                    throw new AssertionError("Expected external force-stop");
                } else if ("restart".equals(phase)) {
                    execute("viewNote(db.notes.find(n=>n.title==='Книга').id)");
                    await("db.notes.some(n=>n.title==='Книга' && n.body.endsWith('маяк'))");
                    await("textHost.children.length===5000");
                    await("plainTextFromEditor().split(/\\s+/).length===100000");
                    await("JSON.parse(localStorage.getItem('paper.position.'+editingNote))?.y>10000");
                    await("$('paperScroll').scrollTop>10000");
                    execute("window.bookRecovered=await finishNote(false)");
                    await("window.bookRecovered===true");
                    checkOldRepeats();
                    execute("editNote('n');$('noteTitle').value='Последняя правка';" +
                            "$('noteTitle').dispatchEvent(new Event('input'));");
                    await("$('noteModal').classList.contains('show') && editorDirty");
                    runOnMainSync(activity::onBackPressed);
                    await("!$('noteModal').classList.contains('show') && " +
                          "JSON.parse(localStorage.shkafchik_db).notes[0].title==='Последняя правка'");
                    execute("""
                        window.loadingGallery=true;
                        for(let i=0;i<40;i++)db.photos.push({id:'extra'+i,parentId:null,
                            data:localStorage.testImage,size:1,name:'Кадр '+i});
                        ensurePhotoNotes();
                        if(await save())location.reload();
                        """);
                    await("!window.loadingGallery && storageReady && db.photos.length===41 && location.hash==='#app'");
                    await("document.querySelector('#folderGrid [data-photo] img')?.naturalWidth>0");
                    execute("document.querySelector('[data-photo=extra39]').scrollIntoView()");
                    await("document.querySelector('[data-photo=extra39] img').naturalWidth>0");
                    execute("""
                        const copy=capture(db);
                        await fillBackupPhotos(copy.photos);
                        window.galleryComplete=copy.photos.every(p=>p.data===localStorage.testImage&&!p.mediaKey);
                        """);
                    await("window.galleryComplete===true");
                    execute("""
                        window.importingDocuments=true;
                        editNote();
                        const photo = await (await fetch(localStorage.testImage)).blob();
                        await importDocuments([new File([photo],'first.png',{type:'image/png'}),
                            new File([photo],'second.png',{type:'image/png'}),
                            new File(['android-check'],'sample.txt',{type:'text/plain'})],false);
                        if(await finishNote(false))location.reload();
                        """);
                    await("!window.importingDocuments && location.hash==='#app' && storageReady && db.notes.some(n=>n.attachments?.some(a=>a.name==='sample.txt'))");
                    execute("""
                        const note=db.notes.find(n=>n.attachments?.some(a=>a.name==='sample.txt'));
                        viewNote(note.id);
                        window.docText=(await (await documentBytes(note.attachments[2])).text())==='android-check';
                        window.docPhoto=(await asDataURL(await documentBytes(note.attachments[0])))===localStorage.testImage;
                        window.bridgeStart=AndroidAPI.startFile('check.txt','text/plain');
                        window.bridgeWrite=AndroidAPI.fileChunk('YWJj');
                        AndroidAPI.finishFile('cancel');
                        """);
                    await("window.docText===true");
                    await("window.docPhoto===true");
                    await("window.bridgeStart===true");
                    await("window.bridgeWrite===true");
                    await("textHost.querySelectorAll('figure img').length===2");
                    await("textHost.querySelector('img').naturalWidth>0");
                    checkBackgroundReminder(activity);
                } else throw new AssertionError("Unknown phase");
            }
            SystemClock.sleep(1500);
            output.putString("result", "PASS_" + phase);
            finish(Activity.RESULT_OK, output);
        } catch (Throwable error) {
            output.putString("error", android.util.Log.getStackTraceString(error));
            finish(Activity.RESULT_CANCELED, output);
        }
    }
}
