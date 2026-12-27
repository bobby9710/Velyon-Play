package com.velyon.play;

import android.util.Base64;
import android.webkit.CookieManager;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** First-party HTTPS only. Session cookies never cross the JavaScript bridge. */
@CapacitorPlugin(name = "VelyonApi")
public class VelyonApiPlugin extends Plugin {
    private static final String ORIGIN = "https://velyon-play.vercel.app";
    private static final int MAX_REQUEST = 3 * 1024 * 1024;
    private static final int MAX_RESPONSE = 12 * 1024 * 1024;
    private final ExecutorService worker = Executors.newFixedThreadPool(4);
    private final OkHttpClient http = new OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(10, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(40, TimeUnit.SECONDS).build();

    @PluginMethod
    public void request(PluginCall call) {
        // The old JavascriptInterface bridge is visible to third-party video frames.
        // Never use it for authenticated requests.
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            call.reject("Atualize o Android System WebView para entrar com segurança."); return;
        }
        String path = call.getString("path", "");
        String method = call.getString("method", "GET");
        HttpUrl url = HttpUrl.parse(ORIGIN + path);
        if (url == null || !url.isHttps() || !url.host().equals("velyon-play.vercel.app") ||
            url.port() != 443 || !url.encodedPath().matches("/api/[a-zA-Z0-9-]+") ||
            !path.startsWith("/api/") || url.fragment() != null ||
            !method.matches("GET|HEAD|POST|PUT|DELETE|PATCH")) {
            call.reject("Rota inválida."); return;
        }
        worker.execute(() -> {
            try {
                JSObject headers = call.getObject("headers", new JSObject());
                Request.Builder builder = new Request.Builder().url(url)
                    .header("Origin", ORIGIN).header("Cache-Control", "no-store");
                for (String name : new String[]{"accept", "authorization", "content-type"}) {
                    String value = headers.optString(name, "");
                    if (!value.isEmpty()) builder.header(name, value);
                }
                CookieManager cookies = CookieManager.getInstance();
                String cookie = cookies.getCookie(ORIGIN + "/");
                if (cookie != null && !cookie.isEmpty()) builder.header("Cookie", cookie);
                RequestBody body = null;
                if (!method.equals("GET") && !method.equals("HEAD")) {
                    String encoded = call.getString("body", "");
                    if (encoded.length() > MAX_REQUEST * 4L / 3 + 4) throw new IllegalArgumentException();
                    byte[] data = Base64.decode(encoded, Base64.DEFAULT);
                    if (data.length > MAX_REQUEST) throw new IllegalArgumentException();
                    String type = headers.optString("content-type", "application/octet-stream");
                    body = RequestBody.create(data, MediaType.parse(type));
                }
                try (Response response = http.newCall(builder.method(method, body).build()).execute()) {
                    for (String setCookie : response.headers("Set-Cookie")) cookies.setCookie(ORIGIN + "/", setCookie);
                    cookies.flush();
                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    JSObject responseHeaders = new JSObject();
                    for (String name : new String[]{"content-type", "retry-after"}) {
                        String value = response.header(name);
                        if (value != null) responseHeaders.put(name, value);
                    }
                    result.put("headers", responseHeaders);
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    if (response.body() != null) {
                        try (InputStream stream = response.body().byteStream()) {
                            byte[] buffer = new byte[8192];
                            int n;
                            while ((n = stream.read(buffer)) != -1) {
                                if (bytes.size() + n > MAX_RESPONSE) throw new IllegalArgumentException();
                                bytes.write(buffer, 0, n);
                            }
                        }
                    }
                    result.put("body", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                    call.resolve(result);
                }
            } catch (Exception error) {
                // Never log credentials, response cookies or request contents.
                call.reject("Não foi possível conectar ao Velyon Play.");
            }
        });
    }

    @Override protected void handleOnDestroy() {
        worker.shutdownNow();
        http.dispatcher().cancelAll();
        super.handleOnDestroy();
    }
}
