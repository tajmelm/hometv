import type { Channel } from './m3u';
import type { Accent, ThemeMode } from './theme';
import type { DeviceConfig } from './sync';

/** Per-TV settings. Shared data (favourites, progress) lives in SyncStore. */
export interface Persisted {
  mode: ThemeMode;
  accent: Accent;
  /** Holiday designs (Halloween, Christmas, Easter) switch on by themselves (default on). */
  seasonal?: boolean;
  /** Holiday design choice: automatic by date (default), off, or one design always (to look at it). */
  season?: 'auto' | 'off' | 'halloween' | 'nikolaus' | 'christmas' | 'newyear' | 'easter';
  /** UI size: 1 = normal, 1.15 = large, 1.3 = extra large. */
  uiScale?: number;
  /** Live TV groups hidden on this TV. */
  hiddenGroups?: string[];
  /** Series: start the next episode automatically (default on). */
  autoplay?: boolean;
  /** Watchlist: remove films/series automatically once watched (default off = manual). */
  watchlistAuto?: boolean;
  /** Subtitle language picked last ('' = off, unset = as the film comes). */
  subLang?: string;
  /** Sorting of the film/series grid ('' = as the provider lists them). */
  vodSort?: string;
  /** On start, play the household's last live channel full screen (if the app was left in live TV). */
  resumeLive?: boolean;
  /** Before 0.3 favourites were local only; moved into SyncStore on first start. */
  favorites?: Record<string, number>;
  /** Last configuration from the add-on – films/series work from it even before it answers. */
  lastConfig?: DeviceConfig;
  lastChannelId?: string;
  /** Add-on address, e.g. http://192.168.1.10:8765 */
  server?: string;
  deviceToken?: string;
  deviceName?: string;
  /** Detects playlist changes made in the panel. */
  playlistsKey?: string;
  /** When the channel list was last downloaded – refreshed after 12 h. */
  playlistsLoadedAt?: number;
  epgUrls?: string[];
  /** User chose to use the app without the add-on (demo). */
  standalone?: boolean;
}

const KEY = 'hometv:v1';
const CHANNELS_KEY = 'hometv:channels:v1';

export const DEFAULTS: Persisted = {
  mode: 'glass',
  accent: 'hometv',
  uiScale: 1.15,
};

export function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

export function save(p: Persisted): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (e) {
    /* storage unavailable or full */
  }
}

/*
 * Channel cache: IndexedDB holds far more than localStorage (~5 MB), so even big
 * playlists show up instantly on the next start. localStorage stays as fallback.
 */
const DB_NAME = 'hometv';
const STORE = 'cache';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      }),
  );
}

export function loadChannels(): Promise<Channel[] | null> {
  return idb<Channel[] | undefined>('readonly', (s) => s.get('channels'))
    .then((list) => (list && list.length ? list : legacyChannels()))
    .catch(() => legacyChannels());
}

export function saveChannels(channels: Channel[]): void {
  idb('readwrite', (s) => s.put(channels, 'channels'))
    .then(() => {
      try {
        localStorage.removeItem(CHANNELS_KEY); // moved to IndexedDB
      } catch (e) {
        /* ignore */
      }
    })
    .catch(() => {
      try {
        localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels));
      } catch (e) {
        /* too big – reloaded on next start */
      }
    });
}

function legacyChannels(): Channel[] | null {
  try {
    const raw = localStorage.getItem(CHANNELS_KEY);
    return raw ? (JSON.parse(raw) as Channel[]) : null;
  } catch (e) {
    return null;
  }
}
