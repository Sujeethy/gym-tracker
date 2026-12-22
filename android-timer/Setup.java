package app.ironlog.rest;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.os.*;
import android.net.Uri;
import android.widget.*;
import android.provider.Settings;
import java.util.UUID;

public class Setup extends Activity {
    private LinearLayout panel;
    private void text(String s,int size){
        TextView v=new TextView(this);
        v.setText(s);v.setTextSize(size);v.setTextColor(Color.WHITE);v.setPadding(0,28,0,24);panel.addView(v);
    }
    private void action(String name,Runnable fn){
        Button b=new Button(this);b.setText(name);b.setAllCaps(false);
        b.setOnClickListener(v->{try{fn.run();}catch(Exception e){Toast.makeText(this,"Open Android app settings and check permissions",Toast.LENGTH_LONG).show();}});
        panel.addView(b);
    }
    @Override protected void onResume(){
        super.onResume();
        Bell.channels(this);
        ScrollView scroll=new ScrollView(this);panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(44,110,44,120);
        scroll.addView(panel);scroll.setBackgroundColor(0xff14131c);setContentView(scroll);
        text("IronLog  /  Rest",30);
        text("Allow alerts and precise timing. Enable Display over other apps to show the floating countdown bubble over other apps. Return here after each setting.",16);
        Uri pkg=Uri.parse("package:"+getPackageName());
        boolean enabled=getSystemService(NotificationManager.class).areNotificationsEnabled();
        boolean precise=Build.VERSION.SDK_INT<31||getSystemService(AlarmManager.class).canScheduleExactAlarms();
        action(enabled?"✓ Notifications · check sound":"Allow notifications",()->{
            if(!enabled&&Build.VERSION.SDK_INT>=33&&!getPreferences(0).getBoolean("asked",false)){
                getPreferences(0).edit().putBoolean("asked",true).apply();
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},1);
            }else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));
        });
        if(Build.VERSION.SDK_INT>=31)action(precise?"✓ Alarms & reminders":"Allow alarms & reminders",()->startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,pkg)));
        action(Settings.canDrawOverlays(this)?"✓ Floating bubble enabled":"Allow floating bubble (Display over other apps)",()->startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,pkg)));
        if(enabled)action(Bell.enabled(this)?"Rest complete · sound settings":"Enable Rest complete alerts",()->startActivity(new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID,"ready")));
        if(Bell.enabled(this)&&precise){
            action("Test in 15 seconds · lock your phone",()->{
                if(Rest.running){Toast.makeText(this,"Stop the current timer before testing",Toast.LENGTH_LONG).show();return;}
                Bell.schedule(this,System.currentTimeMillis()+15000,false);
                Toast.makeText(this,"Scheduled. Lock your screen now.",Toast.LENGTH_LONG).show();
            });
            text("Before each workout, start here and allow Chrome’s local connection. Only timer commands stay on this phone. Drag the bubble to move it.",16);
            action("Start timer & open IronLog",()->{
                String key=UUID.randomUUID().toString();
                Uri url=Uri.parse("https://sujeethy.github.io/gym-tracker/#ironTimer="+key);
                if(!Settings.canDrawOverlays(this)){
                    Toast.makeText(this,"Floating bubble off — allow Display over other apps to show it",Toast.LENGTH_LONG).show();
                }
                startForegroundService(new Intent(this,Rest.class).putExtra("key",key));
                try{
                    startActivity(new Intent(Intent.ACTION_VIEW,url).setPackage("com.android.chrome"));
                }catch(ActivityNotFoundException e){
                    startActivity(new Intent(Intent.ACTION_VIEW,url));
                }
            });
        }
        action("Stop timer",()->{Bell.cancel(this);stopService(new Intent(this,Rest.class));finish();});
        text("No screen or CPU lock. Android sound, battery and Do Not Disturb settings apply. If the app is force-stopped, reopen it.",14);
    }
    @Override public void onRequestPermissionsResult(int r,String[] p,int[] v){super.onRequestPermissionsResult(r,p,v);recreate();}
}
