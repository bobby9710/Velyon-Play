package com.velyon.play;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.app.UiModeManager;
import android.graphics.drawable.GradientDrawable;
import java.util.ArrayList;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Color;
import android.view.*;
import android.widget.*;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.AspectRatioFrameLayout;
public class VelyonPlayerActivity extends Activity {
 private ExoPlayer player;private PlayerView view;private long position;private boolean failed=false;private boolean resume=true;private boolean completed=false;private boolean live=false;private int channelDelta=0; private int episodeDelta=0; private boolean canPrevious=false; private boolean canNext=false; private ArrayList<String> sources;
 private int sourceIndex; private float swipeStartX,swipeStartY; private long swipeStartAt; private boolean swipeStartOnControls;
 private String workedUrl;
 private boolean episodeMode=false,autoAdvance=false,promptCancelled=false,physicalEnd=false;
 private long introStart=-1,introEnd=-1,creditsStart=-1,countdownLeft=5000,lastCueTick=0;
 private Button skipIntro; private LinearLayout episodePrompt; private TextView countdown;
 private String nextTitle;
 private void advanceEpisode(){if(isFinishing())return;completed=true;episodeDelta=1;finish();}
 private void updateEpisodeActions(long p,long d){
  if(!episodeMode||live||skipIntro==null||episodePrompt==null)return;
  boolean intro=d>0&&introStart>=0&&introEnd>introStart&&introEnd<d&&p>=introStart&&p<introEnd&&!physicalEnd;
  boolean introWasVisible=skipIntro.getVisibility()==View.VISIBLE;
  skipIntro.setVisibility(intro?View.VISIBLE:View.GONE);
  if(intro&&!introWasVisible&&tv())skipIntro.requestFocus();
  boolean credits=d>0&&creditsStart>0&&creditsStart<d&&p>=creditsStart&&(introEnd<0||creditsStart>=introEnd);
  boolean show=canNext&&!promptCancelled&&(physicalEnd||credits);
  long now=android.os.SystemClock.elapsedRealtime();
  if(!show){episodePrompt.setVisibility(View.GONE);countdownLeft=5000;lastCueTick=0;return;}
  if(episodePrompt.getVisibility()!=View.VISIBLE){episodePrompt.setVisibility(View.VISIBLE);lastCueTick=now;if(tv())episodePrompt.getChildAt(2).requestFocus();}
  boolean counting=physicalEnd||player!=null&&player.isPlaying();
  if(autoAdvance&&counting&&lastCueTick>0)countdownLeft=Math.max(0,countdownLeft-Math.min(1000,now-lastCueTick));
  lastCueTick=now;
  countdown.setText(autoAdvance?"Próximo episódio em "+((countdownLeft+999)/1000)+" s":"Próximo episódio");
  if(autoAdvance&&countdownLeft==0)advanceEpisode();
 }
 private void buildEpisodeActions(FrameLayout root){
  if(!episodeMode||live)return;
  skipIntro=action("Pular abertura");skipIntro.setBackgroundColor(0xdd35255f);
  FrameLayout.LayoutParams skip=new FrameLayout.LayoutParams(-2,dp(44),Gravity.RIGHT|Gravity.CENTER_VERTICAL);skip.rightMargin=dp(24);root.addView(skipIntro,skip);skipIntro.setVisibility(View.GONE);
  skipIntro.setOnClickListener(v->{if(player!=null&&introEnd>0)player.seekTo(introEnd);skipIntro.setVisibility(View.GONE);});
  episodePrompt=new LinearLayout(this);episodePrompt.setOrientation(LinearLayout.VERTICAL);episodePrompt.setPadding(dp(12),dp(10),dp(12),dp(10));episodePrompt.setBackgroundColor(0xee211a32);
  TextView title=new TextView(this);title.setText(nextTitle);title.setTextColor(Color.WHITE);title.setTextSize(16);episodePrompt.addView(title);
  countdown=new TextView(this);countdown.setTextColor(Color.WHITE);episodePrompt.addView(countdown);
  Button now=action("Assistir agora");now.setOnClickListener(v->advanceEpisode());episodePrompt.addView(now,new LinearLayout.LayoutParams(-1,dp(40)));
  Button cancel=action("Cancelar");cancel.setOnClickListener(v->{promptCancelled=true;episodePrompt.setVisibility(View.GONE);});episodePrompt.addView(cancel,new LinearLayout.LayoutParams(-1,dp(40)));
  FrameLayout.LayoutParams prompt=new FrameLayout.LayoutParams(dp(238),-2,Gravity.RIGHT|Gravity.BOTTOM);prompt.rightMargin=dp(24);prompt.bottomMargin=dp(90);root.addView(episodePrompt,prompt);episodePrompt.setVisibility(View.GONE);
 }
 private final Runnable sourceTimeout=this::nextSource;
 private FrameLayout videoRoot,overlay; private LinearLayout top,bottom,center; private TextView time; private Button quality; private Button toggle; private SeekBar progress; private boolean dragging=false;
 private final android.os.Handler handler=new android.os.Handler(android.os.Looper.getMainLooper());
 private final Runnable hide=()->{if(player!=null&&(live||player.isPlaying()))overlay.setVisibility(View.GONE);};
 private final Runnable tick=new Runnable(){public void run(){if(player!=null){long d=player.getDuration(),p=player.getCurrentPosition();if(!dragging){progress.setProgress(d>0?(int)Math.min(1000,p*1000/d):0);}progress.setEnabled(d>0);time.setText(live?"● AO VIVO":fmt(p)+" / "+(d>0?fmt(d):"AO VIVO"));toggle.setText(player.isPlaying()?"Ⅱ":"▶");if(quality!=null){Format format=player.getVideoFormat();quality.setText(format!=null&&format.height>0?format.height+"p":"Auto");}updateEpisodeActions(p,d);}handler.postDelayed(this,500);}};
 private String fmt(long ms){long sec=Math.max(0,ms/1000);return String.format(java.util.Locale.ROOT,"%02d:%02d",sec/60,sec%60);}
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private Button action(String label){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextColor(Color.WHITE);b.setTextSize(live&&!tv()?12:13);b.setMinWidth(0);b.setMinimumWidth(0);b.setMinHeight(0);b.setMinimumHeight(0);b.setPadding(dp(live&&!tv()?12:8),0,dp(live&&!tv()?12:8),0);GradientDrawable bg=new GradientDrawable();bg.setColor(0x55302A40);bg.setCornerRadius(dp(24));b.setBackground(bg);return b;}
 private void showControls(){overlay.setVisibility(View.VISIBLE);handler.removeCallbacks(hide);handler.postDelayed(hide,3000);}
 private void seek(long delta){if(player!=null){long d=player.getDuration();if(d>0)player.seekTo(Math.max(0,Math.min(d,player.getCurrentPosition()+delta)));}showControls();}
 private void addAction(LinearLayout row,String label,Runnable run){Button b=action(label);LinearLayout.LayoutParams lp=live&&!tv()?new LinearLayout.LayoutParams(-2,dp(38)):new LinearLayout.LayoutParams(0,dp(44),1);lp.setMargins(dp(3),0,dp(3),0);row.addView(b,lp);b.setOnClickListener(v->{showControls();run.run();});}
 private boolean tv(){return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK)==Configuration.UI_MODE_TYPE_TELEVISION;}
 private int fitMode=0; // 0 = adaptive, 1 = original, 2 = fill
 private void cycleFit(){fitMode=(fitMode+1)%3;updateVideoFit();Toast.makeText(this,new String[]{"Ajuste automático","Original","Preencher"}[fitMode],Toast.LENGTH_SHORT).show();}
 private void tracks(int type){if(player==null)return;ArrayList<String> labels=new ArrayList<>();ArrayList<TrackSelectionOverride> overrides=new ArrayList<>();labels.add(type==C.TRACK_TYPE_TEXT?"Desativar legendas":"Automático");overrides.add(null);for(Tracks.Group g:player.getCurrentTracks().getGroups()){if(g.getType()!=type)continue;for(int i=0;i<g.length;i++){if(!g.isTrackSupported(i))continue;Format f=g.getTrackFormat(i);String lang=f.language==null?"Idioma não informado":new java.util.Locale(f.language).getDisplayLanguage(new java.util.Locale("pt","BR"));labels.add((g.isTrackSelected(i)?"✓ ":"")+(type==C.TRACK_TYPE_VIDEO?(f.height>0?f.height+"p":"Qualidade "+(i+1)):(f.label==null?lang:f.label)));overrides.add(new TrackSelectionOverride(g.getMediaTrackGroup(),i));}}if(labels.size()==1){Toast.makeText(this,"Nenhuma faixa alternativa disponível",Toast.LENGTH_SHORT).show();return;}new AlertDialog.Builder(this).setTitle(type==C.TRACK_TYPE_VIDEO?"Qualidade do vídeo":type==C.TRACK_TYPE_TEXT?"Legendas":"Áudio").setItems(labels.toArray(new String[0]),(d,i)->{if(player==null)return;TrackSelectionParameters.Builder b=player.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type).setTrackTypeDisabled(type,i==0&&type==C.TRACK_TYPE_TEXT);if(i>0)b.addOverride(overrides.get(i));player.setTrackSelectionParameters(b.build());}).setNegativeButton("Cancelar",null).show();}
 @Override public void onCreate(Bundle state){super.onCreate(state);live=getIntent().getBooleanExtra("live",false);canPrevious=getIntent().getBooleanExtra("canPrevious",false);canNext=getIntent().getBooleanExtra("canNext",false);episodeMode=getIntent().getBooleanExtra("episodeMode",false);autoAdvance=getIntent().getBooleanExtra("autoAdvance",false);introStart=getIntent().getLongExtra("introStart",-1);introEnd=getIntent().getLongExtra("introEnd",-1);creditsStart=getIntent().getLongExtra("creditsStart",-1);nextTitle=getIntent().getStringExtra("nextTitle");if(nextTitle==null)nextTitle="Próximo episódio";sources=getIntent().getStringArrayListExtra("urls");sourceIndex=state==null?0:state.getInt("sourceIndex");getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);setRequestedOrientation(!tv()?ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR:ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);applyImmersiveMode();position=state==null?getIntent().getLongExtra("position",0):state.getLong("position");FrameLayout root=new FrameLayout(this);videoRoot=root;root.setBackgroundColor(Color.BLACK);if(live)root.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0xff08090d,0xff242535,0xff08090d}));root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->updateVideoFit());view=new PlayerView(this);view.setUseController(false);view.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);root.addView(view,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));overlay=new FrameLayout(this);root.addView(overlay,new FrameLayout.LayoutParams(-1,-1));overlay.setOnClickListener(v->{overlay.setVisibility(View.GONE);handler.removeCallbacks(hide);});view.setOnClickListener(v->showControls());
 top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);top.setPadding(dp(12),dp(live&&!tv()?4:12),dp(12),dp(live&&!tv()?4:12));top.setBackgroundColor(live?0x55000000:0x99000000);Button back=action("←");back.setTextSize(live&&!tv()?20:26);back.setContentDescription("Voltar");top.addView(back,new LinearLayout.LayoutParams(dp(live&&!tv()?40:48),dp(live&&!tv()?40:48)));back.setOnClickListener(v->finish());TextView title=new TextView(this);title.setText(getIntent().getStringExtra("title"));title.setTextColor(Color.WHITE);title.setTextSize(live&&!tv()?14:18);title.setMaxLines(2);title.setPadding(dp(10),0,dp(10),0);top.addView(title,new LinearLayout.LayoutParams(0,-2,1));if(!live&&canPrevious){Button prev=action("← Episódio");prev.setContentDescription("Episódio anterior");top.addView(prev,new LinearLayout.LayoutParams(dp(96),dp(48)));prev.setOnClickListener(v->{episodeDelta=-1;finish();});}if(!live&&canNext){Button next=action("Próximo →");next.setContentDescription("Próximo episódio");top.addView(next,new LinearLayout.LayoutParams(dp(96),dp(48)));next.setOnClickListener(v->{episodeDelta=1;finish();});}overlay.addView(top,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
 center=new LinearLayout(this);center.setGravity(Gravity.CENTER);Button rewind=action("↶ 10s");center.addView(rewind,new LinearLayout.LayoutParams(dp(64),dp(56)));rewind.setOnClickListener(v->seek(-10000));toggle=action("▶");toggle.setTextSize(28);GradientDrawable purple=new GradientDrawable();purple.setColor(0xff7545ff);purple.setCornerRadius(dp(40));toggle.setBackground(purple);LinearLayout.LayoutParams middle=new LinearLayout.LayoutParams(dp(72),dp(72));middle.setMargins(dp(20),0,dp(20),0);center.addView(toggle,middle);toggle.setOnClickListener(v->{if(player!=null){if(player.isPlaying())player.pause();else player.play();}showControls();});Button forward=action("10s ↷");center.addView(forward,new LinearLayout.LayoutParams(dp(64),dp(56)));forward.setOnClickListener(v->seek(10000));overlay.addView(center,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));if(live)center.setVisibility(View.GONE);
 bottom=new LinearLayout(this);bottom.setOrientation(LinearLayout.VERTICAL);bottom.setPadding(dp(12),dp(live&&!tv()?3:8),dp(12),dp(live&&!tv()?6:16));bottom.setBackgroundColor(live?0x55000000:0xAA000000);progress=new SeekBar(this);progress.setMax(1000);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xffa329ff));progress.setThumbTintList(android.content.res.ColorStateList.valueOf(0xffc38aff));bottom.addView(progress,new LinearLayout.LayoutParams(-1,dp(40)));if(live)progress.setVisibility(View.GONE);progress.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){public void onStartTrackingTouch(SeekBar b){dragging=true;handler.removeCallbacks(hide);}public void onProgressChanged(SeekBar b,int n,boolean user){}public void onStopTrackingTouch(SeekBar b){if(player!=null&&player.getDuration()>0)player.seekTo(player.getDuration()*b.getProgress()/1000);dragging=false;showControls();}});time=new TextView(this);time.setTextColor(Color.WHITE);if(live&&!tv())time.setTextSize(11);bottom.addView(time);LinearLayout tools=new LinearLayout(this);tools.setGravity(Gravity.CENTER);addAction(tools,"Áudio",()->tracks(C.TRACK_TYPE_AUDIO));addAction(tools,"Legendas",()->tracks(C.TRACK_TYPE_TEXT));if(!live)addAction(tools,"1×",()->{if(player!=null)new AlertDialog.Builder(this).setTitle("Velocidade").setItems(new String[]{"0,75×","1×","1,25×","1,5×","2×"},(d,i)->{if(player!=null)player.setPlaybackSpeed(new float[]{.75f,1f,1.25f,1.5f,2f}[i]);}).show();});addAction(tools,"Auto",()->tracks(C.TRACK_TYPE_VIDEO));quality=(Button)tools.getChildAt(tools.getChildCount()-1);quality.setContentDescription("Qualidade do vídeo");if(!live){addAction(tools,"Ajuste",()->cycleFit());((Button)tools.getChildAt(tools.getChildCount()-1)).setContentDescription("Proporção da imagem");}bottom.addView(tools,new LinearLayout.LayoutParams(-1,-2));overlay.addView(bottom,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));buildEpisodeActions(root);setContentView(root);if(android.os.Build.VERSION.SDK_INT>=28){root.setOnApplyWindowInsetsListener((v,insets)->{DisplayCutout cutout=insets.getDisplayCutout();overlay.setPadding(cutout==null?0:cutout.getSafeInsetLeft(),cutout==null?0:cutout.getSafeInsetTop(),cutout==null?0:cutout.getSafeInsetRight(),cutout==null?0:cutout.getSafeInsetBottom());return insets;});root.requestApplyInsets();}showControls();view.requestFocus();}
 private void applyImmersiveMode(){if(android.os.Build.VERSION.SDK_INT>=28){WindowManager.LayoutParams attrs=getWindow().getAttributes();attrs.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;getWindow().setAttributes(attrs);}getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);}
 @Override public void onConfigurationChanged(Configuration configuration){super.onConfigurationChanged(configuration);applyImmersiveMode();}
 @Override public void onWindowFocusChanged(boolean hasFocus){super.onWindowFocusChanged(hasFocus);if(hasFocus)applyImmersiveMode();}
 @Override protected void onStart() {
  super.onStart();
  handler.removeCallbacks(tick);
  handler.post(tick);
  if (sources == null || sourceIndex >= sources.size()) {
   failed = true;
   finish();
   return;
  }
  player = new ExoPlayer.Builder(this).build();
  view.setPlayer(player);
  player.addListener(new Player.Listener() {
   @Override public void onVideoSizeChanged(VideoSize size) {
    videoSize=size;
    updateVideoFit();
   }
   @Override public void onPlaybackStateChanged(int state) {
    if (state == Player.STATE_BUFFERING && player != null && player.getPlayWhenReady()) {
     armSourceTimeout();
    } else if (state == Player.STATE_READY && player != null) {
     handler.removeCallbacks(sourceTimeout);
     workedUrl = sources.get(sourceIndex);
     videoSize=player.getVideoSize();
     updateVideoFit();
    } else if (state == Player.STATE_ENDED) {
     if(episodeMode&&canNext){
      physicalEnd=true;
      if(!promptCancelled)updateEpisodeActions(player.getCurrentPosition(),player.getDuration());
      else showControls();
     }else{completed=true;finish();}
    }
   }
   @Override public void onPlayWhenReadyChanged(boolean ready, int reason) {
    if (ready && player != null && player.getPlaybackState() == Player.STATE_BUFFERING) armSourceTimeout();
    if (!ready) handler.removeCallbacks(sourceTimeout);
   }
   @Override public void onPlayerError(PlaybackException error) {
    nextSource();
   }
  });
  openSource();
 }

 // Match Smart Fit: proportional zoom capped at 8% total crop. Keep
 // PlayerView in FIT and enlarge its centered layout, not its aspect ratio.
 private VideoSize videoSize;
 private void updateVideoFit() {
  if (view == null || videoRoot == null) return;
  int w=videoRoot.getWidth(),h=videoRoot.getHeight();
  if(w<=0||h<=0)return;
  double zoom=1.0;
  VideoSize size=videoSize;
  if(size!=null&&size.width>0&&size.height>0&&size.pixelWidthHeightRatio>0) {
   double videoRatio=(double)size.width*size.pixelWidthHeightRatio/size.height;
   double screenRatio=(double)w/h;
   double cover=Math.max(videoRatio/screenRatio,screenRatio/videoRatio);
   if(!live&&fitMode==2)zoom=cover;
   else if((live||fitMode==0)&&!(screenRatio<0.8&&videoRatio>1.2))zoom=Math.min(cover,1.0/0.92);
  }
  int targetW=(int)Math.round(w*zoom),targetH=(int)Math.round(h*zoom);
  FrameLayout.LayoutParams params=(FrameLayout.LayoutParams)view.getLayoutParams();
  if(params.width!=targetW||params.height!=targetH) {
   params.width=targetW;params.height=targetH;params.gravity=Gravity.CENTER;
   view.setLayoutParams(params);
  }
 }
 private void armSourceTimeout() {
  handler.removeCallbacks(sourceTimeout);
  handler.postDelayed(sourceTimeout, 9000);
 }

 private void openSource() {
  videoSize=null;
  updateVideoFit();
  Uri uri = Uri.parse(sources.get(sourceIndex));
  MediaItem.Builder item = new MediaItem.Builder().setUri(uri);
  String path = uri.getPath();
  if (path != null && path.endsWith(".m3u8")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
  else if (path != null && path.endsWith(".mpd")) item.setMimeType(MimeTypes.APPLICATION_MPD);
  player.setMediaItem(item.build());
  if (!live && position > 0) player.seekTo(position);
  player.setPlayWhenReady(resume);
  player.prepare();
  if (resume) armSourceTimeout();
 }

 private void nextSource() {
  handler.removeCallbacks(sourceTimeout);
  if (player == null || isFinishing()) return;
  if (!live && player.getCurrentPosition() > 0) position = player.getCurrentPosition();
  resume = player.getPlayWhenReady();
  if (sourceIndex + 1 < sources.size()) {
   sourceIndex++;
   // The view and current position stay in place during source recovery.
   openSource();
  } else {
   failed = true;
   finish();
  }
 }
 @Override public boolean dispatchTouchEvent(MotionEvent event){
  if(event.getPointerCount()==1){
   if(event.getActionMasked()==MotionEvent.ACTION_DOWN){
    swipeStartX=event.getX();swipeStartY=event.getY();swipeStartAt=System.currentTimeMillis();
    swipeStartOnControls=contains(episodePrompt,event)||contains(skipIntro,event)||overlay.getVisibility()==View.VISIBLE&&(contains(top,event)||contains(bottom,event)||contains(center,event));
   }else if(event.getActionMasked()==MotionEvent.ACTION_UP){
    float dx=event.getX()-swipeStartX,dy=event.getY()-swipeStartY;
    boolean swipe=LiveSwipe.direction(dx,dy,dp(68),System.currentTimeMillis()-swipeStartAt)!=0&&!swipeStartOnControls;
    if(swipe){
     if(live){channelDelta=dx<0?1:-1;finish();return true;}
     if(dx<0&&canNext){episodeDelta=1;finish();return true;}
     if(dx>0&&canPrevious){episodeDelta=-1;finish();return true;}
    }
   }
  }
  return super.dispatchTouchEvent(event);
 }
 private boolean contains(View view,MotionEvent event){
  if(view==null||view.getVisibility()!=View.VISIBLE)return false;
  int[] location=new int[2];view.getLocationOnScreen(location);
  float x=event.getRawX(),y=event.getRawY();
  return x>=location[0]&&x<=location[0]+view.getWidth()&&y>=location[1]&&y<=location[1]+view.getHeight();
 }
 private boolean containsFocus(View v){return v!=null&&v.getVisibility()==View.VISIBLE&&v.hasFocus();}
 @Override public boolean dispatchKeyEvent(KeyEvent event){int key=event.getKeyCode();if(episodeMode&&event.getAction()==KeyEvent.ACTION_DOWN&&(containsFocus(episodePrompt)||containsFocus(skipIntro))&&(key==KeyEvent.KEYCODE_DPAD_LEFT||key==KeyEvent.KEYCODE_DPAD_RIGHT||key==KeyEvent.KEYCODE_DPAD_UP||key==KeyEvent.KEYCODE_DPAD_DOWN))return super.dispatchKeyEvent(event);if(!live&&event.getAction()==KeyEvent.ACTION_DOWN&&((key==KeyEvent.KEYCODE_MEDIA_PREVIOUS&&canPrevious)||(key==KeyEvent.KEYCODE_MEDIA_NEXT&&canNext)||(key==KeyEvent.KEYCODE_DPAD_LEFT&&canPrevious)||(key==KeyEvent.KEYCODE_DPAD_RIGHT&&canNext))){episodeDelta=(key==KeyEvent.KEYCODE_MEDIA_NEXT||key==KeyEvent.KEYCODE_DPAD_RIGHT)?1:-1;finish();return true;}if(live&&event.getAction()==KeyEvent.ACTION_DOWN&&(key==KeyEvent.KEYCODE_CHANNEL_UP||key==KeyEvent.KEYCODE_DPAD_RIGHT||key==KeyEvent.KEYCODE_DPAD_DOWN||key==KeyEvent.KEYCODE_CHANNEL_DOWN||key==KeyEvent.KEYCODE_DPAD_LEFT||key==KeyEvent.KEYCODE_DPAD_UP)){channelDelta=key==KeyEvent.KEYCODE_CHANNEL_UP||key==KeyEvent.KEYCODE_DPAD_RIGHT||key==KeyEvent.KEYCODE_DPAD_DOWN?1:-1;finish();return true;}if(event.getAction()==KeyEvent.ACTION_DOWN&&overlay!=null&&overlay.getVisibility()!=View.VISIBLE&&key!=KeyEvent.KEYCODE_BACK&&!containsFocus(episodePrompt)&&!containsFocus(skipIntro)){showControls();if(!live)toggle.requestFocus();return true;}return super.dispatchKeyEvent(event);}
 @Override protected void onStop(){handler.removeCallbacks(tick);handler.removeCallbacks(hide);release();super.onStop();}
 private void release() {
  handler.removeCallbacks(sourceTimeout);
  if (player == null) return;
  long current = player.getCurrentPosition();
  if (live || completed || physicalEnd || !failed && player.getDuration() > 0 && player.getDuration() - current < 5000) {
   position = 0;
  } else if (current > 0 || !failed) {
   position = current;
  }
  resume = player.getPlayWhenReady();
  view.setPlayer(null);
  player.release();
  player = null;
 }
 @Override public void finish(){release();Intent result=new Intent();result.putExtra("position",position);result.putExtra("failed",failed);result.putExtra("completed",completed);result.putExtra("channelDelta",channelDelta);result.putExtra("episodeDelta",episodeDelta);result.putExtra("workedUrl",workedUrl);setResult(RESULT_OK,result);super.finish();}
 @Override protected void onSaveInstanceState(Bundle out){out.putLong("position",player==null?position:player.getCurrentPosition());out.putInt("sourceIndex",sourceIndex);super.onSaveInstanceState(out);}
}
