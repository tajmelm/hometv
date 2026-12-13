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
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;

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
    /** Subtitles of the current film as JSON for the web app: [{id, label, lang, forced, on}]. */
    volatile String subtitlesJson = "[]";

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
            public void onTracksChanged(Tracks tracks) {
                subtitlesJson = describeSubtitles(tracks);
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
        SubtitleView subs = view.getSubtitleView();
        if (subs != null) {
            // white with a black outline, a little larger than the default: readable from the sofa
            subs.setStyle(new CaptionStyleCompat(Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT,
                    CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, null));
            subs.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * 1.15f);
            subs.setApplyEmbeddedStyles(false);
        }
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
                subtitlesJson = "[]";
                // every film starts with the stream's own choice; the web app picks the remembered language
                player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                        .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                        .build());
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

    private static String describeSubtitles(Tracks tracks) {
        JSONArray out = new JSONArray();
        try {
            for (int g = 0; g < tracks.getGroups().size(); g++) {
                Tracks.Group group = tracks.getGroups().get(g);
                if (group.getType() != C.TRACK_TYPE_TEXT) continue;
                for (int i = 0; i < group.length; i++) {
                    if (!group.isTrackSupported(i)) continue;
                    Format f = group.getTrackFormat(i);
                    String lang = f.language == null ? "" : f.language;
                    String label = f.label;
                    if (label == null || label.isEmpty()) {
                        label = lang.isEmpty() || "und".equals(lang)
                                ? "Untertitel " + (out.length() + 1)
                                : capital(new Locale(lang).getDisplayLanguage(Locale.GERMAN));
                    }
                    JSONObject t = new JSONObject();
                    t.put("id", g + ":" + i);
                    t.put("label", label);
                    t.put("lang", lang);
                    t.put("forced", (f.selectionFlags & C.SELECTION_FLAG_FORCED) != 0);
                    t.put("on", group.isTrackSelected(i));
                    out.put(t);
                }
            }
        } catch (Exception e) {
            return "[]";
        }
        return out.toString();
    }

    private static String capital(String s) {
        return s == null || s.isEmpty() ? "" : s.substring(0, 1).toUpperCase(Locale.GERMAN) + s.substring(1);
    }

    /** Show a subtitle ("group:track" from subtitlesJson) or switch them off (""). */
    void setSubtitle(final String id) {
        handler.post(new Runnable() {
            @Override
            public void run() {
                if (player == null || !active) return;
                if (id == null || id.isEmpty()) {
                    player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                            .build());
                    return;
                }
                try {
                    String[] p = id.split(":");
                    Tracks.Group group = player.getCurrentTracks().getGroups().get(Integer.parseInt(p[0]));
                    player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                            .setOverrideForType(new TrackSelectionOverride(group.getMediaTrackGroup(), Integer.parseInt(p[1])))
                            .build());
                } catch (Exception e) {
                    // tracks changed in between – ignore
                }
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
