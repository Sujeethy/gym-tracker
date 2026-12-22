package app.ironlog.rest;
import android.app.*;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import java.net.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

public class Rest extends Service {
    static volatile boolean running;
    private volatile ServerSocket server;
    private volatile String key;
    private final Handler main=new Handler(Looper.getMainLooper());
    private long due;
    private boolean silent;
    private TextView bubble;
    private WindowManager wm;
    private final Runnable expire=()->{Bell.cancel(this);stopSelf();};
    private final Runnable render=new Runnable(){
        public void run(){
            main.removeCallbacks(this);
            if(bubble==null||!getSystemService(PowerManager.class).isInteractive())return;
            long left=(due-System.currentTimeMillis()+999)/1000;
            bubble.setText(due==0?"IronLog":left<=0?"Ready":String.format(Locale.US,"%d:%02d",left/60,left%60));
            if(left>0)main.postDelayed(this,1000);
        }
    };
    private final BroadcastReceiver screen=new BroadcastReceiver(){
        public void onReceive(Context c,Intent i){
            if(Intent.ACTION_SCREEN_OFF.equals(i.getAction()))main.removeCallbacks(render);
            else render.run();
        }
    };
    @Override public IBinder onBind(Intent i){return null;}
    static void refresh(Context context){
        if(running)context.getSystemService(NotificationManager.class).notify(1,new Notification.Builder(context,"running").setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("IronLog · Ready").setContentText("Tap for timer settings or stop").setOnlyAlertOnce(true).setOngoing(true).setContentIntent(Bell.open(context)).build());
    }
    private Notification status(){
        Notification.Builder n=new Notification.Builder(this,"running").setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
           .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(Bell.open(this))
           .setContentTitle("IronLog"+(silent?" · muted":"")).setContentText("Tap for timer settings or stop");
        if(!silent&&due>System.currentTimeMillis())n.setWhen(due).setUsesChronometer(true).setChronometerCountDown(true);
        return n.build();
    }
    @Override public void onCreate(){
        super.onCreate();Bell.channels(this);
        startForeground(1,status());
        IntentFilter f=new IntentFilter(Intent.ACTION_SCREEN_ON);f.addAction(Intent.ACTION_SCREEN_OFF);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(screen,f,RECEIVER_NOT_EXPORTED);else registerReceiver(screen,f);
        wm=getSystemService(WindowManager.class);
    }
    private void overlay(){
        if(bubble!=null||!Settings.canDrawOverlays(this))return;
        WindowManager.LayoutParams l=new WindowManager.LayoutParams(-2,-2,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
        l.gravity=Gravity.LEFT|Gravity.TOP;l.x=30;l.y=240;
        TextView v=new TextView(this);v.setTextSize(18);v.setTextColor(0xffd6c6ff);v.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);
        int pad=(int)(12*getResources().getDisplayMetrics().density);v.setPadding(pad,pad,pad,pad);
        GradientDrawable bg=new GradientDrawable();bg.setColor(0xf51a1726);bg.setCornerRadius(pad*3);bg.setStroke(2,0xffb992ff);v.setBackground(bg);
        v.setOnTouchListener(new View.OnTouchListener(){
            float x,y;
            public boolean onTouch(View b,MotionEvent e){
                if(e.getAction()==MotionEvent.ACTION_DOWN){x=e.getRawX()-l.x;y=e.getRawY()-l.y;}
                if(e.getAction()==MotionEvent.ACTION_MOVE){
                    l.x=Math.max(0,(int)(e.getRawX()-x));l.y=Math.max(0,(int)(e.getRawY()-y));wm.updateViewLayout(v,l);
                }
                return true;
            }
        });
        try{wm.addView(v,l);bubble=v;render.run();}catch(RuntimeException ignored){}
    }
    @Override public int onStartCommand(Intent i,int flags,int start){
        String next=i==null?null:i.getStringExtra("key");
        if(next!=null)key=next;
        if(!running){Bell.cancel(this);running=true;new Thread(this::listen,"RestPair").start();}
        overlay();resetExpiry();
        return START_NOT_STICKY;
    }
    private void resetExpiry(){main.removeCallbacks(expire);main.postDelayed(expire,4*60*60*1000);}
    private void listen(){
        try(ServerSocket listener=new ServerSocket(39476,4,InetAddress.getByName("127.0.0.1"))){
            server=listener;
            while(running&&!listener.isClosed()){
                try(Socket socket=listener.accept()){
                    socket.setSoTimeout(1500);respond(socket);
                }catch(Exception ignored){}
            }
        }catch(IOException failure){main.post(()->{Toast.makeText(this,"Timer connection unavailable",Toast.LENGTH_LONG).show();stopSelf();});}
    }
    private void respond(Socket socket)throws Exception{
        InputStream in=new BufferedInputStream(socket.getInputStream());
        StringBuilder data=new StringBuilder();
        while(data.length()<8192){
            int c=in.read();if(c<0)return;data.append((char)c);
            if(c==10&&data.length()>=4&&data.substring(data.length()-4).equals("\r\n\r\n"))break;
        }
        if(data.length()>=8192)return;
        String[] lines=data.toString().split("\r\n");
        Map<String,String> h=new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for(int j=1;j<lines.length;j++){int p=lines[j].indexOf(':');if(p>0)h.put(lines[j].substring(0,p),lines[j].substring(p+1).trim());}
        if(!"https://sujeethy.github.io".equals(h.get("Origin"))||!"127.0.0.1:39476".equals(h.get("Host")))return;
        if(lines[0].equals("POST /rest HTTP/1.1")){
            String token=h.get("X-Iron-Key");
            if(token==null||!token.equals(key))return;
            long target=Long.parseLong(h.get("X-Iron-Due"));
            boolean muted="1".equals(h.get("X-Iron-Mute"));
            if(target < -1||target>System.currentTimeMillis()+86400000)return;
            FutureTask<Boolean> apply=new FutureTask<>(()->{
                if(!token.equals(key)||!running)return false;
                if(target==-1){expire.run();return true;}
                if(!Bell.enabled(this)||
                    (Build.VERSION.SDK_INT>=31&&!getSystemService(AlarmManager.class).canScheduleExactAlarms()))return false;
                resetExpiry();
                if(target!=due||muted!=silent){
                    Bell.schedule(this,target,muted);due=target;silent=muted;render.run();
                    getSystemService(NotificationManager.class).notify(1,status());
                }
                return true;
            });
            main.post(apply);if(!apply.get(3,TimeUnit.SECONDS))return;
        }else if(!lines[0].equals("OPTIONS /rest HTTP/1.1"))return;
        socket.getOutputStream().write(("HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: https://sujeethy.github.io\r\nAccess-Control-Allow-Methods: POST\r\nAccess-Control-Allow-Headers: X-Iron-Key, X-Iron-Due, X-Iron-Mute\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
    }
    @Override public void onDestroy(){
        running=false;key=null;main.removeCallbacksAndMessages(null);unregisterReceiver(screen);
        try{if(server!=null)server.close();}catch(IOException ignored){}
        if(bubble!=null)wm.removeView(bubble);
        super.onDestroy();
    }
}
