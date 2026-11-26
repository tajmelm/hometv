import Hls from 'hls.js';

/**
 * One interface, several implementations:
 * - Html5Player (now): browser, VIDAA, Titan OS – <video> + hls.js
 * - AvPlayer (later): Samsung Tizen native player, handles MPEG-TS well
 * - AndroidBridgePlayer (later): native ExoPlayer in the Android wrapper
 */
export interface PlayerAdapter {
  readonly element: HTMLElement;
  /** startAt in seconds – used to resume films and episodes. */
  play(url: string, startAt?: number): void;
  stop(): void;
  seekBy(seconds: number): void;
  /** Absolute position in seconds. */
  seekTo(seconds: number): void;
  resume(): void;
  pause(): void;
  togglePause(): boolean;
  isPaused(): boolean;
  position(): number;
  duration(): number;
  onError(cb: (msg: string) => void): void;
  onEnded(cb: () => void): void;
  /**
   * Builds the add-on URL that re-encodes the sound (AAC) of a stream the TV shows without
   * sound (e.g. AC3/EAC3). vod = films/episodes: the conversion starts at a position (start)
   * and is restarted when seeking beyond what is converted. null switches it off.
   */
  setTranscoder?(fn: ((url: string, start?: number) => string | null) | null, vod?: boolean): void;
  /** Switch the current stream to / back from the converted sound. Returns the new state. */
  toggleTranscode?(): boolean;
}

/** Chromium counters – tell whether the TV actually decodes any sound. */
interface DecodeCounters {
  webkitAudioDecodedByteCount?: number;
  webkitVideoDecodedByteCount?: number;
}

export class Html5Player implements PlayerAdapter {
  readonly element: HTMLVideoElement;
  private hls: Hls | null = null;
  private current = '';
  private errorCb: (msg: string) => void = () => {};
  private endedCb: () => void = () => {};
  private transcoder: ((url: string, start?: number) => string | null) | null = null;
  private transcoding = false;
  /** films/episodes: converted stream starts at offset seconds; full length known before */
  private vod = false;
  private offset = 0;
  private knownDur = 0;
  private pendingStart = 0;
  private audioTimer = 0;

  constructor() {
    const v = document.createElement('video');
    v.className = 'video';
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.addEventListener('error', () => {
      if (!this.current) return;
      // The device cannot play this stream at all (e.g. raw MPEG-TS in an Android WebView):
      // let the add-on repackage it once before giving up.
      if (!this.transcoding && this.startTranscode()) return;
      this.errorCb('Stream kann hier nicht abgespielt werden');
    });
    v.addEventListener('ended', () => this.endedCb());
    this.element = v;
  }

  onError(cb: (msg: string) => void): void {
    this.errorCb = cb;
  }

  onEnded(cb: () => void): void {
    this.endedCb = cb;
  }

  setTranscoder(fn: ((url: string, start?: number) => string | null) | null, vod = false): void {
    this.transcoder = fn;
    this.vod = vod;
  }

  toggleTranscode(): boolean {
    if (!this.current) return this.transcoding;
    if (this.transcoding) {
      // back to the original stream
      const url = this.current;
      const at = this.vod ? this.position() : undefined;
      this.current = '';
      this.play(url, at);
      return false;
    }
    return this.startTranscode();
  }

  /** Hand the stream to the add-on, which passes the picture through and converts the sound to AAC. */
  private startTranscode(at?: number): boolean {
    if (!this.transcoder || !this.current) return false;
    const v = this.element;
    let url: string | null;
    if (this.vod) {
      if (at == null) at = this.transcoding ? this.position() : v.currentTime || this.pendingStart || 0;
      const d = this.duration();
      if (d > 0) this.knownDur = d;
      at = Math.max(0, Math.floor(at));
      url = this.transcoder(this.current, at);
      if (url) this.offset = at;
    } else {
      url = this.transcoder(this.current);
    }
    if (!url) return false;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    this.transcoding = true;
    v.muted = false;
    if (this.vod) {
      // Films/episodes come as MP4 with the picture untouched: the TV's own player decodes it
      // exactly as before (HEVC too), only the sound is new.
      v.src = url;
      v.play().catch(() => {});
      return true;
    }
    // The converted stream is plain H.264/AAC HLS: hls.js plays it everywhere with MSE
    // (Android WebViews have no native HLS); TVs without MSE use their own player.
    if (Hls && Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (_evt: unknown, data: { fatal: boolean; details: string }) => {
        if (!data.fatal || this.hls !== hls) return;
        hls.destroy();
        this.hls = null;
        v.src = url;
        v.play().catch(() => {});
      });
      hls.loadSource(url);
      hls.attachMedia(v);
      this.hls = hls;
    } else {
      v.src = url;
    }
    v.play().catch(() => {});
    return true;
  }

  /**
   * After the TV's own player took over: picture but no sound means the TV cannot decode the
   * audio codec. Chromium counts decoded bytes, so a few seconds of video without any audio
   * bytes is a reliable sign – then the add-on converts the sound.
   */
  private watchAudio(url: string): void {
    clearTimeout(this.audioTimer);
    if (!this.transcoder) return;
    const v = this.element;
    const check = () => {
      v.removeEventListener('playing', check);
      this.audioTimer = window.setTimeout(() => {
        const c = v as unknown as DecodeCounters;
        if (this.current !== url || this.transcoding || v.paused) return;
        if (typeof c.webkitAudioDecodedByteCount !== 'number') return; // TV does not tell
        if (c.webkitAudioDecodedByteCount === 0 && (c.webkitVideoDecodedByteCount || 0) > 0) this.startTranscode();
      }, 4000);
    };
    v.addEventListener('playing', check);
  }

  play(url: string, startAt?: number): void {
    const v = this.element;
    if (url === this.current) {
      if (startAt != null) this.seekTo(startAt);
      if (v.paused) v.play().catch(() => {});
      return;
    }
    this.stop();
    this.current = url;
    this.transcoding = false;
    this.offset = 0;
    this.knownDur = 0;
    this.pendingStart = startAt && startAt > 0 ? startAt : 0;
    v.muted = false;

    if (startAt && startAt > 0) {
      const seek = () => {
        v.removeEventListener('loadedmetadata', seek);
        try {
          v.currentTime = startAt;
        } catch (e) {
          /* not seekable */
        }
      };
      v.addEventListener('loadedmetadata', seek);
    }

    const isHls = /\.m3u8(\?|$)/i.test(url);
    if (isHls && Hls && Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30 });
      let triedNative = false;
      hls.on(Hls.Events.ERROR, (_evt: unknown, data: { fatal: boolean; details: string }) => {
        if (!data.fatal) return;
        // hls.js cannot demux every stream (e.g. HEVC or AC3 in MPEG-TS -> fragParsingError).
        // The TV's own player often can, so hand the URL to the <video> element once.
        if (this.hls === hls && !triedNative) {
          triedNative = true;
          hls.destroy();
          this.hls = null;
          v.muted = false;
          v.src = url;
          this.watchAudio(url);
          v.play().catch((e: unknown) => {
            if ((e as { name?: string })?.name !== 'NotAllowedError') return;
            v.muted = true;
            v.play().catch(() => {});
          });
          return;
        }
        this.errorCb('Stream-Fehler: ' + data.details);
      });
      hls.loadSource(url);
      hls.attachMedia(v);
      this.hls = hls;
    } else {
      // Native HLS (Safari, many TVs), progressive files (films, episodes) or MPEG-TS on TVs.
      v.src = url;
      this.watchAudio(url);
    }

    const p = v.play();
    if (p && typeof p.catch === 'function') {
      p.catch((e: unknown) => {
        // Only when autoplay with sound is blocked – an AbortError (e.g. after switching
        // to the TV's own player) must not leave the stream muted.
        if ((e as { name?: string })?.name !== 'NotAllowedError') return;
        v.muted = true;
        v.play().catch(() => {});
      });
    }
  }

  stop(): void {
    clearTimeout(this.audioTimer);
    this.transcoding = false;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    this.current = '';
    const v = this.element;
    v.removeAttribute('src');
    v.load();
  }

  seekTo(seconds: number): void {
    const d = this.duration();
    const t = Math.max(0, d > 0 ? Math.min(seconds, d - 1) : seconds);
    if (this.transcoding && this.vod) {
      // inside what is already loaded: jump there; otherwise convert from the new position
      const v = this.element;
      const rel = t - this.offset;
      for (let i = 0; i < v.buffered.length; i++) {
        if (rel >= v.buffered.start(i) && rel <= v.buffered.end(i) - 1) {
          v.currentTime = rel;
          return;
        }
      }
      this.startTranscode(t);
      return;
    }
    this.element.currentTime = t;
  }

  resume(): void {
    this.element.play().catch(() => {});
  }

  pause(): void {
    this.element.pause();
  }

  seekBy(seconds: number): void {
    this.seekTo(this.position() + seconds);
  }

  togglePause(): boolean {
    const v = this.element;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
    return v.paused;
  }

  isPaused(): boolean {
    return this.element.paused;
  }

  position(): number {
    const t = this.element.currentTime || 0;
    return this.transcoding && this.vod ? this.offset + t : t;
  }

  duration(): number {
    const d = this.element.duration;
    if (this.transcoding && this.vod) {
      if (this.knownDur > 0) return this.knownDur;
      return isFinite(d) && d > 0 ? this.offset + d : 0;
    }
    return isFinite(d) ? d : 0;
  }
}
