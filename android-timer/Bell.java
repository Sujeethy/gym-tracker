package app.ironlog.rest;
import android.app.*;
import android.content.*;
import android.os.*;
public class Bell extends BroadcastReceiver {
    static void channels(Context c){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel("running","Workout timer",NotificationManager.IMPORTANCE_LOW));
        NotificationChannel ch=new NotificationChannel("ready","Rest complete",NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);ch.setVibrationPattern(new long[]{0,280,140,280});
        n.createNotificationChannel(ch);
    }
    static boolean enabled(Context c){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        NotificationChannel ready=n.getNotificationChannel("ready");
        return n.areNotificationsEnabled()&&ready!=null&&ready.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    static PendingIntent alarm(Context c,long at){
        return PendingIntent.getBroadcast(c,2,new Intent(c,Bell.class).putExtra("at",at),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent open(Context c){
        return PendingIntent.getActivity(c,0,new Intent(c,Setup.class),PendingIntent.FLAG_IMMUTABLE);
    }
    static void cancel(Context c){
        c.getSharedPreferences("timer",0).edit().remove("due").apply();
        c.getSystemService(AlarmManager.class).cancel(alarm(c,0));
        c.getSystemService(NotificationManager.class).cancel(2);
    }
    static void schedule(Context c,long at,boolean muted){
        cancel(c);
        if(muted||at<=System.currentTimeMillis())return;
        c.getSharedPreferences("timer",0).edit().putLong("due",at).apply();
        c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm(c,at));
    }
    @Override public void onReceive(Context c,Intent i){
        long at=i.getLongExtra("at",0);
        SharedPreferences p=c.getSharedPreferences("timer",0);
        if(at<=0||p.getLong("due",0)!=at||System.currentTimeMillis()-at>120000)return;
        p.edit().remove("due").apply();
        channels(c);
        Rest.refresh(c);
        c.getSystemService(NotificationManager.class).notify(2,new Notification.Builder(c,"ready")
          .setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Rest complete")
          .setContentText("Ready for your next set").setAutoCancel(true).setTimeoutAfter(60000)
          .setContentIntent(open(c)).build());
    }
}
