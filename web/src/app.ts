import { parseM3u, type Channel } from './m3u';
import { decoHtml } from './deco';
import { accentSwatch, applyScale, applyTheme, ACCENTS, MODES, seasonOn, SEASONS, UI_SCALES } from './theme';
import * as storage from './storage';
import { Html5Player, HybridPlayer, langName, nativeBridge, sameLang, type PlayerAdapter } from './player';
import { toAction, type Action } from './keys';
import {
  detectPlatform,
  exitApp,
  getDeviceInfo,
  getLocalIp,
  PLATFORM_LABEL,
  registerPlatformKeys,
} from './platform';
import { buildDemoPlaylist } from './demo';
import { ICONS, LOGO } from './icons';
import {
  AuthError,
  discover,
  fetchConfig,
  pairStatus,
  playlistsKey,
  probe,
  serverHello,
  serverVersion,
  startPairing,
  toBaseUrl,
  type DeviceConfig,
  type ServerPlaylist,
} from './sync';
import { APP_VERSION, MANUAL_EXAMPLE, SERVER_PORT } from './config';
import { SyncStore, WATCHED_AT, type SyncEntry, type VodMeta } from './syncstore';
import { episodeUrl, movieUrl, XtreamClient, type Episode, type SeriesNews, type XSeries, type XtreamLogin, type XVod } from './xtream';

type Zone = 'nav' | 'groups' | 'channels';
type Section = 'live' | 'movies' | 'series' | 'search';
type ConnectPhase = 'search' | 'loading' | 'code' | 'notfound' | 'manual';
interface Group {
  key: string;
  label: string;
  count: number;
}
interface SettingItem {
  label: string;
  active?: boolean;
  swatch?: string;
  act: () => void;
}
interface SettingRow {
  title: string;
  hint?: string;
  items: SettingItem[];
}
interface ConnectItem {
  label: string;
  row: number;
  col: number;
  cls?: string;
  act: () => void;
}
/** A category in the films/series section. Virtual ones come from the sync store. */
interface VCat {
  key: string;
  label: string;
  pid?: string;
  catId?: string;
}
/** A poster in the grid. */
interface VItem {
  key: string;
  meta: VodMeta;
  sub?: string;
  progress?: number;
  /** when it was added (provider list, or to favourites / watchlist), seconds */
  added?: number;
}
interface Detail {
  item: VItem;
  loading: boolean;
  error?: string;
  plot?: string;
  facts?: string;
  episodes: Episode[];
  seasons: number[];
  seasonIdx: number;
  epIndex: number;
  epOffset: number;
  /** Episode rows that really fit, measured after rendering. */
  epVis?: number;
  /** Focus is on the "watched" button at the end of the episode row. */
  epAction: boolean;
  focus: 'buttons' | 'seasons' | 'episodes';
  btn: number;
}
interface ModalOption {
  label: string;
  act: () => void;
}
interface Modal {
  title: string;
  sub?: string;
  options: ModalOption[];
  index: number;
  /** options one below the other (▲▼ only) */
  list?: boolean;
}
interface VodPlayback {
  key: string;
  meta: VodMeta;
  /** Remaining episodes of the series, for "next episode" at the end. */
  episodes?: Episode[];
  login: XtreamLogin;
}

const ALL = '__all';
const FAV = '__fav';
const V_CONTINUE = '__continue';
const V_FAV = '__vfav';
const V_WATCH = '__watch';
const V_NEWEP = '__newep';
const V_NEWSER = '__newser';
/** A series counts as new this long after the add-on first saw it. */
const NEW_SERIES_MS = 14 * 864e5;
/** New episodes of followed series are shown this long. */
const NEW_EPISODES_MS = 45 * 864e5;
const ROW_REM = 3.25; // row height + gap, must match .row in styles.css
const LONG_PRESS_MS = 650;
const PAIR_POLL_MS = 2000;
const PROGRESS_EVERY_MS = 15000;
const AUTO_SYNC_MS = 60000;

const NAV = [
  { id: 'live', label: 'Live TV', icon: ICONS.tv },
  { id: 'movies', label: 'Filme', icon: ICONS.film },
  { id: 'series', label: 'Serien', icon: ICONS.series },
  { id: 'search', label: 'Suche', icon: ICONS.search },
  { id: 'sync', label: 'Synchronisieren', icon: ICONS.sync },
  { id: 'exit', label: 'App beenden', icon: ICONS.power },
  { id: 'settings', label: 'Einstellungen', icon: ICONS.settings },
];

export function startApp(root: HTMLElement): void {
  const platform = detectPlatform();
  document.documentElement.setAttribute('data-platform', platform);
  // A browser tab (iPad, PC) cannot close itself – no exit button there.
  const nav = NAV.filter((n) => n.id !== 'exit' || platform !== 'web');
  // Apps that load this page from the add-on (Hisense, Android, Fire TV, iPad home screen).
  const servedByAddon = location.protocol === 'http:' && location.port === String(SERVER_PORT);
  registerPlatformKeys(platform);

  const p = storage.load();
  const sync = new SyncStore();
  if (p.favorites) {
    sync.importLegacyFavorites(p.favorites);
    delete p.favorites;
    storage.save(p);
  }
  // Android app with ExoPlayer: films/episodes natively (Dolby sound, HEVC), everything else in <video>.
  const bridge = nativeBridge();
  const player: PlayerAdapter = bridge ? new HybridPlayer(bridge) : new Html5Player();
  if (player.onSubtitleNote) player.onSubtitleNote((msg) => toast(msg));
  // Safari ignores user-scalable=no in the browser: block pinch zoom (gesture events) and
  // the zoom on a quick second tap ourselves.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((n) =>
    document.addEventListener(n, (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions),
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if ((e as TouchEvent).touches && (e as TouchEvent).touches.length > 1) e.preventDefault();
    },
    { passive: false } as AddEventListenerOptions,
  );
  let lastTouchEnd = 0;
  let touchFrom = { x: 0, y: 0 };
  document.addEventListener(
    'touchstart',
    (e) => {
      lastTouchAt = Date.now();
      if (!pointerMode) {
        // touch screens: show the Back button like with a mouse
        pointerMode = true;
        document.documentElement.classList.add('pointer');
      }
      if (e.touches.length) touchFrom = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      const t = e.changedTouches && e.changedTouches[0];
      // a swipe (scrolling) is no tap
      if (t && Math.abs(t.clientX - touchFrom.x) + Math.abs(t.clientY - touchFrom.y) > 12) {
        lastTouchEnd = 0;
        return;
      }
      if (now - lastTouchEnd < 350) {
        e.preventDefault();
        // the tap still counts: let the click through
        (e.target as HTMLElement).click();
      }
      lastTouchEnd = now;
    },
    { passive: false } as AddEventListenerOptions,
  );
  function sendLog(msg: string): void {
    {
      if (!paired() || !p.server || !p.deviceToken) return;
      try {
        fetch(p.server.replace(/\/+$/, '') + '/api/v1/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.deviceToken },
          body: JSON.stringify({ msg }),
        }).catch(() => {});
      } catch (e) {
        /* old browser */
      }
    }
  }
  if (player.onDebug) player.onDebug(sendLog);

  const s = {
    screen: 'main' as 'main' | 'settings' | 'connect',
    section: 'live' as Section,
    fullscreen: false,
    overlay: false,
    zone: 'channels' as Zone,
    navIndex: 0,
    groupIndex: 0,
    groupOffset: 0,
    channelIndex: 0,
    channelOffset: 0,
    /** Focus is on the favourite button at the end of the channel row. */
    rowAction: false,
    /** Favourites: the focused channel is being moved with ▲▼. */
    moving: false,
    /** programme guide: how many half hours the channel list looks ahead (◀ ▶) */
    tlOffset: 0,
    /** Full screen live TV: the favourite button in the info bar has the focus. */
    fsFav: false,
    selectedGroup: ALL,
    channels: [] as Channel[],
    groups: [] as Group[],
    visible: [] as Channel[],
    playingId: '',
    settingsRow: 0,
    settingsCol: 0,
    syncing: false,
    lastBackAt: 0,
    c: {
      phase: 'search' as ConnectPhase,
      prevPhase: 'notfound' as ConnectPhase,
      progress: '',
      message: '',
      code: '',
      server: '',
      manual: '',
      focus: 0,
    },
    v: {
      kind: 'movies' as 'movies' | 'series',
      zone: 'cats' as 'cats' | 'grid' | 'sort',
      cats: [] as VCat[],
      catIndex: 0,
      catOffset: 0,
      selected: V_CONTINUE,
      items: [] as VItem[],
      itemIndex: 0,
      rowOffset: 0,
      loading: false,
      error: '',
    },
    detail: null as Detail | null,
    modal: null as Modal | null,
    vod: null as VodPlayback | null,
    /** Button bar in the film/episode player: ◀◀ 30 · Play/Pause · Stopp · 30 ▶▶ */
    ctrl: { bar: false, index: 1 },
  };
  const catsCache: Record<string, VCat[]> = {};
  const itemsCache: Record<string, VItem[]> = {};

  // ---------- DOM skeleton ----------
  root.innerHTML = `
    <div class="app" id="app">
      <nav class="nav panel" id="nav"></nav>
      <section class="groups panel">
        <div class="panel-title">Gruppen</div>
        <div class="list" id="groups"></div>
      </section>
      <section class="main">
        <div class="top">
          <div class="info panel" id="info"></div>
          <div class="preview panel" id="preview">
            <div class="preview-empty" id="preview-empty">OK auf einem Kanal startet die Vorschau</div>
            <div class="overlay" id="overlay"></div>
          </div>
        </div>
        <section class="channels panel">
          <div class="panel-title" id="channels-title"></div>
          <div class="tl-head" id="tlhead"></div>
          <div class="list" id="channels"></div>
          <div id="chdeco"></div>
        </section>
      </section>
      <section class="vod" id="vod">
        <section class="groups panel">
          <div class="panel-title" id="vcats-title"></div>
          <div class="list" id="vcats"></div>
        </section>
        <section class="vgrid panel">
          <div class="panel-title" id="vgrid-title"></div>
          <div class="grid" id="vgrid"></div>
        </section>
        <div class="vdetail panel" id="vdetail"></div>
      </section>
      <section class="search" id="search">
        <section class="panel sk">
          <div class="panel-title"><span>Suche</span></div>
          <div class="sq" id="sq"></div>
          <div class="kb" id="kb"></div>
        </section>
        <section class="panel sres" id="sres"></section>
      </section>
      <section class="settings panel" id="settings"></section>
      <section class="connect" id="connect"></section>
    </div>
    <div class="modal" id="modal"></div>
    <div class="backbtn" id="backbtn" role="button">‹ Zurück</div>
    <div class="toast" id="toast"></div>`;

  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const appEl = $('app');
  const navEl = $('nav');
  const groupsEl = $('groups');
  const channelsEl = $('channels');
  const channelsTitleEl = $('channels-title');
  const tlHeadEl = $('tlhead');
  const chDecoEl = $('chdeco');
  let decoShown = '';
  const infoEl = $('info');
  const previewEl = $('preview');
  const previewEmptyEl = $('preview-empty');
  const overlayEl = $('overlay');
  const vcatsEl = $('vcats');
  const vcatsTitleEl = $('vcats-title');
  const vgridEl = $('vgrid');
  const vgridTitleEl = $('vgrid-title');
  const vdetailEl = $('vdetail');
  const settingsEl = $('settings');
  const sqEl = $('sq');
  const kbEl = $('kb');
  const sresEl = $('sres');
  const connectEl = $('connect');
  const modalEl = $('modal');
  const toastEl = $('toast');
  const backBtnEl = $('backbtn');

  previewEl.insertBefore(player.element, previewEl.firstChild);
  player.onError((msg) => {
    const url = currentPlaying()?.url || '';
    const tsHint =
      !s.vod && platform === 'web' && !/\.m3u8(\?|$)/i.test(url) ? ' (MPEG-TS-Streams laufen erst am TV)' : '';
    toast(msg + tsHint);
  });
  player.onEnded(() => onVodEnded());

  // ---------- helpers ----------
  const esc = (t: string) =>
    String(t).replace(
      /[&<>"']/g,
      (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string,
    );
  const isFav = (c: Channel) => sync.isOn('favorites', 'live:' + c.id);
  const persist = () => storage.save(p);
  const currentPlaying = () => s.channels.find((c) => c.id === s.playingId);
  const focusedChannel = () => s.visible[s.channelIndex];
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const hostOf = (base: string) => base.replace(/^https?:\/\//, '');
  const paired = () => !!(p.server && p.deviceToken);
  const pad2 = (n: number) => (n < 10 ? '0' : '') + n;
  const epLabel = (season?: number, episode?: number) => 'S' + pad2(season || 0) + 'E' + pad2(episode || 0);

  function fmtTime(sec: number): string {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const ss = sec % 60;
    return h ? h + ':' + pad2(m) + ':' + pad2(ss) : m + ':' + pad2(ss);
  }

  function remFs(): number {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  function rowsFit(listEl: HTMLElement): number {
    return Math.max(3, Math.floor(listEl.clientHeight / (ROW_REM * remFs())));
  }

  function windowStart(index: number, offset: number, count: number, total: number): number {
    if (index < offset) offset = index;
    if (index >= offset + count) offset = index - count + 1;
    return clamp(offset, 0, Math.max(0, total - count));
  }

  function initials(name: string): string {
    const parts = name.split(/\s+/).filter(Boolean);
    return ((parts[0] || '').charAt(0) + (parts[1] || '').charAt(0)).toUpperCase() || '?';
  }

  function logoHtml(c: Channel): string {
    return c.logo
      ? `<img class="logo" src="${esc(c.logo)}" alt="" loading="lazy">`
      : `<span class="logo logo-fallback">${esc(initials(c.name))}</span>`;
  }

  // ---------- programme guide (EPG) from the add-on ----------
  /** [start, stop (unix seconds), title, description] */
  type Prog = [number, number, string, string];
  const EPG_TTL_MS = 30 * 60 * 1000;
  const TL_SPAN_S = 2 * 3600; // time span of the guide next to the channels
  const epg = {
    data: new Map<string, { at: number; items: Prog[] }>(),
    pending: new Set<string>(),
    timer: 0,
    loading: false,
    available: true,
  };

  /** Programmes of a channel (fetched in the background on first use). */
  function epgOf(c: Channel | undefined): Prog[] {
    if (!c || !c.tvgId || !paired()) return [];
    const e = epg.data.get(c.tvgId);
    if (!e || Date.now() - e.at > EPG_TTL_MS) {
      epg.pending.add(c.tvgId);
      if (!epg.timer) epg.timer = window.setTimeout(fetchEpg, 120);
    }
    return e ? e.items : [];
  }

  function fetchEpg(): void {
    epg.timer = 0;
    const ids = Array.from(epg.pending).slice(0, 400);
    ids.forEach((id) => {
      epg.pending.delete(id);
      // mark as asked, so drawing does not ask again while the request runs
      const old = epg.data.get(id);
      epg.data.set(id, { at: Date.now(), items: old ? old.items : [] });
    });
    if (!ids.length) return;
    const now = Date.now() / 1000;
    fetch((p.server as string).replace(/\/+$/, '') + '/api/v1/epg', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + p.deviceToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, from: now - 3600, to: now + 12 * 3600 }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((j: { items?: Record<string, Prog[]>; loading?: boolean; available?: boolean }) => {
        const items = j.items || {};
        epg.loading = !!j.loading;
        epg.available = !!j.available || !!j.loading;
        // still loading on the add-on: ask again in 20 s
        const at = j.loading ? Date.now() - EPG_TTL_MS + 20000 : Date.now();
        ids.forEach((id) => epg.data.set(id, { at, items: items[id] || [] }));
        render();
      })
      .catch(() => {
        ids.forEach((id) => {
          const old = epg.data.get(id);
          epg.data.set(id, { at: Date.now() - EPG_TTL_MS + 60000, items: old ? old.items : [] });
        });
      });
  }

  /** Programme running at time t (default: now) and the one after it. */
  function nowNext(c: Channel | undefined, t?: number): { cur?: Prog; next?: Prog } {
    const items = epgOf(c);
    const now = t || Date.now() / 1000;
    const i = items.findIndex((x) => x[0] <= now && x[1] > now);
    if (i >= 0) return { cur: items[i], next: items[i + 1] };
    return { next: items.find((x) => x[0] > now) };
  }

  function hm(t: number): string {
    const d = new Date(t * 1000);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** Start of the guide window next to the channel list. */
  function tlStart(): number {
    // always keep at least the last 15 minutes in view, like TiviMate
    return Math.floor((Date.now() / 1000 - 900) / 1800) * 1800 + s.tlOffset * 1800;
  }

  /** The time the focused programme is picked at: now, or the left edge when scrolled ahead. */
  function tlPick(): number | undefined {
    return s.tlOffset > 0 ? Math.max(Date.now() / 1000, tlStart() + 300) : undefined;
  }

  const gridMode = () => paired() && epg.available;

  /** Long OK on a channel: what to do with it. */
  function channelMenu(c: Channel | undefined): void {
    if (!c) return;
    const fav = isFav(c);
    const options = [{ label: '▶ Abspielen', act: () => playChannel(c) }];
    if (fav && s.selectedGroup === FAV && s.visible.length > 1) options.push({ label: '▲▼ Verschieben', act: startMoving });
    options.push(
      fav
        ? { label: '☆ Aus Favoriten entfernen', act: () => toggleFavorite(c) }
        : { label: '★ Zu Favoriten hinzufügen', act: () => toggleFavorite(c) },
    );
    s.modal = { title: c.name, sub: c.group, options, index: 0 };
  }

  function progPct(x: Prog): number {
    return Math.max(0, Math.min(100, ((Date.now() / 1000 - x[0]) / (x[1] - x[0])) * 100));
  }

  function epgMissing(c: Channel | undefined): string {
    if (!paired()) return 'Programminfos gibt es mit Home Assistant';
    if (epg.loading) return 'Programm wird geladen …';
    if (!c || !c.tvgId) return 'Kein Programm für diesen Sender';
    return epg.available ? 'Kein Programm für diesen Sender' : 'Kein EPG hinterlegt';
  }

  function clock(): string {
    const d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  let toastTimer = 0;
  function toast(msg: string): void {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3600);
  }

  // ---------- channel data ----------
  function isHiddenGroup(group: string): boolean {
    return !!p.hiddenGroups && p.hiddenGroups.indexOf(group) >= 0;
  }

  /** Channels outside hidden groups – what "Alle Kanäle" shows. */
  function shownChannels(): Channel[] {
    return p.hiddenGroups && p.hiddenGroups.length ? s.channels.filter((c) => !isHiddenGroup(c.group)) : s.channels;
  }

  function rebuildGroups(): void {
    const counts = new Map<string, number>();
    for (const c of s.channels) counts.set(c.group, (counts.get(c.group) || 0) + 1);
    const favCount = s.channels.filter(isFav).length;
    s.groups = [
      { key: ALL, label: 'Alle Kanäle', count: shownChannels().length },
      { key: FAV, label: 'Favoriten', count: favCount },
    ];
    counts.forEach((count, key) => {
      if (!isHiddenGroup(key)) s.groups.push({ key, label: key, count });
    });
  }

  /** Hide a live TV group on this TV (red / long OK in the group list); settings bring it back. */
  function hideGroup(key: string): void {
    if (key === ALL || key === FAV) return;
    p.hiddenGroups = (p.hiddenGroups || []).concat(key);
    persist();
    if (s.selectedGroup === key) s.selectedGroup = ALL;
    rebuildGroups();
    refilter();
    s.groupIndex = clamp(s.groupIndex, 0, s.groups.length - 1);
    toast('Gruppe „' + key + '“ ausgeblendet – wieder einblenden unter Einstellungen');
  }

  function showGroups(keys: string[] | null): void {
    p.hiddenGroups = keys ? (p.hiddenGroups || []).filter((g) => keys.indexOf(g) < 0) : [];
    persist();
    rebuildGroups();
    refilter();
  }

  /** Live favourites in the user's order; ones without a place yet follow in playlist order. */
  function favoritesInOrder(): Channel[] {
    const ord = (c: Channel) => {
      const e = sync.get('favorites', 'live:' + c.id);
      return e && typeof e.ord === 'number' ? e.ord : Number.MAX_SAFE_INTEGER;
    };
    return s.channels
      .filter(isFav)
      .map((c, i) => ({ c, i, o: ord(c) }))
      .sort((a, b) => a.o - b.o || a.i - b.i)
      .map((x) => x.c);
  }

  function moveFavorite(dir: number): void {
    const i = s.channelIndex;
    const j = i + dir;
    if (j < 0 || j >= s.visible.length) return;
    const list = s.visible.slice();
    [list[i], list[j]] = [list[j], list[i]];
    s.visible = list;
    s.channelIndex = j;
    sync.setOrder(list.map((c) => 'live:' + c.id));
    scheduleSync();
  }

  function startMoving(): void {
    s.rowAction = false;
    s.moving = true;
    toast('▲▼ verschieben · OK oder Zurück: fertig');
  }

  function refilter(): void {
    s.visible =
      s.selectedGroup === ALL
        ? shownChannels()
        : s.selectedGroup === FAV
          ? favoritesInOrder()
          : s.channels.filter((c) => c.group === s.selectedGroup);
    s.channelIndex = clamp(s.channelIndex, 0, Math.max(0, s.visible.length - 1));
  }

  function setChannels(list: Channel[]): void {
    const firstLoad = !s.channels.length;
    const prev = s.selectedGroup;
    s.channels = list;
    rebuildGroups();
    // App start: open the favourites when there are any. A later playlist reload keeps the
    // group the user is in (if it still exists).
    const hasFav = list.some(isFav);
    if (firstLoad) s.selectedGroup = hasFav ? FAV : ALL;
    else s.selectedGroup = s.groups.some((g) => g.key === prev) && (prev !== FAV || hasFav) ? prev : ALL;
    refilter();
    const last = p.lastChannelId ? s.visible.findIndex((c) => c.id === p.lastChannelId) : -1;
    s.channelIndex = last >= 0 ? last : 0;
    s.channelOffset = 0;
    s.groupIndex = Math.max(0, s.groups.findIndex((g) => g.key === s.selectedGroup));
    s.groupOffset = 0;
  }

  function loadDemo(): void {
    const list = parseM3u(buildDemoPlaylist());
    setChannels(list);
    storage.saveChannels(list);
    toast('Demo-Playlist geladen (' + list.length + ' Kanäle)');
  }

  function toggleFavorite(c: Channel | undefined): void {
    if (!c) return;
    const on = sync.toggle('favorites', 'live:' + c.id);
    toast(on ? '„' + c.name + '“ zu Favoriten hinzugefügt' : '„' + c.name + '“ aus Favoriten entfernt');
    rebuildGroups();
    if (s.selectedGroup === FAV) refilter();
    scheduleSync();
  }

  // ---------- playlists from the Home Assistant add-on ----------
  function playlistUrl(pl: ServerPlaylist): { url: string; init: RequestInit } {
    if (pl.proxyPath && p.server && p.deviceToken) {
      return { url: p.server + pl.proxyPath, init: { headers: { Authorization: 'Bearer ' + p.deviceToken } } };
    }
    return { url: pl.m3uUrl, init: {} };
  }

  function loadServerPlaylists(cfg: DeviceConfig): Promise<void> {
    if (!cfg.playlists.length) {
      setChannels([]);
      storage.saveChannels([]);
      toast('Diesem TV ist noch keine Playlist zugewiesen – im Home Assistant unter HomeTV auswählen');
      return Promise.resolve();
    }
    const multi = cfg.playlists.length > 1;
    return Promise.all(
      cfg.playlists.map((pl) => {
        const req = playlistUrl(pl);
        return fetch(req.url, req.init)
          .then((r) => {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.text();
          })
          .then((text) => {
            const list = parseM3u(text);
            if (multi) list.forEach((c) => (c.group = pl.name + ' · ' + c.group));
            return list;
          })
          .catch((e: Error) => {
            toast('„' + pl.name + '“ konnte nicht geladen werden: ' + e.message);
            return [] as Channel[];
          });
      }),
    ).then((lists) => {
      const merged = ([] as Channel[]).concat(...lists);
      // keep the focus on the same channel when a refresh runs in the background
      const keepId = focusedChannel() ? focusedChannel().id : p.lastChannelId;
      const lastId = p.lastChannelId;
      p.lastChannelId = keepId;
      setChannels(merged);
      p.lastChannelId = lastId;
      storage.saveChannels(merged);
      p.playlistsLoadedAt = Date.now();
      persist();
      if (merged.length) toast(merged.length + ' Kanäle geladen');
    });
  }

  function forgetPairing(): void {
    p.deviceToken = undefined;
    p.playlistsKey = undefined;
    persist();
    toast('Dieser TV wurde im Home Assistant entfernt – bitte neu koppeln');
    openConnect();
  }

  /** Fetches this TV's configuration; reloads playlists only when something changed. */
  function syncFromServer(force: boolean): Promise<void> {
    if (!paired()) return Promise.resolve();
    s.syncing = true;
    render();
    return fetchConfig(p.server as string, p.deviceToken as string)
      .then((cfg) => {
        p.deviceName = cfg.device.name;
        p.epgUrls = cfg.playlists.map((x) => x.epgUrl).filter(Boolean);
        p.lastConfig = cfg;
        const key = playlistsKey(cfg);
        const changed = key !== p.playlistsKey;
        if (changed) Object.keys(catsCache).forEach((k) => delete catsCache[k]);
        p.playlistsKey = key;
        persist();
        const stale = Date.now() - (p.playlistsLoadedAt || 0) > 12 * 3600 * 1000;
        if (force || changed || stale || !s.channels.length) return loadServerPlaylists(cfg);
      })
      .catch((e: Error) => {
        if (e instanceof AuthError) forgetPairing();
        else toast('HomeTV Sync nicht erreichbar – zeige gespeicherte Kanäle');
      })
      .then(() => {
        s.syncing = false;
        render();
      });
  }

  // ---------- sync of favourites, watchlist and progress ----------
  let syncTimer = 0;
  let syncRunning: Promise<void> | null = null;

  function scheduleSync(): void {
    clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => syncNow(false), 4000);
  }

  function syncNow(manual: boolean): Promise<void> {
    if (!paired()) {
      if (manual) toast('Nicht mit Home Assistant verbunden – Einstellungen → Mit Home Assistant verbinden');
      return Promise.resolve();
    }
    if (syncRunning) return syncRunning;
    clearTimeout(syncTimer);
    s.syncing = true;
    render();
    syncRunning = sync
      .push(p.server as string, p.deviceToken as string)
      .then(() => (manual ? syncFromServer(false) : undefined))
      .then(() => {
        rebuildGroups();
        if (s.selectedGroup === FAV) refilter();
        if (s.section !== 'live' && isVirtual(s.v.selected)) showVirtual(s.v.selected);
        if (manual) toast('Synchronisiert');
      })
      .catch((e: Error) => {
        if (e.message === 'unauthorized') forgetPairing();
        else if (manual) toast('Sync fehlgeschlagen – Änderungen bleiben gespeichert und gehen beim nächsten Mal mit');
      })
      .then(() => {
        s.syncing = false;
        syncRunning = null;
        render();
      });
    return syncRunning;
  }

  // ---------- connect & pairing ----------
  let connectRun = 0; // bumping it cancels any running search or polling

  function openConnect(): void {
    s.screen = 'connect';
    startDiscovery();
  }

  function setPhase(phase: ConnectPhase, message = ''): void {
    if (phase === 'manual' && s.c.phase !== 'manual') s.c.prevPhase = s.c.phase === 'code' ? 'code' : 'notfound';
    s.c.phase = phase;
    s.c.message = message;
    s.c.focus = 0;
    render();
  }

  function startDiscovery(): void {
    const run = ++connectRun;
    setPhase('search');
    s.c.progress = '';
    discover({
      saved: p.server,
      localIp: getLocalIp(platform),
      isCancelled: () => run !== connectRun,
      onProgress: (msg) => {
        if (run !== connectRun) return;
        s.c.progress = msg;
        render();
      },
    }).then((base) => {
      if (run !== connectRun) return;
      if (base) beginPairing(base);
      else setPhase('notfound');
    });
  }

  function beginPairing(base: string): void {
    const run = ++connectRun;
    s.c.server = base;
    setPhase('loading', 'Verbinde mit ' + hostOf(base) + ' …');
    startPairing(base, getDeviceInfo(platform))
      .then((r) => {
        if (run !== connectRun) return;
        s.c.code = r.code;
        setPhase('code');
        pollPairing(base, r.pairId, run);
      })
      .catch((e: Error) => {
        if (run === connectRun) setPhase('notfound', 'Kopplung fehlgeschlagen: ' + e.message);
      });
  }

  function pollPairing(base: string, pairId: string, run: number): void {
    window.setTimeout(() => {
      if (run !== connectRun) return;
      pairStatus(base, pairId)
        .then((st) => {
          if (run !== connectRun) return;
          if (st.status === 'approved') onPaired(base, st.token, st.deviceName);
          else if (st.status === 'expired') beginPairing(base);
          else pollPairing(base, pairId, run);
        })
        .catch(() => {
          if (run === connectRun) pollPairing(base, pairId, run); // server busy or restarting – keep waiting
        });
    }, PAIR_POLL_MS);
  }

  function onPaired(base: string, token: string, name: string): void {
    connectRun++;
    p.server = base;
    p.deviceToken = token;
    p.deviceName = name;
    p.standalone = false;
    p.playlistsKey = undefined;
    persist();
    setPhase('loading', 'Gekoppelt als „' + name + '“ – lade Playlists …');
    syncFromServer(true)
      .then(() => syncNow(false))
      .then(() => {
        if (s.screen !== 'connect') return; // e.g. token rejected and connect reopened
        s.screen = 'main';
        s.section = 'live';
        s.zone = 'channels';
        render();
      });
  }

  function connectManual(): void {
    const input = s.c.manual.trim();
    if (!input) return;
    const base = toBaseUrl(input);
    const run = ++connectRun;
    setPhase('loading', 'Prüfe ' + hostOf(base) + ' …');
    probe(base, 3000).then((ok) => {
      if (run !== connectRun) return;
      if (ok) beginPairing(base);
      else setPhase('manual', 'Unter ' + hostOf(base) + ' antwortet kein HomeTV Sync. Läuft das Add-on?');
    });
  }

  function useStandalone(): void {
    connectRun++;
    p.standalone = true;
    persist();
    if (!s.channels.length) loadDemo();
    s.screen = 'main';
    s.section = 'live';
    s.zone = 'channels';
  }

  function openManual(): void {
    if (!s.c.manual) s.c.manual = p.server ? hostOf(p.server).replace(':' + SERVER_PORT, '') : '';
    setPhase('manual');
    s.c.focus = connectItems().findIndex((it) => it.cls === 'primary');
  }

  function padPress(key: string): void {
    if (key === '⌫') s.c.manual = s.c.manual.slice(0, -1);
    else if (s.c.manual.length < 40) s.c.manual += key;
    s.c.message = '';
  }

  function connectItems(): ConnectItem[] {
    const manual = { label: 'Manuell verbinden', row: 9, col: 0, act: openManual };
    const demo = { label: 'Ohne Server (Demo)', row: 9, col: 1, act: useStandalone };
    switch (s.c.phase) {
      case 'search':
      case 'loading':
      case 'code':
        return [manual, demo];
      case 'notfound':
        return [
          { label: 'Erneut suchen', row: 9, col: 0, act: startDiscovery },
          { ...manual, col: 1 },
          { ...demo, col: 2 },
        ];
      case 'manual': {
        const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
        const items: ConnectItem[] = keys.map((k, i) => ({
          label: k,
          row: Math.floor(i / 3),
          col: i % 3,
          cls: 'key',
          act: () => padPress(k),
        }));
        items.push({ label: 'Verbinden', row: 4, col: 0, cls: 'primary', act: connectManual });
        items.push({ label: 'Zurück', row: 4, col: 2, act: backFromManual });
        return items;
      }
    }
  }

  function backFromManual(): void {
    if (s.c.prevPhase === 'code' && s.c.server) beginPairing(s.c.server);
    else setPhase('notfound');
  }

  function moveConnectFocus(a: Action): void {
    const items = connectItems();
    const cur = items[s.c.focus] || items[0];
    let candidates: ConnectItem[] = [];
    if (a === 'left' || a === 'right') {
      const dir = a === 'left' ? -1 : 1;
      candidates = items
        .filter((it) => it.row === cur.row && (it.col - cur.col) * dir > 0)
        .sort((x, y) => Math.abs(x.col - cur.col) - Math.abs(y.col - cur.col));
    } else {
      const dir = a === 'up' ? -1 : 1;
      const rows = items.map((it) => it.row).filter((r) => (r - cur.row) * dir > 0);
      if (rows.length) {
        const target = dir > 0 ? Math.min(...rows) : Math.max(...rows);
        candidates = items
          .filter((it) => it.row === target)
          .sort((x, y) => Math.abs(x.col - cur.col) - Math.abs(y.col - cur.col));
      }
    }
    if (candidates.length) s.c.focus = items.indexOf(candidates[0]);
  }

  // ---------- live playback ----------
  /** VIDAA and Titan OS browsers cannot play raw MPEG-TS – Xtream servers offer the same channel as HLS. */
  function playable(url: string): string {
    if (platform !== 'tizen' && /\/live\/[^/]+\/[^/]+\/\d+\.ts$/.test(url)) {
      return url.replace(/\.ts$/, '.m3u8');
    }
    return url;
  }

  let overlayTimer = 0;
  function showOverlay(): void {
    s.overlay = true;
    clearTimeout(overlayTimer);
    overlayTimer = window.setTimeout(() => {
      s.overlay = false;
      s.fsFav = false;
      render();
    }, 4000);
  }

  function playChannel(c: Channel | undefined): void {
    if (!c) return;
    if (s.playingId === c.id) {
      s.fullscreen = true;
      showOverlay();
      return;
    }
    s.playingId = c.id;
    p.lastChannelId = c.id;
    persist();
    playLive(c);
  }

  /** Live streams may get their sound converted by the add-on (AC3/EAC3 → AAC). */
  function liveTranscoder(url: string): string | null {
    if (!paired() || !p.server || !p.deviceToken) return null;
    return (
      p.server.replace(/\/+$/, '') +
      '/api/v1/tc/start?t=' +
      encodeURIComponent(p.deviceToken) +
      '&u=' +
      encodeURIComponent(url)
    );
  }

  /** Films/episodes: same conversion, from a position on (AC3/EAC3/DTS sound → AAC). */
  // Safari (iPad/iPhone, also as a Home Screen app) plays a progressive video only from a
  // server that answers byte ranges – a stream converted on the fly has no length. It gets
  // the film as HLS instead, which Safari plays natively (HEVC included).
  const safariLike =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) ||
    (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|FxiOS|Android|Edg/.test(navigator.userAgent));

  function vodTranscoder(url: string, start?: number, extra?: string): string | null {
    const base = liveTranscoder(url);
    const path = safariLike ? '/tc/vodhls?' : '/tc/vod?';
    return base ? base.replace('/tc/start?', path) + '&ss=' + Math.max(0, Math.floor(start || 0)) + (extra || '') : null;
  }

  /** Names of a film's subtitles as the add-on read them from the file. */
  function subtitleInfo(url: string): string | null {
    const base = liveTranscoder(url);
    return base ? base.replace('/tc/start?', '/subinfo?') : null;
  }

  /** Subtitle text the add-on reads out of the film while streaming it. */
  function subtitleSource(sid: string, from: number): string | null {
    if (!paired() || !p.server || !p.deviceToken) return null;
    return p.server.replace(/\/+$/, '') + '/api/v1/subs/' + sid + '?t=' + encodeURIComponent(p.deviceToken) + '&from=' + from;
  }

  function playLive(c: Channel): void {
    if (player.setTranscoder) player.setTranscoder(liveTranscoder);
    if (player.setSubtitleSource) player.setSubtitleSource(null);
    player.play(playable(c.url));
  }

  function zap(delta: number): void {
    if (!s.visible.length) return;
    let idx = s.visible.findIndex((c) => c.id === s.playingId);
    idx = (idx + delta + s.visible.length) % s.visible.length;
    const c = s.visible[idx];
    s.channelIndex = idx;
    s.playingId = c.id;
    p.lastChannelId = c.id;
    persist();
    playLive(c);
    showOverlay();
  }

  // ---------- films & series: data ----------
  function xtreamPlaylists(): ServerPlaylist[] {
    const cfg = p.lastConfig;
    return cfg ? cfg.playlists.filter((x) => x.type === 'xtream' && x.xtream) : [];
  }

  function loginFor(pid: string): XtreamLogin | null {
    const pl = xtreamPlaylists().find((x) => x.id === pid);
    return pl && pl.xtream ? pl.xtream : null;
  }

  function client(): XtreamClient {
    return new XtreamClient(p.server as string, p.deviceToken as string);
  }

  const isVirtual = (key: string) =>
    key === V_CONTINUE || key === V_FAV || key === V_WATCH || key === V_NEWEP || key === V_NEWSER;

  function virtualCats(): VCat[] {
    return [
      { key: V_CONTINUE, label: 'Weiterschauen' },
      { key: V_FAV, label: 'Favoriten' },
      { key: V_WATCH, label: 'Merkliste' },
    ].concat(
      s.v.kind === 'series' && xtreamPlaylists().length
        ? [
            { key: V_NEWEP, label: 'Neue Folgen' },
            { key: V_NEWSER, label: 'Neue Serien' },
          ]
        : [],
    );
  }

  // ---- "Neue Folgen" / "Neue Serien": the add-on remembers which series it has seen and when
  let newsCache: { at: number; list: (SeriesNews & { pid: string })[] } | null = null;
  function loadNews(): Promise<(SeriesNews & { pid: string })[]> {
    if (newsCache && Date.now() - newsCache.at < 10 * 60000) return Promise.resolve(newsCache.list);
    return Promise.all(
      xtreamPlaylists().map((pl) =>
        client()
          .news(pl.id)
          .then((l) => l.map((n) => ({ ...n, pid: pl.id })))
          .catch(() => [] as (SeriesNews & { pid: string })[]),
      ),
    ).then((lists) => {
      const list = ([] as (SeriesNews & { pid: string })[]).concat(...lists);
      newsCache = { at: Date.now(), list };
      return list;
    });
  }

  /** When the household last watched (or marked) something of this series. */
  function lastSeenOfSeries(pid: string, sid: string): number {
    let last = 0;
    const key = 'series:' + pid + ':' + sid;
    const f = sync.get('favorites', key);
    const w = sync.get('watchlist', key);
    if (f && f.on) last = Math.max(last, f.t);
    if (w && w.on) last = Math.max(last, w.t);
    sync.list('progress', (k, e) => k.indexOf('ep:') === 0 && !!e.meta && e.meta.seriesId === sid && e.meta.playlistId === pid).forEach(
      ([, e]) => {
        last = Math.max(last, e.t);
      },
    );
    return last;
  }

  function newsItems(key: string, list: (SeriesNews & { pid: string })[]): VItem[] {
    const now = Date.now();
    const item = (n: SeriesNews & { pid: string }, sub: string): VItem => ({
      key: 'series:' + n.pid + ':' + n.id,
      meta: { type: 'series', title: n.name, poster: n.cover, playlistId: n.pid, id: n.id },
      sub,
    });
    const day = (ms: number) => {
      const d = new Date(ms);
      return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.';
    };
    if (key === V_NEWSER) {
      return list
        .filter((n) => n.first && now - n.first < NEW_SERIES_MS)
        .sort((a, b) => b.first - a.first)
        .map((n) => item(n, 'neu seit ' + day(n.first)));
    }
    return list
      .filter((n) => n.modified && now - n.modified < NEW_EPISODES_MS)
      .map((n) => ({ n, seen: lastSeenOfSeries(n.pid, n.id) }))
      .filter((x) => x.seen > 0 && x.n.modified > x.seen)
      .sort((a, b) => b.n.modified - a.n.modified)
      .map((x) => item(x.n, 'neue Folgen · ' + day(x.n.modified)));
  }

  function openVod(kind: 'movies' | 'series'): void {
    s.section = kind;
    s.screen = 'main';
    s.zone = 'channels'; // leaves the menu
    s.detail = null;
    if (s.v.kind !== kind || !s.v.cats.length) {
      s.v.kind = kind;
      s.v.cats = virtualCats();
      s.v.catIndex = 0;
      s.v.catOffset = 0;
      s.v.zone = 'cats';
      loadCats(kind);
      showVirtual(V_CONTINUE);
    } else if (isVirtual(s.v.selected)) showVirtual(s.v.selected);
    syncNow(false);
  }

  function loadCats(kind: 'movies' | 'series'): void {
    const pls = xtreamPlaylists();
    if (!pls.length || !paired()) return;
    if (catsCache[kind]) {
      s.v.cats = virtualCats().concat(catsCache[kind]);
      return;
    }
    const multi = pls.length > 1;
    Promise.all(
      pls.map((pl) =>
        (kind === 'movies' ? client().vodCategories(pl.id) : client().seriesCategories(pl.id))
          .then((cats) =>
            cats.map((c) => ({
              key: pl.id + ':' + c.category_id,
              label: (multi ? pl.name + ' · ' : '') + c.category_name,
              pid: pl.id,
              catId: String(c.category_id),
            })),
          )
          .catch((e: Error) => {
            toast('„' + pl.name + '“: ' + e.message);
            return [] as VCat[];
          }),
      ),
    ).then((lists) => {
      catsCache[kind] = ([] as VCat[]).concat(...lists);
      if (s.v.kind === kind) {
        s.v.cats = virtualCats().concat(catsCache[kind]);
        render();
      }
    });
  }

  function progressOf(key: string): SyncEntry | undefined {
    return sync.get('progress', key);
  }

  function itemFromEntry(key: string, e: SyncEntry): VItem | null {
    if (!e.meta) return null;
    const m = e.meta;
    if (m.type === 'episode') {
      const left = e.dur && e.pos ? Math.max(0, Math.round((e.dur - e.pos) / 60)) : 0;
      return {
        key,
        meta: m,
        sub: epLabel(m.season, m.episode) + (left ? ' · noch ' + left + ' Min.' : ''),
        progress: e.dur ? (e.pos || 0) / e.dur : 0,
      };
    }
    const pr = m.type === 'movie' ? progressOf(key) : undefined;
    return {
      key,
      meta: m,
      sub: pr && !pr.watched && pr.pos ? 'bei ' + fmtTime(pr.pos) : undefined,
      progress: pr && !pr.watched && pr.dur ? (pr.pos || 0) / pr.dur : undefined,
    };
  }

  function showVirtual(key: string): void {
    const kind = s.v.kind;
    if (key === V_NEWEP || key === V_NEWSER) {
      s.v.selected = key;
      s.v.error = '';
      if (!newsCache) {
        s.v.items = [];
        s.v.loading = true;
      }
      loadNews().then((list) => {
        if (s.v.selected !== key) return;
        s.v.items = newsItems(key, list);
        s.v.itemIndex = clamp(s.v.itemIndex, 0, Math.max(0, s.v.items.length - 1));
        s.v.loading = false;
        render();
      });
      return;
    }
    const prefix = kind === 'movies' ? 'movie:' : 'series:';
    let entries: [string, SyncEntry][] = [];
    if (key === V_CONTINUE) {
      entries = sync.list(
        'progress',
        (k, e) => k.indexOf(kind === 'movies' ? 'movie:' : 'ep:') === 0 && !e.watched && (e.pos || 0) > 0 && !!e.meta,
      );
      if (kind === 'series') {
        // one tile per series: the most recent episode
        const seen: Record<string, true> = {};
        entries = entries.filter(([, e]) => {
          const sid = (e.meta && e.meta.playlistId + ':' + e.meta.seriesId) || '';
          if (seen[sid]) return false;
          seen[sid] = true;
          return true;
        });
      }
    } else {
      entries = sync.list(key === V_FAV ? 'favorites' : 'watchlist', (k, e) => k.indexOf(prefix) === 0 && !!e.on && !!e.meta);
    }
    s.v.selected = key;
    s.v.items = sortItems(
      entries
        .map(([k, e]) => {
          const it = itemFromEntry(k, e);
          if (it && !it.added && e.t) it.added = e.t > 1e11 ? e.t / 1000 : e.t;
          return it;
        })
        .filter((x): x is VItem => !!x),
    );
    s.v.itemIndex = clamp(s.v.itemIndex, 0, Math.max(0, s.v.items.length - 1));
    s.v.loading = false;
    s.v.error = '';
  }

  // ---- sorting of the film/series grid (one choice for all lists, kept on this device)
  const SORTS: { id: string; label: string }[] = [
    { id: '', label: 'Standard' },
    { id: 'added_desc', label: 'Neu hinzugefügt zuerst' },
    { id: 'added_asc', label: 'Zuerst hinzugefügt zuerst' },
    { id: 'year_desc', label: 'Erscheinungsjahr: neueste zuerst' },
    { id: 'year_asc', label: 'Erscheinungsjahr: älteste zuerst' },
    { id: 'title', label: 'Titel A–Z' },
  ];

  /** Year of release: mostly in the title, "Dutton Ranch (2026)". */
  function yearOf(it: VItem): number {
    const t = it.meta.type === 'episode' ? it.meta.seriesTitle || it.meta.title : it.meta.title;
    const m = (t || '').match(/(?:\(|\[|\s|-)((?:19|20)\d{2})(?:\)|\]|\s|$)/g);
    if (!m) return 0;
    const y = m[m.length - 1].match(/(19|20)\d{2}/);
    return y ? +y[0] : 0;
  }

  function sortItems(list: VItem[]): VItem[] {
    const mode = p.vodSort || '';
    if (!mode) return list;
    const out = list.map((it, i) => ({ it, i }));
    const tie = (a: { i: number }, b: { i: number }) => a.i - b.i;
    const by = (f: (it: VItem) => number, dir: number) => (a: { it: VItem; i: number }, b: { it: VItem; i: number }) => {
      const x = f(a.it);
      const y = f(b.it);
      // unknown values always last
      if (!x && y) return 1;
      if (x && !y) return -1;
      return (x - y) * dir || tie(a, b);
    };
    if (mode === 'added_desc') out.sort(by((it) => it.added || 0, -1));
    else if (mode === 'added_asc') out.sort(by((it) => it.added || 0, 1));
    else if (mode === 'year_desc') out.sort(by(yearOf, -1));
    else if (mode === 'year_asc') out.sort(by(yearOf, 1));
    else if (mode === 'title')
      out.sort((a, b) => a.it.meta.title.localeCompare(b.it.meta.title, 'de', { sensitivity: 'base' }) || tie(a, b));
    return out.map((x) => x.it);
  }

  function sortMenu(): void {
    const cur = p.vodSort || '';
    s.modal = {
      title: 'Sortieren',
      options: SORTS.map((o) => ({
        label: (o.id === cur ? '✓ ' : '') + o.label,
        act: () => {
          p.vodSort = o.id;
          persist();
          const key = s.v.selected;
          const cached = itemsCache[s.v.kind + '|' + key];
          if (isVirtual(key)) showVirtual(key);
          else if (cached) s.v.items = sortItems(cached);
          s.v.itemIndex = 0;
          s.v.rowOffset = 0;
          gridScrollTo0 = true;
          s.v.zone = 'sort';
        },
      })),
      index: Math.max(0, SORTS.findIndex((o) => o.id === cur)),
      list: true,
    };
  }

  function selectCat(cat: VCat): void {
    s.v.itemIndex = 0;
    s.v.rowOffset = 0;
    if (isVirtual(cat.key)) {
      showVirtual(cat.key);
      return;
    }
    s.v.selected = cat.key;
    const cacheKey = s.v.kind + '|' + cat.key;
    if (itemsCache[cacheKey]) {
      s.v.items = sortItems(itemsCache[cacheKey]);
      s.v.error = '';
      return;
    }
    s.v.items = [];
    s.v.loading = true;
    s.v.error = '';
    const pid = cat.pid as string;
    const kind = s.v.kind;
    const req: Promise<VItem[]> =
      kind === 'movies'
        ? client()
            .vodStreams(pid, cat.catId as string)
            .then((list) =>
              list.map((x) => {
                const key = 'movie:' + pid + ':' + x.stream_id;
                const pr = progressOf(key);
                return {
                  key,
                  meta: {
                    type: 'movie' as const,
                    title: x.name,
                    poster: x.stream_icon,
                    playlistId: pid,
                    id: String(x.stream_id),
                    ext: x.container_extension || 'mp4',
                  },
                  progress: pr && !pr.watched && pr.dur ? (pr.pos || 0) / pr.dur : undefined,
                  added: +((x as { added?: string | number }).added || 0) || undefined,
                };
              }),
            )
        : client()
            .series(pid, cat.catId as string)
            .then((list) =>
              list.map((x) => ({
                key: 'series:' + pid + ':' + x.series_id,
                meta: {
                  type: 'series' as const,
                  title: x.name,
                  poster: x.cover,
                  playlistId: pid,
                  id: String(x.series_id),
                },
                added: +((x as { last_modified?: string | number }).last_modified || 0) || undefined,
              })),
            );
    req
      .then((items) => {
        itemsCache[cacheKey] = items;
        if (s.v.selected === cat.key && s.v.kind === kind) s.v.items = sortItems(items);
      })
      .catch((e: Error) => {
        if (s.v.selected === cat.key) s.v.error = 'Konnte nicht geladen werden: ' + e.message;
      })
      .then(() => {
        if (s.v.selected === cat.key) s.v.loading = false;
        render();
      });
  }

  // ---------- films & series: detail ----------
  function openItem(item: VItem): void {
    if (item.meta.type === 'episode') {
      openContinueEpisode(item);
      return;
    }
    const d: Detail = {
      item,
      loading: true,
      episodes: [],
      seasons: [],
      seasonIdx: 0,
      epIndex: 0,
      epOffset: 0,
      epAction: false,
      focus: 'buttons',
      btn: 0,
    };
    s.detail = d;
    const m = item.meta;
    if (!loginFor(m.playlistId)) {
      d.loading = false;
      d.error = 'Die Playlist dieses Titels ist diesem TV nicht mehr zugewiesen.';
      return;
    }
    if (m.type === 'movie') {
      client()
        .vodInfo(m.playlistId, m.id)
        .then((res) => {
          const i = res.info || {};
          d.plot = i.plot;
          d.facts = [
            (i.releasedate || '').slice(0, 4),
            i.genre,
            i.duration_secs ? Math.round(i.duration_secs / 60) + ' Min.' : i.duration,
            i.rating ? '★ ' + i.rating : '',
          ]
            .filter(Boolean)
            .join(' · ');
          if (!m.poster && (i.cover_big || i.movie_image)) m.poster = i.cover_big || i.movie_image;
        })
        .catch(() => {
          /* details are optional – playing works without them */
        })
        .then(() => {
          d.loading = false;
          render();
        });
    } else {
      client()
        .seriesInfo(m.playlistId, m.id)
        .then((res) => {
          const i = res.info || {};
          d.plot = i.plot;
          d.facts = [(i.releaseDate || '').slice(0, 4), i.genre, i.rating ? '★ ' + i.rating : '']
            .filter(Boolean)
            .join(' · ');
          d.episodes = res.episodes;
          d.seasons = d.episodes
            .map((e) => e.season)
            .filter((x, idx, arr) => arr.indexOf(x) === idx);
          const next = nextEpisode(d);
          if (next) {
            d.seasonIdx = Math.max(0, d.seasons.indexOf(next.ep.season));
            d.epIndex = Math.max(0, seasonEpisodes(d).indexOf(next.ep));
          }
        })
        .catch((e: Error) => {
          d.error = 'Folgen konnten nicht geladen werden: ' + e.message;
        })
        .then(() => {
          d.loading = false;
          render();
        });
    }
  }

  function seasonEpisodes(d: Detail): Episode[] {
    const season = d.seasons[d.seasonIdx];
    return d.episodes.filter((e) => e.season === season);
  }

  const epKey = (pid: string, ep: Episode | { id: string }) => 'ep:' + pid + ':' + ep.id;

  /** Where to continue a series: the started episode, or the one after the last watched. */
  function nextEpisode(d: Detail): { ep: Episode; resumeAt: number } | null {
    if (!d.episodes.length) return null;
    const pid = d.item.meta.playlistId;
    let latest = -1;
    let latestT = 0;
    d.episodes.forEach((ep, i) => {
      const e = progressOf(epKey(pid, ep));
      if (e && e.t > latestT) {
        latestT = e.t;
        latest = i;
      }
    });
    if (latest < 0) return { ep: d.episodes[0], resumeAt: 0 };
    const e = progressOf(epKey(pid, d.episodes[latest])) as SyncEntry;
    if (!e.watched && (e.pos || 0) > 0) return { ep: d.episodes[latest], resumeAt: e.pos || 0 };
    const nxt = d.episodes[latest + 1];
    return nxt ? { ep: nxt, resumeAt: 0 } : { ep: d.episodes[latest], resumeAt: 0 };
  }

  function favLabel(on: boolean): string {
    return on ? '♥ Favorit' : '♡ Favorit';
  }

  function detailButtons(d: Detail): ModalOption[] {
    const m = d.item.meta;
    const key = d.item.key;
    const out: ModalOption[] = [];
    if (m.type === 'movie') {
      const pr = progressOf(key);
      if (pr && !pr.watched && (pr.pos || 0) > 30) {
        out.push({ label: '▶ Fortsetzen ab ' + fmtTime(pr.pos || 0), act: () => playMovie(d.item, pr.pos || 0) });
        out.push({ label: 'Von vorne', act: () => playMovie(d.item, 0) });
      } else {
        out.push({ label: '▶ Abspielen', act: () => playMovie(d.item, 0) });
      }
    } else {
      const next = nextEpisode(d);
      if (next) {
        const label =
          (next.resumeAt > 0 ? '▶ Weiter: ' : '▶ ') + epLabel(next.ep.season, next.ep.episode) +
          (next.resumeAt > 0 ? ' ab ' + fmtTime(next.resumeAt) : '');
        out.push({ label, act: () => playEpisode(d, next.ep, next.resumeAt) });
      }
    }
    out.push({
      label: favLabel(sync.isOn('favorites', key)),
      act: () => {
        sync.toggle('favorites', key, m);
        scheduleSync();
      },
    });
    out.push({
      label: sync.isOn('watchlist', key) ? '✓ Gemerkt' : '+ Merken',
      act: () => {
        sync.toggle('watchlist', key, m);
        scheduleSync();
      },
    });
    return out;
  }

  function episodeMeta(d: Detail, ep: Episode): VodMeta {
    const m = d.item.meta;
    return {
      type: 'episode',
      title: ep.title,
      poster: m.poster,
      playlistId: m.playlistId,
      id: ep.id,
      ext: ep.ext,
      seriesId: m.id,
      seriesTitle: m.title,
      season: ep.season,
      episode: ep.episode,
    };
  }

  function chooseEpisode(d: Detail, ep: Episode): void {
    const pr = progressOf(epKey(d.item.meta.playlistId, ep));
    if (pr && !pr.watched && (pr.pos || 0) > 30) {
      s.modal = {
        title: epLabel(ep.season, ep.episode) + ' · ' + ep.title,
        sub: 'Du warst bei ' + fmtTime(pr.pos || 0) + (pr.dur ? ' von ' + fmtTime(pr.dur) : ''),
        options: [
          { label: '▶ Fortsetzen', act: () => playEpisode(d, ep, pr.pos || 0) },
          { label: 'Von vorne', act: () => playEpisode(d, ep, 0) },
        ],
        index: 0,
      };
    } else playEpisode(d, ep, 0);
  }

  function toggleEpisodeWatched(d: Detail, ep: Episode): void {
    const key = epKey(d.item.meta.playlistId, ep);
    const pr = progressOf(key);
    const watched = !(pr && pr.watched);
    sync.setWatched(key, watched, episodeMeta(d, ep));
    toast(epLabel(ep.season, ep.episode) + (watched ? ' als gesehen markiert' : ' als ungesehen markiert'));
    scheduleSync();
  }

  /** OK on a season: mark the whole season (or everything up to it) as seen / unseen. */
  function seasonMenu(d: Detail): void {
    const season = d.seasons[d.seasonIdx];
    const eps = seasonEpisodes(d);
    const mark = (list: Episode[], watched: boolean, text: string) => {
      list.forEach((ep) => {
        const key = epKey(d.item.meta.playlistId, ep);
        const pr = progressOf(key);
        if (!!(pr && pr.watched) !== watched) sync.setWatched(key, watched, episodeMeta(d, ep));
      });
      toast(text);
      scheduleSync();
    };
    const upTo = d.episodes.filter((e) => e.season <= season);
    const options = [
      { label: '▶ Folgen anzeigen', act: () => { d.focus = 'episodes'; } },
      { label: '✓ Staffel ' + season + ' gesehen', act: () => mark(eps, true, 'Staffel ' + season + ' als gesehen markiert') },
    ];
    if (d.seasonIdx > 0) {
      options.push({ label: '✓ Staffel 1 bis ' + season + ' gesehen', act: () => mark(upTo, true, 'Staffel 1–' + season + ' als gesehen markiert') });
    }
    options.push({ label: '↺ Staffel ' + season + ' ungesehen', act: () => mark(eps, false, 'Staffel ' + season + ' als ungesehen markiert') });
    s.modal = { title: d.item.meta.title + ' · Staffel ' + season, sub: eps.length + ' Folgen', options, index: 0 };
  }

  /** In the episode list: everything before this episode as seen (catching up after watching elsewhere). */
  function markUpTo(d: Detail, ep: Episode): void {
    const list = d.episodes.filter((e) => e.season < ep.season || (e.season === ep.season && e.episode <= ep.episode));
    list.forEach((e) => {
      const key = epKey(d.item.meta.playlistId, e);
      const pr = progressOf(key);
      if (!(pr && pr.watched)) sync.setWatched(key, true, episodeMeta(d, e));
    });
    toast('Bis ' + epLabel(ep.season, ep.episode) + ' als gesehen markiert');
    scheduleSync();
  }

  /** "Weiterschauen" tile of a series: resume right away or open the series. */
  function openContinueEpisode(item: VItem): void {
    const m = item.meta;
    const pr = progressOf(item.key);
    const login = loginFor(m.playlistId);
    const seriesItem: VItem = {
      key: 'series:' + m.playlistId + ':' + m.seriesId,
      meta: { type: 'series', title: m.seriesTitle || m.title, poster: m.poster, playlistId: m.playlistId, id: m.seriesId || '' },
    };
    const options: ModalOption[] = [];
    if (login) {
      options.push({
        label: '▶ Fortsetzen' + (pr && pr.pos ? ' ab ' + fmtTime(pr.pos) : ''),
        act: () => {
          startVod(item.key, m, episodeUrl(login, m.id, m.ext || 'mp4'), (pr && pr.pos) || 0);
          loadFollowingEpisodes(item.key, m);
        },
      });
    }
    options.push({ label: 'Zur Serie', act: () => openItem(seriesItem) });
    options.push({ label: '✕ Aus Weiterschauen entfernen', act: () => removeFromContinue(item) });
    s.modal = {
      title: (m.seriesTitle || '') + ' · ' + epLabel(m.season, m.episode),
      sub: m.title,
      options,
      index: 0,
    };
  }

  // ---------- films & series: playback ----------
  let progressTimer = 0;
  let vodOverlayTimer = 0;

  function playMovie(item: VItem, startAt: number): void {
    const login = loginFor(item.meta.playlistId);
    if (!login) return;
    startVod(item.key, item.meta, movieUrl(login, item.meta.id, item.meta.ext || 'mp4'), startAt);
  }

  function playEpisode(d: Detail, ep: Episode, startAt: number): void {
    const login = loginFor(d.item.meta.playlistId);
    if (!login) return;
    const idx = d.episodes.indexOf(ep);
    startVod(
      epKey(d.item.meta.playlistId, ep),
      episodeMeta(d, ep),
      episodeUrl(login, ep.id, ep.ext),
      startAt,
      d.episodes.slice(idx + 1),
    );
  }

  function startVod(key: string, meta: VodMeta, url: string, startAt: number, episodes?: Episode[]): void {
    const login = loginFor(meta.playlistId);
    if (!login) return;
    s.modal = null;
    s.playingId = ''; // live preview stops
    s.vod = { key, meta, episodes, login };
    s.fullscreen = true;
    if (player.setTranscoder) player.setTranscoder(vodTranscoder, true);
    if (player.setSubtitleSource) player.setSubtitleSource(subtitleSource, subtitleInfo);
    // Safari plays MP4/MOV/HLS itself; MKV, AVI … go straight to the add-on
    if (player.setDirectCheck) player.setDirectCheck(safariLike ? (u) => /\.(mp4|m4v|mov|m3u8)(\?|$)/i.test(u) : null);
    player.play(url, startAt > 0 ? startAt : undefined);
    applySubtitlePref();
    showVodOverlay();
    clearInterval(progressTimer);
    progressTimer = window.setInterval(() => saveVodProgress(false), PROGRESS_EVERY_MS);
  }

  function saveVodProgress(pushNow: boolean): void {
    const v = s.vod;
    if (!v) return;
    const pos = player.position();
    const dur = player.duration();
    if (dur > 0 && pos > 5) {
      sync.setProgress(v.key, pos, dur, v.meta);
      pruneWatchlist(v);
      if (pushNow) syncNow(false);
      else scheduleSync();
    }
  }

  /** Setting "Merkliste: automatisch entfernen": a watched film, or a series whose last
   *  episode was watched, leaves the watchlist. */
  function pruneWatchlist(v: VodPlayback): void {
    if (!p.watchlistAuto) return;
    const pr = progressOf(v.key);
    if (!pr || !pr.watched) return;
    let key = v.key;
    if (v.meta.type === 'episode') {
      if ((v.episodes && v.episodes.length) || !v.meta.seriesId) return;
      key = 'series:' + v.meta.playlistId + ':' + v.meta.seriesId;
    }
    if (!sync.isOn('watchlist', key)) return;
    sync.toggle('watchlist', key);
    scheduleSync();
    toast('Von der Merkliste entfernt');
  }

  // ---- subtitles: the language picked last is chosen again for every film and episode
  let subTimer = 0;

  /** Subtitles show up a moment after the start: wait for them, then pick the remembered language. */
  function applySubtitlePref(): void {
    clearInterval(subTimer);
    if (p.subLang == null || !player.subtitleTracks || !player.setSubtitle) return;
    const key = s.vod ? s.vod.key : '';
    let tries = 0;
    subTimer = window.setInterval(() => {
      if (!s.vod || s.vod.key !== key || ++tries > 20) return clearInterval(subTimer);
      const list = player.subtitleTracks ? player.subtitleTracks() : [];
      if (!list.length) return;
      clearInterval(subTimer);
      if (!p.subLang) return player.setSubtitle && player.setSubtitle('');
      const hit = list.find((t) => !t.forced && sameLang(t.lang, p.subLang as string)) || list.find((t) => sameLang(t.lang, p.subLang as string));
      if (hit && player.setSubtitle) player.setSubtitle(hit.id);
    }, 1000);
  }

  function subtitleLabel(): string {
    const list = player.subtitleTracks ? player.subtitleTracks() : [];
    const on = player.subtitle ? player.subtitle() : '';
    const t = on ? list.find((x) => x.id === on) : undefined;
    return t ? 'UT: ' + (langName(t.lang) || t.label) : 'UT: Aus';
  }

  function subtitleMenu(): void {
    const list = player.subtitleTracks ? player.subtitleTracks() : [];
    if (!list.length) {
      toast('Keine Untertitel verfügbar');
      return;
    }
    const on = player.subtitle ? player.subtitle() : '';
    const pick = (id: string, lang: string, name: string) => {
      if (player.setSubtitle) player.setSubtitle(id);
      if (id && player instanceof Html5Player) {
        // some TVs list the subtitles of a film but never hand over their text
        const key = s.vod ? s.vod.key : '';
        window.setTimeout(() => {
          if (s.vod && s.vod.key === key && player.subtitle && player.subtitle() === id && (player as Html5Player).subtitleHasText() === false)
            toast('Der TV liefert für diese Untertitel keinen Text');
        }, 60000);
      }
      p.subLang = id ? lang : '';
      persist();
      toast(id ? 'Untertitel: ' + name : 'Untertitel aus');
      showVodOverlay();
    };
    s.modal = {
      title: 'Untertitel',
      options: [
        { label: (on ? '' : '✓ ') + 'Aus', act: () => pick('', '', '') },
        ...(() => {
          const names = list.map(
            (t) => (t.label && t.label !== t.lang ? t.label : langName(t.lang) || t.label) + (t.forced ? ' (nur Fremdsprache)' : t.sdh ? ' (Hörgeschädigte)' : ''),
          );
          const seen: Record<string, number> = {};
          return list.map((t, i) => {
            const n = names[i];
            // the same language several times: number them (often normal and for the hard of hearing)
            const name = names.filter((x) => x === n).length > 1 ? n + ' ' + (seen[n] = (seen[n] || 0) + 1) : n;
            return { label: (t.id === on ? '✓ ' : '') + name, act: () => pick(t.id, t.lang, name) };
          });
        })(),
      ],
      index: Math.max(0, list.findIndex((t) => t.id === on) + 1),
    };
  }

  // Touch tablets/browsers: the film covers the whole screen including the status bar
  // (clock, battery). iPad and desktop browsers allow that for the page; iPhone does not.
  let screenFs = false;
  function enterScreenFullscreen(): void {
    if (!touchUI && !safariLike) return;
    try {
      const d = document as Document & { webkitFullscreenElement?: Element };
      if (document.fullscreenElement || d.webkitFullscreenElement) return;
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      const dd = document as Document & { webkitFullscreenEnabled?: boolean };
      if (safariLike)
        sendLog(
          'Vollbild: fullscreenEnabled ' + String(document.fullscreenEnabled) + ', webkit ' + String(dd.webkitFullscreenEnabled) +
            ', standalone ' + String((navigator as Navigator & { standalone?: boolean }).standalone) + ', ' + navigator.userAgent.slice(0, 120),
        );
      if (el.requestFullscreen) el.requestFullscreen().catch((e: Error) => safariLike && sendLog('Vollbild abgelehnt: ' + e.message));
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else if (safariLike) sendLog('Vollbild: keine Funktion vorhanden');
    } catch (e) {
      /* not allowed here */
    }
  }

  function leaveScreenFullscreen(): void {
    try {
      const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (d.webkitFullscreenElement && d.webkitExitFullscreen) d.webkitExitFullscreen();
    } catch (e) {
      /* ignore */
    }
  }

  function stopVod(): void {
    // an episode started without its series page (e.g. from "Weiterschauen"): Back leads to
    // the series first, a second Back to the list
    const ended = s.vod ? s.vod.meta : null;
    const toSeries = !!(ended && ended.type === 'episode' && ended.seriesId && !s.detail && s.section === 'series');
    clearInterval(subTimer);
    autoplay.until = 0;
    saveVodProgress(true);
    clearInterval(progressTimer);
    player.stop();
    s.vod = null;
    s.fullscreen = false;
    s.overlay = false;
    s.ctrl.bar = false;
    seek.active = false;
    clearTimeout(seek.timer);
    if (s.section !== 'live' && isVirtual(s.v.selected)) showVirtual(s.v.selected);
    if (toSeries && ended) {
      openItem({
        key: 'series:' + ended.playlistId + ':' + ended.seriesId,
        meta: {
          type: 'series',
          title: ended.seriesTitle || ended.title,
          poster: ended.poster,
          playlistId: ended.playlistId,
          id: ended.seriesId || '',
        },
      });
    }
  }

  /** Episode started without its series list (e.g. "Weiterschauen"): fetch what comes after it. */
  function loadFollowingEpisodes(key: string, m: VodMeta): void {
    if (m.type !== 'episode' || !m.seriesId) return;
    client()
      .seriesInfo(m.playlistId, m.seriesId)
      .then((res) => {
        const v = s.vod;
        if (!v || v.key !== key) return;
        const idx = res.episodes.findIndex((e) => e.id === m.id);
        if (idx >= 0) v.episodes = res.episodes.slice(idx + 1);
      })
      .catch(() => {
        /* no autoplay then */
      });
  }

  // ---- autoplay: "Nächste Folge in 10 s" shortly before the end, then the next episode starts
  const AUTOPLAY_BEFORE_END = 12; // seconds before the end the countdown appears
  const autoplay = { key: '', until: 0, cancelled: '' };

  function autoplayOn(): boolean {
    return p.autoplay !== false;
  }

  function nextOf(v: VodPlayback): Episode | undefined {
    return v.episodes && v.episodes[0];
  }

  function playNextEpisode(): void {
    const v = s.vod;
    const next = v && nextOf(v);
    if (!v || !next) return;
    autoplay.until = 0;
    const dur = player.duration();
    if (dur > 0) sync.setProgress(v.key, dur, dur, v.meta); // counts as watched
    const meta: VodMeta = { ...v.meta, id: next.id, ext: next.ext, title: next.title, season: next.season, episode: next.episode };
    toast('Nächste Folge: ' + epLabel(next.season, next.episode) + ' · ' + next.title);
    startVod('ep:' + meta.playlistId + ':' + next.id, meta, episodeUrl(v.login, next.id, next.ext), 0, v.episodes!.slice(1));
    syncNow(false);
  }

  function cancelAutoplay(): void {
    if (s.vod) autoplay.cancelled = s.vod.key;
    autoplay.until = 0;
  }

  /** Called every second while an episode plays. */
  function autoplayTick(): void {
    const v = s.vod;
    if (!v || v.meta.type !== 'episode' || !autoplayOn() || !nextOf(v) || autoplay.cancelled === v.key) {
      if (autoplay.until) {
        autoplay.until = 0;
        render();
      }
      return;
    }
    const dur = player.duration();
    const pos = player.position();
    if (!(dur > 60) || player.isPaused()) return;
    if (!autoplay.until && dur - pos <= AUTOPLAY_BEFORE_END) {
      autoplay.key = v.key;
      autoplay.until = Date.now() + Math.max(3, dur - pos - 2) * 1000;
    }
    if (autoplay.until && autoplay.key === v.key) {
      if (Date.now() >= autoplay.until) playNextEpisode();
      render();
    }
  }
  setInterval(autoplayTick, 1000);

  function onVodEnded(): void {
    const v = s.vod;
    if (!v) return;
    const dur = player.duration();
    sync.setProgress(v.key, dur, dur, v.meta); // counts as watched
    pruneWatchlist(v);
    if (nextOf(v) && autoplayOn() && autoplay.cancelled !== v.key) playNextEpisode();
    else stopVod();
    render();
  }

  function showVodOverlay(): void {
    s.overlay = true;
    clearTimeout(vodOverlayTimer);
    vodOverlayTimer = window.setTimeout(() => {
      if (!player.isPaused() && !s.ctrl.bar) s.overlay = false;
      render();
    }, 5000);
  }

  // ---------- global search: live TV, films and series ----------
  const KB_KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789'.split('').concat(['␣', '⌫', '✕']);
  const KB_COLS = 6;
  const SEARCH_TITLES = ['Live TV', 'Filme', 'Serien'];
  interface SearchHit {
    channel?: Channel;
    item?: VItem;
  }
  const q = {
    text: '',
    kb: 0,
    zone: 'kb' as 'kb' | 'res',
    sec: 0,
    idx: [0, 0, 0],
    loading: false,
    results: [[], [], []] as SearchHit[][],
  };
  let vodIndex: { movies: VItem[]; series: VItem[] } | null = null;
  let searchTimer = 0;
  let fromSearch = false;

  const norm = (text: string) =>
    text
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  function movieItem(pid: string, x: XVod): VItem {
    const key = 'movie:' + pid + ':' + x.stream_id;
    const pr = progressOf(key);
    return {
      key,
      meta: { type: 'movie', title: x.name, poster: x.stream_icon, playlistId: pid, id: String(x.stream_id), ext: x.container_extension || 'mp4' },
      progress: pr && !pr.watched && pr.dur ? (pr.pos || 0) / pr.dur : undefined,
    };
  }

  function seriesItem(pid: string, x: XSeries): VItem {
    return {
      key: 'series:' + pid + ':' + x.series_id,
      meta: { type: 'series', title: x.name, poster: x.cover, playlistId: pid, id: String(x.series_id) },
    };
  }

  /** Loads the complete film and series lists once – the provider has no search of its own. */
  function loadVodIndex(): void {
    const pls = xtreamPlaylists();
    if (vodIndex || q.loading || !pls.length || !paired()) return;
    q.loading = true;
    Promise.all(
      pls.map((pl) =>
        Promise.all([
          client().allVod(pl.id).catch(() => [] as XVod[]),
          client().allSeries(pl.id).catch(() => [] as XSeries[]),
        ]).then(([movies, series]) => ({
          movies: movies.map((x) => movieItem(pl.id, x)),
          series: series.map((x) => seriesItem(pl.id, x)),
        })),
      ),
    ).then((parts) => {
      vodIndex = {
        movies: ([] as VItem[]).concat(...parts.map((x) => x.movies)),
        series: ([] as VItem[]).concat(...parts.map((x) => x.series)),
      };
      q.loading = false;
      runSearch();
    });
  }

  function runSearch(): void {
    const words = norm(q.text).split(/\s+/).filter(Boolean);
    q.idx = [0, 0, 0];
    if (words.join('').length < 2) {
      q.results = [[], [], []];
      render();
      return;
    }
    const match = (name: string) => {
      const n = norm(name);
      return words.every((w) => n.indexOf(w) >= 0);
    };
    q.results = [
      s.channels.filter((c) => match(c.name)).slice(0, 60).map((c) => ({ channel: c })),
      vodIndex ? vodIndex.movies.filter((x) => match(x.meta.title)).slice(0, 60).map((item) => ({ item })) : [],
      vodIndex ? vodIndex.series.filter((x) => match(x.meta.title)).slice(0, 60).map((item) => ({ item })) : [],
    ];
    render();
  }

  function typeKey(k: string): void {
    if (k === '⌫') q.text = q.text.slice(0, -1);
    else if (k === '✕') q.text = '';
    else if (q.text.length < 40) q.text += k === '␣' ? ' ' : k;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(runSearch, 250);
  }

  function openSearch(): void {
    s.section = 'search';
    s.screen = 'main';
    s.zone = 'channels';
    s.detail = null;
    q.zone = 'kb';
    loadVodIndex();
  }

  function nonEmptySections(): number[] {
    return [0, 1, 2].filter((i) => q.results[i].length > 0);
  }

  function openHit(sec: number, hit: SearchHit): void {
    if (hit.channel) {
      const c = hit.channel;
      s.section = 'live';
      s.selectedGroup = ALL;
      refilter();
      s.channelIndex = Math.max(0, s.visible.indexOf(c));
      s.zone = 'channels';
      if (s.playingId !== c.id) playChannel(c);
      s.fullscreen = true;
      showOverlay();
    } else if (hit.item) {
      openVod(sec === 1 ? 'movies' : 'series');
      openItem(hit.item);
      fromSearch = true;
    }
  }

  /** Back to the main menu: the search starts empty next time. */
  function leaveSearch(): void {
    clearTimeout(searchTimer);
    q.text = '';
    q.kb = 0;
    q.zone = 'kb';
    q.idx = [0, 0, 0];
    q.results = [[], [], []];
    openNav();
  }

  function handleSearch(a: Action): void {
    if (q.zone === 'kb') {
      const col = q.kb % KB_COLS;
      if (a === 'up') {
        if (q.kb >= KB_COLS) q.kb -= KB_COLS;
      } else if (a === 'down') {
        if (q.kb + KB_COLS < KB_KEYS.length) q.kb += KB_COLS;
      } else if (a === 'left') {
        if (col === 0) leaveSearch();
        else q.kb--;
      } else if (a === 'right') {
        if (col === KB_COLS - 1 || q.kb === KB_KEYS.length - 1) {
          const secs = nonEmptySections();
          if (secs.length) {
            q.zone = 'res';
            q.sec = secs[0];
          }
        } else q.kb++;
      } else if (a === 'ok') typeKey(KB_KEYS[q.kb]);
      else if (a === 'back') leaveSearch();
      return;
    }
    const secs = nonEmptySections();
    if (!secs.length) {
      q.zone = 'kb';
      return;
    }
    if (secs.indexOf(q.sec) < 0) q.sec = secs[0];
    const hits = q.results[q.sec];
    const pos = secs.indexOf(q.sec);
    if (a === 'left') {
      if (q.idx[q.sec] > 0) q.idx[q.sec]--;
      else q.zone = 'kb';
    } else if (a === 'right') q.idx[q.sec] = clamp(q.idx[q.sec] + 1, 0, hits.length - 1);
    else if (a === 'up') {
      if (pos > 0) q.sec = secs[pos - 1];
    } else if (a === 'down') {
      if (pos < secs.length - 1) q.sec = secs[pos + 1];
    } else if (a === 'ok') openHit(q.sec, hits[q.idx[q.sec]]);
    else if (a === 'red') {
      const hit = hits[q.idx[q.sec]];
      if (hit.channel) toggleFavorite(hit.channel);
      else if (hit.item) toggleItemFavorite(hit.item);
    } else if (a === 'back') q.zone = 'kb';
  }

  /** How many hits fit side by side in the result area (card 9.5rem + 1rem gap, channel 19rem + 0.8rem). */
  function hitsFit(channels: boolean): number {
    const rem = remFs();
    const avail = (sresEl.clientWidth || window.innerWidth * 0.6) - 2.5 * rem;
    const w = channels ? 19.8 : 10.5;
    const gap = channels ? 0.8 : 1;
    return Math.max(1, Math.floor((avail + gap * rem) / (w * rem)));
  }

  function drawSearch(): void {
    sqEl.innerHTML =
      (q.text ? esc(q.text) : '<span class="muted">Titel oder Sender …</span>') + '<span class="caret"></span>';
    kbEl.innerHTML = KB_KEYS.map(
      (k, i) =>
        `<div class="key${q.zone === 'kb' && i === q.kb ? ' focused' : ''}${k.length > 1 || k === '␣' || k === '⌫' || k === '✕' ? ' wide' : ''}" data-key="${i}">${
          k === '␣' ? 'Leerz.' : k === '✕' ? 'Leeren' : k === '⌫' ? ICONS.backspace : esc(k)
        }</div>`,
    ).join('');

    if (norm(q.text).replace(/\s/g, '').length < 2) {
      sresEl.innerHTML =
        '<div class="empty">Mit der Tastatur links tippen – gesucht wird gleichzeitig in Live-TV, Filmen und Serien.' +
        (q.loading ? '<br><span class="muted">Film- und Serienliste wird geladen …</span>' : '') +
        '</div>';
      return;
    }
    const secs = nonEmptySections();
    if (!secs.length) {
      sresEl.innerHTML = `<div class="empty">Nichts gefunden für „${esc(q.text)}“.${
        q.loading ? '<br><span class="muted">Film- und Serienliste wird noch geladen …</span>' : ''
      }</div>`;
      return;
    }
    sresEl.innerHTML = secs
      .map((i) => {
        const hits = q.results[i];
        const per = hitsFit(i === 0);
        const idx = q.idx[i];
        const off = Math.max(0, Math.min(idx - Math.max(0, per - 2), hits.length - per));
        const strip = hits
          .slice(off, off + per + 1)
          .map((h, j) => {
            const n = off + j;
            const focused = q.zone === 'res' && q.sec === i && n === idx;
            if (h.channel) {
              const c = h.channel;
              return `<div class="hit-ch${focused ? ' focused' : ''}" data-hit="${i}:${n}">${logoHtml(c)}<div><div class="name">${esc(c.name)}</div><div class="muted">${esc(c.group)}</div></div>${
                isFav(c) ? `<span class="fav">${ICONS.star}</span>` : ''
              }</div>`;
            }
            const it = h.item as VItem;
            return (
              `<div class="card${focused ? ' focused' : ''}" data-hit="${i}:${n}"><div class="poster">${
                it.meta.poster ? `<img src="${esc(it.meta.poster)}" alt="" loading="lazy">` : `<span>${esc(initials(it.meta.title))}</span>`
              }${sync.isOn('favorites', it.key) ? `<span class="badge-fav">${ICONS.star}</span>` : ''}</div>` +
              `<div class="card-title">${esc(it.meta.title)}</div></div>`
            );
          })
          .join('');
        return `<div class="hits"><div class="panel-title"><span>${SEARCH_TITLES[i]}</span><span class="muted">${hits.length}${
          hits.length >= 60 ? '+' : ''
        }</span></div><div class="hits-row${i === 0 ? ' ch' : ''}">${strip}</div></div>`;
      })
      .join('');
  }

  // ---------- settings model ----------
  /** Version of the installed Android/Fire TV app (from its user agent), '' elsewhere. */
  function androidAppVersion(): string {
    const m = /HomeTVAndroid\/([\d.]+)/.exec(navigator.userAgent);
    return m ? m[1] : '';
  }

  const newer = (a: string, b: string): boolean => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
  };

  let updateBusy = false;
  /** Settings → "Nach Update suchen": new web app from the add-on, new Android app over ADB. */
  function checkForUpdate(): void {
    const base = p.server || (servedByAddon ? location.origin : '');
    if (!base) {
      toast('Nicht mit Home Assistant verbunden');
      return;
    }
    updateBusy = true;
    render();
    serverHello(base)
      .then((h) => {
        updateBusy = false;
        if (!h) {
          toast('Home Assistant nicht erreichbar');
          return;
        }
        const appNow = androidAppVersion();
        if (platform === 'android' && h.apk && appNow && newer(h.apk, appNow) && p.deviceToken) {
          s.modal = {
            title: 'Neue App-Version ' + h.apk,
            sub: 'Installiert ist ' + appNow + '. Home Assistant installiert das Update, die App startet danach neu.',
            options: [
              { label: 'Jetzt aktualisieren', act: () => requestAppUpdate(base) },
              { label: 'Später', act: () => {} },
            ],
            index: 0,
          };
        } else if (h.version && h.version !== APP_VERSION) {
          toast('Update auf ' + h.version + ' – wird geladen …');
          saveVodProgress(true);
          window.setTimeout(() => location.reload(), 800);
        } else toast('HomeTV ist aktuell (' + APP_VERSION + ')');
        render();
      });
  }

  function requestAppUpdate(base: string): void {
    toast('Update wird installiert – die App startet gleich neu …');
    saveVodProgress(true);
    fetch(base + '/api/v1/android/update', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + p.deviceToken },
    })
      .then((r) => r.json().then((j) => {
        if (!r.ok) toast(j.error || 'Update fehlgeschlagen');
      }))
      .catch(() => toast('Home Assistant nicht erreichbar'));
  }

  /** Theme from the settings – or the holiday design of the day, if switched on. */
  /** The holiday design shown right now (null = none or switched off). */
  const seasonChoice = () => p.season || (p.seasonal === false ? 'off' : 'auto');
  const activeSeason = () => {
    const c = seasonChoice();
    return c === 'off' ? null : c === 'auto' ? seasonOn() : c;
  };

  function applyLook(): void {
    applyTheme(p.mode, p.accent, activeSeason());
  }

  function settingRows(): SettingRow[] {
    const last = sync.lastSync ? new Date(sync.lastSync) : null;
    const syncHint =
      (last ? 'letzter Sync ' + pad2(last.getHours()) + ':' + pad2(last.getMinutes()) : 'noch nicht synchronisiert') +
      (sync.pendingCount() ? ' · ' + sync.pendingCount() + ' Änderungen warten' : '');
    return [
      {
        title: 'Modus',
        items: MODES.map((m) => ({
          label: m.label,
          active: p.mode === m.id,
          act: () => {
            p.mode = m.id;
            persist();
            applyLook();
          },
        })),
      },
      {
        title: 'Akzentfarbe',
        items: ACCENTS.map((a) => ({
          label: a.label,
          swatch: accentSwatch(a),
          active: p.accent === a.id,
          act: () => {
            p.accent = a.id;
            persist();
            applyLook();
          },
        })),
      },
      {
        title: 'Feiertags-Designs',
        hint: (() => {
          const now = seasonOn();
          const list = (Object.keys(SEASONS) as (keyof typeof SEASONS)[])
            .map((k) => SEASONS[k].label + ' ' + SEASONS[k].when)
            .join(' · ');
          return (now && seasonChoice() === 'auto' ? 'gerade aktiv: ' + SEASONS[now].label + ' · ' : '') + 'Automatisch: ' + list;
        })(),
        items: (
          [
            ['auto', 'Automatisch'],
            ['halloween', SEASONS.halloween.label],
            ['nikolaus', 'Nikolaus'],
            ['christmas', SEASONS.christmas.label],
            ['newyear', 'Silvester'],
            ['easter', SEASONS.easter.label],
            ['off', 'Aus'],
          ] as [NonNullable<typeof p.season>, string][]
        ).map(([id, label]) => ({
          label,
          active: seasonChoice() === id,
          act: () => {
            p.season = id;
            p.seasonal = undefined;
            persist();
            applyLook();
          },
        })),
      },
      {
        title: 'Schriftgröße',
        items: UI_SCALES.map((sc) => ({
          label: sc.label,
          active: (p.uiScale || 1) === sc.value,
          act: () => {
            p.uiScale = sc.value;
            persist();
            applyScale(p.uiScale);
          },
        })),
      },
      ...(p.hiddenGroups && p.hiddenGroups.length
        ? [
            {
              title: 'Ausgeblendete Gruppen',
              hint: 'OK blendet die Gruppe wieder ein',
              items: [{ label: 'Alle einblenden', act: () => showGroups(null) }].concat(
                p.hiddenGroups.map((g) => ({ label: g, act: () => showGroups([g]) })),
              ),
            },
          ]
        : []),
      {
        title: 'Home Assistant',
        hint: paired()
          ? 'gekoppelt als „' + (p.deviceName || 'TV') + '“ · ' + hostOf(p.server as string) + ' · ' + syncHint
          : 'nicht verbunden – Playlists werden im Home Assistant verwaltet',
        items: paired()
          ? [
              { label: s.syncing ? 'Synchronisiere …' : 'Jetzt synchronisieren', act: () => syncNow(true) },
              { label: 'Playlists neu laden', act: () => syncFromServer(true) },
              { label: 'Neu koppeln', act: openConnect },
            ]
          : [{ label: 'Mit Home Assistant verbinden', act: openConnect }],
      },
      {
        title: 'Serien',
        hint: 'nächste Folge automatisch starten',
        items: [
          { label: 'Autoplay an', active: autoplayOn(), act: () => { p.autoplay = true; persist(); } },
          { label: 'Autoplay aus', active: !autoplayOn(), act: () => { p.autoplay = false; persist(); } },
        ],
      },
      {
        title: 'Merkliste',
        hint: 'nach dem Anschauen',
        items: [
          { label: 'Manuell entfernen', active: !p.watchlistAuto, act: () => { p.watchlistAuto = false; persist(); } },
          { label: 'Automatisch entfernen', active: !!p.watchlistAuto, act: () => { p.watchlistAuto = true; persist(); } },
        ],
      },
      {
        title: 'Beim Start',
        hint: 'letzten Sender im Vollbild, wenn zuletzt Live-TV lief – auch von einem anderen TV',
        items: [
          { label: 'Letzten Sender starten', active: !!p.resumeLive, act: () => { p.resumeLive = true; persist(); } },
          { label: 'Senderliste zeigen', active: !p.resumeLive, act: () => { p.resumeLive = false; persist(); } },
        ],
      },
      {
        title: 'Software',
        hint: 'HomeTV ' + APP_VERSION + (androidAppVersion() ? ' · App ' + androidAppVersion() : ''),
        items: [{ label: updateBusy ? 'Prüfe …' : 'Nach Update suchen', act: checkForUpdate }],
      },
    ];
  }

  // ---------- render ----------
  let frame = 0;
  function render(): void {
    // the app's full screen (film, series, live TV) also covers the status bar where allowed
    if (s.fullscreen !== screenFs) {
      screenFs = s.fullscreen;
      if (screenFs) enterScreenFullscreen();
      else leaveScreenFullscreen();
    }
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  // ---- last live channel: remembered for every TV through the add-on
  const lastLiveSeen = { on: false, id: '' };
  let liveBooted = false;
  let liveSyncT = 0;
  function trackLive(): void {
    if (!liveBooted) return;
    const id = s.playingId || '';
    const on = s.screen === 'main' && s.section === 'live' && !s.vod && !!id;
    if (on === lastLiveSeen.on && id === lastLiveSeen.id) return;
    lastLiveSeen.on = on;
    lastLiveSeen.id = id;
    if (!id) return;
    const c = s.channels.find((x) => x.id === id);
    sync.setLastLive(on, id, c ? c.name : '');
    if (paired()) {
      clearTimeout(liveSyncT);
      liveSyncT = window.setTimeout(() => syncNow(false), 1500);
    }
  }

  /** App start: continue with the last live channel full screen, if that was where the TV was left. */
  function resumeLastLive(): void {
    if (liveBooted) return;
    liveBooted = true;
    if (!p.resumeLive) return;
    const last = sync.lastLive();
    if (!last || !last.on) return;
    const c = s.channels.find((x) => x.id === last.id);
    if (!c || s.screen !== 'main') return;
    s.section = 'live';
    const idx = s.visible.findIndex((x) => x.id === c.id);
    if (idx >= 0) s.channelIndex = idx;
    playChannel(c);
    s.fullscreen = true;
    showOverlay();
    render();
  }

  // Groups in/out: the layout switches at once and the panels slide with transform/opacity
  // only – animating the width re-lays out the whole list every frame (stutters on Fire TV).
  let wasCollapsed: boolean | null = null;
  let groupsAnim = '';
  let groupsAnimTimer = 0;

  function draw(): void {
    trackLive();
    const collapsed = s.zone === 'channels' && s.screen === 'main' && s.section === 'live' && !pointerMode;
    if (wasCollapsed !== null && collapsed !== wasCollapsed && s.screen === 'main' && s.section === 'live') {
      groupsAnim = collapsed ? ' anim-collapse' : ' anim-expand';
      clearTimeout(groupsAnimTimer);
      groupsAnimTimer = window.setTimeout(() => {
        groupsAnim = '';
        appEl.classList.remove('anim-collapse', 'anim-expand');
      }, 450);
    }
    wasCollapsed = collapsed;
    // In the TV browser the remote may only move a mouse pointer – then a visible back button helps.
    const canGoBack =
      !!s.modal || s.fullscreen || !!s.detail || s.screen === 'settings' || (s.screen === 'main' && s.section !== 'live');
    // in the film player the button comes and goes with the control bar
    // (live TV: with its info bar)
    const filmUiHidden = !!(
      s.fullscreen &&
      !s.modal &&
      (s.vod ? !(s.overlay || player.isPaused() || s.ctrl.bar || seek.active) : !s.overlay)
    );
    backBtnEl.className = 'backbtn' + (pointerMode && canGoBack && s.screen !== 'connect' && !filmUiHidden ? ' show' : '');
    appEl.className =
      'app' +
      (s.screen === 'settings' ? ' is-settings' : '') +
      (s.screen === 'connect' ? ' is-connect' : '') +
      (s.screen === 'main' && (s.section === 'movies' || s.section === 'series') ? ' is-vod' : '') +
      (s.screen === 'main' && s.section === 'search' ? ' is-search' : '') +
      (s.zone === 'nav' && s.screen === 'main' ? ' nav-open' : '') +
      // like TiviMate: in the channel list the groups make room for the programme guide
      (collapsed ? ' groups-collapsed' : '') +
      groupsAnim +
      (s.fullscreen ? ' is-fullscreen' : '');
    drawModal();
    if (s.screen === 'connect') {
      drawConnect();
      return;
    }
    drawNav();
    if (s.screen === 'settings') drawSettings();
    else if (s.section === 'live') {
      drawGroups();
      drawChannels();
      drawInfo();
    } else if (s.section === 'search') {
      drawSearch();
    } else {
      drawVodCats();
      drawVodGrid();
      drawDetail();
    }
    drawPreview();
  }

  function drawNav(): void {
    const activeId = s.screen === 'settings' ? 'settings' : s.section;
    navEl.innerHTML =
      `<div class="brand"><img class="brand-mark" src="${LOGO}" alt=""><span class="brand-text">HomeTV</span></div>` +
      nav.map((n, i) => {
        const focused = s.screen === 'main' && s.zone === 'nav' && i === s.navIndex;
        const cls =
          'nav-item' +
          (focused ? ' focused' : '') +
          (n.id === activeId ? ' active' : '') +
          (n.id === 'sync' && s.syncing ? ' spinning' : '') +
          (n.id === 'exit' ? ' exit' : '');
        // holiday scene in the free space of the open menu, above the bottom entries
        const slot =
          (n.id === 'exit' || (n.id === 'settings' && !nav.some((m) => m.id === 'exit'))) && activeSeason()
            ? `<div class="deco-nav-slot">${decoHtml(activeSeason(), 'nav')}</div>`
            : '';
        return `${slot}<div class="${cls}" data-nav="${i}">${n.icon}<span>${n.label}</span></div>`;
      }).join('');
  }

  function drawGroups(): void {
    const count = rowsFit(groupsEl);
    s.groupOffset = windowStart(s.groupIndex, s.groupOffset, count, s.groups.length);
    groupsEl.innerHTML = s.groups
      .slice(s.groupOffset, s.groupOffset + count)
      .map((g, i) => {
        const idx = s.groupOffset + i;
        const focused = s.zone === 'groups' && idx === s.groupIndex;
        const cls = 'row' + (focused ? ' focused' : '') + (g.key === s.selectedGroup ? ' selected' : '');
        const icon = g.key === FAV ? `<span class="row-icon">${ICONS.star}</span>` : '';
        return `<div class="${cls}" data-group="${idx}">${icon}<span class="name">${esc(g.label)}</span><span class="count">${g.count}</span></div>`;
      })
      .join('');
  }

  let shownGroup = '';
  function drawChannels(): void {
    const group = s.groups.find((g) => g.key === s.selectedGroup);
    const season = activeSeason();
    if ((season || '') !== decoShown) {
      decoShown = season || '';
      chDecoEl.innerHTML = decoHtml(season, 'title') + decoHtml(season, 'bottom');
    }
    if (s.selectedGroup !== shownGroup) {
      // another group: let its channels fade in instead of popping up
      shownGroup = s.selectedGroup;
      channelsEl.classList.remove('list-in');
      void channelsEl.offsetWidth;
      channelsEl.classList.add('list-in');
    }
    channelsTitleEl.innerHTML =
      `<span>${esc(group ? group.label : '')}</span>` +
      `<span class="muted">${s.syncing ? 'Synchronisiere … ' : ''}${
        s.visible.length ? s.channelIndex + 1 + ' / ' + s.visible.length : ''
      }</span>`;

    if (!s.visible.length) {
      channelsEl.innerHTML = `<div class="empty">${
        s.selectedGroup === FAV
          ? 'Noch keine Favoriten. OK lange drücken (oder Rot) auf einem Kanal.'
          : p.deviceToken
            ? 'Keine Kanäle. Im Home Assistant unter HomeTV eine Playlist für diesen TV auswählen.'
            : 'Keine Kanäle. Einstellungen → Mit Home Assistant verbinden.'
      }</div>`;
      return;
    }
    const count = rowsFit(channelsEl);
    s.channelOffset = windowStart(s.channelIndex, s.channelOffset, count, s.visible.length);
    // programme guide next to the channels once the add-on has an EPG
    const grid = gridMode();
    const nowS = Date.now() / 1000;
    const t0 = tlStart();
    const pick = tlPick() || nowS;
    const t1 = t0 + TL_SPAN_S;
    const pct = (t: number) => ((Math.min(Math.max(t, t0), t1) - t0) / TL_SPAN_S) * 100;
    tlHeadEl.style.display = grid ? '' : 'none';
    if (grid) {
      let ticks = '';
      const day = (t: number) => new Date(t * 1000).toDateString();
      for (let t = t0; t < t1; t += 1800) {
        const other = day(t) !== day(nowS) && (t === t0 || hm(t) === '00:00');
        const label = other ? new Date(t * 1000).toLocaleDateString('de-DE', { weekday: 'short' }) + ' ' + hm(t) : hm(t);
        ticks += `<span class="tick" style="left:${pct(t)}%">${label}</span>`;
      }
      tlHeadEl.innerHTML =
        '<div class="row tl-headrow"><span class="num"></span><span class="logo-sp"></span><span class="ch-meta"></span>' +
        `<span class="tl">${ticks}${nowS >= t0 ? `<span class="tl-now" style="left:${pct(nowS)}%"></span>` : ''}</span></div>`;
    }
    channelsEl.innerHTML = s.visible
      .slice(s.channelOffset, s.channelOffset + count)
      .map((c, i) => {
        const idx = s.channelOffset + i;
        const focused = s.zone === 'channels' && idx === s.channelIndex;
        const playing = c.id === s.playingId;
        const action = focused && s.rowAction;
        const moving = focused && s.moving;
        const cls =
          'row channel' + (grid ? ' tlrow' : '') + (focused ? ' focused' : '') + (action ? ' action' : '') +
          (playing ? ' playing' : '') + (moving ? ' moving' : '');
        const icons =
          (isFav(c) && !focused ? `<span class="fav">${ICONS.star}</span>` : '') +
          (playing ? '<span class="live-dot"></span>' : '');
        const buttons = moving
          ? '<span class="move-btns"><span class="row-btn" data-move="up">▲</span><span class="row-btn" data-move="down">▼</span>' +
            '<span class="row-btn" data-move="done">✓ Fertig</span></span>'
          : focused
            ? `<span class="row-btn" data-rowbtn="1">${
                s.selectedGroup === FAV && isFav(c) ? '★ Favorit ▲▼' : isFav(c) ? '★ Favorit' : '☆ Favorit'
              }</span>`
            : '';
        if (grid) {
          const progs = epgOf(c).filter((x) => x[1] > t0 && x[0] < t1);
          const blocks = progs.length
            ? progs
                .map((x) => {
                  const cur = x[0] <= nowS && x[1] > nowS;
                  const sel = focused && x[0] <= pick && x[1] > pick;
                  const w = pct(x[1]) - pct(x[0]);
                  // too narrow for a readable title: just the block
                  const label = w >= 3 ? `<span>${esc(x[2])}</span>` : '';
                  return `<span class="pb${cur ? ' cur' : ''}${sel ? ' sel' : ''}" style="left:${pct(x[0])}%;width:${w}%">${label}</span>`;
                })
                .join('')
            : `<span class="pb none" style="left:0;width:100%"><span>${epg.loading ? 'Wird geladen …' : 'Keine Information'}</span></span>`;
          return (
            `<div class="${cls}" data-channel="${idx}">` +
            `<span class="num">${c.number}</span>${logoHtml(c)}` +
            `<span class="ch-meta"><span class="name">${esc(c.name)}</span>${icons}</span>` +
            `<span class="tl">${blocks}${nowS >= t0 ? `<span class="tl-now" style="left:${pct(nowS)}%"></span>` : ''}</span>` +
            (moving ? buttons : '') +
            '</div>'
          );
        }
        return (
          `<div class="${cls}" data-channel="${idx}">` +
          `<span class="num">${c.number}</span>${logoHtml(c)}` +
          `<span class="name">${esc(c.name)}</span>` +
          icons +
          buttons +
          '</div>'
        );
      })
      .join('');
    // holiday decoration below the last channel – only where the list leaves room for it
    if (decoShown) {
      const rem = remFs();
      const shown = Math.min(count, s.visible.length - s.channelOffset);
      const free = channelsEl.clientHeight - shown * ROW_REM * rem;
      const panel = channelsEl.parentElement as HTMLElement;
      panel.classList.toggle('deco-room', free >= 3.6 * rem);
      panel.style.setProperty('--deco-free', Math.min(free / rem - 0.4, 4.6) + 'rem');
    }
  }

  function drawInfo(): void {
    const c = s.zone === 'channels' ? focusedChannel() : currentPlaying() || focusedChannel();
    const where = p.deviceToken ? (p.deviceName || 'TV') + ' · ' + PLATFORM_LABEL[platform] : PLATFORM_LABEL[platform];
    infoEl.innerHTML =
      `<div class="info-head"><span class="muted">${esc(where)}</span><span class="clock">${clock()}</span></div>` +
      (c
        ? `<div class="info-channel">${logoHtml(c)}<div>
             <div class="info-name"><span class="num">${c.number}</span>${esc(c.name)}${isFav(c) ? `<span class="fav">${ICONS.star}</span>` : ''}</div>
             <div class="muted">${esc(c.group)}</div>
           </div></div>
           ${(() => {
             const pick = s.zone === 'channels' ? tlPick() : undefined;
             const nn = nowNext(c, pick);
             if (!nn.cur && !nn.next) return `<div class="info-epg">${esc(epgMissing(c))}</div>`;
             const live = nn.cur && nn.cur[0] <= Date.now() / 1000;
             return (
               '<div class="info-epg">' +
               (nn.cur
                 ? `<div class="epg-now"><span class="epg-time">${hm(nn.cur[0])}–${hm(nn.cur[1])}</span>${esc(nn.cur[2])}</div>` +
                   (live ? `<div class="epg-bar big"><span style="width:${progPct(nn.cur)}%"></span></div>` : '') +
                   (nn.cur[3] ? `<div class="epg-desc">${esc(nn.cur[3])}</div>` : '')
                 : '') +
               (nn.next ? `<div class="epg-next"><span class="epg-time">Danach ${hm(nn.next[0])}</span>${esc(nn.next[2])}</div>` : '') +
               '</div>'
             );
           })()}
           <div class="info-hints">${
             gridMode()
               ? 'OK: abspielen · OK lang: Optionen · ◀▶: Programm blättern · ←: Gruppen'
               : 'OK: abspielen · OK nochmal: Vollbild · →: Favorit-Button · ←: Gruppen'
           }</div>`
        : '<div class="info-epg">Keine Kanäle geladen</div>') +
      decoHtml(activeSeason(), 'info');
  }

  function drawPreview(): void {
    previewEmptyEl.style.display = s.playingId || s.vod ? 'none' : '';
    if (s.vod) {
      const v = s.vod;
      const pos = player.position();
      const dur = player.duration();
      const paused = player.isPaused();
      const title =
        v.meta.type === 'episode'
          ? `${esc(v.meta.seriesTitle || '')} <span class="muted">${epLabel(v.meta.season, v.meta.episode)} · ${esc(v.meta.title)}</span>`
          : esc(v.meta.title);
      const shown = seek.active ? seek.target : pos;
      const controls = [
        { label: '◀◀ 30 s', cls: '' },
        { label: paused ? '▶ Weiter' : '❚❚ Pause', cls: ' ctrl-main' },
        { label: '■ Stopp', cls: '' },
        { label: '30 s ▶▶', cls: '' },
        { label: subtitleLabel(), cls: '' },
      ];
      const nextUp = autoplay.until && autoplay.key === v.key ? nextOf(v) : undefined;
      const nextUpHtml = nextUp
        ? `<div class="next-up"><div class="muted">Nächste Folge in ${Math.max(0, Math.ceil((autoplay.until - Date.now()) / 1000))} s</div>` +
          `<div class="next-title">${epLabel(nextUp.season, nextUp.episode)} · ${esc(nextUp.title)}</div>` +
          `<div class="next-btns"><span class="cbtn ctrl-main focused" data-next="play">▶ Jetzt abspielen</span>` +
          `<span class="cbtn" data-next="cancel">Abbrechen</span></div><div class="muted small">OK: jetzt · Zurück: abbrechen</div></div>`
        : '';
      overlayEl.className =
        'overlay vod-overlay' + (s.fullscreen && (s.overlay || paused || s.ctrl.bar || seek.active || nextUp) ? ' show' : '');
      previewEl.classList.toggle('ui-up', overlayEl.className.indexOf(' show') >= 0);
      if (!seek.drag)
      overlayEl.innerHTML =
        nextUpHtml +
        `<div class="vod-title">${paused ? '<span class="paused">Pause</span>' : ''}${title}</div>` +
        `<div class="vod-bar${s.ctrl.bar ? '' : ' focus'}"><div style="width:${dur ? (shown / dur) * 100 : 0}%"></div>` +
        `<span class="knob" style="left:${dur ? (shown / dur) * 100 : 0}%"></span></div>` +
        `<div class="vod-times"><span>${seek.active ? (seek.dir > 0 ? '▶▶ ' : '◀◀ ') : ''}${fmtTime(shown)}</span>` +
        `<span class="muted">${s.ctrl.bar ? '◀▶ Auswahl · OK · ▲ Zeitleiste' : '◀▶ spulen (halten = schneller) · OK Pause · ▼ Buttons'} · Zurück: Stopp</span>` +
        `<span>${dur ? fmtTime(dur) : '--:--'}</span></div>` +
        `<div class="vod-controls">${controls
          .map(
            (c, i) =>
              `<div class="cbtn${c.cls}${s.ctrl.bar && i === s.ctrl.index ? ' focused' : ''}" data-ctrl="${i}">${c.label}</div>`,
          )
          .join('')}</div>`;
      return;
    }
    const c = currentPlaying();
    previewEl.classList.remove('ui-up');
    overlayEl.className = 'overlay' + (s.fullscreen && s.overlay ? ' show' : '');
    overlayEl.innerHTML = c
      ? `<div class="overlay-bar">${logoHtml(c)}
           <div class="overlay-main">
             <div class="info-name"><span class="num">${c.number}</span>${esc(c.name)}${isFav(c) ? `<span class="fav">${ICONS.star}</span>` : ''}</div>
             ${(() => {
               const nn = nowNext(c);
               if (!nn.cur && !nn.next) return `<div class="muted">${esc(c.group)}</div>`;
               return (
                 (nn.cur
                   ? `<div class="epg-now"><span class="epg-time">${hm(nn.cur[0])}–${hm(nn.cur[1])}</span>${esc(nn.cur[2])}</div>` +
                     `<div class="epg-bar big"><span style="width:${progPct(nn.cur)}%"></span></div>`
                   : '') +
                 (nn.next ? `<div class="epg-next"><span class="epg-time">Danach ${hm(nn.next[0])}</span>${esc(nn.next[2])}</div>` : '')
               );
             })()}
           </div>
           <div class="overlay-side"><div class="clock">${clock()}</div>
             <span class="row-btn fs-fav${s.fsFav ? ' focused' : ''}" data-fsfav="1">${isFav(c) ? '★ Favorit' : '☆ Favorit'}</span>
             <div class="muted">▲▼ Kanal · → OK / OK lang: Favorit · Zurück</div></div>
         </div>`
      : '';
  }

  function drawVodCats(): void {
    vcatsTitleEl.innerHTML = `<span>${s.v.kind === 'movies' ? 'Filme' : 'Serien'}</span>`;
    const count = rowsFit(vcatsEl);
    s.v.catOffset = windowStart(s.v.catIndex, s.v.catOffset, count, s.v.cats.length);
    vcatsEl.innerHTML = s.v.cats
      .slice(s.v.catOffset, s.v.catOffset + count)
      .map((c, i) => {
        const idx = s.v.catOffset + i;
        const focused = s.zone !== 'nav' && !s.detail && s.v.zone === 'cats' && idx === s.v.catIndex;
        const cls = 'row' + (focused ? ' focused' : '') + (c.key === s.v.selected ? ' selected' : '');
        const icon =
          c.key === V_FAV
            ? `<span class="row-icon">${ICONS.star}</span>`
            : c.key === V_CONTINUE
              ? `<span class="row-icon">${ICONS.play}</span>`
              : c.key === V_WATCH
                ? `<span class="row-icon">${ICONS.bookmark}</span>`
                : '';
        return `<div class="${cls}" data-vcat="${idx}">${icon}<span class="name">${esc(c.label)}</span></div>`;
      })
      .join('');
  }

  function gridGeometry(): { cols: number; rows: number } {
    const fs = remFs();
    const gap = fs;
    const width = vgridEl.clientWidth;
    const cols = Math.max(2, Math.floor((width + gap) / (10.5 * fs + gap)));
    const cardW = (width - (cols - 1) * gap) / cols;
    const rowH = cardW * 1.5 + 3.4 * fs + gap;
    const rows = Math.max(1, Math.floor((vgridEl.clientHeight + gap) / rowH));
    return { cols, rows };
  }

  const touchUI = (() => {
    try {
      return matchMedia('(pointer: coarse)').matches;
    } catch (e) {
      return false;
    }
  })();
  let lastGridKey = '';
  let gridScrollTo0 = false;
  // D-pad / keyboard: on devices that also report a touch screen (e.g. Fire TV) the grid
  // scrolls natively, so a key move must scroll the focused row into view itself
  let lastKeyAt = 0;
  window.addEventListener('keydown', () => (lastKeyAt = Date.now()), true);
  let gridRowH = 0;
  let gridFirstRow = -1;
  if (touchUI) {
    document.documentElement.classList.add('touch');
    let raf = 0;
    vgridEl.addEventListener(
      'scroll',
      () => {
        if (raf || !gridRowH) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          // rebuild only when the scrolled-to rows are no longer near the built ones
          if (Math.max(0, Math.floor(vgridEl.scrollTop / gridRowH) - 2) !== gridFirstRow) drawVodGrid();
        });
      },
      { passive: true },
    );
  }

  function drawVodGrid(): void {
    const cat = s.v.cats.find((c) => c.key === s.v.selected);
    const n = s.v.items.length;
    const sortLabel = (SORTS.find((o) => o.id === (p.vodSort || '')) || SORTS[0]).label;
    const sortFocused = s.zone !== 'nav' && !s.detail && s.v.zone === 'sort';
    // the sort button sits next to the title: on touch screens the Back button covers the right corner
    vgridTitleEl.innerHTML =
      `<span class="vg-left"><span>${esc(cat ? cat.label : '')}</span>` +
      `<span class="sortchip${sortFocused ? ' focused' : ''}" data-sort="1">${ICONS.sort}<span>${esc(sortLabel)}</span></span></span>` +
      `<span class="muted">${s.syncing ? 'Synchronisiere … ' : ''}${n ? s.v.itemIndex + 1 + ' / ' + n : ''}</span>`;

    if (!paired()) {
      vgridEl.innerHTML = '<div class="empty">Filme und Serien kommen vom Home Assistant. Einstellungen → Mit Home Assistant verbinden.</div>';
      return;
    }
    if (!xtreamPlaylists().length && !isVirtual(s.v.selected)) {
      vgridEl.innerHTML = '<div class="empty">Filme und Serien gibt es mit einem Xtream-Login – im Home Assistant unter HomeTV bei der Playlist „Xtream-Login“ wählen.</div>';
      return;
    }
    if (s.v.loading) {
      vgridEl.innerHTML = '<div class="empty"><div class="spinner"></div></div>';
      return;
    }
    if (s.v.error) {
      vgridEl.innerHTML = `<div class="empty">${esc(s.v.error)}</div>`;
      return;
    }
    if (!n) {
      const msg =
        s.v.selected === V_CONTINUE
          ? 'Noch nichts angefangen. Was du hier oder auf einem anderen TV beginnst, erscheint hier.'
          : s.v.selected === V_FAV
            ? 'Noch keine Favoriten. OK lang (oder Rot) auf einem Titel.'
            : s.v.selected === V_WATCH
              ? 'Die Merkliste ist leer. In der Detailansicht „Merken“ wählen.'
              : s.v.selected === V_NEWEP
                ? 'Keine neuen Folgen bei Serien, die du schaust, favorisiert oder gemerkt hast.'
                : s.v.selected === V_NEWSER
                  ? 'Keine neuen Serien in den letzten 14 Tagen. Gezählt wird ab dem ersten Abruf.'
                  : 'Keine Titel in dieser Kategorie.';
      vgridEl.innerHTML = `<div class="empty">${esc(msg)}</div>`;
      return;
    }
    const { cols, rows } = gridGeometry();
    const totalRows = Math.ceil(n / cols);
    vgridEl.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    let start: number;
    let end: number;
    const listKey = s.v.kind + '|' + s.v.selected + '|' + (p.vodSort || '');
    if (touchUI) {
      // Touch screens scroll the grid natively (smooth, with momentum). Only the rows around
      // the visible part are built; padding keeps the full height.
      if (listKey !== lastGridKey || gridScrollTo0) vgridEl.scrollTop = 0;
      const fs = remFs();
      const width = vgridEl.clientWidth;
      const cardW = (width - 2.5 * fs - (cols - 1) * fs) / cols;
      const rowH = Math.round(cardW * 1.5 + 3.4 * fs + fs);
      gridRowH = rowH;
      if (Date.now() - lastKeyAt < 1500 && listKey === lastGridKey && s.v.zone === 'grid') {
        const top = Math.floor(s.v.itemIndex / cols) * rowH;
        const view = vgridEl.clientHeight - 1.5 * fs;
        if (top < vgridEl.scrollTop) vgridEl.scrollTop = top;
        else if (top + rowH > vgridEl.scrollTop + view) vgridEl.scrollTop = top + rowH - view;
      }
      vgridEl.style.gridAutoRows = rowH - fs + 'px';
      const first = Math.max(0, Math.floor(vgridEl.scrollTop / rowH) - 2);
      const last = Math.min(totalRows, first + rows + 6);
      gridFirstRow = first;
      vgridEl.style.paddingTop = 'calc(0.5rem + ' + first * rowH + 'px)';
      vgridEl.style.paddingBottom = 'calc(1.25rem + ' + Math.max(0, totalRows - last) * rowH + 'px)';
      start = first * cols;
      end = last * cols;
    } else {
      const row = Math.floor(s.v.itemIndex / cols);
      s.v.rowOffset = windowStart(row, s.v.rowOffset, rows, totalRows);
      start = s.v.rowOffset * cols;
      // one more row than fits: its posters show cut off at the bottom – there is more below
      end = start + (rows + 1) * cols;
    }
    lastGridKey = listKey;
    gridScrollTo0 = false;
    vgridEl.innerHTML = s.v.items
      .slice(start, end)
      .map((it, i) => {
        const idx = start + i;
        const focused = s.zone !== 'nav' && !s.detail && s.v.zone === 'grid' && idx === s.v.itemIndex;
        const favKey = it.meta.type === 'episode' ? 'series:' + it.meta.playlistId + ':' + it.meta.seriesId : it.key;
        const fav = sync.isOn('favorites', favKey);
        const title = it.meta.type === 'episode' ? it.meta.seriesTitle || it.meta.title : it.meta.title;
        return (
          `<div class="card${focused ? ' focused' : ''}" data-vitem="${idx}">` +
          `<div class="poster">${
            it.meta.poster ? `<img src="${esc(it.meta.poster)}" alt="" loading="lazy">` : `<span>${esc(initials(title))}</span>`
          }${fav ? `<span class="badge-fav">${ICONS.star}</span>` : ''}${
            it.progress ? `<span class="pbar"><span style="width:${Math.round(it.progress * 100)}%"></span></span>` : ''
          }</div>` +
          `<div class="card-title">${esc(title)}</div>` +
          (it.sub ? `<div class="card-sub">${esc(it.sub)}</div>` : '') +
          '</div>'
        );
      })
      .join('');
  }

  function drawDetail(): void {
    const d = s.detail;
    vdetailEl.className = 'vdetail panel' + (d ? ' show' : '');
    if (!d) {
      vdetailEl.innerHTML = '';
      return;
    }
    const m = d.item.meta;
    const buttons = d.loading ? [] : detailButtons(d);
    if (d.focus === 'buttons') d.btn = clamp(d.btn, 0, Math.max(0, buttons.length - 1));
    let episodesHtml = '';
    if (m.type === 'series' && !d.loading && d.episodes.length) {
      const eps = seasonEpisodes(d);
      const visible = d.epVis || Math.max(3, Math.floor((vdetailEl.clientHeight - 24 * remFs()) / (3.25 * remFs())) || 6);
      d.epOffset = windowStart(d.epIndex, d.epOffset, visible, eps.length);
      episodesHtml =
        '<div class="seasons">' +
        d.seasons
          .map(
            (sn, i) =>
              `<div class="chip${d.focus === 'seasons' && i === d.seasonIdx ? ' focused' : ''}${
                i === d.seasonIdx ? ' active' : ''
              }" data-season="${i}">Staffel ${sn}</div>`,
          )
          .join('') +
        '</div><div class="episodes">' +
        eps
          .slice(d.epOffset, d.epOffset + visible)
          .map((ep, i) => {
            const idx = d.epOffset + i;
            const pr = progressOf(epKey(m.playlistId, ep));
            const state = pr && pr.watched
              ? '<span class="ep-done">✓ gesehen</span>'
              : pr && pr.dur && pr.pos
                ? `<span class="pbar inline"><span style="width:${Math.round(((pr.pos || 0) / pr.dur) * 100)}%"></span></span>`
                : '';
            const dur = ep.durationSecs ? Math.round(ep.durationSecs / 60) + ' Min.' : '';
            const focused = d.focus === 'episodes' && idx === d.epIndex;
            return (
              `<div class="row${focused ? ' focused' : ''}${focused && d.epAction ? ' action' : ''}" data-ep="${idx}">` +
              `<span class="num">${ep.episode}</span><span class="name">${esc(ep.title)}</span>${state}<span class="count">${dur}</span>` +
              (focused
                ? `<span class="row-btn" data-rowbtn="1">${pr && pr.watched ? '↺ Ungesehen' : '✓ Gesehen'}</span>`
                : '') +
              '</div>'
            );
          })
          .join('') +
        '</div>';
    }
    vdetailEl.innerHTML =
      `<div class="detail-head">` +
      `<div class="poster big">${m.poster ? `<img src="${esc(m.poster)}" alt="">` : `<span>${esc(initials(m.title))}</span>`}</div>` +
      `<div class="detail-text"><h2>${esc(m.title)}</h2>` +
      (d.facts ? `<div class="muted">${esc(d.facts)}</div>` : '') +
      (d.loading ? '<div class="spinner"></div>' : '') +
      (d.error ? `<p class="error">${esc(d.error)}</p>` : '') +
      (d.plot ? `<p class="plot">${esc(d.plot)}</p>` : '') +
      `<div class="detail-buttons">${buttons
        .map(
          (b, i) =>
            `<div class="cbtn${d.focus === 'buttons' && i === d.btn ? ' focused' : ''}" data-dbtn="${i}">${esc(b.label)}</div>`,
        )
        .join('')}</div>` +
      (m.type === 'series' && d.episodes.length ? '<div class="muted hint">Auf einer Folge →: als gesehen markieren</div>' : '') +
      `</div></div>` +
      episodesHtml;
    fitEpisodes(d);
  }

  /** Measures how many episode rows really fit (font size, screen size) and redraws if needed. */
  function fitEpisodes(d: Detail): void {
    const box = vdetailEl.querySelector('.episodes') as HTMLElement | null;
    if (!box) return;
    const rows = box.querySelectorAll('.row');
    if (!rows.length || !box.clientHeight) return;
    const a = rows[0] as HTMLElement;
    const stride = rows.length > 1 ? (rows[1] as HTMLElement).offsetTop - a.offsetTop : a.offsetHeight;
    if (stride <= 0) return;
    const fit = Math.max(1, Math.floor((box.clientHeight + 1) / stride));
    const shown = rows.length;
    const total = seasonEpisodes(d).length;
    // Redraw only when the window is too big, or too small while more episodes exist.
    if (fit < shown || (fit > shown && total > shown && fit !== d.epVis)) {
      if (d.epVis === fit) return;
      d.epVis = fit;
      drawDetail();
    }
  }

  function drawModal(): void {
    const md = s.modal;
    modalEl.className = 'modal' + (md ? ' show' : '');
    modalEl.innerHTML = md
      ? `<div class="modal-card panel"><h2>${esc(md.title)}</h2>${md.sub ? `<p class="muted">${esc(md.sub)}</p>` : ''}<div class="detail-buttons${md.list ? ' modal-list' : ''}">${md.options
          .map((o, i) => `<div class="cbtn${i === md.index ? ' focused' : ''}" data-modal="${i}">${esc(o.label)}</div>`)
          .join('')}</div></div>`
      : '';
  }

  function drawSettings(): void {
    const rows = settingRows();
    settingsEl.innerHTML =
      '<h1>Einstellungen</h1>' +
      rows
        .map((row, r) => {
          const items = row.items
            .map((it, i) => {
              const focused = r === s.settingsRow && i === s.settingsCol;
              const cls = 'chip' + (focused ? ' focused' : '') + (it.active ? ' active' : '');
              const sw = it.swatch ? `<span class="swatch" style="background:${it.swatch}"></span>` : '';
              return `<div class="${cls}" data-setting="${r}:${i}">${sw}${esc(it.label)}</div>`;
            })
            .join('');
          return `<div class="setting-row"><div class="setting-title">${esc(row.title)}${
            row.hint ? `<span class="muted">· ${esc(row.hint)}</span>` : ''
          }</div><div class="setting-items">${items}</div></div>`;
        })
        .join('') +
      `<div class="setting-row sync-card">
         <div class="setting-title">${ICONS.sync}<span>Sync im Heimnetz</span></div>
         <div class="muted">Favoriten (Kanäle, Filme, Serien), Merkliste und Fortschritt gleichen sich über Home Assistant zwischen allen TVs ab – automatisch und mit „Jetzt synchronisieren“.</div>
       </div>
       <div class="muted foot">HomeTV ${APP_VERSION} · ${esc(PLATFORM_LABEL[platform])} · Zurück: schließen${
         lastKeyInfo ? ' · Tastentest: ' + esc(lastKeyInfo) : ''
       }</div>`;
    // Larger font sizes no longer fit on one screen: keep the focused row visible.
    const f = settingsEl.querySelector('.chip.focused') as HTMLElement | null;
    if (!f) return;
    if (s.settingsRow === 0) {
      settingsEl.scrollTop = 0;
      return;
    }
    if (s.settingsRow === rows.length - 1) {
      settingsEl.scrollTop = settingsEl.scrollHeight;
      return;
    }
    const row = (f.closest('.setting-row') as HTMLElement | null) || f;
    const box = settingsEl.getBoundingClientRect();
    const rc = row.getBoundingClientRect();
    const pad = 1.5 * remFs();
    if (rc.top < box.top + pad) settingsEl.scrollTop -= box.top + pad - rc.top;
    else if (rc.bottom > box.bottom - pad) settingsEl.scrollTop += rc.bottom - (box.bottom - pad);
  }

  function drawConnect(): void {
    const c = s.c;
    const items = connectItems();
    const spinner = '<div class="spinner" aria-hidden="true"></div>';
    let body = '';
    switch (c.phase) {
      case 'search':
        body = `<h2>Suche HomeTV Sync im Heimnetz</h2>${spinner}<p class="muted">${esc(c.progress || 'Einen Moment …')}</p>`;
        break;
      case 'loading':
        body = `<h2>${esc(c.message)}</h2>${spinner}`;
        break;
      case 'code':
        body =
          `<p class="muted">Im Home Assistant unter <strong>HomeTV → TV koppeln</strong> diesen Code eingeben:</p>` +
          `<div class="pair-code">${esc(c.code.slice(0, 3))}<span></span>${esc(c.code.slice(3))}</div>` +
          `<p class="muted">Server ${esc(hostOf(c.server))} · Code gilt 15 Minuten</p>` +
          `<p class="waiting">Warte auf Bestätigung …</p>`;
        break;
      case 'notfound':
        body =
          `<h2>HomeTV Sync nicht gefunden</h2>` +
          `<p class="muted">${esc(
            c.message || 'Läuft das HomeTV-Add-on im Home Assistant? Du kannst die Adresse auch selbst eingeben.',
          )}</p>`;
        break;
      case 'manual':
        body =
          `<h2>Manuell verbinden</h2>` +
          `<p class="muted">IP-Adresse von Home Assistant. Die Zifferntasten der Fernbedienung gehen auch.</p>` +
          `<div class="ip-field">${esc(c.manual) || '<span class="muted">z. B. ' + MANUAL_EXAMPLE + '</span>'}<span class="caret"></span>` +
          `${c.manual.indexOf(':') < 0 ? `<span class="muted">:${SERVER_PORT}</span>` : ''}</div>` +
          (c.message ? `<p class="error">${esc(c.message)}</p>` : '');
        break;
    }
    const buttons = (filter: (it: ConnectItem) => boolean, wrap: string) =>
      `<div class="${wrap}">` +
      items
        .map((it, i) =>
          filter(it)
            ? `<div class="cbtn ${it.cls || ''}${i === c.focus ? ' focused' : ''}" data-connect="${i}">${esc(it.label)}</div>`
            : '',
        )
        .join('') +
      '</div>';
    const actions =
      c.phase === 'manual'
        ? buttons((it) => it.cls === 'key', 'pad') + buttons((it) => it.cls !== 'key', 'connect-actions')
        : buttons(() => true, 'connect-actions');
    connectEl.innerHTML =
      `<div class="connect-card panel"><div class="connect-brand"><img class="brand-mark" src="${LOGO}" alt=""><span>HomeTV</span></div>` +
      `<div class="connect-body">${body}</div>${actions}</div>`;
  }

  // ---------- input ----------
  let keyRepeat = false;
  const heldKeys: { [code: number]: boolean } = {};
  window.addEventListener('blur', () => {
    for (const k in heldKeys) heldKeys[k] = false;
  });

  function handle(a: Action): void {
    // troubleshooting touch devices: where does "Zurück" go?
    if (a === 'back' && safariLike)
      sendLog(
        'Zurück: ' +
          [s.modal ? 'Dialog' : '', s.screen, s.fullscreen ? 'Vollbild' : '', s.vod ? 'Film' : '', s.detail ? 'Detail' : '', 'Zone ' + s.zone, s.section, autoplay.until ? 'Autoplay' : '']
            .filter(Boolean)
            .join(', '),
      );
    if (s.modal) handleModal(a);
    else if (s.screen === 'connect') handleConnect(a);
    else if (s.fullscreen) {
      if (s.vod) handleVodPlayer(a, keyRepeat);
      else handleFullscreen(a);
    } else if (s.screen === 'settings') handleSettings(a);
    else if (s.zone === 'nav') handleNav(a);
    else if (s.section === 'search') handleSearch(a);
    else if (s.section !== 'live') {
      if (s.detail) handleDetail(a);
      else handleVod(a);
    } else if (s.zone === 'groups') handleGroups(a);
    else handleChannels(a);
    render();
  }

  function handleModal(a: Action): void {
    const md = s.modal as Modal;
    if (md.list && (a === 'left' || a === 'right')) return;
    if (a === 'left' || a === 'up') md.index = clamp(md.index - 1, 0, md.options.length - 1);
    else if (a === 'right' || a === 'down') md.index = clamp(md.index + 1, 0, md.options.length - 1);
    else if (a === 'back') s.modal = null;
    else if (a === 'ok') {
      const opt = md.options[md.index];
      s.modal = null;
      opt.act();
    }
  }

  function handleConnect(a: Action): void {
    if (a === 'ok') {
      const it = connectItems()[s.c.focus];
      if (it) it.act();
    } else if (a === 'back') {
      if (s.c.phase === 'manual') backFromManual();
      else if ((p.deviceToken || p.standalone) && s.channels.length) {
        connectRun++;
        s.screen = p.deviceToken ? 'settings' : 'main';
      } else confirmExit();
    } else if (a === 'up' || a === 'down' || a === 'left' || a === 'right') moveConnectFocus(a);
  }

  /** Back on the top level (the menu bar): ask before closing the app. */
  function confirmExit(): void {
    s.modal = {
      title: 'App wirklich beenden?',
      options: [
        { label: 'Beenden', act: quitApp },
        { label: 'Neu starten', act: restartApp },
        { label: 'Abbrechen', act: () => undefined },
      ],
      index: 0,
    };
  }

  /** Loads the app fresh from the add-on (e.g. after an update). */
  function restartApp(): void {
    saveVodProgress(true);
    if (paired()) syncNow(false);
    toast('HomeTV startet neu …');
    window.setTimeout(() => {
      leaving = true;
      player.stop();
      location.reload();
    }, 400);
  }

  function quitApp(): void {
    saveVodProgress(true);
    if (paired()) syncNow(false);
    window.setTimeout(() => {
      if (platform === 'tizen' || platform === 'android') {
        exitApp(platform);
        return;
      }
      // VIDAA (Hisense) and other TV browsers: window.close() is the official exit.
      leaving = true;
      player.stop();
      try {
        window.close();
      } catch (e) {
        /* not allowed here */
      }
      window.setTimeout(() => {
        // Still open: some browsers only close windows they opened themselves.
        try {
          const w = window.open('', '_self');
          if (w) w.close();
        } catch (e) {
          /* ignore */
        }
        window.setTimeout(() => {
          try {
            history.go(-(history.length - 1) || -1);
          } catch (e) {
            /* nothing left to try */
          }
        }, 300);
      }, 300);
    }, 300);
  }

  function handleFullscreen(a: Action): void {
    if (a === 'up' || a === 'chUp') zap(-1);
    else if (a === 'down' || a === 'chDown') zap(1);
    else if (a === 'ok') {
      if (s.overlay && s.fsFav) {
        toggleFavorite(currentPlaying());
        showOverlay();
      } else if (s.overlay) {
        s.overlay = false;
        s.fsFav = false;
        clearTimeout(overlayTimer);
      } else showOverlay();
    } else if (a === 'right') {
      // → in the info bar: favourite button (works on remotes without a red key)
      if (s.overlay) s.fsFav = true;
      showOverlay();
    } else if (a === 'left') {
      s.fsFav = false;
      showOverlay();
    } else if (a === 'red') {
      toggleFavorite(currentPlaying());
      showOverlay();
    }
    else if (a === 'ff' && player.toggleTranscode) {
      // Manual fallback when the TV does not report missing sound by itself.
      if (!paired()) toast('Ton-Umwandlung braucht die Verbindung zu Home Assistant');
      else toast(player.toggleTranscode() ? 'Ton wird über Home Assistant umgewandelt' : 'Original-Ton');
    } else if (a === 'back') {
      s.fullscreen = false;
      s.overlay = false;
    }
  }

  // ---- seeking with ◀ ▶: taps jump 5, 10, then 15 s; holding the key speeds up to 1 min
  // steps. The on-screen buttons keep 30 s. The jump itself happens once the presses stop.
  const seek = { active: false, target: 0, dir: 1, startedAt: 0, lastStep: 0, timer: 0, taps: 0, holdFrom: 0, drag: false };

  function seekStep(dir: number, repeat: boolean, fixed?: number): void {
    const now = Date.now();
    if (!seek.active || seek.dir !== dir) {
      seek.active = true;
      seek.dir = dir;
      seek.startedAt = now;
      seek.target = player.position();
      seek.lastStep = 0;
      seek.taps = 0;
    }
    if (repeat && now - seek.lastStep < 200) return; // TV remotes repeat very fast
    if (!repeat) {
      seek.taps++;
      seek.holdFrom = now;
    }
    const held = repeat ? now - seek.holdFrom : 0;
    const step = fixed
      ? fixed
      : repeat
        ? held < 1000 ? 15 : held < 2500 ? 30 : 60
        : seek.taps === 1 ? 5 : seek.taps === 2 ? 10 : 15;
    const dur = player.duration();
    seek.target = Math.max(0, seek.target + dir * step);
    if (dur > 0) seek.target = Math.min(seek.target, dur - 2);
    seek.lastStep = now;
    clearTimeout(seek.timer);
    // some remotes send no key-up – jump anyway once the presses stop
    seek.timer = window.setTimeout(commitSeek, 700);
    showVodOverlay();
  }

  function commitSeek(): void {
    clearTimeout(seek.timer);
    if (!seek.active) return;
    seek.active = false;
    player.seekTo(seek.target);
    saveVodProgress(false);
    render();
  }

  function togglePlay(): void {
    const paused = player.togglePause();
    if (paused) saveVodProgress(true);
  }

  function controlAction(index: number): void {
    if (index === 0) seekStep(-1, false, 30);
    else if (index === 1) togglePlay();
    else if (index === 2) {
      stopVod();
      return;
    } else if (index === 3) seekStep(1, false, 30);
    else if (index === 4) subtitleMenu();
    if (index === 0 || index === 3) commitSeek();
  }

  function handleVodPlayer(a: Action, repeat: boolean): void {
    if (autoplay.until && s.vod && autoplay.key === s.vod.key) {
      if (a === 'ok') return playNextEpisode();
      if (a === 'back') return cancelAutoplay();
    }
    const visible = s.overlay || player.isPaused() || s.ctrl.bar || seek.active;
    if (!visible && (a === 'ok' || a === 'up' || a === 'down')) {
      // like other apps: the first press only brings up the timeline
      showVodOverlay();
      return;
    }
    if (a === 'back') {
      if (s.ctrl.bar) s.ctrl.bar = false;
      else {
        stopVod();
        return;
      }
    } else if (a === 'stop') {
      stopVod();
      return;
    } else if (a === 'playpause') togglePlay();
    else if (a === 'play') player.resume();
    else if (a === 'pause') {
      player.pause();
      saveVodProgress(true);
    } else if (a === 'ff') seekStep(1, repeat);
    else if (a === 'rw') seekStep(-1, repeat);
    else if (s.ctrl.bar) {
      if (a === 'left') s.ctrl.index = clamp(s.ctrl.index - 1, 0, 4);
      else if (a === 'right') s.ctrl.index = clamp(s.ctrl.index + 1, 0, 4);
      else if (a === 'up') s.ctrl.bar = false;
      else if (a === 'ok') {
        controlAction(s.ctrl.index);
        if (!s.vod) return;
      }
    } else if (a === 'left') seekStep(-1, repeat);
    else if (a === 'right') seekStep(1, repeat);
    else if (a === 'ok') togglePlay();
    else if (a === 'down') {
      s.ctrl.bar = true;
      s.ctrl.index = 1;
    }
    showVodOverlay();
  }

  function handleNav(a: Action): void {
    if (a === 'up') s.navIndex = clamp(s.navIndex - 1, 0, nav.length - 1);
    else if (a === 'down') s.navIndex = clamp(s.navIndex + 1, 0, nav.length - 1);
    else if (a === 'back') confirmExit();
    else if (a === 'right') {
      if (s.section === 'live') s.zone = 'groups';
      else if (s.section === 'search') s.zone = 'channels';
      else {
        s.zone = 'channels';
        s.v.zone = 'cats';
      }
    } else if (a === 'ok') {
      const id = nav[s.navIndex].id;
      if (id === 'live') {
        s.section = 'live';
        s.zone = 'channels';
      } else if (id === 'movies' || id === 'series') openVod(id);
      else if (id === 'sync') syncNow(true);
      else if (id === 'settings') openSettings();
      else if (id === 'search') openSearch();
      else if (id === 'exit') confirmExit();
    }
  }

  function openNav(): void {
    s.zone = 'nav';
    s.navIndex = Math.max(0, nav.findIndex((n) => n.id === s.section));
  }

  function handleGroups(a: Action): void {
    if (a === 'up') s.groupIndex = clamp(s.groupIndex - 1, 0, s.groups.length - 1);
    else if (a === 'down') s.groupIndex = clamp(s.groupIndex + 1, 0, s.groups.length - 1);
    else if (a === 'left') openNav();
    else if (a === 'right') s.zone = 'channels';
    else if (a === 'back') openNav();
    else if (a === 'red') {
      const g = s.groups[s.groupIndex];
      if (g) hideGroup(g.key);
    } else if (a === 'ok') {
      const g = s.groups[s.groupIndex];
      if (!g) return;
      s.selectedGroup = g.key;
      s.channelIndex = 0;
      s.channelOffset = 0;
      refilter();
      s.zone = 'channels';
    }
  }

  function handleChannels(a: Action): void {
    const page = rowsFit(channelsEl);
    const max = Math.max(0, s.visible.length - 1);
    if (s.moving) {
      if (a === 'up' || a === 'down') moveFavorite(a === 'up' ? -1 : 1);
      else if (a === 'ok' || a === 'back' || a === 'left' || a === 'right') {
        s.moving = false;
        toast('Reihenfolge gespeichert');
      }
      return;
    }
    if (a !== 'ok' && a !== 'right' && a !== 'red') {
      const wasAction = s.rowAction;
      s.rowAction = false;
      if (wasAction && a === 'left') return; // ← from the button goes back to the row
    }
    if (a === 'up') s.channelIndex = clamp(s.channelIndex - 1, 0, max);
    else if (a === 'down') s.channelIndex = clamp(s.channelIndex + 1, 0, max);
    else if (a === 'chUp') s.channelIndex = clamp(s.channelIndex - page, 0, max);
    else if (a === 'chDown') s.channelIndex = clamp(s.channelIndex + page, 0, max);
    else if (a === 'right' && gridMode()) {
      s.tlOffset = Math.min(s.tlOffset + 1, 20); // up to 10 hours ahead
    } else if (a === 'left' && gridMode() && s.tlOffset > 0) {
      s.tlOffset--;
    } else if (a === 'right') {
      if (focusedChannel()) s.rowAction = true;
    } else if (a === 'ok' && s.rowAction) {
      const c = focusedChannel();
      if (c && s.selectedGroup === FAV && s.visible.length > 1) {
        s.modal = {
          title: c.name,
          sub: 'Favorit',
          options: [
            { label: '▲▼ Verschieben', act: startMoving },
            { label: '☆ Aus Favoriten entfernen', act: () => toggleFavorite(c) },
          ],
          index: 0,
        };
      } else toggleFavorite(c);
    } else if (a === 'left') {
      s.zone = 'groups';
      s.tlOffset = 0;
      const gi = s.groups.findIndex((g) => g.key === s.selectedGroup);
      s.groupIndex = gi >= 0 ? gi : 0;
    } else if (a === 'ok') playChannel(focusedChannel());
    else if (a === 'red') toggleFavorite(focusedChannel());
    else if (a === 'back') {
      s.zone = 'groups';
      s.tlOffset = 0;
      const gi = s.groups.findIndex((g) => g.key === s.selectedGroup);
      s.groupIndex = gi >= 0 ? gi : 0;
    }
  }

  function handleVod(a: Action): void {
    const v = s.v;
    if (v.zone === 'cats') {
      if (a === 'up') v.catIndex = clamp(v.catIndex - 1, 0, v.cats.length - 1);
      else if (a === 'down') v.catIndex = clamp(v.catIndex + 1, 0, v.cats.length - 1);
      else if (a === 'left') openNav();
      else if (a === 'right') {
        if (v.items.length) v.zone = 'grid';
      } else if (a === 'ok') {
        const cat = v.cats[v.catIndex];
        if (cat) {
          selectCat(cat);
          if (v.items.length || v.loading) v.zone = 'grid';
        }
      } else if (a === 'back') openNav();
      return;
    }
    if (v.zone === 'sort') {
      if (a === 'ok') sortMenu();
      else if (a === 'down') {
        if (v.items.length) v.zone = 'grid';
      } else if (a === 'left' || a === 'back') v.zone = 'cats';
      return;
    }
    const { cols, rows } = gridGeometry();
    const n = v.items.length;
    const i = v.itemIndex;
    if (a === 'left') {
      if (i % cols === 0) v.zone = 'cats';
      else v.itemIndex = i - 1;
    } else if (a === 'right') v.itemIndex = clamp(i + 1, 0, n - 1);
    else if (a === 'up') {
      if (i >= cols) v.itemIndex = i - cols;
      else v.zone = 'sort'; // above the first row: the sort button
    } else if (a === 'down') {
      if (i + cols < n) v.itemIndex = i + cols;
      else if (Math.floor(i / cols) < Math.floor((n - 1) / cols)) v.itemIndex = n - 1;
    } else if (a === 'chDown') v.itemIndex = clamp(i + cols * rows, 0, n - 1);
    else if (a === 'chUp') v.itemIndex = clamp(i - cols * rows, 0, n - 1);
    else if (a === 'ok') {
      const it = v.items[i];
      if (it) openItem(it);
    } else if (a === 'red') toggleItemFavorite(v.items[i]);
    else if (a === 'back') v.zone = 'cats';
  }

  /** Takes a film or series out of "Weiterschauen" (for a series: every started episode). */
  function removeFromContinue(it: VItem): void {
    const m = it.meta;
    let keys: string[] = [it.key];
    if (m.type === 'episode') {
      keys = sync
        .list('progress', (k, e) =>
          k.indexOf('ep:') === 0 && !!e.meta && e.meta.playlistId === m.playlistId && e.meta.seriesId === m.seriesId && (e.pos || 0) > 0,
        )
        .map(([k]) => k);
    }
    keys.forEach((k) => sync.clearProgress(k));
    toast('„' + (m.seriesTitle || m.title) + '“ aus Weiterschauen entfernt');
    if (s.v.selected === V_CONTINUE) showVirtual(V_CONTINUE);
    scheduleSync();
  }

  /** Long OK on a tile in "Weiterschauen": remove it, or favourite on/off. */
  function continueMenu(it: VItem | undefined): void {
    if (!it) return;
    const m = it.meta;
    const favKey = m.type === 'episode' ? 'series:' + m.playlistId + ':' + m.seriesId : it.key;
    const fav = sync.isOn('favorites', favKey);
    s.modal = {
      title: m.seriesTitle || m.title,
      sub: m.type === 'episode' ? epLabel(m.season, m.episode) + ' · ' + m.title : undefined,
      options: [
        { label: '✕ Aus Weiterschauen entfernen', act: () => removeFromContinue(it) },
        { label: fav ? '☆ Aus Favoriten entfernen' : '★ Zu Favoriten hinzufügen', act: () => toggleItemFavorite(it) },
      ],
      index: 0,
    };
  }

  function toggleItemFavorite(it: VItem | undefined): void {
    if (!it) return;
    let key = it.key;
    let meta = it.meta;
    if (it.meta.type === 'episode') {
      key = 'series:' + it.meta.playlistId + ':' + it.meta.seriesId;
      meta = { type: 'series', title: it.meta.seriesTitle || it.meta.title, poster: it.meta.poster, playlistId: it.meta.playlistId, id: it.meta.seriesId || '' };
    }
    const on = sync.toggle('favorites', key, meta);
    toast('„' + meta.title + '“ ' + (on ? 'zu Favoriten hinzugefügt' : 'aus Favoriten entfernt'));
    if (s.v.selected === V_FAV) showVirtual(V_FAV);
    scheduleSync();
  }

  function handleDetail(a: Action): void {
    const d = s.detail as Detail;
    if (a === 'back') {
      s.detail = null;
      if (fromSearch) {
        fromSearch = false;
        s.section = 'search';
        return;
      }
      if (isVirtual(s.v.selected)) showVirtual(s.v.selected);
      return;
    }
    if (d.loading) return;
    const buttons = detailButtons(d);
    const isSeries = d.item.meta.type === 'series' && d.episodes.length > 0;
    const eps = isSeries ? seasonEpisodes(d) : [];
    if (d.focus === 'buttons') {
      if (a === 'left') d.btn = clamp(d.btn - 1, 0, buttons.length - 1);
      else if (a === 'right') d.btn = clamp(d.btn + 1, 0, buttons.length - 1);
      else if (a === 'down' && isSeries) d.focus = d.seasons.length > 1 ? 'seasons' : 'episodes';
      else if (a === 'ok' && buttons[d.btn]) buttons[d.btn].act();
    } else if (d.focus === 'seasons') {
      if (a === 'left' || a === 'right') {
        d.seasonIdx = clamp(d.seasonIdx + (a === 'left' ? -1 : 1), 0, d.seasons.length - 1);
        d.epIndex = 0;
        d.epOffset = 0;
      } else if (a === 'up') d.focus = 'buttons';
      else if (a === 'down') d.focus = 'episodes';
      else if (a === 'ok' || a === 'red') seasonMenu(d);
    } else {
      if (a !== 'ok' && a !== 'right' && a !== 'red') {
        const wasAction = d.epAction;
        d.epAction = false;
        if (wasAction && a === 'left') return;
      }
      if (a === 'right') d.epAction = true;
      else if (a === 'ok' && d.epAction && eps[d.epIndex]) {
        const ep = eps[d.epIndex];
        const pr = progressOf(epKey(d.item.meta.playlistId, ep));
        s.modal = {
          title: epLabel(ep.season, ep.episode) + ' · ' + ep.title,
          sub: '',
          options: pr && pr.watched
            ? [{ label: '↺ Als ungesehen markieren', act: () => toggleEpisodeWatched(d, ep) }]
            : [
                { label: '✓ Diese Folge gesehen', act: () => toggleEpisodeWatched(d, ep) },
                { label: '✓ Bis hier alles gesehen', act: () => markUpTo(d, ep) },
              ],
          index: 0,
        };
      }
      else if (a === 'up') {
        if (d.epIndex > 0) d.epIndex--;
        else d.focus = d.seasons.length > 1 ? 'seasons' : 'buttons';
      } else if (a === 'down') d.epIndex = clamp(d.epIndex + 1, 0, eps.length - 1);
      else if (a === 'ok' && eps[d.epIndex]) chooseEpisode(d, eps[d.epIndex]);
      else if (a === 'red' && eps[d.epIndex]) toggleEpisodeWatched(d, eps[d.epIndex]);
    }
  }

  function openSettings(): void {
    s.screen = 'settings';
    s.settingsRow = 0;
    s.settingsCol = 0;
  }

  function handleSettings(a: Action): void {
    const rows = settingRows();
    if (a === 'up') s.settingsRow = clamp(s.settingsRow - 1, 0, rows.length - 1);
    else if (a === 'down') s.settingsRow = clamp(s.settingsRow + 1, 0, rows.length - 1);
    else if (a === 'left') s.settingsCol--;
    else if (a === 'right') s.settingsCol++;
    else if (a === 'ok') {
      const it = rows[s.settingsRow].items[s.settingsCol];
      if (it) it.act();
    } else if (a === 'back') {
      s.screen = 'main';
      s.zone = 'nav';
      s.navIndex = Math.max(0, nav.findIndex((n) => n.id === 'settings'));
    }
    if (s.screen === 'settings') {
      const now = settingRows();
      s.settingsRow = clamp(s.settingsRow, 0, now.length - 1);
      s.settingsCol = clamp(s.settingsCol, 0, now[s.settingsRow].items.length - 1);
    }
  }

  /** Long OK press = the red button: favourite / watched, depending on where the focus is. */
  function longPress(): void {
    if (s.modal || s.screen !== 'main') return;
    if (s.fullscreen) {
      // long OK while watching live TV: favourite on/off
      if (!s.vod) {
        toggleFavorite(currentPlaying());
        showOverlay();
        render();
      }
      return;
    }
    if (s.section === 'live' && s.zone === 'channels') channelMenu(focusedChannel());
    else if (s.section === 'live' && s.zone === 'groups') {
      const g = s.groups[s.groupIndex];
      if (g) hideGroup(g.key);
    } else if (s.section !== 'live' && s.zone !== 'nav') {
      if (s.detail) handleDetail('red');
      else if (s.v.zone === 'grid' && s.v.selected === V_CONTINUE) continueMenu(s.v.items[s.v.itemIndex]);
      else if (s.v.zone === 'grid') toggleItemFavorite(s.v.items[s.v.itemIndex]);
    }
    render();
  }

  /** Digits, dot and colon typed while the manual address pad is open. */
  function typedChar(e: KeyboardEvent): string | null {
    const k = e.keyCode;
    if (k >= 48 && k <= 57 && !e.shiftKey) return String(k - 48);
    if (k >= 96 && k <= 105) return String(k - 96);
    if (k === 190 || k === 110) return '.';
    if (e.key === ':') return ':';
    return null;
  }

  // OK is evaluated on key-up so a long press can mean "favourite".
  let okTimer = 0;
  let longFired = false;
  let okDown = false;
  // Last key that arrived – shown in the settings to find out what a new remote sends.
  let lastKeyInfo = '';
  document.addEventListener('keydown', (e) => {
    lastKeyInfo = (e.key || '?') + ' / ' + e.keyCode;
    if (s.screen === 'settings') render();
    if (s.screen === 'connect' && s.c.phase === 'manual' && !s.modal) {
      const ch = typedChar(e);
      if (ch || e.keyCode === 8) {
        e.preventDefault();
        padPress(ch || '⌫');
        render();
        return;
      }
    }
    if (s.screen === 'main' && s.section === 'search' && !s.fullscreen && !s.modal && s.zone !== 'nav') {
      const k = e.keyCode;
      let typed: string | null = null;
      if (k >= 65 && k <= 90) typed = e.key && e.key.length === 1 ? e.key.toUpperCase() : String.fromCharCode(k);
      else if ((k >= 48 && k <= 57) || (k >= 96 && k <= 105)) typed = String(k >= 96 ? k - 96 : k - 48);
      else if (k === 32) typed = '␣';
      else if (k === 8 && q.text) typed = '⌫';
      else if (e.key && e.key.length === 1 && /[äöüÄÖÜ]/.test(e.key)) typed = e.key.toUpperCase();
      if (typed) {
        e.preventDefault();
        q.zone = 'kb';
        typeKey(typed);
        render();
        return;
      }
    }
    const a = toAction(e);
    if (!a) return;
    e.preventDefault();
    // Some TV WebViews (Fire TV, Android TV) never set e.repeat – a second keydown without keyup is a hold.
    keyRepeat = e.repeat || heldKeys[e.keyCode] === true;
    heldKeys[e.keyCode] = true;
    if (a === 'back') lastBackKeyAt = Date.now();
    // In the film player OK is instant (pause) – no long press there.
    if (a === 'ok' && s.vod && s.fullscreen && !s.modal) {
      if (!e.repeat) handle('ok');
      return;
    }
    if (a === 'ok') {
      if (e.repeat || okDown) return;
      okDown = true;
      longFired = false;
      okTimer = window.setTimeout(() => {
        longFired = true;
        longPress();
      }, LONG_PRESS_MS);
      return;
    }
    handle(a);
  });
  document.addEventListener('keyup', (e) => {
    heldKeys[e.keyCode] = false;
    const up = toAction(e);
    if (up === 'left' || up === 'right' || up === 'ff' || up === 'rw') {
      if (seek.active) commitSeek();
      return;
    }
    if (up !== 'ok' || (s.vod && s.fullscreen && !s.modal)) return;
    e.preventDefault();
    clearTimeout(okTimer);
    const wasDown = okDown;
    okDown = false;
    if (wasDown && !longFired) handle('ok');
  });

  // Mouse / touch – handy for testing in a desktop browser.
  root.addEventListener('click', (e) => {
    let el = (e.target as HTMLElement).closest(
      '[data-nav],[data-group],[data-channel],[data-setting],[data-connect],[data-vcat],[data-vitem],[data-dbtn],[data-season],[data-ep],[data-modal]',
    ) as HTMLElement | null;
    // <html> carries data-season (seasonal decoration) too – that is no season chip
    if (el === document.documentElement || el === document.body) el = null;
    if ((e.target as HTMLElement).closest('[data-sort]') && !s.modal) {
      s.zone = 'channels';
      s.v.zone = 'sort';
      sortMenu();
      render();
      return;
    }
    const moveEl = (e.target as HTMLElement).closest('[data-move]') as HTMLElement | null;
    if (moveEl && s.moving) {
      const m = moveEl.dataset.move;
      handle(m === 'up' ? 'up' : m === 'down' ? 'down' : 'ok');
      return;
    }
    const ctrlEl = (e.target as HTMLElement).closest('[data-ctrl]') as HTMLElement | null;
    // the hidden control bar must not catch taps: the first tap only brings it up
    if (ctrlEl && s.vod && overlayEl.className.indexOf(' show') >= 0) {
      s.ctrl.index = +(ctrlEl.dataset.ctrl as string);
      controlAction(s.ctrl.index);
      // a tap is no remote: the bar hides again after a few seconds
      s.ctrl.bar = false;
      if (s.vod) showVodOverlay();
      render();
      return;
    }
    const keyEl = (e.target as HTMLElement).closest('[data-key],[data-hit]') as HTMLElement | null;
    if (keyEl && s.section === 'search') {
      if (keyEl.dataset.key) {
        q.zone = 'kb';
        q.kb = +keyEl.dataset.key;
      } else {
        const [sec, n] = (keyEl.dataset.hit as string).split(':');
        q.zone = 'res';
        q.sec = +sec;
        q.idx[+sec] = +n;
      }
      s.zone = 'channels';
      handle('ok');
      return;
    }
    if (!el) {
      if (s.fullscreen && s.vod) {
        // a tap on the film shows or hides the controls – it never pauses (that is the button)
        if (overlayEl.className.indexOf(' show') >= 0 && !player.isPaused() && !autoplay.until) {
          s.overlay = false;
          s.ctrl.bar = false;
          clearTimeout(vodOverlayTimer);
        } else showVodOverlay();
        render();
      } else if (s.fullscreen) handle('ok');
      return;
    }
    // a tap on the menu while the settings are open: leave them first (with the remote,
    // Back does that – a tap would otherwise reach the settings row that has the focus)
    if (el.dataset.nav && s.screen === 'settings' && !s.modal) s.screen = 'main';
    if (safariLike) sendLog('Tipp auf ' + Object.keys(el.dataset).join(',') + ' (' + ((e.target as HTMLElement).className || (e.target as HTMLElement).tagName) + ')');
    if (focusFrom(el, e.target as HTMLElement, false)) handle('ok');
    else render();
  });

  /** Moves the focus to a clicked or hovered element. Returns false when OK should not follow. */
  function focusFrom(el: HTMLElement, target: HTMLElement, hover: boolean): boolean {
    const ds = el.dataset;
    const onRowBtn = !!target.closest('[data-rowbtn]');
    if (ds.channel) s.rowAction = onRowBtn;
    if (ds.ep && s.detail) s.detail.epAction = onRowBtn;
    if (ds.modal && s.modal) s.modal.index = +ds.modal;
    else if (ds.nav) {
      s.zone = 'nav';
      s.navIndex = +ds.nav;
    } else if (ds.group) {
      s.zone = 'groups';
      s.groupIndex = +ds.group;
    } else if (ds.channel) {
      s.zone = 'channels';
      s.channelIndex = +ds.channel;
    } else if (ds.setting) {
      const [r, i] = ds.setting.split(':');
      s.settingsRow = +r;
      s.settingsCol = +i;
    } else if (ds.connect) s.c.focus = +ds.connect;
    else if (ds.vcat) {
      s.zone = 'channels';
      s.v.zone = 'cats';
      s.v.catIndex = +ds.vcat;
    } else if (ds.vitem) {
      s.zone = 'channels';
      s.v.zone = 'grid';
      s.v.itemIndex = +ds.vitem;
    } else if (s.detail && ds.dbtn) {
      s.detail.focus = 'buttons';
      s.detail.btn = +ds.dbtn;
    } else if (s.detail && ds.season) {
      if (hover) return false;
      // Tap on the season that is already open: same menu as OK on the remote.
      if (s.detail.seasonIdx === +ds.season) {
        s.detail.focus = 'seasons';
        seasonMenu(s.detail);
        return false;
      }
      s.detail.focus = 'seasons';
      s.detail.seasonIdx = +ds.season;
      s.detail.epIndex = 0;
      s.detail.epOffset = 0;
      return false;
    } else if (s.detail && ds.ep) {
      s.detail.focus = 'episodes';
      s.detail.epIndex = +ds.ep;
    }
    return true;
  }

  // ---- pointer mode (TV browser): hover moves the focus, a back button appears
  let pointerMode = false;
  let lastTouchAt = 0;
  let lastHover: Element | null = null;
  root.addEventListener('mousemove', (e) => {
    // iOS sends a mouse move with every tap: that is no mouse (it would open the film controls
    // right before the tap itself closes them again)
    if (Date.now() - lastTouchAt < 1000) return;
    if (!pointerMode) {
      pointerMode = true;
      document.documentElement.classList.add('pointer');
      render();
    }
    if (s.vod && s.fullscreen) {
      if (!s.overlay) {
        showVodOverlay();
        render();
      }
      return;
    }
    const target = e.target as HTMLElement;
    const el = target.closest(
      '[data-nav],[data-group],[data-channel],[data-setting],[data-connect],[data-vcat],[data-vitem],[data-dbtn],[data-ep],[data-modal],[data-key],[data-hit]',
    ) as HTMLElement | null;
    const key = el ? el.outerHTML.slice(0, 80) + (target.closest('[data-rowbtn]') ? 'btn' : '') : null;
    if (!el || (el === lastHover && key === (lastHover as HTMLElement).dataset.hoverKey)) return;
    lastHover = el;
    el.dataset.hoverKey = key || '';
    if (el.dataset.key || el.dataset.hit) {
      if (el.dataset.key) {
        q.zone = 'kb';
        q.kb = +el.dataset.key;
      } else {
        const [sec, n] = (el.dataset.hit as string).split(':');
        q.zone = 'res';
        q.sec = +sec;
        q.idx[+sec] = +n;
      }
      s.zone = 'channels';
    } else focusFrom(el, target, true);
    render();
  });
  backBtnEl.addEventListener('click', (e) => {
    e.stopPropagation(); // the tap must not also reach the screen below
    lastBackKeyAt = Date.now();
    handle('back');
  });
  // click on the timeline jumps there
  overlayEl.addEventListener('click', (e) => {
    const nextBtn = (e.target as HTMLElement).closest('[data-next]') as HTMLElement | null;
    if (nextBtn && s.vod) {
      e.stopPropagation();
      if (nextBtn.dataset.next === 'play') playNextEpisode();
      else cancelAutoplay();
      render();
      return;
    }
    if ((e.target as HTMLElement).closest('[data-fsfav]') && !s.vod) {
      e.stopPropagation();
      toggleFavorite(currentPlaying());
      showOverlay();
      render();
      return;
    }
    const bar = (e.target as HTMLElement).closest('.vod-bar') as HTMLElement | null;
    if (!bar || !s.vod) return;
    e.stopPropagation();
    const r = bar.getBoundingClientRect();
    const dur = player.duration();
    if (dur > 0 && r.width > 0) {
      player.seekTo(((e.clientX - r.left) / r.width) * dur);
      saveVodProgress(false);
      showVodOverlay();
      render();
    }
  });

  // drag the timeline with a finger (iPad, iPhone): the knob follows, the jump happens on release
  let barDrag: { left: number; width: number; dur: number } | null = null;
  const dragTo = (x: number) => {
    if (!barDrag) return;
    seek.active = true;
    seek.drag = true;
    clearTimeout(seek.timer);
    seek.target = Math.max(0, Math.min(barDrag.dur - 1, ((x - barDrag.left) / barDrag.width) * barDrag.dur));
    showVodOverlay();
    // only the knob, the bar and the time change: rebuilding the overlay would cut off the
    // finger's touch (its element would be gone)
    const pct = (seek.target / barDrag.dur) * 100 + '%';
    const fill = overlayEl.querySelector('.vod-bar > div') as HTMLElement | null;
    const knob = overlayEl.querySelector('.vod-bar .knob') as HTMLElement | null;
    const time = overlayEl.querySelector('.vod-times span') as HTMLElement | null;
    if (fill) fill.style.width = pct;
    if (knob) knob.style.left = pct;
    if (time) time.textContent = fmtTime(seek.target);
  };
  overlayEl.addEventListener(
    'touchstart',
    (e) => {
      const bar = (e.target as HTMLElement).closest('.vod-bar') as HTMLElement | null;
      const dur = player.duration();
      if (!bar || !s.vod || !(dur > 0) || !e.touches.length) return;
      const r = bar.getBoundingClientRect();
      if (!(r.width > 0)) return;
      e.preventDefault(); // no scrolling, no click afterwards
      barDrag = { left: r.left, width: r.width, dur };
      dragTo(e.touches[0].clientX);
    },
    { passive: false },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (!barDrag || !e.touches.length) return;
      e.preventDefault();
      dragTo(e.touches[0].clientX);
    },
    { passive: false },
  );
  const endDrag = () => {
    if (!barDrag) return;
    barDrag = null;
    seek.drag = false;
    commitSeek();
    if (player.isPaused()) player.resume(); // continue right there
    showVodOverlay();
    render();
  };
  document.addEventListener('touchend', endDrag);
  document.addEventListener('touchcancel', endDrag);

  // ---- the browser's own back (history) must not leave the app
  let lastBackKeyAt = 0;
  let leaving = false;
  try {
    history.pushState({ hometv: 1 }, '');
  } catch (e) {
    /* not supported */
  }
  window.addEventListener('popstate', () => {
    if (leaving) return;
    try {
      history.pushState({ hometv: 1 }, '');
    } catch (e) {
      /* ignore */
    }
    // the same press may already have arrived as a key event
    if (Date.now() - lastBackKeyAt > 400) handle('back');
  });
  previewEl.addEventListener('dblclick', () => {
    if (s.playingId) {
      s.fullscreen = !s.fullscreen;
      render();
    }
  });
  root.addEventListener(
    'wheel',
    (e) => {
      if (s.screen !== 'main' || s.fullscreen || s.modal) return;
      handle(e.deltaY > 0 ? 'down' : 'up');
    },
    { passive: true },
  );

  window.addEventListener('resize', render);
  setInterval(render, 30000); // clock
  // While a film runs with the info bar visible, keep the time display moving.
  setInterval(() => {
    if (s.vod && s.fullscreen && (s.overlay || player.isPaused())) render();
  }, 1000);
  // Apps that load this page from the add-on (Hisense, Android, Fire TV) stay open for days:
  // after an add-on update, reload once the user is not watching full screen.
  function reloadIfUpdated(): void {
    // The Samsung (Tizen) package loads main.js from the add-on too, so it follows updates the same way.
    const base = servedByAddon ? location.origin : platform === 'tizen' && p.server ? p.server : '';
    if (!base || s.fullscreen || s.vod) return;
    serverVersion(base).then((v) => {
      if (!v || v === APP_VERSION || s.fullscreen || s.vod) return;
      // At most one reload per add-on version, so a version mismatch can never loop.
      try {
        if (localStorage.getItem('hometv.reloadedFor') === v) return;
        localStorage.setItem('hometv.reloadedFor', v);
      } catch (e) {
        return;
      }
      saveVodProgress(true);
      location.reload();
    });
  }
  setInterval(() => {
    if (paired() && !document.hidden) syncNow(false);
    if (!document.hidden) reloadIfUpdated();
  }, AUTO_SYNC_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveVodProgress(true);
      if (paired() && sync.pendingCount()) syncNow(false);
    }
    else {
      if (paired()) syncNow(false);
      reloadIfUpdated();
    }
  });

  // ---------- boot ----------
  if (!MODES.some((m) => m.id === p.mode)) p.mode = 'glass'; // designs that became accent colours
  applyLook();
  applyScale(p.uiScale);
  setInterval(applyLook, 3600 * 1000);
  if (paired() || p.standalone) {
    s.screen = 'main';
    s.syncing = paired(); // shows "Synchronisiere …" until the cache is read
  } else openConnect();
  render();
  storage.loadChannels().then((cached) => {
    if (cached && cached.length && !s.channels.length) setChannels(cached);
    if (paired()) {
      syncFromServer(false)
        .then(() => syncNow(false)) // reloads only if the panel changed something
        .then(resumeLastLive, resumeLastLive);
    } else {
      if (p.standalone && !s.channels.length) loadDemo();
      resumeLastLive();
    }
    render();
  });
}

export { WATCHED_AT };
