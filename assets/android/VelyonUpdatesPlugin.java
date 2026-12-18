package com.velyon.play;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "VelyonUpdates")
public class VelyonUpdatesPlugin extends Plugin {
    private static final String ORIGIN = "https://velyon-play.vercel.app/";
    private static final String MANIFEST = "android-update.json";
    private static final String REVISION = "[a-f0-9]{64}";
    private static final String FILE_PATH = "(?:index\\.html|[A-Za-z0-9][A-Za-z0-9._-]*\\.(?:json|svg|webmanifest|js)|"
        + "(?:assets|covers)/[A-Za-z0-9][A-Za-z0-9._-]*\\.(?:js|css|json|svg|png|jpe?g|webp|woff2))";
    private static final int PROTOCOL = 3;
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private static final int MAX_MANIFEST = 96 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile String pending;
    private Runnable rollback;

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("velyon_updates", Context.MODE_PRIVATE);
    }

    private static File directory(Context context) {
        return new File(context.getFilesDir(), "velyon-web");
    }

    private static String packagedRevision(Context context) {
        try (InputStream input = context.getAssets().open("public/" + MANIFEST)) {
            return readJson(input).getString("revision");
        } catch (Exception error) {
            return "";
        }
    }

    static File activeBundle(Context context) {
        SharedPreferences prefs = preferences(context);
        String revision = prefs.getString("active", "");
        if (revision == null || !revision.matches(REVISION) ||
            !packagedRevision(context).equals(prefs.getString("packaged", ""))) return null;
        File bundle = new File(directory(context), revision);
        return new File(bundle, "index.html").isFile() && new File(bundle, MANIFEST).isFile() ? bundle : null;
    }

    @PluginMethod
    public void check(PluginCall call) {
        worker.execute(() -> {
            try {
                JSONObject manifest = remoteManifest();
                int protocol = manifest.getInt("protocol");
                String revision = revisionOf(manifest);
                File active = activeBundle(getContext());
                String installed = active == null ? packagedRevision(getContext()) : active.getName();
                JSObject result = new JSObject();
                result.put("available", protocol == PROTOCOL && !revision.equals(installed));
                result.put("needsApk", protocol != PROTOCOL);
                result.put("revision", revision);
                result.put("version", manifest.getString("version"));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Falha ao consultar a atualização.", error);
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        String requested = call.getString("revision", "");
        if (requested == null || !requested.matches(REVISION) || pending != null) {
            call.reject("Atualização indisponível.");
            return;
        }
        pending = requested;
        worker.execute(() -> {
            try {
                File bundle = download(requested);
                main.post(() -> {
                    if (getActivity().isFinishing() || getActivity().isDestroyed()) return;
                    rollback = () -> {
                        pending = null;
                        rollback = null;
                        delete(bundle);
                        File active = activeBundle(getContext());
                        if (active == null) getBridge().setServerAssetPath("public");
                        else getBridge().setServerBasePath(active.getAbsolutePath());
                    };
                    main.postDelayed(rollback, 20000);
                    call.resolve();
                    getBridge().setServerBasePath(bundle.getAbsolutePath());
                });
            } catch (Exception error) {
                main.post(() -> {
                    pending = null;
                    call.reject("Falha ao baixar ou verificar a atualização.", error);
                });
            }
        });
    }

    @PluginMethod
    public void confirmReady(PluginCall call) {
        String revision = call.getString("revision", "");
        main.post(() -> {
            if (pending != null && pending.equals(revision) && rollback != null) {
                SharedPreferences prefs = preferences(getContext());
                boolean saved = prefs.edit().putString("packaged", packagedRevision(getContext()))
                    .putString("active", revision).commit();
                if (saved) {
                    main.removeCallbacks(rollback);
                    rollback = null;
                    pending = null;
                    worker.execute(() -> {
                        File[] bundles = directory(getContext()).listFiles();
                        if (bundles != null) {
                            for (File bundle : bundles) if (!revision.equals(bundle.getName())) delete(bundle);
                        }
                    });
                }
            }
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (rollback != null) main.removeCallbacks(rollback);
        worker.shutdownNow();
    }

    private File download(String revision) throws Exception {
        JSONObject manifest = remoteManifest();
        if (manifest.getInt("protocol") != PROTOCOL || !revision.equals(revisionOf(manifest))) {
            throw new IOException("O manifesto foi alterado durante a atualização.");
        }
        File active = activeBundle(getContext());
        if (revision.equals(packagedRevision(getContext())) || (active != null && revision.equals(active.getName()))) {
            throw new IOException("O pacote já está disponível.");
        }
        JSONArray files = manifest.getJSONArray("files");
        if (files.length() < 1 || files.length() > 300) throw new IOException("Lista de arquivos inválida.");
        Set<String> paths = new HashSet<>();
        long total = 0;
        for (int index = 0; index < files.length(); index++) {
            JSONObject file = files.getJSONObject(index);
            String path = file.getString("path");
            long length = file.getLong("bytes");
            total += length;
            if (!path.matches(FILE_PATH) || MANIFEST.equals(path) || !paths.add(path) ||
                !file.getString("sha256").matches(REVISION) || length < 0 || length > MAX_BYTES || total > MAX_BYTES) {
                throw new IOException("Arquivo inválido no manifesto.");
            }
        }
        if (!paths.contains("index.html")) throw new IOException("Página inicial ausente.");
        File root = directory(getContext());
        File stage = new File(root, "pending");
        File bundle = new File(root, revision);
        delete(stage);
        delete(bundle);
        if (!stage.mkdirs()) throw new IOException("Sem espaço para a atualização.");
        try {
            for (int index = 0; index < files.length(); index++) {
                JSONObject file = files.getJSONObject(index);
                String path = file.getString("path");
                File destination = new File(stage, path);
                File parent = destination.getParentFile();
                if (!parent.exists() && !parent.mkdirs()) throw new IOException("Não foi possível criar o diretório.");
                HttpsURLConnection connection = connect(path);
                try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(destination)) {
                    MessageDigest digest = MessageDigest.getInstance("SHA-256");
                    int expected = file.getInt("bytes");
                    int size = copy(input, output, expected, digest);
                    if (size != expected || !hex(digest.digest()).equals(file.getString("sha256"))) {
                        throw new IOException("Verificação do arquivo falhou.");
                    }
                } finally {
                    connection.disconnect();
                }
            }
            try (FileOutputStream output = new FileOutputStream(new File(stage, MANIFEST))) {
                output.write(manifest.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            if (!stage.renameTo(bundle)) throw new IOException("Não foi possível ativar o pacote.");
            return bundle;
        } finally {
            delete(stage);
        }
    }

    private static String revisionOf(JSONObject manifest) throws Exception {
        String revision = manifest.getString("revision");
        if (!revision.matches(REVISION)) throw new IOException("Revisão inválida.");
        return revision;
    }

    private static HttpsURLConnection connect(String path) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(ORIGIN + path).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (connection.getResponseCode() == 200) return connection;
            throw new IOException("O servidor não entregou a atualização.");
        } catch (IOException error) {
            connection.disconnect();
            throw error;
        }
    }

    private static JSONObject remoteManifest() throws Exception {
        HttpsURLConnection connection = connect(MANIFEST);
        try (InputStream input = connection.getInputStream()) {
            return readJson(input);
        } finally {
            connection.disconnect();
        }
    }

    private static JSONObject readJson(InputStream input) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        copy(input, output, MAX_MANIFEST, null);
        return new JSONObject(output.toString("UTF-8"));
    }

    private static int copy(InputStream input, OutputStream output, int maximum, MessageDigest digest) throws IOException {
        byte[] buffer = new byte[16384];
        int size = 0;
        int length;
        while ((length = input.read(buffer)) != -1) {
            size += length;
            if (size > maximum || Thread.currentThread().isInterrupted()) throw new IOException("Download interrompido.");
            if (digest != null) digest.update(buffer, 0, length);
            output.write(buffer, 0, length);
        }
        return size;
    }

    private static String hex(byte[] bytes) {
        StringBuilder value = new StringBuilder(64);
        for (byte data : bytes) value.append(String.format(Locale.ROOT, "%02x", data & 0xff));
        return value.toString();
    }

    private static void delete(File path) {
        File[] children = path.listFiles();
        if (children != null) for (File child : children) delete(child);
        path.delete();
    }
}
