package com.shkafchik.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.*;
import java.util.UUID;

// Bridge calls run on WebView's worker. Only grant read access to one temporary copy.
final class AttachmentTransfer {
    static final int CREATE = 4110;
    private final Activity activity;
    private final File folder;
    private OutputStream out;
    private File file;
    private String type;
    private volatile File exporting;

    AttachmentTransfer(Activity owner) {
        activity = owner;
        folder = new File(owner.getCacheDir(),"note-share");
        new Thread(() -> {
            File[] entries = folder.listFiles();
            if (entries != null) for (File item : entries)
                if (item.lastModified() < System.currentTimeMillis()-86400000L) item.delete();
        }).start();
    }
    private void message(String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity,text,Toast.LENGTH_SHORT).show());
    }
    synchronized boolean start(String name, String mime) {
        if (out != null || exporting != null) return false;
        try {
            folder.mkdirs();
            file = new File(folder,UUID.randomUUID().toString());
            out = new BufferedOutputStream(new FileOutputStream(file));
            title = name.replaceAll("[/\\\\\\p{Cntrl}]","_");
            type = mime.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+") ? mime : "application/octet-stream";
            return true;
        } catch(Exception e) { finish("cancel"); return false; }
    }
    private String title;
    synchronized boolean write(String chunk) {
        try { out.write(Base64.decode(chunk,Base64.NO_WRAP)); return true; }
        catch(Exception e) { finish("cancel"); return false; }
    }
    synchronized void finish(String action) {
        if (out == null) return;
        try { out.close(); } catch(IOException e) { file.delete();message("Ошибка записи");return; }
        finally { out = null; }
        File copy=file;
        String name=title, mime=type;
        if ("cancel".equals(action)) { copy.delete();return; }
        if ("save".equals(action)) exporting=copy;
        activity.runOnUiThread(() -> {
            try {
                if ("save".equals(action)) {
                    Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime).putExtra(Intent.EXTRA_TITLE,name);
                    activity.startActivityForResult(intent,CREATE);
                } else {
                    Uri uri=FileProvider.getUriForFile(activity,activity.getPackageName()+".attachments",copy,name);
                    Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,mime)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    activity.startActivity(Intent.createChooser(intent,"Открыть файл"));
                }
            } catch(Exception e) {
                if (exporting==copy) exporting=null;
                copy.delete();message("Нет приложения для этого файла");
            }
        });
    }
    void saved(Uri target) {
        File source=exporting;
        exporting=null;
        if (source==null) { message("Выбери файл заново");return; }
        if (target==null) { source.delete();return; }
        new Thread(() -> {
            try {
                try (InputStream in=new FileInputStream(source);
                     OutputStream dest=activity.getContentResolver().openOutputStream(target,"wt")) {
                    byte[] buffer=new byte[65536];
                    int n;
                    while ((n=in.read(buffer))!=-1) dest.write(buffer,0,n);
                }
                message("Файл сохранён");
            } catch(Exception e) { message("Не удалось сохранить файл"); }
            finally { source.delete(); }
        }).start();
    }
}
