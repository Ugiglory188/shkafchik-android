package com.shkafchik.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.app.TaskStackBuilder;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.HashSet;
import java.util.Set;

public class ReminderReceiver extends BroadcastReceiver {
    static final String PREFS = "calendar_reminders";
    static final String JSON_KEY = "events_json";
    static final String CHANNEL = "shkafchik_events";
    static final String ACTION = "com.shkafchik.app.EVENT_REMINDER";

    static void createChannel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Напоминания Шкафчика", NotificationManager.IMPORTANCE_HIGH));
        }
    }

    static synchronized void saveAndSchedule(Context c, String json) {
        android.content.SharedPreferences prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String previous = prefs.getString(JSON_KEY, "[]");
        schedule(c, json, previous, null);
    }

    static synchronized void scheduleFromPrefs(Context c) {
        schedule(c, c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(JSON_KEY, "[]"), null, null);
    }

    // Only advance the alarm that fired. Other events may be due in the same minute.
    private static synchronized void advance(Context c, String id) {
        String json = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(JSON_KEY, "[]");
        schedule(c, json, json, id);
    }

    private static void schedule(Context c, String json, String previous, String fired) {
        createChannel(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        android.content.SharedPreferences prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> obsolete = new HashSet<>(prefs.getStringSet("scheduled_ids", new HashSet<>()));
        Set<String> scheduled = new HashSet<>();
        try {
            java.util.Map<String,String> prior = new java.util.HashMap<>();
            JSONArray oldEvents = new JSONArray(previous == null ? "[]" : previous);
            for (int i=0; i<oldEvents.length(); i++) {
                JSONObject old = oldEvents.optJSONObject(i);
                if (old != null) prior.put(old.optString("id"), old.toString());
            }
            JSONArray events = new JSONArray(json);
            for (int i=0; i<events.length(); i++) {
                JSONObject ev = events.optJSONObject(i);
                if (ev == null || ev.optBoolean("deleted")) continue;
                String id = ev.optString("id", "");
                if (id.isEmpty()) continue;
                if (obsolete.contains(id) && !id.equals(fired) && ev.toString().equals(prior.get(id))) {
                    obsolete.remove(id);
                    scheduled.add(id);
                    continue;
                }
                String[] day = new String[1];
                long at = nextReminder(ev, day);
                if (at <= System.currentTimeMillis()) continue;
                Intent intent = new Intent(c, ReminderReceiver.class).setAction(ACTION)
                    .putExtra("event_id", id).putExtra("event_day", day[0])
                    .putExtra("title", ev.optString("title", "Напоминание"))
                    .putExtra("message", message(ev));
                PendingIntent pi = PendingIntent.getBroadcast(c, id.hashCode(), intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                if (Build.VERSION.SDK_INT < 31 || !am.canScheduleExactAlarms())
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                scheduled.add(id);
                obsolete.remove(id);
            }
            for (String id : obsolete) {
                PendingIntent old = pending(c,id,null,null,false);
                if (old != null) { am.cancel(old); old.cancel(); }
            }
            prefs.edit().putString(JSON_KEY,json).putStringSet("scheduled_ids",scheduled).apply();
        } catch (Exception error) {
            android.util.Log.w("Calendar", "Could not update alarms");
        }
    }

    private static PendingIntent pending(Context c, String id, String title, String msg, boolean create) {
        Intent intent = new Intent(c, ReminderReceiver.class).setAction(ACTION).putExtra("event_id", id);
        if (title != null) intent.putExtra("title", title);
        if (msg != null) intent.putExtra("message", msg);
        int flags = PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE;
        if (create) flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, id.hashCode(), intent, flags);
    }

    private static String message(JSONObject ev) {
        String desc = ev.optString("description", "");
        if (ev.optBoolean("allDay")) return (desc.isEmpty() ? "" : desc + " · ") + "Весь день";
        String time = ev.optString("time", "09:00");
        return (desc.isEmpty() ? "" : desc + " · ") + "Время: " + time;
    }

    private static long nextReminder(JSONObject ev) {
        return nextReminder(ev, new String[1]);
    }

    private static long nextReminder(JSONObject ev, String[] dayKey) {
        try {
            String dateText = ev.optString("date", "");
            String[] d = dateText.split("-");
            if (d.length != 3) return -1;
            Calendar base = Calendar.getInstance();
            base.set(Integer.parseInt(d[0]), Integer.parseInt(d[1])-1, Integer.parseInt(d[2]), 12, 0, 0);
            base.set(Calendar.MILLISECOND, 0);
            String time = ev.optString("time", "09:00");
            String[] t = (ev.optBoolean("allDay") || time.isEmpty() ? "09:00" : time).split(":");
            int hour = Integer.parseInt(t[0]), minute = Integer.parseInt(t[1]);
            long lead = Math.multiplyExact(Math.max(0L, ev.optLong("reminder", 0)), 60000L);
            String repeat = ev.optString("repeat", "none");
            Calendar candidate = (Calendar)base.clone();
            long now = System.currentTimeMillis();
            // Anchor recurrence to the original date, but skip elapsed occurrences.
            Calendar earliest = Calendar.getInstance();
            earliest.setTimeInMillis(Math.addExact(now + 1000, lead));
            earliest.set(Calendar.HOUR_OF_DAY, 12);
            earliest.set(Calendar.MINUTE, 0);
            earliest.set(Calendar.SECOND, 0);
            earliest.set(Calendar.MILLISECOND, 0);
            if (candidate.before(earliest)) candidate = earliest;
            // Feb 29 can skip a non-leap century (e.g. 2096 to 2104).
            int horizon = switch (repeat) {
                case "daily" -> 1;
                case "weekly" -> 7;
                case "monthly" -> 62;
                case "yearly" -> 8 * 366;
                default -> 0;
            };
            JSONObject exceptions = ev.optJSONObject("exceptions");
            String until = ev.optString("until", "");
            long limit = (long)horizon * (1L + (exceptions == null ? 0 : exceptions.length()));
            for (long day = 0; day <= limit; day++) {
                if (day > 0) candidate.add(Calendar.DAY_OF_MONTH, 1);
                if (!occurs(base, candidate, repeat)) continue;
                String key = java.time.LocalDate.of(candidate.get(Calendar.YEAR),
                    candidate.get(Calendar.MONTH)+1, candidate.get(Calendar.DAY_OF_MONTH)).toString();
                if (!until.isEmpty() && key.compareTo(until) >= 0) break;
                if (exceptions != null && exceptions.has(key)) continue;
                dayKey[0] = key;
                Calendar eventAt = (Calendar)candidate.clone();
                eventAt.set(Calendar.HOUR_OF_DAY, hour);
                eventAt.set(Calendar.MINUTE, minute);
                eventAt.set(Calendar.SECOND, 0);
                eventAt.set(Calendar.MILLISECOND, 0);
                long alarmAt = eventAt.getTimeInMillis() - lead;
                if (alarmAt > now + 1000) return alarmAt;
            }
        } catch (Exception ignored) { }
        return -1;
    }

    private static boolean occurs(Calendar base, Calendar date, String repeat) {
        if (date.before(base)) return false;
        switch (repeat) {
            case "daily": return true;
            case "weekly":
                java.time.LocalDate b = java.time.LocalDate.of(base.get(Calendar.YEAR), base.get(Calendar.MONTH)+1, base.get(Calendar.DAY_OF_MONTH));
                java.time.LocalDate d = java.time.LocalDate.of(date.get(Calendar.YEAR), date.get(Calendar.MONTH)+1, date.get(Calendar.DAY_OF_MONTH));
                return java.time.temporal.ChronoUnit.DAYS.between(b, d) % 7 == 0;
            case "monthly": return date.get(Calendar.DAY_OF_MONTH)==base.get(Calendar.DAY_OF_MONTH);
            case "yearly": return date.get(Calendar.DAY_OF_MONTH)==base.get(Calendar.DAY_OF_MONTH)
                && date.get(Calendar.MONTH)==base.get(Calendar.MONTH);
            default: return date.get(Calendar.YEAR)==base.get(Calendar.YEAR)
                && date.get(Calendar.DAY_OF_YEAR)==base.get(Calendar.DAY_OF_YEAR);
        }
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION.equals(intent.getAction())) return;
        createChannel(context);
        String title = intent.getStringExtra("title");
        String message = intent.getStringExtra("message");
        String eventId = intent.getStringExtra("event_id");
        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setAction("com.shkafchik.app.OPEN_EVENT");
        String day = intent.getStringExtra("event_day");
        openApp.putExtra("open_event_id", day == null ? eventId : eventId + "|" + day);
        openApp.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(context,
            eventId == null ? (int)System.currentTimeMillis() : eventId.hashCode(), openApp,
            PendingIntent.FLAG_CANCEL_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_shkafchik)
            .setContentIntent(contentIntent)
            .setContentTitle(title == null ? "Напоминание" : title)
            .setContentText(message == null ? "" : message)
            .setStyle(new Notification.BigTextStyle().bigText(message == null ? "" : message))
            .setAutoCancel(true).setOngoing(false).build();
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT < 33 ||
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            nm.notify(eventId == null ? (int)System.currentTimeMillis() : eventId.hashCode(), n);
        }
        advance(context,eventId);
    }
}
