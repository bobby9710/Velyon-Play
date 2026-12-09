package com.velyon.play;
import android.app.Activity;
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
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);getWindow().getDecorView().setSystemUiVisibility(5894);position=state==null?getIntent().getLongExtra("position",0):state.getLong("position");LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.BLACK);Button back=new Button(this);back.setText("Voltar · "+getIntent().getStringExtra("title"));back.setOnClickListener(v->finish());root.addView(back);view=new PlayerView(this);root.addView(view,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);view.requestFocus();}
 @Override protected void onStart(){super.onStart();String url=getIntent().getStringExtra("url");if(url==null||!"https".equalsIgnoreCase(Uri.parse(url).getScheme())){failed=true;finish();return;}player=new ExoPlayer.Builder(this).build();view.setPlayer(player);MediaItem.Builder item=new MediaItem.Builder().setUri(url);String path=Uri.parse(url).getPath();if(path!=null&&path.endsWith(".m3u8"))item.setMimeType(MimeTypes.APPLICATION_M3U8);else if(path!=null&&path.endsWith(".mpd"))item.setMimeType(MimeTypes.APPLICATION_MPD);player.setMediaItem(item.build());if(position>0)player.seekTo(position);player.addListener(new Player.Listener(){@Override public void onPlayerError(PlaybackException error){if(retries++<2&&error.errorCode>=2000&&error.errorCode<3000){player.prepare();}else{failed=true;Toast.makeText(VelyonPlayerActivity.this,"Falha na reprodução",Toast.LENGTH_SHORT).show();finish();}}});player.prepare();player.setPlayWhenReady(resume);}
 @Override protected void onStop(){release();super.onStop();}
 private void release(){if(player!=null){position=player.isCurrentMediaItemLive()?0:player.getCurrentPosition();resume=player.getPlayWhenReady();view.setPlayer(null);player.release();player=null;}}
 @Override public void finish(){release();Intent result=new Intent();result.putExtra("position",position);result.putExtra("failed",failed);setResult(RESULT_OK,result);super.finish();}
 @Override protected void onSaveInstanceState(Bundle out){out.putLong("position",player==null?position:player.getCurrentPosition());super.onSaveInstanceState(out);}
}
