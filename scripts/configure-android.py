from pathlib import Path
import xml.etree.ElementTree as ET
import shutil
import json
import re
p=Path("android/app/src/main/AndroidManifest.xml")
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
a=lambda k:"{"+ns+"}"+k
tree=ET.parse(p)
root=tree.getroot()
for name in ["android.software.leanback","android.hardware.touchscreen"]:
    if not any(x.get(a("name"))==name for x in root.findall("uses-feature")):
        ET.SubElement(root,"uses-feature",{a("name"):name,a("required"):"false"})
app=root.find("application")
app.set(a("banner"),"@drawable/tv_banner")
activity=next(x for x in app.findall("activity") if x.get(a("name"),"").endswith("MainActivity"))
activity.set(a("screenOrientation"),"unspecified")
# Keep the Capacitor WebView alive (including playback and session state) on rotation.
rotation_changes={"orientation","screenSize","screenLayout","smallestScreenSize","keyboard","keyboardHidden"}
activity.set(a("configChanges"),"|".join(sorted(set(activity.get(a("configChanges"),"").split("|")) - {""} | rotation_changes)))
if not any(x.get(a("name"))=="android.intent.category.LEANBACK_LAUNCHER" for x in activity.findall("intent-filter/category")):
    intent=ET.SubElement(activity,"intent-filter")
    ET.SubElement(intent,"action",{a("name"):"android.intent.action.MAIN"})
    ET.SubElement(intent,"category",{a("name"):"android.intent.category.LEANBACK_LAUNCHER"})
tree.write(p,encoding="utf-8",xml_declaration=True)
dest=Path("android/app/src/main/res/drawable")
dest.mkdir(parents=True,exist_ok=True)
shutil.copy("assets/android/tv_banner.xml",dest/"tv_banner.xml")

# Replace launcher icons in all density folders, including adaptive icons.
res=Path("android/app/src/main/res")
icon='''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108"><path android:fillColor="#101020" android:pathData="M0,0H108V108H0Z"/><path android:strokeColor="#00CAFF" android:strokeWidth="8" android:strokeLineJoin="round" android:fillColor="#00000000" android:pathData="M34,28L34,80L79,54Z"/><path android:fillColor="#A329FF" android:pathData="M42,35L42,73L76,54Z"/><path android:fillColor="#FFFFFF" android:pathData="M49,45L49,63L65,54Z"/></vector>'''
(dest/"velyon_launcher.xml").write_text(icon,encoding="utf-8")
app.set(a("icon"),"@drawable/velyon_launcher")
app.set(a("roundIcon"),"@drawable/velyon_launcher")
tree.write(p,encoding="utf-8",xml_declaration=True)
# Replace Capacitor's splash drawables with a centered branded vector.
splash='''<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@android:color/black"/><item android:width="108dp" android:height="108dp" android:gravity="center" android:drawable="@drawable/velyon_launcher"/></layer-list>'''
for folder in res.glob("drawable*"):
    for old in folder.glob("splash.*"):
        old.unlink()
(dest/"splash.xml").write_text(splash,encoding="utf-8")

# Native Media3 player and Capacitor bridge.
java=Path("android/app/src/main/java/com/velyon/play")
java.mkdir(parents=True,exist_ok=True)
for name in ["VelyonPlayerActivity.java","VelyonPlayerPlugin.java","VelyonUpdatesPlugin.java","VelyonApiPlugin.java","ShortsSwipe.java"]:
    shutil.copy(Path("assets/android")/name,java/name)
(java/"MainActivity.java").write_text("""package com.velyon.play;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.media.AudioManager;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.content.pm.PackageManager;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.ServerPath;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.WindowInsets;
import android.view.DisplayCutout;
import android.view.WindowInsetsController;
import android.webkit.WebView;
import java.io.File;
public class MainActivity extends BridgeActivity {
 private boolean liveRemoteMode = false;
 private boolean liveGestureTracking = false, liveGestureCaptured = false;
 private float liveStartX, liveStartY;
 private long liveStartAt;
 private boolean videoDisplayMode = false;
 private String experienceMode = "none";
 private int experienceOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
 private boolean experienceBarsHidden = false;
 private int experiencePreviousFlags;
 private boolean experienceEdgeToEdge = false;
 private int experiencePreviousCutoutMode;
 private final View.OnLayoutChangeListener experienceInsetsListener = (v,l,t,r,b,ol,ot,or,ob) -> updateExperienceCutoutInsets();

 private boolean shortsFullscreen = false, shortsRegionEnabled = false;
 private boolean shortsKidsEdgeToEdge = false;
 private int shortsPreviousCutoutMode, shortsPreviousUiFlags;
 private final View.OnLayoutChangeListener kidsInsetsListener = (v,l,t,r,b,ol,ot,or,ob) -> updateKidsCutoutInsets();
 private float shortsLeft, shortsTop, shortsRight, shortsBottom;
 private float shortsStartX, shortsStartY;
 private boolean shortsTracking = false, shortsCaptured = false;
 private boolean shortsVolumeSync = false, shortsVolumeForeground = false;
 private int previousVolumeStream, lastShortsVolume = -1;
 private final Handler shortsVolumeHandler = new Handler(Looper.getMainLooper());
 private final Runnable updateShortsVolume = new Runnable() {
  @Override public void run() {
   if (!shortsVolumeSync || !shortsVolumeForeground) return;
   AudioManager audio = (AudioManager) getSystemService(AUDIO_SERVICE);
   if (audio != null) {
    int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
    if (max > 0) {
     int percent = Math.max(0, Math.min(100, Math.round(100f * audio.getStreamVolume(AudioManager.STREAM_MUSIC) / max)));
     if (lastShortsVolume >= 0 && lastShortsVolume != percent) shortsEvent("velyon-shorts-volume", percent);
     lastShortsVolume = percent;
    }
   }
   shortsVolumeHandler.postDelayed(this, 250);
  }
 };
 public void setShortsVolumeSync(boolean enabled) {
  if (shortsVolumeSync == enabled) return;
  shortsVolumeSync = enabled;
  shortsVolumeHandler.removeCallbacks(updateShortsVolume);
  lastShortsVolume = -1;
  if (enabled) {
   previousVolumeStream = getVolumeControlStream();
   setVolumeControlStream(AudioManager.STREAM_MUSIC);
   if (shortsVolumeForeground) updateShortsVolume.run();
  } else setVolumeControlStream(previousVolumeStream);
 }
 @Override public void onResume() {
  super.onResume();
  shortsVolumeForeground = true;
  shortsVolumeHandler.removeCallbacks(updateShortsVolume);
  if (shortsVolumeSync) updateShortsVolume.run();
 }
 @Override public void onPause() {
  shortsVolumeForeground = false;
  shortsVolumeHandler.removeCallbacks(updateShortsVolume);
  super.onPause();
 }
 @Override public void onDestroy() {
  setKidsShortsEdgeToEdge(false);
  setExperienceEdgeToEdge(false);
  setShortsVolumeSync(false);
  shortsVolumeHandler.removeCallbacks(updateShortsVolume);
  super.onDestroy();
 }
 public void setShortsGestureRegion(boolean enabled, float left, float top, float right, float bottom) {
  shortsRegionEnabled = enabled && left < right && top < bottom;
  shortsLeft = Math.max(0, left); shortsTop = Math.max(0, top);
  shortsRight = Math.min(1, right); shortsBottom = Math.min(1, bottom);
 }
 // Draw into space reserved for hidden system bars, but keep actual camera
 // cutout insets available to the web layout. Never change other screens.
 private void updateKidsCutoutInsets() {
  if (!shortsKidsEdgeToEdge || getBridge() == null || getBridge().getWebView() == null) return;
  WebView web = getBridge().getWebView();
  View decor = getWindow().getDecorView();
  int top=0, right=0, bottom=0, left=0;
  if (Build.VERSION.SDK_INT >= 28) {
   WindowInsets insets = decor.getRootWindowInsets();
   DisplayCutout cutout = insets != null ? insets.getDisplayCutout() : null;
   if (cutout != null) {
    int[] windowLocation = new int[2], webLocation = new int[2];
    decor.getLocationOnScreen(windowLocation); web.getLocationOnScreen(webLocation);
    int x = webLocation[0]-windowLocation[0], y = webLocation[1]-windowLocation[1];
    float density = getResources().getDisplayMetrics().density;
    top = (int) Math.ceil(Math.max(0, cutout.getSafeInsetTop()-y)/density);
    left = (int) Math.ceil(Math.max(0, cutout.getSafeInsetLeft()-x)/density);
    right = (int) Math.ceil(Math.max(0, cutout.getSafeInsetRight()-(decor.getWidth()-x-web.getWidth()))/density);
    bottom = (int) Math.ceil(Math.max(0, cutout.getSafeInsetBottom()-(decor.getHeight()-y-web.getHeight()))/density);
   }
  }
  web.evaluateJavascript("(()=>{const s=document.documentElement.style;s.setProperty('--velyon-kids-cutout-top','"+top+"px');s.setProperty('--velyon-kids-cutout-right','"+right+"px');s.setProperty('--velyon-kids-cutout-bottom','"+bottom+"px');s.setProperty('--velyon-kids-cutout-left','"+left+"px')})()",null);
 }
 private void setKidsShortsEdgeToEdge(boolean enabled) {
  if (shortsKidsEdgeToEdge == enabled) return;
  shortsKidsEdgeToEdge = enabled;
  View decor = getWindow().getDecorView();
  if (enabled) {
   shortsPreviousUiFlags = decor.getSystemUiVisibility();
   if (Build.VERSION.SDK_INT >= 28) {
    WindowManager.LayoutParams attrs = getWindow().getAttributes();
    shortsPreviousCutoutMode = attrs.layoutInDisplayCutoutMode;
    attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    getWindow().setAttributes(attrs);
   }
   // Target SDK 35 already uses edge-to-edge on Android 15 and newer.
   // Prior Android versions require explicitly opting in for fullscreen.
   if (Build.VERSION.SDK_INT >= 30 && Build.VERSION.SDK_INT < 35) getWindow().setDecorFitsSystemWindows(false);
   if (getBridge() != null && getBridge().getWebView() != null) {
    WebView web = getBridge().getWebView();
    web.addOnLayoutChangeListener(kidsInsetsListener);
    web.post(this::updateKidsCutoutInsets);
   }
  } else {
   if (Build.VERSION.SDK_INT >= 28) {
    WindowManager.LayoutParams attrs = getWindow().getAttributes();
    attrs.layoutInDisplayCutoutMode = shortsPreviousCutoutMode;
    getWindow().setAttributes(attrs);
   }
   if (Build.VERSION.SDK_INT >= 30 && Build.VERSION.SDK_INT < 35) getWindow().setDecorFitsSystemWindows(true);
   decor.setSystemUiVisibility(shortsPreviousUiFlags);
   if (getBridge() != null && getBridge().getWebView() != null) {
    WebView web = getBridge().getWebView();
    web.removeOnLayoutChangeListener(kidsInsetsListener);
    web.evaluateJavascript("(()=>{const s=document.documentElement.style;for(const k of ['top','right','bottom','left'])s.removeProperty('--velyon-kids-cutout-'+k)})()",null);
   }
  }
  decor.requestApplyInsets();
 }
 public void setShortsFullscreen(boolean enabled) { setShortsFullscreen(enabled, false); }
 public void setShortsFullscreen(boolean enabled, boolean kidsEdgeToEdge) {
  shortsFullscreen = enabled;
  setKidsShortsEdgeToEdge(enabled && kidsEdgeToEdge && !videoDisplayMode);
  if (videoDisplayMode) return;
  View decor = getWindow().getDecorView();
  if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
   WindowInsetsController controller = getWindow().getInsetsController();
   if (enabled) {
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    controller.hide(WindowInsets.Type.systemBars());
   } else {
    controller.show(WindowInsets.Type.systemBars());
    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   }
   return;
  }
  if (enabled) {
   getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  } else {
   decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
   getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }
 }
 private void shortsEvent(String name, int step) {
  if (getBridge() == null || getBridge().getWebView() == null) return;
  getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new CustomEvent('" + name + "',{detail:" + step + "}))", null);
 }
 @Override public boolean dispatchTouchEvent(MotionEvent event) {
  int action = event.getActionMasked();
  if (liveRemoteMode && getBridge() != null && getBridge().getWebView() != null) {
   WebView web = getBridge().getWebView();
   if (action == MotionEvent.ACTION_DOWN) {
    int[] location = new int[2]; web.getLocationOnScreen(location);
    float y = (event.getRawY() - location[1]) / Math.max(1, web.getHeight());
    liveGestureTracking = y >= 0.22f && y <= 0.75f;
    liveGestureCaptured = false;
    liveStartX = event.getRawX(); liveStartY = event.getRawY(); liveStartAt = event.getEventTime();
   }
   if (event.getPointerCount() > 1 || action == MotionEvent.ACTION_CANCEL) {
    liveGestureTracking = false;
    if (liveGestureCaptured) { if(action == MotionEvent.ACTION_CANCEL) liveGestureCaptured=false; return true; }
   }
   if (liveGestureTracking && (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_UP)) {
    float dx = event.getRawX()-liveStartX, dy = event.getRawY()-liveStartY;
    float density = getResources().getDisplayMetrics().density;
    if (!liveGestureCaptured && Math.abs(dy) > 24*density && Math.abs(dy) > Math.abs(dx)*1.25f) liveGestureTracking=false;
    if (!liveGestureCaptured && liveGestureTracking && LiveSwipe.direction(dx,dy,48*density,event.getEventTime()-liveStartAt)!=0) {
     liveGestureCaptured=true;
     MotionEvent cancel=MotionEvent.obtain(event);cancel.setAction(MotionEvent.ACTION_CANCEL);super.dispatchTouchEvent(cancel);cancel.recycle();
    }
    if (action==MotionEvent.ACTION_UP && liveGestureCaptured) {
     int step=LiveSwipe.direction(dx,dy,64*density,event.getEventTime()-liveStartAt);
     if (step!=0) shortsEvent("velyon-live-swipe",step);
     liveGestureTracking=false;liveGestureCaptured=false;return true;
    }
   }
   if (liveGestureCaptured) {
    if(action==MotionEvent.ACTION_UP){liveGestureTracking=false;liveGestureCaptured=false;}
    return true;
   }
   if(action==MotionEvent.ACTION_UP)liveGestureTracking=false;
  }
  if (action == MotionEvent.ACTION_DOWN) {
   if ("music".equals(experienceMode)) shortsEvent("velyon-music-touch", 0);
   shortsTracking = false; shortsCaptured = false;
   if (shortsRegionEnabled && getBridge() != null && getBridge().getWebView() != null) {
    WebView web = getBridge().getWebView();
    int[] loc = new int[2]; web.getLocationOnScreen(loc);
    float x = (event.getRawX() - loc[0]) / Math.max(1, web.getWidth());
    float y = (event.getRawY() - loc[1]) / Math.max(1, web.getHeight());
    shortsTracking = x >= shortsLeft && x <= shortsRight && y >= shortsTop && y <= shortsBottom;
    shortsStartX = event.getRawX(); shortsStartY = event.getRawY();
   }
  }
  if (action == MotionEvent.ACTION_POINTER_DOWN || action == MotionEvent.ACTION_CANCEL) {
   shortsTracking = false;
   if (shortsCaptured) { if (action == MotionEvent.ACTION_CANCEL) shortsCaptured = false; return true; }
  }
  if (shortsTracking && (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_UP)) {
   float dx = event.getRawX() - shortsStartX, dy = event.getRawY() - shortsStartY;
   float threshold = 42 * getResources().getDisplayMetrics().density;
   if (!shortsCaptured && ShortsSwipe.classify(dx, dy, threshold) == ShortsSwipe.VERTICAL) {
    shortsCaptured = true;
    MotionEvent cancel = MotionEvent.obtain(event);
    cancel.setAction(MotionEvent.ACTION_CANCEL);
    super.dispatchTouchEvent(cancel); cancel.recycle();
   } else if (!shortsCaptured && ShortsSwipe.classify(dx, dy, threshold) == ShortsSwipe.HORIZONTAL) {
    shortsTracking = false;
   }
   if (action == MotionEvent.ACTION_UP && shortsCaptured) {
    int step = ShortsSwipe.direction(dx, dy, threshold);
    if (shortsTracking && shortsRegionEnabled && step != 0) shortsEvent("velyon-shorts-swipe", step);
    shortsCaptured = false; shortsTracking = false; return true;
   }
  }
  if (shortsCaptured) {
   if (action == MotionEvent.ACTION_UP) { shortsCaptured = false; shortsTracking = false; }
   return true;
  }
  if (action == MotionEvent.ACTION_UP) shortsTracking = false;
  return super.dispatchTouchEvent(event);
 }
 @Override public void onBackPressed() {
  if ("games".equals(experienceMode)) { setExperienceMode("none"); shortsEvent("velyon-games-back", 0); return; }
  if (shortsFullscreen) { setShortsFullscreen(false); shortsEvent("velyon-shorts-exit", 0); return; }
  super.onBackPressed();
 }
 // Separate from the legacy forced-landscape video bridge. Only music enables
 // sensor rotation, and only on touch devices. All calls run on the UI thread.
 public void setExperienceMode(String mode) {
  if (experienceMode.equals(mode)) return;
  boolean wasActive = !"none".equals(experienceMode);
  if (!wasActive && !"none".equals(mode)) experienceOrientation = getRequestedOrientation();
  if ("music".equals(experienceMode) && !"music".equals(mode) && !videoDisplayMode) setRequestedOrientation(experienceOrientation);
  experienceMode = mode;
  if (!videoDisplayMode && "music".equals(mode) && getPackageManager().hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)) {
   setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
  }
  applyExperienceBars();
 }
 // Immersive games and landscape music draw into the cutout area.
 // Keep interactive controls in safe areas without affecting Shorts.
 private void updateExperienceCutoutInsets() {
  if (!experienceEdgeToEdge || getBridge() == null || getBridge().getWebView() == null) return;
  WebView web = getBridge().getWebView();
  View decor = getWindow().getDecorView();
  int left=0, right=0, bottom=0, top=0;
  if (Build.VERSION.SDK_INT >= 28) {
   WindowInsets insets = decor.getRootWindowInsets();
   DisplayCutout cutout = insets != null ? insets.getDisplayCutout() : null;
   if (cutout != null) {
    int[] windowLocation = new int[2], webLocation = new int[2];
    decor.getLocationOnScreen(windowLocation); web.getLocationOnScreen(webLocation);
    int x=webLocation[0]-windowLocation[0], y=webLocation[1]-windowLocation[1];
    float density=getResources().getDisplayMetrics().density;
    top=(int)Math.ceil(Math.max(0,cutout.getSafeInsetTop()-y)/density);
    left=(int)Math.ceil(Math.max(0,cutout.getSafeInsetLeft()-x)/density);
    right=(int)Math.ceil(Math.max(0,cutout.getSafeInsetRight()-(decor.getWidth()-x-web.getWidth()))/density);
    bottom=(int)Math.ceil(Math.max(0,cutout.getSafeInsetBottom()-(decor.getHeight()-y-web.getHeight()))/density);
   }
  }
  web.evaluateJavascript("(()=>{const s=document.documentElement.style;s.setProperty('--velyon-games-cutout-top','"+top+"px');s.setProperty('--velyon-music-cutout-left','"+left+"px');s.setProperty('--velyon-music-cutout-right','"+right+"px');s.setProperty('--velyon-music-cutout-bottom','"+bottom+"px')})()",null);
 }
 private void setExperienceEdgeToEdge(boolean enabled) {
  if (experienceEdgeToEdge == enabled) return;
  experienceEdgeToEdge = enabled;
  View decor = getWindow().getDecorView();
  if (Build.VERSION.SDK_INT >= 28) {
   WindowManager.LayoutParams attrs = getWindow().getAttributes();
   if (enabled) {
    experiencePreviousCutoutMode = attrs.layoutInDisplayCutoutMode;
    attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
   } else attrs.layoutInDisplayCutoutMode = experiencePreviousCutoutMode;
   getWindow().setAttributes(attrs);
  }
  if (Build.VERSION.SDK_INT >= 30 && Build.VERSION.SDK_INT < 35) getWindow().setDecorFitsSystemWindows(!enabled);
  if (getBridge() != null && getBridge().getWebView() != null) {
   WebView web = getBridge().getWebView();
   if (enabled) { web.addOnLayoutChangeListener(experienceInsetsListener); web.post(this::updateExperienceCutoutInsets); }
   else {
    web.removeOnLayoutChangeListener(experienceInsetsListener);
    web.evaluateJavascript("(()=>{const s=document.documentElement.style;s.removeProperty('--velyon-games-cutout-top');for(const k of ['left','right','bottom'])s.removeProperty('--velyon-music-cutout-'+k)})()",null);
   }
  }
  decor.requestApplyInsets();
 }
 private void applyExperienceBars() {
  if (videoDisplayMode || shortsFullscreen) return;
  boolean musicLandscape = "music".equals(experienceMode) &&
    getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
  boolean hide = "games".equals(experienceMode) || musicLandscape;
  View decor = getWindow().getDecorView();
  if (hide) {
   if (!experienceBarsHidden) experiencePreviousFlags = decor.getSystemUiVisibility();
   experienceBarsHidden = true;
   setExperienceEdgeToEdge(true);
   updateExperienceCutoutInsets();
   getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
    WindowInsetsController controller = getWindow().getInsetsController();
    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    controller.hide(WindowInsets.Type.systemBars());
   } else {
    int flags = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
    flags |= View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
    decor.setSystemUiVisibility(flags);
   }
  } else if (experienceBarsHidden) {
   setExperienceEdgeToEdge(false);
   experienceBarsHidden = false;
   if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null)
    getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
   decor.setSystemUiVisibility(experiencePreviousFlags);
   getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }
 }
 @Override public void onConfigurationChanged(Configuration configuration) {
  super.onConfigurationChanged(configuration);
  if (!"none".equals(experienceMode)) applyExperienceBars();
  if (videoDisplayMode) { applyVideoOrientation(); applyVideoBars(); }
 }
 public void setLiveRemoteMode(boolean enabled) { liveRemoteMode = enabled; if(!enabled){liveGestureTracking=false;liveGestureCaptured=false;} }
 private int videoOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
 private int videoPreviousUiFlags;
 private boolean videoFollowRotation = false;
 private void applyVideoOrientation() {
  int target = videoFollowRotation && (getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK) != Configuration.UI_MODE_TYPE_TELEVISION ? ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
  if (getRequestedOrientation() != target) setRequestedOrientation(target);
 }
 private boolean videoOwnsEdgeToEdge = false;
 private void applyVideoBars() {
  if (videoOwnsEdgeToEdge) updateExperienceCutoutInsets();
  if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController()!=null) {
   WindowInsetsController controller=getWindow().getInsetsController();
   controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
   controller.hide(WindowInsets.Type.systemBars());
  } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
 }
 public void setVideoDisplayMode(boolean enabled, boolean followRotation) {
  if (!enabled && !videoDisplayMode) return;
  if (enabled && !videoDisplayMode) {videoOrientation = "music".equals(experienceMode) ? experienceOrientation : getRequestedOrientation();videoPreviousUiFlags=getWindow().getDecorView().getSystemUiVisibility();}
  if (enabled && followRotation && !videoDisplayMode && !experienceEdgeToEdge) {videoOwnsEdgeToEdge=true;setExperienceEdgeToEdge(true);}
  videoDisplayMode = enabled;
  videoFollowRotation = enabled && followRotation;
  View decor = getWindow().getDecorView();
  if (enabled) {
   applyVideoOrientation();
   getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   applyVideoBars();
  } else {
   if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController()!=null) getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
   decor.setSystemUiVisibility(videoPreviousUiFlags);
   getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
   setRequestedOrientation("music".equals(experienceMode) ? ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR : videoOrientation);
   if (videoOwnsEdgeToEdge) {videoOwnsEdgeToEdge=false;setExperienceEdgeToEdge(false);}
  }
 }
 @Override public void onWindowFocusChanged(boolean hasFocus) {
  super.onWindowFocusChanged(hasFocus);
  if (hasFocus && !"none".equals(experienceMode)) applyExperienceBars();
  if (hasFocus && shortsFullscreen && !videoDisplayMode) setShortsFullscreen(true, shortsKidsEdgeToEdge);
  if (hasFocus && videoDisplayMode) { applyVideoOrientation(); applyVideoBars(); }
 }
 @Override public boolean dispatchKeyEvent(KeyEvent event) {
  if (liveRemoteMode && event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
   int key = event.getKeyCode(); String arrow = null;
   if (key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_CHANNEL_DOWN) arrow = "ArrowLeft";
   else if (key == KeyEvent.KEYCODE_DPAD_RIGHT || key == KeyEvent.KEYCODE_CHANNEL_UP) arrow = "ArrowRight";
   else if (key == KeyEvent.KEYCODE_DPAD_UP) arrow = "ArrowUp";
   else if (key == KeyEvent.KEYCODE_DPAD_DOWN) arrow = "ArrowDown";
   if (arrow != null && getBridge() != null && getBridge().getWebView() != null) {
    String script = "window.dispatchEvent(new KeyboardEvent('keydown',{key:'" + arrow + "',bubbles:true,cancelable:true}))";
    runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(script, null));
    return true;
   }
  }
  return super.dispatchKeyEvent(event);
 }
 @Override public void onCreate(Bundle savedInstanceState){
  registerPlugin(VelyonPlayerPlugin.class);
  registerPlugin(VelyonUpdatesPlugin.class);
  registerPlugin(VelyonApiPlugin.class);
  File active = VelyonUpdatesPlugin.activeBundle(this);
  if (active != null) bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.BASE_PATH, active.getAbsolutePath()));
  super.onCreate(savedInstanceState);
  if (getBridge() != null && getBridge().getWebView() != null) {
   CookieManager.getInstance().setAcceptThirdPartyCookies(getBridge().getWebView(), true);
  }
 }
}
""",encoding="utf-8")
if not any(x.get(a("name"))==".VelyonPlayerActivity" for x in app.findall("activity")):
    ET.SubElement(app,"activity",{a("name"):".VelyonPlayerActivity",a("exported"):"false",a("theme"):"@android:style/Theme.Material.NoActionBar",a("configChanges"):"orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden"})
tree.write(p,encoding="utf-8",xml_declaration=True)
gradle=Path("android/app/build.gradle")
g=gradle.read_text()
version=json.loads(Path("package.json").read_text(encoding="utf-8"))["version"]
major,minor,patch=map(int,version.split("."))
g=re.sub(r'(?m)^(\s*versionName\s+)"[^"]+"',lambda match: f'{match[1]}"{version}"',g)
g=re.sub(r'(?m)^(\s*versionCode\s+)\d+',lambda match: f'{match[1]}{major*1000000+minor*1000+patch}',g)
if "androidx.media3:media3-exoplayer:" not in g:
    g += "\ndependencies {\n" + "".join("    implementation 'androidx.media3:"+module+":1.6.1'\n" for module in ["media3-exoplayer","media3-exoplayer-hls","media3-exoplayer-dash","media3-ui"]) + "}\n"
if "com.squareup.okhttp3:okhttp:" not in g:
    g += "\ndependencies { implementation 'com.squareup.okhttp3:okhttp:4.12.0' }\n"
if "androidx.webkit:webkit:" not in g:
    g += "\ndependencies { implementation 'androidx.webkit:webkit:1.12.1' }\n"
gradle.write_text(g)
