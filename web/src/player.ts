import Hls from 'hls.js';

/**
 * One interface, several implementations:
 * - Html5Player (now): browser, VIDAA, Titan OS – <video> + hls.js
 * - AvPlayer (later): Samsung Tizen native player, handles MPEG-TS well
 * - AndroidBridgePlayer (later): native ExoPlayer in the Android wrapper
 */
export interface PlayerAdapter {
  readonly element: HTMLElement;
  play(url: string): void;
  stop(): void;
  onError(cb: (msg: string) => void): void;
}

export class Html5Player implements PlayerAdapter {
  readonly element: HTMLVideoElement;
  private hls: Hls | null = null;
  private current = '';
  private errorCb: (msg: string) => void = () => {};

  constructor() {
    const v = document.createElement('video');
    v.className = 'video';
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.addEventListener('error', () => {
      if (this.current) this.errorCb('Stream kann hier nicht abgespielt werden');
    });
    this.element = v;
  }

  onError(cb: (msg: string) => void): void {
    this.errorCb = cb;
  }

  play(url: string): void {
    if (url === this.current) return;
    this.stop();
    this.current = url;
    const v = this.element;
    v.muted = false;

    const isHls = /\.m3u8(\?|$)/i.test(url);
    if (isHls && Hls && Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30 });
      hls.on(Hls.Events.ERROR, (_evt: unknown, data: { fatal: boolean; details: string }) => {
        if (data.fatal) this.errorCb('Stream-Fehler: ' + data.details);
      });
      hls.loadSource(url);
      hls.attachMedia(v);
      this.hls = hls;
    } else {
      // Native HLS (Safari, many TVs) or progressive / MPEG-TS on TVs that support it.
      v.src = url;
    }

    const p = v.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Autoplay with sound blocked – start muted instead.
        v.muted = true;
        v.play().catch(() => {});
      });
    }
  }

  stop(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    this.current = '';
    const v = this.element;
    v.removeAttribute('src');
    v.load();
  }
}
