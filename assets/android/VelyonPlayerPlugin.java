package com.velyon.play;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
@CapacitorPlugin(name="VelyonPlayer")
public class VelyonPlayerPlugin extends Plugin {
 @PluginMethod public void play(PluginCall call){
 String url=call.getString("url","");
 if(!"https".equalsIgnoreCase(Uri.parse(url).getScheme())||Uri.parse(url).getHost()==null){call.reject("HTTPS required");return;}
 Intent i=new Intent(getActivity(),VelyonPlayerActivity.class);
 i.putExtra("url",url);i.putExtra("live",Boolean.TRUE.equals(call.getBoolean("live",false)));i.putExtra("title",call.getString("title","Velyon Play"));i.putExtra("position",call.getLong("position",0L));
 startActivityForResult(call,i,"finished");
 }
 @ActivityCallback private void finished(PluginCall call,ActivityResult result){
 if(call==null)return;Intent data=result.getData();JSObject out=new JSObject();
 out.put("position",data==null?0:data.getLongExtra("position",0));out.put("failed",data!=null&&data.getBooleanExtra("failed",false));out.put("completed",data!=null&&data.getBooleanExtra("completed",false));out.put("channelDelta",data==null?0:data.getIntExtra("channelDelta",0));call.resolve(out);
 }
}
