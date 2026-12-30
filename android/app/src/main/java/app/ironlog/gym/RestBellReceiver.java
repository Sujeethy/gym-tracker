package app.ironlog.gym;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.media.AudioAttributes;
import android.net.Uri;

public class RestBellReceiver extends BroadcastReceiver {
    static final String PREFS = "ironlog_rest";
    static final String CHANNEL_RUNNING = "running";
    static final String CHANNEL_READY = "rest_signal_v2";
    private static final long[] SIGNAL = {0, 240, 80, 240, 80, 240, 480, 240, 80, 240, 80, 240};

    private static Uri sound(Context context) {
        return Uri.parse("android.resource://" + context.getPackageName() + "/raw/rest_signal");
    }
    static final String ACTION_ADD_30S = "app.ironlog.gym.ACTION_ADD_30S";
    static final String ACTION_SKIP_REST = "app.ironlog.gym.ACTION_SKIP_REST";
    static final int NOTIF_RUNNING = 1;
    static final int NOTIF_READY = 2;

    static void channels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel running = new NotificationChannel(
                CHANNEL_RUNNING,
                "Workout rest timer",
                NotificationManager.IMPORTANCE_LOW
        );
        nm.createNotificationChannel(running);

        if (nm.getNotificationChannel(CHANNEL_READY) != null) return;
        NotificationChannel ready = new NotificationChannel(
                CHANNEL_READY,
                "Rest complete",
                NotificationManager.IMPORTANCE_HIGH
        );
        ready.enableVibration(true);
        ready.setVibrationPattern(SIGNAL);
        ready.setSound(sound(context), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        // Respect an existing decision to disable or silence the previous channel.
        NotificationChannel previous = nm.getNotificationChannel("ready");
        if (previous != null) {
            if (previous.getImportance() >= 0) ready.setImportance(previous.getImportance());
            if (previous.getSound() == null) ready.setSound(null, null);
            if (!previous.shouldVibrate()) ready.enableVibration(false);
        }
        nm.createNotificationChannel(ready);
    }

    static boolean notificationsAllowed(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            return nm.areNotificationsEnabled();
        }
        return true;
    }

    static boolean enabled(Context context) {
        if (!notificationsAllowed(context)) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        channels(context);
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        NotificationChannel ready = nm.getNotificationChannel(CHANNEL_READY);
        return ready != null && ready.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static boolean canScheduleExact(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = context.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    static PendingIntent alarmIntent(Context context, long at) {
        Intent intent = new Intent(context, RestBellReceiver.class).putExtra("at", at);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, NOTIF_READY, intent, flags);
    }

    static PendingIntent actionIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, RestBellReceiver.class).setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    static Intent mainLaunchIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        return intent;
    }

    static PendingIntent openAppIntent(Context context) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, 0, mainLaunchIntent(context), flags);
    }

    static void cancel(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().remove("due").remove("label").apply();
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am != null) {
            am.cancel(alarmIntent(context, 0));
        }
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(NOTIF_READY);
        }
    }

    static boolean schedule(Context context, long at, boolean muted, String label) {
        cancel(context);
        if (muted || at <= System.currentTimeMillis()) return false;
        if (!enabled(context) || !canScheduleExact(context)) return false;

        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null) return false;

        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
                .putLong("due", at)
                .putString("label", label == null ? "" : label)
                .apply();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarmIntent(context, at));
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, at, alarmIntent(context, at));
            }
            return true;
        } catch (SecurityException ignored) {
            prefs.edit().remove("due").remove("label").apply();
            return false;
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ACTION_SKIP_REST.equals(action)) {
            cancel(context);
            context.stopService(new Intent(context, RestOverlayService.class));
            RestTimerPlugin.emitTimerAction("skip", 0L);
            return;
        }
        if (ACTION_ADD_30S.equals(action)) {
            long base = Math.max(System.currentTimeMillis(), RestOverlayService.getCurrentDue());
            long nextDue = base + 30_000L;
            String label = RestOverlayService.getCurrentLabel();
            boolean muted = RestOverlayService.isCurrentMuted();
            boolean showOverlay = RestOverlayService.isCurrentShowOverlay();
            schedule(context, nextDue, muted, label);
            Intent serviceIntent = new Intent(context, RestOverlayService.class)
                    .putExtra("due", nextDue)
                    .putExtra("muted", muted)
                    .putExtra("label", label)
                    .putExtra("showOverlay", showOverlay);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent);
                } else {
                    context.startService(serviceIntent);
                }
            } catch (RuntimeException ignored) {
            }
            RestTimerPlugin.emitTimerAction("add30", nextDue);
            return;
        }

        long at = intent.getLongExtra("at", 0);
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long savedDue = prefs.getLong("due", 0);
        if (at <= 0 || savedDue != at || System.currentTimeMillis() - at > 120_000L) return;

        String label = prefs.getString("label", "");
        prefs.edit().remove("due").remove("label").apply();

        channels(context);
        RestOverlayService.onRestComplete(context);

        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_READY)
                : new Notification.Builder(context);

        String body = (label != null && !label.trim().isEmpty())
                ? label.trim()
                : "Ready for your next set";

        builder.setSmallIcon(R.drawable.ic_stat_ironlog)
                .setContentTitle("Rest complete · Start next set")
                .setPriority(Notification.PRIORITY_HIGH)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(openAppIntent(context));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder.setTimeoutAfter(60_000L);
        } else {
            builder.setSound(sound(context)).setVibrate(SIGNAL);
        }

        nm.notify(NOTIF_READY, builder.build());
    }
}
