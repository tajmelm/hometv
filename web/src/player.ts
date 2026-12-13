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
  /** Subtitles the current stream offers (embedded in the file or listed in the HLS playlist). */
  subtitleTracks?(): SubtitleTrack[];
  /** id of the subtitle shown, '' = off. */
  subtitle?(): string;
  /** Show a subtitle ('' switches them off). */
  setSubtitle?(id: string): void;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  /** language code as the stream names it, e.g. 'de', 'ger', 'en' */
  lang: string;
  forced?: boolean;
}

/** German name of a language code ('de', 'ger', 'eng' …); unknown codes in capitals. */
export function langName(code: string): string {
  const c = (code || '').toLowerCase().split(/[-_]/)[0];
  const three: Record<string, string> = {
    ger: 'de', deu: 'de', eng: 'en', fre: 'fr', fra: 'fr', ita: 'it', spa: 'es', tur: 'tr', pol: 'pl', rus: 'ru',
    dut: 'nl', nld: 'nl', por: 'pt', cze: 'cs', ces: 'cs', slo: 'sk', slk: 'sk', slv: 'sl', hun: 'hu', hrv: 'hr',
    srp: 'sr', bos: 'bs', ara: 'ar', gre: 'el', ell: 'el', swe: 'sv', dan: 'da', nor: 'no', fin: 'fi', jpn: 'ja',
    kor: 'ko', chi: 'zh', zho: 'zh', rum: 'ro', ron: 'ro', bul: 'bg', ukr: 'uk', heb: 'he', hin: 'hi',
  };
  const k = three[c] || c;
  if (!k || k === 'und') return '';
  try {
    const DN = (Intl as unknown as { DisplayNames?: new (l: string[], o: { type: string }) => { of(x: string): string } }).DisplayNames;
    if (DN) {
      const n = new DN(['de'], { type: 'language' }).of(k);
      if (n && n.toLowerCase() !== k) return n.charAt(0).toUpperCase() + n.slice(1);
    }
  } catch (e) {
    /* old TV browser */
  }
  return k.toUpperCase();
}

/** Two subtitle language codes name the same language ('ger' = 'de'). */
export function sameLang(a: string, b: string): boolean {
  if (!a || !b) return false;
  return langName(a).toLowerCase() === langName(b).toLowerCase();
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
      // exactly as before (HEVC too), only the sound is new. The element is emptied first –
      // swapping the source of a running video left the sound slightly behind after seeking.
      v.removeAttribute('src');
      v.load();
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

  subtitleTracks(): SubtitleTrack[] {
    const hls = this.hls;
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      return (hls.subtitleTracks as { name?: string; lang?: string; forced?: boolean }[]).map((t, i: number) => ({
        id: 'h' + i,
        lang: t.lang || '',
        label: t.name || langName(t.lang || '') || 'Untertitel ' + (i + 1),
        forced: !!t.forced,
      }));
    }
    const out: SubtitleTrack[] = [];
    const tt = this.element.textTracks;
    for (let i = 0; tt && i < tt.length; i++) {
      const t = tt[i];
      if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
      out.push({ id: 'n' + i, lang: t.language || '', label: t.label || langName(t.language || '') || 'Untertitel ' + (out.length + 1) });
    }
    return out;
  }

  subtitle(): string {
    const hls = this.hls;
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      return hls.subtitleTrack >= 0 && hls.subtitleDisplay ? 'h' + hls.subtitleTrack : '';
    }
    const tt = this.element.textTracks;
    for (let i = 0; tt && i < tt.length; i++) if (tt[i].mode === 'showing') return 'n' + i;
    return '';
  }

  setSubtitle(id: string): void {
    const hls = this.hls;
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      if (!id) {
        hls.subtitleTrack = -1;
        hls.subtitleDisplay = false;
      } else {
        hls.subtitleDisplay = true;
        hls.subtitleTrack = +id.slice(1);
      }
      return;
    }
    const tt = this.element.textTracks;
    for (let i = 0; tt && i < tt.length; i++) {
      const t = tt[i];
      if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
      t.mode = id === 'n' + i ? 'showing' : 'disabled';
    }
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
      // Always convert anew from the new position: jumping inside the streamed MP4 lets
      // many TV players lose the sync between picture and sound.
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

/** window.HomeTVAndroid of the Android app (from the version with ExoPlayer). */
interface NativeBridge {
  nativePlay(url: string, startMs: number, userAgent: string): void;
  nativeStop(): void;
  nativePause(): void;
  nativeResume(): void;
  nativeSeek(ms: number): void;
  nativePosition(): number;
  nativeDuration(): number;
  nativePaused(): boolean;
  /** from app version 1.0.9: JSON list of the film's subtitles */
  nativeSubtitles?(): string;
  nativeSetSubtitle?(id: string): void;
}

export function nativeBridge(): NativeBridge | null {
  const b = (window as unknown as { HomeTVAndroid?: Partial<NativeBridge> }).HomeTVAndroid;
  return b && typeof b.nativePlay === 'function' ? (b as NativeBridge) : null;
}

/**
 * Android app: films and episodes play in the app's native player (ExoPlayer), which handles
 * Dolby sound, HEVC and seeking like TiviMate. Live TV keeps the <video> element.
 * If the native player fails, the film falls back to the <video> element (with sound conversion).
 */
export class HybridPlayer implements PlayerAdapter {
  readonly element: HTMLElement;
  private readonly html = new Html5Player();
  private native = false;
  private vod = false;
  private url = '';
  private errorCb: (msg: string) => void = () => {};
  private endedCb: () => void = () => {};

  constructor(private readonly bridge: NativeBridge) {
    this.element = this.html.element;
    this.html.onError((m) => this.errorCb(m));
    this.html.onEnded(() => this.endedCb());
    (window as unknown as { __hometvNative?: (type: string, data: string) => void }).__hometvNative = (type) => {
      if (!this.native) return;
      if (type === 'ended') this.endedCb();
      else if (type === 'error') {
        // e.g. a format the TV cannot decode: try the web player with sound conversion instead
        const at = this.position();
        const url = this.url;
        this.leaveNative();
        this.html.play(url, at > 0 ? at : undefined);
      }
    };
  }

  private setLayer(on: boolean): void {
    document.documentElement.classList.toggle('native-video', on);
  }

  private leaveNative(): void {
    if (!this.native) return;
    this.native = false;
    this.bridge.nativeStop();
    this.setLayer(false);
  }

  setTranscoder(fn: ((url: string, start?: number) => string | null) | null, vod = false): void {
    this.vod = vod;
    this.html.setTranscoder(fn, vod);
  }

  toggleTranscode(): boolean {
    return this.native ? false : this.html.toggleTranscode();
  }

  onError(cb: (msg: string) => void): void {
    this.errorCb = cb;
  }

  onEnded(cb: () => void): void {
    this.endedCb = cb;
  }

  play(url: string, startAt?: number): void {
    if (!this.vod) {
      this.leaveNative();
      this.html.play(url, startAt);
      return;
    }
    if (this.native && url === this.url) {
      if (startAt != null) this.seekTo(startAt);
      else this.resume();
      return;
    }
    this.html.stop();
    this.native = true;
    this.url = url;
    this.setLayer(true);
    this.bridge.nativePlay(url, Math.max(0, Math.round((startAt || 0) * 1000)), navigator.userAgent);
  }

  private nativeSubs(): { list: SubtitleTrack[]; on: string } {
    const empty = { list: [] as SubtitleTrack[], on: '' };
    if (!this.bridge.nativeSubtitles) return empty;
    try {
      const raw = JSON.parse(this.bridge.nativeSubtitles() || '[]') as { id: string; label: string; lang: string; forced?: boolean; on?: boolean }[];
      const list = raw.map((t) => ({ id: t.id, lang: t.lang || '', forced: !!t.forced, label: t.label || langName(t.lang) || 'Untertitel' }));
      const sel = raw.find((t) => t.on);
      return { list, on: sel ? sel.id : '' };
    } catch (e) {
      return empty;
    }
  }

  subtitleTracks(): SubtitleTrack[] {
    return this.native ? this.nativeSubs().list : this.html.subtitleTracks();
  }

  subtitle(): string {
    return this.native ? this.nativeSubs().on : this.html.subtitle();
  }

  setSubtitle(id: string): void {
    if (!this.native) return this.html.setSubtitle(id);
    if (this.bridge.nativeSetSubtitle) this.bridge.nativeSetSubtitle(id);
  }

  stop(): void {
    this.leaveNative();
    this.url = '';
    this.html.stop();
  }

  seekTo(seconds: number): void {
    if (!this.native) return this.html.seekTo(seconds);
    const d = this.duration();
    const t = Math.max(0, d > 0 ? Math.min(seconds, d - 1) : seconds);
    this.bridge.nativeSeek(Math.round(t * 1000));
  }

  seekBy(seconds: number): void {
    if (!this.native) return this.html.seekBy(seconds);
    this.seekTo(this.position() + seconds);
  }

  resume(): void {
    if (this.native) this.bridge.nativeResume();
    else this.html.resume();
  }

  pause(): void {
    if (this.native) this.bridge.nativePause();
    else this.html.pause();
  }

  togglePause(): boolean {
    if (!this.native) return this.html.togglePause();
    if (this.bridge.nativePaused()) {
      this.bridge.nativeResume();
      return false;
    }
    this.bridge.nativePause();
    return true;
  }

  isPaused(): boolean {
    return this.native ? this.bridge.nativePaused() : this.html.isPaused();
  }

  position(): number {
    return this.native ? this.bridge.nativePosition() / 1000 : this.html.position();
  }

  duration(): number {
    return this.native ? this.bridge.nativeDuration() / 1000 : this.html.duration();
  }
}
