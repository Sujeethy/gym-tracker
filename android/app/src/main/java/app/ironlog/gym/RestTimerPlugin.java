package app.ironlog.gym;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(
        name = "IronLogTimer",
        permissions = {
                @Permission(
                        alias = "notifications",
                        strings = {Manifest.permission.POST_NOTIFICATIONS}
                )
        }
)
public class RestTimerPlugin extends Plugin {
    private static volatile RestTimerPlugin activePlugin;

    @Override
    public void load() {
        super.load();
        activePlugin = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activePlugin == this) activePlugin = null;
        super.handleOnDestroy();
    }

    static void emitTimerAction(String action, long due) {
        RestTimerPlugin plugin = activePlugin;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        payload.put("due", due);
        plugin.notifyListeners("timerAction", payload, true);
    }

    private JSObject buildStatus(Context context) {
        JSObject status = new JSObject();
        status.put("notifications", RestBellReceiver.notificationsAllowed(context));
        status.put("readyChannel", RestBellReceiver.enabled(context));
        status.put("exactAlarms", RestBellReceiver.canScheduleExact(context));
        status.put("overlay", Settings.canDrawOverlays(context));
        status.put("running", RestOverlayService.running);
        return status;
    }

    @PluginMethod
    public void installedBuild(PluginCall call) {
        Context ctx = getContext();
        try {
            android.content.pm.PackageInfo info = ctx.getPackageManager()
                    .getPackageInfo(ctx.getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("code", Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode);
            call.resolve(result);
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            call.reject("Unable to read installed version", e);
        }
    }

    @PluginMethod
    public void openUpdate(PluginCall call) {
        // Never accept a download URL from a release description or WebView input.
        Uri apk = Uri.parse("https://github.com/Sujeethy/gym-tracker/releases/download/android-app/IronLog.apk");
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, apk));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Unable to open APK download", e);
        }
    }

    @PluginMethod
    public void setThemeColor(PluginCall call) {
        String hex = call.getString("hex", "#09090b");
        if (getActivity() != null && hex != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    int color = Color.parseColor(hex.trim());
                    Window window = getActivity().getWindow();
                    window.setStatusBarColor(color);
                    window.setNavigationBarColor(color);
                    View content = getActivity().findViewById(android.R.id.content);
                    if (content != null) content.setBackgroundColor(color);
                } catch (IllegalArgumentException ignored) {
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        RestBellReceiver.channels(ctx);
        call.resolve(buildStatus(ctx));
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        Context ctx = getContext();
        RestBellReceiver.channels(ctx);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.GRANTED
                && !RestBellReceiver.notificationsAllowed(ctx)) {
            requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
            return;
        }
        try {
            Intent intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + ctx.getPackageName()));
            getActivity().startActivity(intent);
        } catch (RuntimeException ignored) {
        }
        call.resolve(buildStatus(ctx));
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        call.resolve(buildStatus(getContext()));
    }

    @PluginMethod
    public void openReadyChannelSettings(PluginCall call) {
        Context ctx = getContext();
        RestBellReceiver.channels(ctx);
        try {
            Intent intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName())
                    .putExtra(Settings.EXTRA_CHANNEL_ID, RestBellReceiver.CHANNEL_READY)
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + ctx.getPackageName()));
            getActivity().startActivity(intent);
        } catch (RuntimeException ignored) {
        }
        call.resolve(buildStatus(ctx));
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent intent = new Intent(
                        Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + ctx.getPackageName())
                );
                getActivity().startActivity(intent);
            } catch (RuntimeException ignored) {
            }
        }
        call.resolve(buildStatus(ctx));
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName())
            );
            getActivity().startActivity(intent);
        } catch (RuntimeException ignored) {
        }
        call.resolve(buildStatus(ctx));
    }

    private JSObject applyTimer(Context ctx, long due, boolean muted, String label, boolean showOverlay) {
        JSObject result = new JSObject();
        if (due <= 0L) {
            RestBellReceiver.cancel(ctx);
            ctx.stopService(new Intent(ctx, RestOverlayService.class));
            result.put("armed", false);
            result.put("overlayShown", false);
            return result;
        }

        boolean armed = RestBellReceiver.schedule(ctx, due, muted, label);
        boolean overlayAllowed = showOverlay && Settings.canDrawOverlays(ctx);
        boolean serviceStarted = false;

        if (overlayAllowed || RestBellReceiver.notificationsAllowed(ctx)) {
            Intent serviceIntent = new Intent(ctx, RestOverlayService.class)
                    .putExtra("due", due)
                    .putExtra("muted", muted)
                    .putExtra("label", label == null ? "" : label)
                    .putExtra("showOverlay", showOverlay);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(serviceIntent);
                } else {
                    ctx.startService(serviceIntent);
                }
                serviceStarted = true;
            } catch (RuntimeException ignored) {
                serviceStarted = false;
            }
        }

        result.put("armed", armed);
        result.put("overlayShown", serviceStarted && overlayAllowed);
        return result;
    }

    static long parseLongValue(Object raw, long fallback) {
        if (raw instanceof Number) {
            return ((Number) raw).longValue();
        }
        if (raw instanceof String) {
            try {
                return Long.parseLong(((String) raw).trim());
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    @PluginMethod
    public void syncTimer(PluginCall call) {
        long due = parseLongValue(call.getData().opt("due"), 0L);
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", false));
        String label = call.getString("label", "");
        boolean showOverlay = Boolean.TRUE.equals(call.getBoolean("showOverlay", true));
        call.resolve(applyTimer(getContext(), due, muted, label, showOverlay));
    }

    @PluginMethod
    public void testTimer(PluginCall call) {
        int seconds = (int) Math.max(3L, Math.min(300L, parseLongValue(call.getData().opt("seconds"), 15L)));
        long due = System.currentTimeMillis() + seconds * 1000L;
        call.resolve(applyTimer(getContext(), due, false, "Test rest", true));
    }

    @PluginMethod
    public void stopTimer(PluginCall call) {
        Context ctx = getContext();
        RestBellReceiver.cancel(ctx);
        ctx.stopService(new Intent(ctx, RestOverlayService.class));
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String filename = call.getString("filename");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String base64 = call.getString("base64");
        if (filename == null || filename.trim().isEmpty() || base64 == null) {
            call.reject("filename and base64 are required");
            return;
        }
        String base = new File(filename).getName();
        String safeName = base.replaceAll("[^A-Za-z0-9._-]", "_");
        if (safeName.isEmpty() || safeName.equals(".") || safeName.equals("..")) {
            safeName = "ironlog-export";
        }
        try {
            Context ctx = getContext();
            File exportsDir = new File(ctx.getCacheDir(), "exports");
            if (!exportsDir.exists() && !exportsDir.mkdirs()) {
                call.reject("Could not create export directory");
                return;
            }
            File out = new File(exportsDir, safeName);
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", out);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mimeType == null || mimeType.trim().isEmpty() ? "application/octet-stream" : mimeType);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Share " + safeName);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to share file: " + e.getMessage());
        }
    }
}
