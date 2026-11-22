import { SERVER_HINTS, SERVER_PORT } from './config';

/** Client for the HomeTV add-on in Home Assistant. */

export interface ServerPlaylist {
  id: string;
  name: string;
  type: 'm3u' | 'xtream';
  updatedAt: number;
  m3uUrl: string;
  epgUrl: string;
  userAgent?: string;
  /** Path on the add-on that delivers this playlist (since 0.3). */
  proxyPath?: string;
  xtream?: { server: string; username: string; password: string };
}

export interface DeviceConfig {
  device: { id: string; name: string };
  serverName: string;
  playlists: ServerPlaylist[];
}

export type PairStatus =
  | { status: 'pending'; code: string }
  | { status: 'approved'; token: string; deviceName: string }
  | { status: 'expired' };

export class AuthError extends Error {}

/** "192.168.1.10" → "http://192.168.1.10:8765"; keeps an explicit port or scheme. */
export function toBaseUrl(input: string): string {
  let s = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  const hostPart = s.replace(/^https?:\/\//i, '');
  if (!/:\d+$/.test(hostPart)) s += ':' + SERVER_PORT;
  return s;
}

function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  return new Promise<Response>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (ctrl) ctrl.abort();
      reject(new Error('Zeitüberschreitung'));
    }, ms);
    fetch(url, ctrl ? { ...init, signal: ctrl.signal } : init).then(
      (r) => {
        clearTimeout(timer);
        resolve(r);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** True when a HomeTV add-on answers at this base URL. */
export function probe(base: string, ms = 1500): Promise<boolean> {
  return fetchWithTimeout(base + '/api/v1/hello', {}, ms)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => !!j && j.app === 'hometv-sync')
    .catch(() => false);
}

/** The add-on's hello: web app version and the Android app it carries (null when it does not answer). */
export function serverHello(base: string, ms = 4000): Promise<{ version: string; apk: string } | null> {
  return fetchWithTimeout(base + '/api/v1/hello', {}, ms)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.app === 'hometv-sync' ? { version: String(j.version || ''), apk: String(j.apk || '') } : null))
    .catch(() => null);
}

/** Version of the add-on at this base URL ('' when it does not answer). */
export function serverVersion(base: string, ms = 3000): Promise<string> {
  return fetchWithTimeout(base + '/api/v1/hello', {}, ms)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.app === 'hometv-sync' ? String(j.version || '') : ''))
    .catch(() => '');
}

/** Resolves with the first base URL that answers, or null when none does. */
function firstAnswering(bases: string[], ms: number): Promise<string | null> {
  if (!bases.length) return Promise.resolve(null);
  return new Promise((resolve) => {
    let open = bases.length;
    let done = false;
    bases.forEach((b) =>
      probe(b, ms).then((ok) => {
        open--;
        if (ok && !done) {
          done = true;
          resolve(b);
        } else if (!open && !done) resolve(null);
      }),
    );
  });
}

export interface DiscoverOptions {
  saved?: string;
  localIp?: string | null;
  onProgress?: (msg: string) => void;
  isCancelled?: () => boolean;
}

/**
 * Search order: last known address → served-from-add-on origin → configured hints
 * → scan of the TV's own /24 network (only where the platform tells us the TV's IP).
 */
export async function discover(opts: DiscoverOptions): Promise<string | null> {
  const quick: string[] = [];
  if (opts.saved) quick.push(opts.saved);
  // Samsung (Tizen) package: the loader remembers where it found the add-on.
  try {
    const loader = JSON.parse(localStorage.getItem('hometv:loader') || 'null');
    if (loader && loader.base) quick.push(String(loader.base).replace(/\/$/, ''));
  } catch (e) {
    /* not the Samsung package */
  }
  if (/^http:/.test(location.protocol) && location.port === String(SERVER_PORT)) quick.push(location.origin);
  SERVER_HINTS.forEach((h) => quick.push(toBaseUrl(h)));
  const unique = quick.filter((b, i) => quick.indexOf(b) === i);

  opts.onProgress?.('Prüfe bekannte Adressen …');
  const hit = await firstAnswering(unique, 2000);
  if (hit || opts.isCancelled?.()) return hit;

  const m = opts.localIp && /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(opts.localIp);
  if (!m) return null;
  const prefix = m[1];
  const own = m[2];
  const hosts: string[] = [];
  for (let i = 1; i < 255; i++) if (String(i) !== own) hosts.push('http://' + prefix + '.' + i + ':' + SERVER_PORT);

  const BATCH = 24;
  for (let i = 0; i < hosts.length; i += BATCH) {
    if (opts.isCancelled?.()) return null;
    opts.onProgress?.('Durchsuche ' + prefix + '.x … (' + Math.min(i + BATCH, hosts.length) + '/254)');
    const found = await firstAnswering(hosts.slice(i, i + BATCH), 900);
    if (found) return found;
  }
  return null;
}

export function startPairing(
  base: string,
  info: { platform: string; model: string; mac?: string },
): Promise<{ pairId: string; code: string; expiresIn: number }> {
  return fetchWithTimeout(
    base + '/api/v1/pair/start',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info) },
    5000,
  ).then((r) => {
    if (!r.ok) throw new Error('Server antwortet mit ' + r.status);
    return r.json();
  });
}

export function pairStatus(base: string, pairId: string): Promise<PairStatus> {
  return fetchWithTimeout(base + '/api/v1/pair/status?id=' + encodeURIComponent(pairId), {}, 5000).then((r) =>
    r.json(),
  );
}

export function fetchConfig(base: string, token: string): Promise<DeviceConfig> {
  return fetchWithTimeout(base + '/api/v1/config', { headers: { Authorization: 'Bearer ' + token } }, 6000).then(
    (r) => {
      if (r.status === 401) throw new AuthError('Gerät ist nicht mehr gekoppelt');
      if (!r.ok) throw new Error('Server antwortet mit ' + r.status);
      return r.json();
    },
  );
}

/** Changes whenever playlists are added, removed or edited in the panel. */
export function playlistsKey(cfg: DeviceConfig): string {
  return cfg.playlists.map((p) => p.id + '@' + p.updatedAt).join('|');
}
