package com.shkafchik.app;
import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.AlarmManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.graphics.Color;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import java.io.OutputStream;
import java.io.IOException;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> fileChooserCallback;
    private AttachmentTransfer transfers;
    private String pendingBackupJson;
    private String pendingReminderId;
    private boolean pageLoaded = false;
    private static final int REQUEST_IMPORT = 4101, REQUEST_EXPORT = 4102;
    private static final String CHANNEL = "shkafchik_events";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        ReminderReceiver.createChannel(this);
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        transfers = new AttachmentTransfer(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(246, 246, 244));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(true);
        web.getSettings().setAllowContentAccess(true);
        FrameLayout root = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                int bottomInset = Math.max(bars.bottom, ime.bottom);
                v.setPadding(bars.left, bars.top, bars.right, bottomInset);
                return WindowInsets.CONSUMED;
            });
        } else {
            getWindow().setStatusBarColor(Color.rgb(246, 246, 244));
            getWindow().setNavigationBarColor(Color.WHITE);
            root.setFitsSystemWindows(true);
        }
        root.addView(web, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                // Never expose the JavaScript bridge to external pages.
                return !"file:///android_asset/index.html".equals(request.getUrl().buildUpon().fragment(null).build().toString());
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                view.postDelayed(() -> {
                    pageLoaded = true;
                    syncEventsFromPage();
                    capturePendingReminder();
                    deliverPendingReminder(0);
                }, 700);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = params.getAcceptTypes();
                intent.setType(types != null && types.length == 1 && "image/*".equals(types[0]) ? "image/*" : "*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(intent, REQUEST_IMPORT);
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidAPI");
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) root.requestApplyInsets();
        web.loadUrl("file:///android_asset/index.html");
    }


    private void capturePendingReminder() {
        if (getIntent() != null) {
            String id = getIntent().getStringExtra("open_event_id");
            if (id != null && !id.isEmpty()) {
                pendingReminderId = id;
                getIntent().removeExtra("open_event_id");
            }
        }
    }

    private void deliverPendingReminder(int attempt) {
        if (!pageLoaded || web == null || pendingReminderId == null) return;
        final String id = pendingReminderId;
        web.evaluateJavascript(
            "window.openReminderEvent ? window.openReminderEvent(" +
            org.json.JSONObject.quote(id) + ") : false;",
            value -> {
                if (!id.equals(pendingReminderId)) return;
                if ("true".equals(value)) {
                    pendingReminderId = null;
                } else if (attempt < 12) {
                    web.postDelayed(() -> deliverPendingReminder(attempt + 1), 500);
                }
            });
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String id = intent == null ? null : intent.getStringExtra("open_event_id");
        if (id != null && !id.isEmpty()) {
            pendingReminderId = id;
            if (pageLoaded) web.postDelayed(() -> deliverPendingReminder(0), 250);
        }
    }

    private void syncEventsFromPage() {
        if (web != null) web.evaluateJavascript(
            "(function(){try{if(typeof db!=='undefined'&&window.AndroidAPI)AndroidAPI.syncReminders(JSON.stringify(db.events||[]));}catch(e){}})();", null);
    }

    private int previousPaperFlags = -1;

    private void setReadingMode(boolean reading) {
        android.view.View decor = getWindow().getDecorView();
        if (reading && previousPaperFlags == -1) {
            previousPaperFlags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(previousPaperFlags
                | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        } else if (!reading && previousPaperFlags != -1) {
            decor.setSystemUiVisibility(previousPaperFlags);
            previousPaperFlags = -1;
        }
    }

    public class Bridge {
        @JavascriptInterface public boolean startFile(String name, String type) { return transfers.start(name,type); }
        @JavascriptInterface public boolean fileChunk(String bytes) { return transfers.write(bytes); }
        @JavascriptInterface public void finishFile(String action) { transfers.finish(action); }
        @JavascriptInterface public void visitLink(String url) {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme()) && !"http".equals(uri.getScheme())) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (Exception e) { android.widget.Toast.makeText(MainActivity.this,"Нет браузера",android.widget.Toast.LENGTH_SHORT).show(); }
            });
        }
        @JavascriptInterface public boolean systemDark() {
            return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        }
        @JavascriptInterface public void readingMode(boolean enabled) {
            runOnUiThread(() -> setReadingMode(enabled));
        }

        @JavascriptInterface public boolean animationsEnabled() {
            return android.animation.ValueAnimator.areAnimatorsEnabled();
        }

        @JavascriptInterface public boolean isNightMode() {
            int mode = getResources().getConfiguration().uiMode;
            return (mode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                    == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface public String getAppVersion() {
            try {
                android.content.pm.PackageInfo info =
                    getPackageManager().getPackageInfo(getPackageName(), 0);
                return info.versionName + " (сборка " + info.versionCode + ")";
            } catch (Exception e) {
                return "0.2.10";
            }
        }

        @JavascriptInterface public void showNotification(String title, String message, String eventId) {
            runOnUiThread(() -> {
                Intent openApp = new Intent(MainActivity.this, MainActivity.class);
                openApp.setAction("com.shkafchik.app.OPEN_EVENT");
                openApp.putExtra("open_event_id", eventId);
                openApp.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                int requestCode = eventId == null || eventId.isEmpty()
                    ? (int)(System.currentTimeMillis() & 0x7fffffff) : eventId.hashCode();
                android.app.PendingIntent contentIntent = android.app.PendingIntent.getActivity(
                    MainActivity.this, requestCode, openApp,
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
                Notification n = new Notification.Builder(MainActivity.this, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat_shkafchik)
                    .setContentIntent(contentIntent)
                    .setContentTitle(title).setContentText(message)
                    .setAutoCancel(true).setOngoing(false).build();
                getSystemService(NotificationManager.class).notify(requestCode, n);
            });
        }
        @JavascriptInterface public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
                } else {
                    openNotificationSettings();
                }
            });
        }
        @JavascriptInterface public void openNotificationSettings() {
            runOnUiThread(() -> {
                Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                startActivity(i);
            });
        }
        @JavascriptInterface public void requestExactAlarmAccess() {
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager)getSystemService(ALARM_SERVICE);
                if (!am.canScheduleExactAlarms()) {
                    try {
                        Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                        i.setData(Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    } catch (Exception ignored) { }
                }
            }
        }
        @JavascriptInterface public void syncReminders(String eventsJson) {
            ReminderReceiver.saveAndSchedule(MainActivity.this, eventsJson);
        }
        @JavascriptInterface public void saveBackup(String filename, String json) {
            runOnUiThread(() -> {
                pendingBackupJson = json == null ? "{}" : json;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE,
                    filename == null || filename.trim().isEmpty() ? "shkafchik-backup.json" : filename);
                startActivityForResult(intent, REQUEST_EXPORT);
            });
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == AttachmentTransfer.CREATE) {
            transfers.saved(resultCode == RESULT_OK && data != null ? data.getData() : null);
            return;
        }
        if (requestCode == REQUEST_IMPORT) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                android.content.ClipData clip = data.getClipData();
                java.util.LinkedHashSet<Uri> picked = new java.util.LinkedHashSet<>();
                if (clip != null) for (int i=0; i<clip.getItemCount(); i++) picked.add(clip.getItemAt(i).getUri());
                if (data.getData()!=null) picked.add(data.getData());
                picked.removeIf(uri -> uri == null || !"content".equals(uri.getScheme()));
                if (!picked.isEmpty()) result = picked.toArray(new Uri[0]);
            }
            if (fileChooserCallback != null) {
                fileChooserCallback.onReceiveValue(result);
                fileChooserCallback = null;
            }
        } else if (requestCode == REQUEST_EXPORT) {
            boolean ok = false;
            String message = "Сохранение отменено.";
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingBackupJson != null) {
                try (OutputStream stream = getContentResolver().openOutputStream(data.getData(), "w")) {
                    if (stream == null) throw new IOException("Не удалось открыть файл");
                    java.io.Writer writer = new java.io.BufferedWriter(
                            new java.io.OutputStreamWriter(stream, "UTF-8"));
                    writer.write(pendingBackupJson);
                    writer.flush();
                    ok = true;
                    message = "Резервная копия сохранена.";
                } catch (Exception e) { ok = false; message = "Ошибка сохранения: " + e.getMessage(); }
            }
            pendingBackupJson = null;
            if (web != null) {
                final boolean success = ok; final String msg = message;
                web.post(() -> web.evaluateJavascript(
                    "window.nativeBackupSaveResult&&window.nativeBackupSaveResult(" + success + "," +
                    org.json.JSONObject.quote(msg) + ");", null));
            }
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 1 && web != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            web.post(() -> web.evaluateJavascript(
                "window.notificationPermissionResult&&window.notificationPermissionResult(" + granted + ");", null));
        }
    }

    @Override protected void onPause() {
        if (web != null) web.evaluateJavascript("window.savePaperOnPause?.()", null);
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.postDelayed(() -> syncEventsFromPage(), 500);
        ReminderReceiver.scheduleFromPrefs(this);
        if (web != null && Build.VERSION.SDK_INT >= 31) {
            AlarmManager am = (AlarmManager)getSystemService(ALARM_SERVICE);
            boolean exact = am.canScheduleExactAlarms();
            web.post(() -> web.evaluateJavascript(
                "window.exactAlarmPermissionResult&&window.exactAlarmPermissionResult(" + exact + ");", null));
        }
    }
    private boolean handlingBack;

    @Override public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        if (handlingBack) return;
        handlingBack = true;
        // WebView can skip script-created history entries. Give the editor a
        // chance to finish writing before navigating or leaving the activity.
        web.evaluateJavascript("(typeof handleLayoutBack==='function' && handleLayoutBack()) || (typeof handleEditorBack==='function' && handleEditorBack())", handled -> {
            handlingBack = false;
            if (isFinishing() || isDestroyed() || "true".equals(handled)) return;
            if (web.canGoBack()) web.goBack();
            else super.onBackPressed();
        });
    }
}
