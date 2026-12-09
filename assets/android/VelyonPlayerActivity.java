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
public class VelyonPlayerActivity extends Activity {
 private ExoPlayer player;private PlayerView view;private long position;private boolean failed=false;private boolean resume=true;private int retries=0;
 private LinearLayout toolbar; private Button rotate;
 private Button action(String label){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextColor(Color.WHITE);GradientDrawable bg=new GradientDrawable();bg.setColor(0xB0201930);bg.setCornerRadius(18);b.setBackground(bg);return b;}
 private boolean tv(){return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK)==Configuration.UI_MODE_TYPE_TELEVISION;}
 private void rotateScreen(){boolean landscape=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;setRequestedOrientation(landscape?ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT:ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);}
 private void tracks(int type){if(player==null)return;ArrayList<String> labels=new ArrayList<>();ArrayList<TrackSelectionOverride> overrides=new ArrayList<>();labels.add(type==C.TRACK_TYPE_TEXT?"Desativar legendas":"Automático");overrides.add(null);for(Tracks.Group g:player.getCurrentTracks().getGroups()){if(g.getType()!=type)continue;for(int i=0;i<g.length;i++){if(!g.isTrackSupported(i))continue;Format f=g.getTrackFormat(i);String lang=f.language==null?"Idioma não informado":new java.util.Locale(f.language).getDisplayLanguage(new java.util.Locale("pt","BR"));labels.add((g.isTrackSelected(i)?"✓ ":"")+(f.label==null?lang:f.label));overrides.add(new TrackSelectionOverride(g.getMediaTrackGroup(),i));}}if(labels.size()==1){Toast.makeText(this,"Nenhuma faixa alternativa disponível",Toast.LENGTH_SHORT).show();return;}new AlertDialog.Builder(this).setTitle(type==C.TRACK_TYPE_TEXT?"Legendas":"Áudio").setItems(labels.toArray(new String[0]),(d,i)->{if(player==null)return;TrackSelectionParameters.Builder b=player.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type).setTrackTypeDisabled(type,i==0&&type==C.TRACK_TYPE_TEXT);if(i>0)b.addOverride(overrides.get(i));player.setTrackSelectionParameters(b.build());}).setNegativeButton("Cancelar",null).show();}
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);getWindow().getDecorView().setSystemUiVisibility(5894);position=state==null?getIntent().getLongExtra("position",0):state.getLong("position");FrameLayout root=new FrameLayout(this);root.setBackgroundColor(Color.BLACK);view=new PlayerView(this);view.setControllerShowTimeoutMs(3500);root.addView(view,new FrameLayout.LayoutParams(-1,-1));toolbar=new LinearLayout(this);toolbar.setGravity(Gravity.CENTER_VERTICAL);toolbar.setPadding(16,12,16,12);toolbar.setBackgroundColor(0x99000000);Button back=action("‹ Voltar");back.setOnClickListener(v->finish());toolbar.addView(back);TextView title=new TextView(this);title.setText(getIntent().getStringExtra("title"));title.setTextColor(Color.WHITE);title.setTextSize(16);title.setPadding(12,0,8,0);title.setSingleLine(true);title.setEllipsize(android.text.TextUtils.TruncateAt.END);toolbar.addView(title,new LinearLayout.LayoutParams(0,-2,1));Button audio=action("Áudio");audio.setOnClickListener(v->tracks(C.TRACK_TYPE_AUDIO));toolbar.addView(audio);Button subs=action("CC");subs.setContentDescription("Legendas");subs.setOnClickListener(v->tracks(C.TRACK_TYPE_TEXT));toolbar.addView(subs);if(!tv()){rotate=action("⤢");rotate.setContentDescription("Alternar orientação da tela");rotate.setOnClickListener(v->rotateScreen());toolbar.addView(rotate);}root.addView(toolbar,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility->toolbar.setVisibility(visibility));setContentView(root);view.requestFocus();}
 @Override protected void onStart(){super.onStart();String url=getIntent().getStringExtra("url");if(url==null||!"https".equalsIgnoreCase(Uri.parse(url).getScheme())){failed=true;finish();return;}player=new ExoPlayer.Builder(this).build();view.setPlayer(player);MediaItem.Builder item=new MediaItem.Builder().setUri(url);String path=Uri.parse(url).getPath();if(path!=null&&path.endsWith(".m3u8"))item.setMimeType(MimeTypes.APPLICATION_M3U8);else if(path!=null&&path.endsWith(".mpd"))item.setMimeType(MimeTypes.APPLICATION_MPD);player.setMediaItem(item.build());if(position>0)player.seekTo(position);player.addListener(new Player.Listener(){@Override public void onPlayerError(PlaybackException error){if(retries++<2&&error.errorCode>=2000&&error.errorCode<3000){player.prepare();}else{failed=true;Toast.makeText(VelyonPlayerActivity.this,"Falha na reprodução",Toast.LENGTH_SHORT).show();finish();}}});player.prepare();player.setPlayWhenReady(resume);}
 @Override protected void onStop(){release();super.onStop();}
 private void release(){if(player!=null){position=player.isCurrentMediaItemLive()?0:player.getCurrentPosition();resume=player.getPlayWhenReady();view.setPlayer(null);player.release();player=null;}}
 @Override public void finish(){release();Intent result=new Intent();result.putExtra("position",position);result.putExtra("failed",failed);setResult(RESULT_OK,result);super.finish();}
 @Override protected void onSaveInstanceState(Bundle out){out.putLong("position",player==null?position:player.getCurrentPosition());super.onSaveInstanceState(out);}
}
