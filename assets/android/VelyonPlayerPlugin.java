package com.velyon.play;

import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.ArrayList;

@CapacitorPlugin(name = "VelyonPlayer")
public class VelyonPlayerPlugin extends Plugin {
    @PluginMethod
    public void setLiveRemoteMode(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setLiveRemoteMode(enabled);
        call.resolve();
    }

    @PluginMethod
    public void setVideoDisplayMode(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        // Capacitor plugin methods may run on its bridge worker. Window/decor and
        // orientation calls must execute on Android's main UI thread.
        getActivity().runOnUiThread(() -> {
            try {
                if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setVideoDisplayMode(enabled, false);
                call.resolve();
            } catch (RuntimeException failure) {
                call.reject("Não foi possível alterar a orientação do player.", failure);
            }
        });
    }

    @PluginMethod
    public void setLiveDisplayMode(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            try {
                if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setVideoDisplayMode(enabled, true);
                call.resolve();
            } catch (RuntimeException failure) {
                call.reject("Não foi possível configurar a tela do canal.", failure);
            }
        });
    }

    @PluginMethod
    public void setExperienceMode(PluginCall call) {
        String mode = call.getString("mode", "none");
        if (!"music".equals(mode) && !"games".equals(mode) && !"none".equals(mode)) {
            call.reject("Modo inválido."); return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setExperienceMode(mode);
                call.resolve();
            } catch (RuntimeException failure) {
                call.reject("Não foi possível configurar o modo imersivo.", failure);
            }
        });
    }

    @PluginMethod
    public void setShortsGestureRegion(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        float left = call.getFloat("left", 0f), top = call.getFloat("top", 0f);
        float right = call.getFloat("right", 0f), bottom = call.getFloat("bottom", 0f);
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setShortsGestureRegion(enabled, left, top, right, bottom);
            call.resolve();
        });
    }

    @PluginMethod
    public void setShortsVolumeSync(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setShortsVolumeSync(enabled);
            call.resolve();
        });
    }

    @PluginMethod
    public void setShortsFullscreen(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        boolean kidsEdgeToEdge = enabled && Boolean.TRUE.equals(call.getBoolean("kidsEdgeToEdge", false));
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setShortsFullscreen(enabled, kidsEdgeToEdge);
            call.resolve();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        ArrayList<String> urls = new ArrayList<>();
        JSArray input = call.getArray("urls");
        if (input != null) {
            for (int index = 0; index < input.length() && urls.size() < 16; index++) {
                addSource(urls, input.optString(index, ""));
            }
        }
        if (urls.isEmpty()) addSource(urls, call.getString("url", ""));
        if (urls.isEmpty()) {
            call.reject("HTTPS required");
            return;
        }
        Intent intent = new Intent(getActivity(), VelyonPlayerActivity.class);
        intent.putStringArrayListExtra("urls", urls);
        intent.putExtra("live", Boolean.TRUE.equals(call.getBoolean("live", false)));
        intent.putExtra("title", call.getString("title", "Velyon Play"));
        intent.putExtra("position", call.getLong("position", 0L));
        intent.putExtra("canPrevious", Boolean.TRUE.equals(call.getBoolean("canPrevious", false)));
        intent.putExtra("canNext", Boolean.TRUE.equals(call.getBoolean("canNext", false)));
        intent.putExtra("episodeMode", Boolean.TRUE.equals(call.getBoolean("episodeMode", false)));
        intent.putExtra("autoAdvance", Boolean.TRUE.equals(call.getBoolean("autoAdvance", false)));
        intent.putExtra("introStart", call.getLong("introStart", -1L));
        intent.putExtra("introEnd", call.getLong("introEnd", -1L));
        intent.putExtra("creditsStart", call.getLong("creditsStart", -1L));
        intent.putExtra("nextTitle", call.getString("nextTitle", "Próximo episódio"));
        startActivityForResult(call, intent, "finished");
    }

    private void addSource(ArrayList<String> urls, String value) {
        Uri uri = Uri.parse(value);
        if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null &&
                uri.getUserInfo() == null && !urls.contains(value)) urls.add(value);
    }

    @ActivityCallback
    private void finished(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        JSObject out = new JSObject();
        out.put("position", data == null ? 0 : data.getLongExtra("position", 0));
        out.put("failed", data != null && data.getBooleanExtra("failed", false));
        out.put("completed", data != null && data.getBooleanExtra("completed", false));
        out.put("channelDelta", data == null ? 0 : data.getIntExtra("channelDelta", 0));
        out.put("episodeDelta", data == null ? 0 : data.getIntExtra("episodeDelta", 0));
        if (data != null) out.put("workedUrl", data.getStringExtra("workedUrl"));
        call.resolve(out);
    }
}
