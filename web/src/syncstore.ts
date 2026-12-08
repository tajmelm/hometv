/**
 * Local copy of everything that is shared between TVs through the add-on:
 * favourites (live channels, films, series), watchlist and progress.
 *
 * Keys:  live:<channelId>  movie:<playlistId>:<streamId>
 *        series:<playlistId>:<seriesId>  ep:<playlistId>:<episodeId>
 * Every entry has a timestamp `t`; when two TVs changed the same entry, the newer one wins.
 */

export interface VodMeta {
  type: 'movie' | 'series' | 'episode';
  title: string;
  poster?: string;
  playlistId: string;
  id: string;
  ext?: string;
  seriesId?: string;
  seriesTitle?: string;
  season?: number;
  episode?: number;
}

export interface SyncEntry {
  t: number;
  on?: boolean;
  pos?: number;
  dur?: number;
  watched?: boolean;
  /** Position in the user's own order of live favourites (lower = higher up). */
  ord?: number;
  meta?: VodMeta;
}

export interface SyncState {
  favorites: Record<string, SyncEntry>;
  watchlist: Record<string, SyncEntry>;
  progress: Record<string, SyncEntry>;
}

export type Kind = keyof SyncState;
const KINDS: Kind[] = ['favorites', 'watchlist', 'progress'];
const KEY = 'hometv:sync:v1';
export const LAST_LIVE = 'state:lastlive';
/** From this share of the runtime on, an item counts as watched. */
export const WATCHED_AT = 0.9;

function emptyState(): SyncState {
  return { favorites: {}, watchlist: {}, progress: {} };
}

export class SyncStore {
  state: SyncState = emptyState();
  /** Keys changed on this TV and not yet confirmed by the add-on. */
  private dirty: Record<Kind, Record<string, true>> = { favorites: {}, watchlist: {}, progress: {} };
  lastSync = 0;

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        KINDS.forEach((k) => {
          this.state[k] = (saved.state && saved.state[k]) || {};
          this.dirty[k] = (saved.dirty && saved.dirty[k]) || {};
        });
        this.lastSync = saved.lastSync || 0;
      }
    } catch (e) {
      /* start empty */
    }
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ state: this.state, dirty: this.dirty, lastSync: this.lastSync }));
    } catch (e) {
      /* storage full or unavailable */
    }
  }

  private put(kind: Kind, key: string, entry: SyncEntry): void {
    this.state[kind][key] = entry;
    this.dirty[kind][key] = true;
    this.save();
  }

  get(kind: Kind, key: string): SyncEntry | undefined {
    return this.state[kind][key];
  }

  isOn(kind: 'favorites' | 'watchlist', key: string): boolean {
    const e = this.state[kind][key];
    return !!(e && e.on);
  }

  /** Returns the new value. */
  toggle(kind: 'favorites' | 'watchlist', key: string, meta?: VodMeta): boolean {
    const on = !this.isOn(kind, key);
    // A new favourite goes to the end of the user's order; removing it forgets the place.
    this.put(kind, key, { t: Date.now(), on, meta });
    return on;
  }

  /** Saves the user's order of favourites: keys from top to bottom. Only changed places sync. */
  setOrder(keys: string[]): void {
    const t = Date.now();
    keys.forEach((key, i) => {
      const e = this.state.favorites[key];
      if (e && e.on && e.ord !== i) this.put('favorites', key, { ...e, t, ord: i });
    });
  }

  setProgress(key: string, pos: number, dur: number, meta: VodMeta): void {
    if (!(dur > 0)) return;
    const watched = pos / dur >= WATCHED_AT;
    this.put('progress', key, { t: Date.now(), pos: Math.round(pos), dur: Math.round(dur), watched, meta });
  }

  /** Forget where a film/episode was stopped (it leaves "Weiterschauen"); "watched" stays as it was. */
  clearProgress(key: string): void {
    const e = this.state.progress[key];
    if (!e) return;
    this.put('progress', key, { ...e, t: Date.now(), pos: 0 });
  }

  setWatched(key: string, watched: boolean, meta: VodMeta): void {
    this.put('progress', key, { t: Date.now(), watched, pos: 0, meta });
  }

  /** Where the household last watched live TV (key state:lastlive, newest TV wins).
   *  on = the app was in live TV, id = channel id. */
  setLastLive(on: boolean, id: string, title: string): void {
    const meta = { type: 'live', id, title, playlistId: '' } as unknown as VodMeta;
    this.put('progress', LAST_LIVE, { t: Date.now(), on, meta });
  }

  lastLive(): { on: boolean; id: string } | null {
    const e = this.state.progress[LAST_LIVE];
    return e && e.meta && e.meta.id ? { on: !!e.on, id: e.meta.id } : null;
  }

  pendingCount(): number {
    return KINDS.reduce((n, k) => n + Object.keys(this.dirty[k]).length, 0);
  }

  /** All entries of one kind, newest first. */
  list(kind: Kind, filter: (key: string, e: SyncEntry) => boolean): [string, SyncEntry][] {
    return Object.keys(this.state[kind])
      .map((k) => [k, this.state[kind][k]] as [string, SyncEntry])
      .filter(([k, e]) => filter(k, e))
      .sort((a, b) => b[1].t - a[1].t);
  }

  /** One-time move of favourites stored before 0.3 (local only) into the synced store. */
  importLegacyFavorites(fav: Record<string, number> | undefined): void {
    if (!fav) return;
    Object.keys(fav).forEach((id) => {
      const key = 'live:' + id;
      if (!this.state.favorites[key]) this.put('favorites', key, { t: fav[id] || Date.now(), on: true });
    });
  }

  /**
   * Sends local changes and takes over the add-on's state.
   * Entries changed on this TV while the request was running stay local and dirty.
   */
  push(server: string, token: string): Promise<void> {
    const sent: Record<Kind, Record<string, number>> = { favorites: {}, watchlist: {}, progress: {} };
    const changes: Partial<SyncState> = {};
    KINDS.forEach((k) => {
      const part: Record<string, SyncEntry> = {};
      Object.keys(this.dirty[k]).forEach((key) => {
        const e = this.state[k][key];
        if (e) {
          part[key] = e;
          sent[k][key] = e.t;
        }
      });
      changes[k] = part;
    });

    return fetch(server + '/api/v1/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ changes }),
    })
      .then((r) => {
        if (r.status === 401) throw new Error('unauthorized');
        if (!r.ok) throw new Error('Server antwortet mit ' + r.status);
        return r.json();
      })
      .then((res: { state: SyncState }) => {
        const next = emptyState();
        KINDS.forEach((k) => {
          next[k] = (res.state && res.state[k]) || {};
          Object.keys(this.dirty[k]).forEach((key) => {
            const local = this.state[k][key];
            if (local && sent[k][key] === local.t) delete this.dirty[k][key]; // confirmed
            else if (local) next[k][key] = local; // changed meanwhile – keep and send next time
          });
        });
        this.state = next;
        this.lastSync = Date.now();
        this.save();
      });
  }
}
