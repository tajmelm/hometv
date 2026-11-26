package at.hometv.app;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;

/**
 * Native player (ExoPlayer) for films and episodes.
 *
 * The WebView's own player cannot decode Dolby sound (AC3/EAC3). ExoPlayer hands it to the
 * TV's decoder or passes it through to the TV/receiver, like TiviMate does. The video is drawn
 * underneath the (then transparent) WebView, so the web app's controls stay on top.
 *
 * All calls from JavaScript arrive on the JavaBridge thread: commands are posted to the main
 * thread, position/duration/paused are read from fields refreshed four times a second.
 */
final class NativeVideo {
    interface Events {
        void onEvent(String type, String data);
    }

    private final Activity activity;
    private final FrameLayout root;
    private final Events events;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private ExoPlayer player;
    private PlayerView view;
    private String userAgent = "";

    volatile long positionMs;
    volatile long durationMs;
    volatile boolean paused = true;
    volatile boolean active;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (player == null || !active) return;
            positionMs = Math.max(0, player.getCurrentPosition());
            long d = player.getDuration();
            durationMs = d == C.TIME_UNSET ? 0 : d;
            paused = !player.getPlayWhenReady();
            handler.postDelayed(this, 250);
        }
    };

    NativeVideo(Activity activity, FrameLayout root, Events events) {
        this.activity = activity;
        this.root = root;
        this.events = events;
    }

    private void ensure(String ua) {
        if (player != null && ua.equals(userAgent)) return;
        release();
        userAgent = ua;
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(ua.isEmpty() ? null : ua)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(30000);
        DefaultExtractorsFactory extractors = new DefaultExtractorsFactory()
                .setConstantBitrateSeekingEnabled(true)
                .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES
                        | DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS);
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(activity)
                .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(activity, renderers)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(http, extractors))
                .build();
        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED && active) events.onEvent("ended", "");
                if (state == Player.STATE_READY && active) events.onEvent("ready", "");
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (active) events.onEvent("error", error.getErrorCodeName());
            }
        });

        view = new PlayerView(activity);
        view.setUseController(false);
        view.setFocusable(false);
        view.setFocusableInTouchMode(false);
        view.setShutterBackgroundColor(Color.BLACK);
        view.setBackgroundColor(Color.BLACK);
        view.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        view.setKeepScreenOn(true);
        view.setPlayer(player);
        view.setVisibility(View.GONE);
        root.addView(view, 0, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    void play(final String url, final long startMs, final String ua) {
        handler.post(new Runnable() {
            @Override
            public void run() {
                ensure(ua == null ? "" : ua);
                active = true;
                positionMs = startMs;
                durationMs = 0;
                paused = false;
                view.setVisibility(View.VISIBLE);
                player.setMediaItem(MediaItem.fromUri(Uri.parse(url)), Math.max(0, startMs));
                player.prepare();
                player.setPlayWhenReady(true);
                handler.removeCallbacks(tick);
                handler.post(tick);
            }
        });
    }

    void stop() {
        handler.post(new Runnable() {
            @Override
            public void run() {
                active = false;
                paused = true;
                positionMs = 0;
                durationMs = 0;
                handler.removeCallbacks(tick);
                if (player != null) {
                    player.stop();
                    player.clearMediaItems();
                }
                if (view != null) view.setVisibility(View.GONE);
            }
        });
    }

    void setPaused(final boolean pause) {
        paused = pause;
        handler.post(new Runnable() {
            @Override
            public void run() {
                if (player != null && active) player.setPlayWhenReady(!pause);
            }
        });
    }

    void seek(final long ms) {
        positionMs = Math.max(0, ms);
        handler.post(new Runnable() {
            @Override
            public void run() {
                if (player != null && active) player.seekTo(Math.max(0, ms));
            }
        });
    }

    /** Activity goes to the background: stop sound and picture. */
    void pauseForBackground() {
        if (player != null && active) {
            player.setPlayWhenReady(false);
            paused = true;
        }
    }

    void release() {
        handler.removeCallbacks(tick);
        active = false;
        if (player != null) {
            player.release();
            player = null;
        }
        if (view != null) {
            root.removeView(view);
            view = null;
        }
    }
}
