package at.hometv.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/**
 * HomeTV for Android TV / Fire TV / phones.
 *
 * Loads the web app from the Home Assistant add-on (http://HA-IP:8765/), exactly like the
 * Hisense app does, so the interface is always the one of the installed add-on.
 * The add-on hands over its address when it installs the app (intent extra "server");
 * otherwise a small setup screen asks for the Home Assistant IP.
 *
 * window.HomeTVAndroid gives the web app: getIp(), getModel(), getMac(), exit() and the native
 * player for films/episodes (nativePlay, nativeStop, nativePause, nativeResume, nativeSeek,
 * nativePosition, nativeDuration, nativePaused, nativeSubtitles, nativeSetSubtitle); its events go to window.__hometvNative(type, data).
 */
public class MainActivity extends Activity {
    private static final String PREFS = "hometv";
    private static final String KEY_SERVER = "server";
    private static final int PORT = 8765;

    private FrameLayout root;
    private WebView web;
    private boolean pageFailed;
    private NativeVideo nativeVideo;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);
        takeServerFromIntent(getIntent());
        start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (takeServerFromIntent(intent)) start();
    }

    /** "am start ... --es server http://192.168.1.10:8765/" from the Home Assistant add-on. */
    private boolean takeServerFromIntent(Intent intent) {
        String server = intent != null ? intent.getStringExtra(KEY_SERVER) : null;
        if (server == null || server.trim().isEmpty()) return false;
        saveServer(normalize(server));
        return true;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private String server() {
        return prefs().getString(KEY_SERVER, "");
    }

    private void saveServer(String url) {
        prefs().edit().putString(KEY_SERVER, url).apply();
    }

    /** "192.168.1.10" -> "http://192.168.1.10:8765/" */
    private static String normalize(String input) {
        String s = input.trim();
        if (!s.contains("://")) s = "http://" + s;
        Uri u = Uri.parse(s);
        String host = u.getHost() == null ? s : u.getHost();
        int port = u.getPort() > 0 ? u.getPort() : PORT;
        String path = u.getPath() == null || u.getPath().isEmpty() ? "/" : u.getPath();
        return u.getScheme() + "://" + host + ":" + port + path;
    }

    private void start() {
        String url = server();
        if (url.isEmpty()) showSetup(null);
        else showWeb(url);
    }

    // ------------------------------------------------------------------ web app

    private void showWeb(String url) {
        releaseNative();
        root.removeAllViews();
        if (web != null) web.destroy();
        web = new WebView(this);
        // Transparent: during native playback the video is drawn underneath the web app.
        web.setBackgroundColor(Color.TRANSPARENT);
        nativeVideo = new NativeVideo(this, root, new NativeVideo.Events() {
            @Override
            public void onEvent(String type, String data) {
                sendNativeEvent(type, data);
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " HomeTVAndroid/" + versionName());
        web.addJavascriptInterface(new Bridge(), "HomeTVAndroid");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                // Android shows a grey play icon on every <video> without poster otherwise.
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= 23 && request.isForMainFrame()) {
                    failed(String.valueOf(error.getDescription()));
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (Build.VERSION.SDK_INT < 23) failed(description);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return false;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        pageFailed = false;
        web.loadUrl(url);
        web.requestFocus();
    }

    private void failed(final String why) {
        if (pageFailed) return;
        pageFailed = true;
        handler.post(new Runnable() {
            @Override
            public void run() {
                showSetup("Home Assistant nicht erreichbar (" + why + ").\n"
                        + "Ist das HomeTV-Add-on gestartet und die Adresse richtig?");
            }
        });
    }

    // ------------------------------------------------------------------ setup screen

    private void releaseNative() {
        if (nativeVideo != null) {
            nativeVideo.release();
            nativeVideo = null;
        }
    }

    private void sendNativeEvent(String type, String data) {
        if (web == null) return;
        web.evaluateJavascript("window.__hometvNative&&window.__hometvNative("
                + org.json.JSONObject.quote(type) + "," + org.json.JSONObject.quote(data) + ")", null);
    }

    private void showSetup(String message) {
        releaseNative();
        root.removeAllViews();
        if (web != null) {
            web.destroy();
            web = null;
        }
        int pad = dp(32);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("HomeTV");
        title.setTextColor(Color.WHITE);
        title.setTextSize(34);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView info = new TextView(this);
        info.setText(message != null ? message
                : "IP-Adresse von Home Assistant eingeben (Add-on „HomeTV“).");
        info.setTextColor(message != null ? Color.rgb(255, 170, 160) : Color.rgb(200, 200, 200));
        info.setTextSize(18);
        info.setGravity(Gravity.CENTER);
        info.setPadding(0, dp(12), 0, dp(20));
        box.addView(info);

        final EditText ip = new EditText(this);
        String saved = server();
        ip.setText(saved.isEmpty() ? "" : Uri.parse(saved).getHost());
        ip.setHint("z. B. 192.168.1.10");
        ip.setHintTextColor(Color.rgb(120, 128, 145));
        ip.setTextColor(Color.WHITE);
        ip.setTextSize(24);
        ip.setSingleLine(true);
        ip.setGravity(Gravity.CENTER);
        ip.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        ip.setImeOptions(EditorInfo.IME_ACTION_GO);
        box.addView(ip, new LinearLayout.LayoutParams(dp(420), ViewGroup.LayoutParams.WRAP_CONTENT));

        final Button go = new Button(this);
        go.setText(message != null ? "Erneut versuchen" : "Verbinden");
        go.setTextSize(20);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(420), ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(16);
        box.addView(go, lp);

        View.OnClickListener connect = new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String value = ip.getText().toString().trim();
                if (value.isEmpty()) return;
                saveServer(normalize(value));
                showWeb(server());
            }
        };
        go.setOnClickListener(connect);
        ip.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int actionId, KeyEvent event) {
                go.performClick();
                return true;
            }
        });

        root.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        go.requestFocus();
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // ------------------------------------------------------------------ remote keys

    /**
     * The WebView never sees Back, and Fire TV remotes have no colour keys:
     * Back -> Escape (27), Menu (☰) -> Red (403, favourite) for the web app.
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (web != null) {
            int code = event.getKeyCode();
            int js = code == KeyEvent.KEYCODE_BACK ? 27 : code == KeyEvent.KEYCODE_MENU ? 403 : 0;
            if (js != 0) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) sendKey("keydown", js, event.getRepeatCount() > 0);
                else if (event.getAction() == KeyEvent.ACTION_UP) sendKey("keyup", js, false);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void sendKey(String type, int code, boolean repeat) {
        String name = code == 27 ? "Escape" : "Unidentified";
        web.evaluateJavascript("(function(){var e=document.createEvent('Event');e.initEvent('" + type
                + "',true,true);e.keyCode=" + code + ";e.which=" + code + ";e.key='" + name + "';e.repeat="
                + repeat + ";(document.activeElement||document).dispatchEvent(e);})()", null);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (nativeVideo != null) nativeVideo.pauseForBackground();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        releaseNative();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ------------------------------------------------------------------ bridge

    private class Bridge {
        @JavascriptInterface
        public String getIp() {
            try {
                for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    for (InetAddress a : Collections.list(nif.getInetAddresses())) {
                        if (a instanceof Inet4Address && !a.isLoopbackAddress()) return a.getHostAddress();
                    }
                }
            } catch (Exception ignored) {
                // no address
            }
            return "";
        }

        @JavascriptInterface
        public String getModel() {
            String maker = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            String model = Build.MODEL == null ? "" : Build.MODEL;
            return model.toLowerCase().startsWith(maker.toLowerCase()) ? model : (maker + " " + model).trim();
        }

        @JavascriptInterface
        public String getMac() {
            try {
                for (String name : new String[] {"eth0", "wlan0"}) {
                    NetworkInterface nif = NetworkInterface.getByName(name);
                    byte[] mac = nif != null ? nif.getHardwareAddress() : null;
                    if (mac == null || mac.length != 6) continue;
                    StringBuilder sb = new StringBuilder();
                    for (byte b : mac) {
                        if (sb.length() > 0) sb.append(':');
                        sb.append(String.format("%02X", b));
                    }
                    String s = sb.toString();
                    if (!"02:00:00:00:00:00".equals(s)) return s;
                }
            } catch (Exception ignored) {
                // hidden on newer Android
            }
            return "";
        }

        // ---- native player (films/episodes)

        @JavascriptInterface
        public void nativePlay(String url, double startMs, String userAgent) {
            if (nativeVideo != null) nativeVideo.play(url, (long) startMs, userAgent);
        }

        @JavascriptInterface
        public void nativeStop() {
            if (nativeVideo != null) nativeVideo.stop();
        }

        @JavascriptInterface
        public void nativePause() {
            if (nativeVideo != null) nativeVideo.setPaused(true);
        }

        @JavascriptInterface
        public void nativeResume() {
            if (nativeVideo != null) nativeVideo.setPaused(false);
        }

        @JavascriptInterface
        public void nativeSeek(double ms) {
            if (nativeVideo != null) nativeVideo.seek((long) ms);
        }

        @JavascriptInterface
        public double nativePosition() {
            return nativeVideo != null ? nativeVideo.positionMs : 0;
        }

        @JavascriptInterface
        public double nativeDuration() {
            return nativeVideo != null ? nativeVideo.durationMs : 0;
        }

        @JavascriptInterface
        public boolean nativePaused() {
            return nativeVideo == null || nativeVideo.paused;
        }

        @JavascriptInterface
        public String nativeSubtitles() {
            return nativeVideo != null ? nativeVideo.subtitlesJson : "[]";
        }

        @JavascriptInterface
        public void nativeSetSubtitle(String id) {
            if (nativeVideo != null) nativeVideo.setSubtitle(id);
        }

        @JavascriptInterface
        public void exit() {
            handler.post(new Runnable() {
                @Override
                public void run() {
                    finish();
                }
            });
        }
    }
}
