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
   * Live TV only: builds the add-on URL that re-encodes the sound (AAC) of a stream the TV
   * shows without sound (e.g. AC3/EAC3). null switches it off (films, episodes).
   */
  setTranscoder?(fn: ((url: string) => string | null) | null): void;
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
  private transcoder: ((url: string) => string | null) | null = null;
  private transcoding = false;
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

  setTranscoder(fn: ((url: string) => string | null) | null): void {
    this.transcoder = fn;
  }

  toggleTranscode(): boolean {
    if (!this.current) return this.transcoding;
    if (this.transcoding) {
      // back to the original stream
      const url = this.current;
      this.current = '';
      this.play(url);
      return false;
    }
    return this.startTranscode();
  }

  /** Hand the stream to the add-on, which passes the picture through and converts the sound to AAC. */
  private startTranscode(): boolean {
    const url = this.transcoder && this.current ? this.transcoder(this.current) : null;
    if (!url) return false;
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    this.transcoding = true;
    const v = this.element;
    v.muted = false;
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
      if (startAt != null) v.currentTime = startAt;
      if (v.paused) v.play().catch(() => {});
      return;
    }
    this.stop();
    this.current = url;
    this.transcoding = false;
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
    const t = d > 0 ? Math.min(seconds, d - 1) : seconds;
    this.element.currentTime = Math.max(0, t);
  }

  resume(): void {
    this.element.play().catch(() => {});
  }

  pause(): void {
    this.element.pause();
  }

  seekBy(seconds: number): void {
    const v = this.element;
    const d = this.duration();
    let t = v.currentTime + seconds;
    if (d > 0) t = Math.min(t, d - 1);
    v.currentTime = Math.max(0, t);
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
    return this.element.currentTime || 0;
  }

  duration(): number {
    const d = this.element.duration;
    return isFinite(d) ? d : 0;
  }
}
