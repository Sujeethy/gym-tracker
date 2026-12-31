package app.ironlog.gym;

import android.animation.ValueAnimator;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.TextView;
import java.util.Locale;

public class RestOverlayService extends Service {
    private static final long AUTO_EXPIRY_MS = 2L * 60L * 60L * 1000L;
    private static final long READY_AUTO_DISMISS_MS = 5L * 60L * 1000L;

    static volatile boolean running;
    private static volatile RestOverlayService activeInstance;
    private static volatile long sDue;
    private static volatile boolean sMuted;
    private static volatile boolean sShowOverlay = true;
    private static volatile String sLabel = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    private long due;
    private boolean silent;
    private boolean showOverlay = true;
    private String label = "";
    private TextView bubble;
    private GradientDrawable bubbleBg;
    private WindowManager wm;
    private boolean screenRegistered;
    private ValueAnimator snapAnimator;
    private boolean readyDismissScheduled;

    static long getCurrentDue() {
        return sDue;
    }

    static String getCurrentLabel() {
        return sLabel;
    }

    static boolean isCurrentMuted() {
        return sMuted;
    }

    static boolean isCurrentShowOverlay() {
        return sShowOverlay;
    }

    private final Runnable expire = () -> {
        RestBellReceiver.cancel(this);
        stopSelf();
    };

    private final Runnable render = new Runnable() {
        @Override
        public void run() {
            main.removeCallbacks(this);
            if (bubble == null) return;
            PowerManager pm = getSystemService(PowerManager.class);
            if (pm != null && !pm.isInteractive()) return;

            long left = due <= 0 ? 0 : (due - System.currentTimeMillis() + 999L) / 1000L;
            if (left > 0) {
                if (readyDismissScheduled) {
                    main.removeCallbacks(expire);
                    main.postDelayed(expire, AUTO_EXPIRY_MS);
                    readyDismissScheduled = false;
                }
                bubble.setText(String.format(Locale.US, "%d:%02d", left / 60L, left % 60L));
                boolean imminent = left <= 10;
                bubble.setTextColor(imminent ? 0xff271801 : 0xffd6c6ff);
                if (bubbleBg != null) {
                    bubbleBg.setColor(imminent ? 0xffffce57 : 0xf51a1726);
                    bubbleBg.setStroke(dp(1.5f), 0xffb992ff);
                }
                main.postDelayed(this, 1000L);
            } else {
                bubble.setText("GO!");
                bubble.setTextColor(0xff04251c);
                if (bubbleBg != null) {
                    bubbleBg.setColor(0xff65f9bd);
                    bubbleBg.setStroke(dp(1.5f), 0xffdbfff1);
                }
                if (!readyDismissScheduled) {
                    readyDismissScheduled = true;
                    main.removeCallbacks(expire);
                    main.postDelayed(expire, READY_AUTO_DISMISS_MS);
                }
            }
        }
    };

    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                main.removeCallbacks(render);
            } else {
                main.post(render);
            }
        }
    };

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    static void onRestComplete(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (running && nm != null) {
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, RestBellReceiver.CHANNEL_RUNNING)
                    : new Notification.Builder(context);
            builder.setSmallIcon(R.drawable.ic_stat_ironlog)
                    .setContentTitle("IronLog · Rest complete")
                    .setContentText("Tap to return to your workout")
                    .setOnlyAlertOnce(true)
                    .setOngoing(true)
                    .setContentIntent(RestBellReceiver.openAppIntent(context))
                    .addAction(
                            new Notification.Action.Builder(
                                    0,
                                    "+30s",
                                    RestBellReceiver.actionIntent(context, RestBellReceiver.ACTION_ADD_30S, 101)
                            ).build()
                    )
                    .addAction(
                            new Notification.Action.Builder(
                                    0,
                                    "Skip",
                                    RestBellReceiver.actionIntent(context, RestBellReceiver.ACTION_SKIP_REST, 102)
                            ).build()
                    );
            nm.notify(RestBellReceiver.NOTIF_RUNNING, builder.build());
        }
        RestOverlayService instance = activeInstance;
        if (instance != null) {
            instance.main.post(instance.render);
        }
    }

    private Notification buildStatusNotification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, RestBellReceiver.CHANNEL_RUNNING)
                : new Notification.Builder(this);

        String title = "IronLog" + (silent ? " · muted" : " · Resting");
        String body = (label != null && !label.trim().isEmpty())
                ? label.trim()
                : "Tap to return to your workout";

        builder.setSmallIcon(R.drawable.ic_stat_ironlog)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(RestBellReceiver.openAppIntent(this))
                .setContentTitle(title)
                .setContentText(body)
                .addAction(
                        new Notification.Action.Builder(
                                0,
                                "+30s",
                                RestBellReceiver.actionIntent(this, RestBellReceiver.ACTION_ADD_30S, 101)
                        ).build()
                )
                .addAction(
                        new Notification.Action.Builder(
                                0,
                                "Skip",
                                RestBellReceiver.actionIntent(this, RestBellReceiver.ACTION_SKIP_REST, 102)
                        ).build()
                );

        if (!silent && due > System.currentTimeMillis()) {
            builder.setWhen(due).setUsesChronometer(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setChronometerCountDown(true);
            }
        }
        return builder.build();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        RestBellReceiver.channels(this);
        Notification notif = buildStatusNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(RestBellReceiver.NOTIF_RUNNING, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(RestBellReceiver.NOTIF_RUNNING, notif);
        }
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(screenReceiver, filter, RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(screenReceiver, filter);
            }
            screenRegistered = true;
        } catch (RuntimeException ignored) {
            screenRegistered = false;
        }
        wm = getSystemService(WindowManager.class);
        running = true;
        activeInstance = this;
    }

    private void removeOverlay() {
        main.removeCallbacks(render);
        if (snapAnimator != null) {
            snapAnimator.cancel();
            snapAnimator = null;
        }
        if (bubble != null && wm != null) {
            try {
                wm.removeView(bubble);
            } catch (RuntimeException ignored) {
            }
        }
        bubble = null;
        bubbleBg = null;
    }

    private void ensureOverlay() {
        if (!showOverlay || wm == null || !Settings.canDrawOverlays(this)) {
            removeOverlay();
            return;
        }
        if (bubble != null) {
            render.run();
            return;
        }

        DisplayMetrics dm = getResources().getDisplayMetrics();
        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
        );
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = Math.max(dp(10), dm.widthPixels - dp(126));
        lp.y = dp(96);

        TextView view = new TextView(this);
        view.setTextSize(22);
        view.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        int padH = dp(16);
        int padV = dp(10);
        view.setPadding(padH, padV, padH, padV);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            view.setElevation(dp(8));
        }

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xf51a1726);
        bg.setCornerRadius(dp(99));
        bg.setStroke(dp(1.5f), 0xffb992ff);
        view.setBackground(bg);

        final float tapSlop = dp(12);
        view.setOnTouchListener(new View.OnTouchListener() {
            float offsetX, offsetY;
            float downRawX, downRawY;
            long downTime;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        if (snapAnimator != null) {
                            snapAnimator.cancel();
                            snapAnimator = null;
                        }
                        downRawX = e.getRawX();
                        downRawY = e.getRawY();
                        downTime = System.currentTimeMillis();
                        offsetX = e.getRawX() - lp.x;
                        offsetY = e.getRawY() - lp.y;
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        DisplayMetrics metrics = getResources().getDisplayMetrics();
                        int maxX = Math.max(0, metrics.widthPixels - v.getWidth());
                        int maxY = Math.max(0, metrics.heightPixels - v.getHeight());
                        lp.x = Math.max(0, Math.min(maxX, (int) (e.getRawX() - offsetX)));
                        lp.y = Math.max(0, Math.min(maxY, (int) (e.getRawY() - offsetY)));
                        try {
                            wm.updateViewLayout(v, lp);
                        } catch (RuntimeException ignored) {
                        }
                        return true;
                    }
                    case MotionEvent.ACTION_UP: {
                        float dx = e.getRawX() - downRawX;
                        float dy = e.getRawY() - downRawY;
                        long dt = System.currentTimeMillis() - downTime;
                        if (Math.hypot(dx, dy) < tapSlop && dt < 350L) {
                            try {
                                startActivity(RestBellReceiver.mainLaunchIntent(RestOverlayService.this));
                            } catch (RuntimeException ignored) {
                            }
                        } else {
                            DisplayMetrics metrics = getResources().getDisplayMetrics();
                            int maxX = Math.max(0, metrics.widthPixels - v.getWidth());
                            int margin = dp(10);
                            int targetX = (lp.x + v.getWidth() / 2 < metrics.widthPixels / 2)
                                    ? Math.min(margin, maxX)
                                    : Math.max(0, maxX - margin);
                            snapAnimator = ValueAnimator.ofInt(lp.x, targetX);
                            snapAnimator.setDuration(180L);
                            snapAnimator.setInterpolator(new DecelerateInterpolator());
                            snapAnimator.addUpdateListener(anim -> {
                                if (bubble != v || wm == null) return;
                                lp.x = (int) anim.getAnimatedValue();
                                try {
                                    wm.updateViewLayout(v, lp);
                                } catch (RuntimeException ignored) {
                                }
                            });
                            snapAnimator.start();
                        }
                        return true;
                    }
                    default:
                        return false;
                }
            }
        });

        try {
            wm.addView(view, lp);
            bubble = view;
            bubbleBg = bg;
            render.run();
        } catch (RuntimeException ignored) {
            bubble = null;
            bubbleBg = null;
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            due = intent.getLongExtra("due", 0L);
            silent = intent.getBooleanExtra("muted", false);
            String incomingLabel = intent.getStringExtra("label");
            label = incomingLabel == null ? "" : incomingLabel;
            showOverlay = intent.getBooleanExtra("showOverlay", true);
        }

        if (due <= 0L) {
            stopSelf();
            return START_NOT_STICKY;
        }

        sDue = due;
        sMuted = silent;
        sLabel = label;
        sShowOverlay = showOverlay;
        readyDismissScheduled = false;

        running = true;
        activeInstance = this;

        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.notify(RestBellReceiver.NOTIF_RUNNING, buildStatusNotification());
        }

        ensureOverlay();
        main.removeCallbacks(expire);
        main.postDelayed(expire, AUTO_EXPIRY_MS);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        sDue = 0L;
        if (activeInstance == this) activeInstance = null;
        main.removeCallbacksAndMessages(null);
        if (screenRegistered) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (RuntimeException ignored) {
            }
            screenRegistered = false;
        }
        removeOverlay();
        super.onDestroy();
    }
}
