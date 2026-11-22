export type Platform = 'tizen' | 'vidaa' | 'titan' | 'android' | 'web';

declare const tizen: any;
declare const webapis: any;

/** The TV's own IP address – only Tizen and the Android wrapper can tell us. */
export function getLocalIp(p: Platform): string | null {
  try {
    if (p === 'tizen' && typeof webapis !== 'undefined') return webapis.network.getIp() || null;
    if (p === 'android') return (window as any).HomeTVAndroid.getIp() || null;
  } catch (e) {
    /* not available */
  }
  return null;
}

/** Shown in the Home Assistant panel to tell the TVs apart. */
export function getDeviceInfo(p: Platform): { platform: string; model: string; mac?: string } {
  const info: { platform: string; model: string; mac?: string } = { platform: PLATFORM_LABEL[p], model: '' };
  try {
    if (p === 'tizen' && typeof webapis !== 'undefined') {
      info.model = webapis.productinfo.getRealModel();
      info.mac = webapis.network.getMac();
    } else if (p === 'android') {
      const bridge = (window as any).HomeTVAndroid;
      info.model = bridge.getModel();
      info.mac = bridge.getMac();
    } else {
      const m = /\(([^)]+)\)/.exec(navigator.userAgent);
      info.model = m ? m[1].split(';')[0] : '';
    }
  } catch (e) {
    /* optional details */
  }
  return info;
}

export function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if ((window as any).HomeTVAndroid) return 'android';
  if (/Tizen/i.test(ua)) return 'tizen';
  if (/VIDAA|Hisense/i.test(ua)) return 'vidaa';
  if (/Titan/i.test(ua)) return 'titan';
  return 'web';
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  tizen: 'Samsung Tizen',
  vidaa: 'Hisense VIDAA',
  titan: 'Titan OS',
  android: 'Android TV / Fire TV',
  web: 'Browser',
};

/** Tizen only delivers some remote keys after registering them. */
export function registerPlatformKeys(p: Platform): void {
  if (p !== 'tizen') return;
  try {
    ['ChannelUp', 'ChannelDown', 'ColorF0Red', 'MediaPlayPause'].forEach((k) =>
      tizen.tvinputdevice.registerKey(k),
    );
  } catch (e) {
    /* not running inside a Tizen package */
  }
}

export function exitApp(p: Platform): void {
  try {
    if (p === 'tizen') tizen.application.getCurrentApplication().exit();
    else if (p === 'android') (window as any).HomeTVAndroid.exit();
    else window.close();
  } catch (e) {
    /* ignore */
  }
}
