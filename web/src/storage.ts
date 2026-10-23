import type { Channel } from './m3u';
import type { Accent, ThemeMode } from './theme';
import type { DeviceConfig } from './sync';

/** Per-TV settings. Shared data (favourites, progress) lives in SyncStore. */
export interface Persisted {
  mode: ThemeMode;
  accent: Accent;
  /** Before 0.3 favourites were local only; moved into SyncStore on first start. */
  favorites?: Record<string, number>;
  /** Last configuration from the add-on – films/series work from it even before it answers. */
  lastConfig?: DeviceConfig;
  lastChannelId?: string;
  /** Add-on address, e.g. http://10.0.11.253:8765 */
  server?: string;
  deviceToken?: string;
  deviceName?: string;
  /** Detects playlist changes made in the panel. */
  playlistsKey?: string;
  epgUrls?: string[];
  /** User chose to use the app without the add-on (demo). */
  standalone?: boolean;
}

const KEY = 'gmbl-tv:v1';
const CHANNELS_KEY = 'gmbl-tv:channels:v1';

export const DEFAULTS: Persisted = {
  mode: 'glass',
  accent: 'gmbl',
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

export function loadChannels(): Channel[] | null {
  try {
    const raw = localStorage.getItem(CHANNELS_KEY);
    return raw ? (JSON.parse(raw) as Channel[]) : null;
  } catch (e) {
    return null;
  }
}

export function saveChannels(channels: Channel[]): void {
  try {
    localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels));
  } catch (e) {
    /* large playlists may exceed the quota – they are simply reloaded next start */
  }
}
