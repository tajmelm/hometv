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
  setTranscoder?(fn: ((url: string, start?: number, extra?: string) => string | null) | null, vod?: boolean): void;
  /** Address of the subtitle text the add-on extracts for a film stream (sid, bytes already fetched). */
  setSubtitleSource?(fn: ((sid: string, from: number) => string | null) | null, info?: ((url: string) => string | null) | null): void;
  onSubtitleNote?(cb: (msg: string) => void): void;
  /** player events for the add-on log (troubleshooting) */
  onDebug?(cb: (msg: string) => void): void;
  /** films: may the device try a file itself before the add-on converts it? */
  setDirectCheck?(fn: ((url: string) => boolean) | null): void;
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
  /** for the hard of hearing (describes sounds too) */
  sdh?: boolean;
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

/** English name of a language code (titles in files are mostly English: "German"). */
function langNameEn(code: string): string {
  try {
    const DN = (Intl as unknown as { DisplayNames?: new (l: string[], o: { type: string }) => { of(x: string): string } }).DisplayNames;
    const de = langName(code);
    if (!DN || !de) return '';
    const map: Record<string, string> = {};
    const c = (code || '').toLowerCase().split(/[-_]/)[0];
    const k = c.length === 3 ? '' : c;
    if (k) return new DN(['en'], { type: 'language' }).of(k) || '';
    // three-letter codes: find the two-letter one with the same German name
    for (const two of ['de', 'en', 'fr', 'es', 'it', 'el', 'cs', 'nl', 'pt', 'sk', 'sl', 'hu', 'hr', 'tr', 'pl', 'ru', 'ar', 'he', 'hi', 'ja', 'ko', 'zh', 'da', 'fi', 'sv', 'no', 'ro', 'bg', 'uk', 'ca', 'eu', 'gl', 'id', 'kn', 'ml', 'ta', 'te', 'th', 'vi', 'ms', 'fil'])
      map[langName(two)] = two;
    return map[de] ? new DN(['en'], { type: 'language' }).of(map[de]) || '' : '';
  } catch (e) {
    return '';
  }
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
  private transcoder: ((url: string, start?: number, extra?: string) => string | null) | null = null;
  private subSource: ((sid: string, from: number) => string | null) | null = null;
  private subInfoSource: ((url: string) => string | null) | null = null;
  /** names of the subtitles as the file states them (from the add-on) */
  private subInfo: { lang: string; title: string; forced: boolean; sdh: boolean }[] = [];
  private subInfoFor = '';
  private subNote: (msg: string) => void = () => {};
  private dbg: (msg: string) => void = () => {};
  /** subtitles extracted by the add-on (TVs that list the tracks of a film but never draw them) */
  private ext: { k: number; sid: string; cues: { s: number; e: number; t: string }[]; next: number; state: string; busy: boolean; polled: number } | null = null;
  private subCache: SubtitleTrack[] = [];
  /** converted only for the subtitles: picture and sound stay untouched */
  private subOnly = false;
  private transcoding = false;
  /** films/episodes: converted stream starts at offset seconds; full length known before */
  private vod = false;
  private offset = 0;
  private knownDur = 0;
  private pendingStart = 0;
  /** films: may the device try this file itself? (null = always) */
  private directFirst: ((url: string) => boolean) | null = null;
  private startTimer = 0;
  private audioTimer = 0;
  private subId = '';
  private subEl: HTMLDivElement | null = null;
  private subText = '';
  private subTimer = 0;
  private subSeen = false;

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
      if (!this.transcoding) this.dbg('Videofehler ' + (v.error ? v.error.code : 0) + ' direkt – versuche Add-on');
      if (!this.transcoding && this.startTranscode()) return;
      const code = v.error ? v.error.code : 0;
      this.dbg('Videofehler ' + code + ' ' + ((v.error && v.error.message) || '') + (this.transcoding ? ' (über Add-on)' : ' (direkt)') + ' bei ' + Math.round(v.currentTime || 0) + ' s');
      this.errorCb('Stream kann hier nicht abgespielt werden' + (code ? ' (Fehler ' + code + (this.transcoding ? ', Add-on' : '') + ')' : ''));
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

  setTranscoder(fn: ((url: string, start?: number, extra?: string) => string | null) | null, vod = false): void {
    this.transcoder = fn;
    this.vod = vod;
  }

  setSubtitleSource(fn: ((sid: string, from: number) => string | null) | null, info?: ((url: string) => string | null) | null): void {
    this.subSource = fn;
    this.subInfoSource = info || null;
  }

  private loadSubInfo(): void {
    const cur = this.current;
    if (!this.subInfoSource || !cur || this.subInfoFor === cur) return;
    const url = this.subInfoSource(cur);
    if (!url) return;
    this.subInfoFor = cur;
    const req = new XMLHttpRequest();
    req.open('GET', url);
    req.timeout = 10000;
    req.onloadend = () => {
      if (this.current !== cur) return;
      try {
        const r = JSON.parse(req.responseText) as { subs?: { lang: string; title: string; forced: boolean; sdh: boolean }[]; duration?: number };
        // the length of the film: a converted stream does not tell it (e.g. HLS on the iPad)
        if (r.duration && r.duration > 0 && !this.knownDur) this.knownDur = r.duration;
        if (r.subs && r.subs.length) this.subInfo = r.subs;
        else if (!r.duration) this.subInfoFor = ''; // not known yet – ask again later
      } catch (e) {
        this.subInfoFor = '';
      }
    };
    req.send();
  }

  onSubtitleNote(cb: (msg: string) => void): void {
    this.subNote = cb;
  }

  onDebug(cb: (msg: string) => void): void {
    this.dbg = cb;
  }

  setDirectCheck(fn: ((url: string) => boolean) | null): void {
    this.directFirst = fn;
  }

  /** Troubleshooting: the first player events of a converted film go to the add-on log. */
  private traceEvents(): void {
    const v = this.element;
    const seen: Record<string, boolean> = {};
    const names = ['loadedmetadata', 'loadeddata', 'canplay', 'playing', 'waiting', 'stalled', 'error', 'pause', 'emptied'];
    const t0 = Date.now();
    const on = (e: Event) => {
      if (seen[e.type] || Date.now() - t0 > 60000) return;
      seen[e.type] = true;
      this.dbg(
        'Video ' + e.type + ' nach ' + Math.round((Date.now() - t0) / 100) / 10 + ' s: ready ' + v.readyState + ', net ' + v.networkState +
          ', Zeit ' + Math.round((v.currentTime || 0) * 10) / 10 + ', ' + v.videoWidth + 'x' + v.videoHeight +
          (v.error ? ', Fehler ' + v.error.code + ' ' + (v.error.message || '') : ''),
      );
    };
    names.forEach((n) => v.addEventListener(n, on));
    window.setTimeout(() => names.forEach((n) => v.removeEventListener(n, on)), 61000);
  }

  /** A film that neither plays nor fails (some players just keep loading): after 12 s use the add-on. */
  private watchStart(url: string): void {
    clearTimeout(this.startTimer);
    this.startTimer = window.setTimeout(() => {
      const v = this.element;
      if (this.current !== url || this.transcoding || !this.transcoder) return;
      if (v.readyState >= 2 || (v.currentTime || 0) > 0.5) return;
      this.dbg('Film lädt nicht (readyState ' + v.readyState + ') – versuche Add-on');
      this.startTranscode(this.pendingStart);
    }, 12000);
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
      let extra = '';
      if (this.ext) {
        // a new stream = new subtitle file, its times count from this start
        this.ext.sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        this.ext.cues = [];
        this.ext.next = 0;
        this.ext.state = '';
        this.ext.polled = 0;
        extra = '&sub=' + this.ext.k + '&sid=' + this.ext.sid + (this.subOnly ? '&keep=1' : '');
      }
      url = this.transcoder(this.current, at, extra);
      // the add-on knows the length and the subtitle names once it has started the stream
      window.setTimeout(() => this.loadSubInfo(), 4000);
      this.dbg('Film über Add-on ab ' + at + ' s' + (extra ? ' mit Untertitel-Spur ' + (this.ext ? this.ext.k : '?') : ''));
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
      this.traceEvents();
      v.src = url;
      v.play().catch((e: unknown) => this.dbg('play() abgelehnt: ' + ((e as { name?: string })?.name || e)));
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
        if (c.webkitAudioDecodedByteCount === 0 && (c.webkitVideoDecodedByteCount || 0) > 0) {
          this.dbg('kein Ton dekodiert – Ton-Umwandlung über Add-on');
          this.startTranscode();
        }
      }, 4000);
    };
    v.addEventListener('playing', check);
  }

  subtitleTracks(): SubtitleTrack[] {
    const hls = this.hls;
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      return (hls.subtitleTracks as { name?: string; lang?: string; forced?: boolean; characteristics?: string }[]).map((t, i: number) => ({
        id: 'h' + i,
        lang: t.lang || '',
        label: t.name || langName(t.lang || '') || 'Untertitel ' + (i + 1),
        forced: !!t.forced,
        sdh: /describes-music-and-sound|transcribes-spoken-dialog/.test(t.characteristics || ''),
      }));
    }
    const out: SubtitleTrack[] = [];
    const tt = this.element.textTracks;
    for (let i = 0; tt && i < tt.length; i++) {
      const t = tt[i];
      if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
      out.push({
        id: 'n' + i,
        lang: t.language || '',
        label: t.label || langName(t.language || '') || 'Untertitel ' + (out.length + 1),
        sdh: t.kind === 'captions',
      });
    }
    // the converted stream has no subtitle tracks of its own: keep the list of the original
    if (out.length) this.subCache = out.map((t) => ({ ...t }));
    const list = out.length ? out : this.transcoding ? this.subCache.map((t) => ({ ...t })) : out;
    // the file's own names („Forced“, „SDH“, „Vollständig“ …) when the add-on knows them
    // (TVs sometimes list only the first tracks: the file's list may be longer)
    if (
      list.length &&
      this.subInfo.length >= list.length &&
      list.every((t, i) => !t.lang || !this.subInfo[i].lang || sameLang(t.lang, this.subInfo[i].lang))
    ) {
      list.forEach((t, i) => {
        const f = this.subInfo[i];
        t.forced = f.forced || /forced|erzwungen/i.test(f.title);
        t.sdh = f.sdh || /sdh|hörgesch|hearing|\bcc\b/i.test(f.title);
        const base = langName(f.lang || t.lang) || t.label;
        // "German (Forced)", "English (SDH)": the flags are shown in German anyway, the
        // English language name adds nothing – keep only real extra names ("Kommentar" …)
        const extra = (f.title || '')
          .replace(/\(?\b(forced|sdh|cc|full|vollständig)\b\)?/gi, '')
          .replace(/[()\[\]]/g, '')
          .trim();
        const sameName = !extra || extra.toLowerCase() === base.toLowerCase() || extra.toLowerCase() === langNameEn(f.lang || t.lang).toLowerCase();
        t.label = sameName ? base : base + ' – ' + extra;
      });
    }
    return list;
  }

  subtitle(): string {
    return this.subId;
  }

  /**
   * The subtitles are drawn by the app itself: many TV browsers (e.g. VIDAA) list the tracks of
   * a film but never draw them. The chosen track is set to 'hidden' – its cues still arrive –
   * and the current lines are shown in a box above the picture.
   */
  setSubtitle(id: string): void {
    this.subId = id;
    this.dbg('Untertitel ' + (id || 'aus') + ' (' + this.subtitleTracks().length + ' Spuren, ' + (this.transcoding ? 'über Add-on' : 'direkt') + ')');
    const hls = this.hls;
    if (hls && hls.subtitleTracks && hls.subtitleTracks.length) {
      hls.subtitleDisplay = false;
      hls.subtitleTrack = id ? +id.slice(1) : -1;
    } else {
      const tt = this.element.textTracks;
      for (let i = 0; tt && i < tt.length; i++) {
        const t = tt[i];
        if (t.kind !== 'subtitles' && t.kind !== 'captions') continue;
        t.mode = 'disabled';
      }
      const k = this.subtitleTracks().findIndex((t) => t.id === id);
      if (id && k >= 0 && this.vod && this.transcoder && this.subSource) {
        // Films: the add-on reads the subtitle text out of the file while it streams the
        // film – many TVs list the tracks but never hand over their text.
        if (!this.ext || this.ext.k !== k) {
          if (!this.transcoding) this.subOnly = true;
          this.ext = { k, sid: '', cues: [], next: 0, state: '', busy: false, polled: 0 };
          this.startTranscode();
        }
      } else {
        this.ext = null;
        if (!id && this.subOnly && this.transcoding) {
          // converted only for the subtitles: back to the original stream
          this.subOnly = false;
          this.toggleTranscode();
          return;
        }
        if (id && tt) {
          const t = tt[+id.slice(1)];
          if (t) t.mode = 'hidden';
        }
      }
    }
    this.subText = '\u0000';
    this.subSeen = false;
    clearInterval(this.subTimer);
    if (id) this.subTimer = window.setInterval(() => this.drawSubtitle(), 200);
    this.drawSubtitle();
  }

  /** Has the TV delivered any text for the chosen subtitle yet? null = cannot tell. */
  subtitleHasText(): boolean | null {
    if (this.ext) return this.ext.state === 'error' ? null : this.ext.cues.length > 0 || this.subSeen;
    const t = this.activeSubTrack();
    if (!t) return null;
    return !!(t.cues && t.cues.length) || this.subSeen;
  }

  private activeSubTrack(): TextTrack | null {
    if (!this.subId) return null;
    const tt = this.element.textTracks;
    if (!tt) return null;
    if (this.subId.charAt(0) === 'n') return tt[+this.subId.slice(1)] || null;
    // hls.js: the selected subtitle track is the one it keeps 'hidden'
    for (let i = 0; i < tt.length; i++) {
      const t = tt[i];
      if ((t.kind === 'subtitles' || t.kind === 'captions') && t.mode !== 'disabled') return t;
    }
    return null;
  }

  private pollExt(): void {
    this.loadSubInfo();
    const x = this.ext;
    if (!x || !x.sid || x.busy || !this.subSource || x.state === 'error') return;
    const now = Date.now();
    if (now - x.polled < (x.state === 'done' ? 30000 : 1500)) return;
    x.polled = now;
    const url = this.subSource(x.sid, x.next);
    if (!url) return;
    x.busy = true;
    const sid = x.sid;
    const req = new XMLHttpRequest();
    req.open('GET', url);
    req.timeout = 10000;
    req.onloadend = () => {
      x.busy = false;
      if (this.ext !== x || x.sid !== sid || req.status !== 200) return;
      let r: { text?: string; next?: number; state?: string };
      try {
        r = JSON.parse(req.responseText);
      } catch (e) {
        return;
      }
      if (r.state === 'error' && x.state !== 'error') this.subNote('Diese Untertitel sind Bilder und lassen sich hier leider nicht anzeigen');
      x.state = r.state || '';
      if (typeof r.next === 'number') x.next = r.next;
      parseVtt(r.text || '', x.cues);
    };
    req.send();
  }

  private drawSubtitle(): void {
    if (this.ext && this.subId) {
      this.pollExt();
      const now = this.element.currentTime || 0;
      const lines = this.ext.cues.filter((c) => c.s <= now && now < c.e).map((c) => c.t);
      if (lines.length) this.subSeen = true;
      return this.showSubText(lines.join('\n'));
    }
    const t = this.activeSubTrack();
    let text = '';
    if (t) {
      if (t.mode === 'disabled') t.mode = 'hidden';
      const cues = t.activeCues;
      const lines: string[] = [];
      for (let i = 0; cues && i < cues.length; i++) {
        const c = cues[i] as TextTrackCue & { text?: string };
        if (c.text) lines.push(c.text);
      }
      text = lines.join('\n');
      if (text) this.subSeen = true;
    }
    this.showSubText(text);
  }

  private showSubText(text: string): void {
    if (text === this.subText) return;
    this.subText = text;
    let el = this.subEl;
    if (!el) {
      const parent = this.element.parentElement;
      if (!parent) return;
      el = document.createElement('div');
      el.className = 'subs';
      parent.insertBefore(el, this.element.nextSibling);
      this.subEl = el;
    }
    // keep <i>/<b>/<u>, drop everything else (ASS/VTT tags, positions)
    const safe = text
      .replace(/\{[^}]*\}/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/&lt;(\/?)([ibu])&gt;/gi, '<$1$2>')
      .replace(/&lt;[^&]*&gt;/g, '')
      .replace(/\\N/g, '\n');
    el.innerHTML = safe
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => '<span>' + l + '</span>')
      .join('<br>');
    el.style.display = safe.trim() ? '' : 'none';
  }

  private clearSubtitle(): void {
    clearInterval(this.subTimer);
    this.subId = '';
    this.ext = null;
    this.subText = '';
    if (this.subEl) {
      this.subEl.innerHTML = '';
      this.subEl.style.display = 'none';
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
    this.subCache = [];
    this.subOnly = false;
    this.subInfo = [];
    this.subInfoFor = '';
    this.transcoding = false;
    this.offset = 0;
    this.knownDur = 0;
    this.pendingStart = startAt && startAt > 0 ? startAt : 0;
    v.muted = false;

    if (startAt && startAt > 0) {
      const seek = () => {
        v.removeEventListener('loadedmetadata', seek);
        // the converted stream already starts at this position (its time counts from there)
        if (this.transcoding) return;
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
    } else if (this.vod && this.directFirst && !this.directFirst(url) && this.transcoder) {
      // the device cannot play this file itself (e.g. MKV on iPad): straight to the add-on
      this.dbg('Film direkt über Add-on (Format hier nicht abspielbar)');
      this.startTranscode(this.pendingStart);
      return;
    } else {
      // Native HLS (Safari, many TVs), progressive files (films, episodes) or MPEG-TS on TVs.
      v.src = url;
      this.watchAudio(url);
    }
    if (this.vod) this.watchStart(url);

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
    clearTimeout(this.startTimer);
    clearTimeout(this.audioTimer);
    this.clearSubtitle();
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

  setTranscoder(fn: ((url: string, start?: number, extra?: string) => string | null) | null, vod = false): void {
    this.vod = vod;
    this.html.setTranscoder(fn, vod);
  }
  setSubtitleSource(fn: ((sid: string, from: number) => string | null) | null, info?: ((url: string) => string | null) | null): void {
    this.html.setSubtitleSource(fn, info);
  }

  onSubtitleNote(cb: (msg: string) => void): void {
    this.html.onSubtitleNote(cb);
  }

  onDebug(cb: (msg: string) => void): void {
    this.html.onDebug(cb);
  }

  setDirectCheck(fn: ((url: string) => boolean) | null): void {
    this.html.setDirectCheck(fn);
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

/** Adds the cues of a piece of WebVTT text (whole cues only) to list. */
function parseVtt(text: string, list: { s: number; e: number; t: string }[]): void {
  const time = (x: string): number => {
    const p = x.trim().split(':').map(parseFloat);
    let v = 0;
    for (let i = 0; i < p.length; i++) v = v * 60 + (p[i] || 0);
    return v;
  };
  const blocks = text.replace(/\r/g, '').split(/\n\n+/);
  for (let b = 0; b < blocks.length; b++) {
    const lines = blocks[b].split('\n');
    const i = lines.findIndex((l) => l.indexOf('-->') > 0);
    if (i < 0) continue;
    const m = lines[i].split('-->');
    const st = time(m[0]);
    const en = time((m[1] || '').trim().split(/\s+/)[0]);
    const t = lines.slice(i + 1).join('\n').trim();
    if (t && en > st) list.push({ s: st, e: en, t });
  }
}
