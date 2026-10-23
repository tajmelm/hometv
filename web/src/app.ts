import { parseM3u, type Channel } from './m3u';
import { applyTheme, ACCENTS, MODES } from './theme';
import * as storage from './storage';
import { Html5Player, type PlayerAdapter } from './player';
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
import { ICONS } from './icons';
import {
  AuthError,
  discover,
  fetchConfig,
  pairStatus,
  playlistsKey,
  probe,
  startPairing,
  toBaseUrl,
  type DeviceConfig,
} from './sync';
import { MANUAL_DEFAULT, SERVER_PORT } from './config';

type Zone = 'nav' | 'groups' | 'channels';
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

const ALL = '__all';
const FAV = '__fav';
const ROW_REM = 3.25; // row height + gap, must match .row in styles.css
const LONG_PRESS_MS = 650;
const PAIR_POLL_MS = 2000;

const NAV = [
  { id: 'live', label: 'Live TV', icon: ICONS.tv },
  { id: 'movies', label: 'Filme', icon: ICONS.film },
  { id: 'series', label: 'Serien', icon: ICONS.series },
  { id: 'search', label: 'Suche', icon: ICONS.search },
  { id: 'settings', label: 'Einstellungen', icon: ICONS.settings },
];

export function startApp(root: HTMLElement): void {
  const platform = detectPlatform();
  registerPlatformKeys(platform);

  const p = storage.load();
  const player: PlayerAdapter = new Html5Player();

  const s = {
    screen: 'main' as 'main' | 'settings' | 'connect',
    fullscreen: false,
    overlay: false,
    zone: 'channels' as Zone,
    navIndex: 0,
    groupIndex: 0,
    groupOffset: 0,
    channelIndex: 0,
    channelOffset: 0,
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
  };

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
          <div class="list" id="channels"></div>
        </section>
      </section>
      <section class="settings panel" id="settings"></section>
      <section class="connect" id="connect"></section>
    </div>
    <div class="toast" id="toast"></div>`;

  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const appEl = $('app');
  const navEl = $('nav');
  const groupsEl = $('groups');
  const channelsEl = $('channels');
  const channelsTitleEl = $('channels-title');
  const infoEl = $('info');
  const previewEl = $('preview');
  const previewEmptyEl = $('preview-empty');
  const overlayEl = $('overlay');
  const settingsEl = $('settings');
  const connectEl = $('connect');
  const toastEl = $('toast');

  previewEl.insertBefore(player.element, previewEl.firstChild);
  player.onError((msg) => {
    const url = currentPlaying()?.url || '';
    const tsHint = platform === 'web' && !/\.m3u8(\?|$)/i.test(url) ? ' (MPEG-TS-Streams laufen erst am TV)' : '';
    toast(msg + tsHint);
  });

  // ---------- helpers ----------
  const esc = (t: string) =>
    t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
  const isFav = (c: Channel) => !!p.favorites[c.id];
  const persist = () => storage.save(p);
  const currentPlaying = () => s.channels.find((c) => c.id === s.playingId);
  const focusedChannel = () => s.visible[s.channelIndex];
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const hostOf = (base: string) => base.replace(/^https?:\/\//, '');

  function rowsFit(listEl: HTMLElement): number {
    const fs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return Math.max(3, Math.floor(listEl.clientHeight / (ROW_REM * fs)));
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

  function clock(): string {
    const d = new Date();
    return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  }

  let toastTimer = 0;
  function toast(msg: string): void {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3600);
  }

  // ---------- channel data ----------
  function rebuildGroups(): void {
    const counts = new Map<string, number>();
    for (const c of s.channels) counts.set(c.group, (counts.get(c.group) || 0) + 1);
    const favCount = s.channels.filter(isFav).length;
    s.groups = [
      { key: ALL, label: 'Alle Kanäle', count: s.channels.length },
      { key: FAV, label: 'Favoriten', count: favCount },
    ];
    counts.forEach((count, key) => s.groups.push({ key, label: key, count }));
  }

  function refilter(): void {
    s.visible =
      s.selectedGroup === ALL
        ? s.channels
        : s.selectedGroup === FAV
          ? s.channels.filter(isFav)
          : s.channels.filter((c) => c.group === s.selectedGroup);
    s.channelIndex = clamp(s.channelIndex, 0, Math.max(0, s.visible.length - 1));
  }

  function setChannels(list: Channel[]): void {
    s.channels = list;
    s.selectedGroup = ALL;
    rebuildGroups();
    refilter();
    const last = p.lastChannelId ? s.visible.findIndex((c) => c.id === p.lastChannelId) : -1;
    s.channelIndex = last >= 0 ? last : 0;
    s.channelOffset = 0;
    s.groupIndex = 0;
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
    if (isFav(c)) {
      delete p.favorites[c.id];
      toast('„' + c.name + '“ aus Favoriten entfernt');
    } else {
      p.favorites[c.id] = Date.now();
      toast('„' + c.name + '“ zu Favoriten hinzugefügt');
    }
    persist();
    rebuildGroups();
    if (s.selectedGroup === FAV) refilter();
  }

  // ---------- playlists from the Home Assistant add-on ----------
  function loadServerPlaylists(cfg: DeviceConfig): Promise<void> {
    if (!cfg.playlists.length) {
      setChannels([]);
      storage.saveChannels([]);
      toast('Diesem TV ist noch keine Playlist zugewiesen – im Home Assistant unter GMBL TV auswählen');
      return Promise.resolve();
    }
    const multi = cfg.playlists.length > 1;
    return Promise.all(
      cfg.playlists.map((pl) =>
        fetch(pl.m3uUrl)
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
          }),
      ),
    ).then((lists) => {
      const merged = ([] as Channel[]).concat(...lists);
      setChannels(merged);
      storage.saveChannels(merged);
      if (merged.length) toast(merged.length + ' Kanäle geladen');
    });
  }

  /** Fetches this TV's configuration; reloads playlists only when something changed. */
  function syncFromServer(force: boolean): Promise<void> {
    if (!p.server || !p.deviceToken) return Promise.resolve();
    s.syncing = true;
    render();
    return fetchConfig(p.server, p.deviceToken)
      .then((cfg) => {
        p.deviceName = cfg.device.name;
        p.epgUrls = cfg.playlists.map((x) => x.epgUrl).filter(Boolean);
        const key = playlistsKey(cfg);
        const changed = key !== p.playlistsKey;
        p.playlistsKey = key;
        persist();
        if (force || changed || !s.channels.length) return loadServerPlaylists(cfg);
      })
      .catch((e: Error) => {
        if (e instanceof AuthError) {
          p.deviceToken = undefined;
          p.playlistsKey = undefined;
          persist();
          toast('Dieser TV wurde im Home Assistant entfernt – bitte neu koppeln');
          openConnect();
        } else {
          toast('GMBL Sync nicht erreichbar – zeige gespeicherte Kanäle');
        }
      })
      .then(() => {
        s.syncing = false;
        render();
      });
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
    syncFromServer(true).then(() => {
      if (s.screen !== 'connect') return; // e.g. token rejected and connect reopened
      s.screen = 'main';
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
      else {
        setPhase('manual', 'Unter ' + hostOf(base) + ' antwortet kein GMBL Sync. Läuft das Add-on?');
      }
    });
  }

  function useStandalone(): void {
    connectRun++;
    p.standalone = true;
    persist();
    if (!s.channels.length) loadDemo();
    s.screen = 'main';
    s.zone = 'channels';
  }

  function openManual(): void {
    if (!s.c.manual) s.c.manual = p.server ? hostOf(p.server).replace(':' + SERVER_PORT, '') : MANUAL_DEFAULT;
    setPhase('manual');
    // Address is pre-filled, so start on "Verbinden".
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
        return [manual, { ...demo, col: 1 }];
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

  // ---------- playback ----------
  let overlayTimer = 0;
  function showOverlay(): void {
    s.overlay = true;
    clearTimeout(overlayTimer);
    overlayTimer = window.setTimeout(() => {
      s.overlay = false;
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
    player.play(c.url);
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
    player.play(c.url);
    showOverlay();
  }

  // ---------- settings model ----------
  function settingRows(): SettingRow[] {
    const paired = !!(p.server && p.deviceToken);
    return [
      {
        title: 'Modus',
        items: MODES.map((m) => ({
          label: m.label,
          active: p.mode === m.id,
          act: () => {
            p.mode = m.id;
            persist();
            applyTheme(p.mode, p.accent);
          },
        })),
      },
      {
        title: 'Akzentfarbe',
        items: ACCENTS.map((a) => ({
          label: a.label,
          swatch: a.color,
          active: p.accent === a.id,
          act: () => {
            p.accent = a.id;
            persist();
            applyTheme(p.mode, p.accent);
          },
        })),
      },
      {
        title: 'Home Assistant',
        hint: paired
          ? 'gekoppelt als „' + (p.deviceName || 'TV') + '“ · ' + hostOf(p.server as string)
          : 'nicht verbunden – Playlists werden im Home Assistant verwaltet',
        items: paired
          ? [
              { label: s.syncing ? 'Aktualisiere …' : 'Playlists aktualisieren', act: () => syncFromServer(true) },
              { label: 'Neu koppeln', act: openConnect },
            ]
          : [{ label: 'Mit Home Assistant verbinden', act: openConnect }],
      },
      {
        title: 'Ohne Server',
        items: [{ label: 'Demo-Playlist laden', act: loadDemo }],
      },
    ];
  }

  // ---------- render ----------
  let frame = 0;
  function render(): void {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  function draw(): void {
    appEl.className =
      'app' +
      (s.screen === 'settings' ? ' is-settings' : '') +
      (s.screen === 'connect' ? ' is-connect' : '') +
      (s.zone === 'nav' && s.screen === 'main' ? ' nav-open' : '') +
      (s.fullscreen ? ' is-fullscreen' : '');
    if (s.screen === 'connect') {
      drawConnect();
      return;
    }
    drawNav();
    if (s.screen === 'settings') drawSettings();
    else {
      drawGroups();
      drawChannels();
      drawInfo();
    }
    drawPreview();
  }

  function drawNav(): void {
    const activeId = s.screen === 'settings' ? 'settings' : 'live';
    navEl.innerHTML =
      '<div class="brand"><span class="brand-mark">G</span><span class="brand-text">GMBL TV</span></div>' +
      NAV.map((n, i) => {
        const focused = s.screen === 'main' && s.zone === 'nav' && i === s.navIndex;
        const cls = 'nav-item' + (focused ? ' focused' : '') + (n.id === activeId ? ' active' : '');
        return `<div class="${cls}" data-nav="${i}">${n.icon}<span>${n.label}</span></div>`;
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

  function drawChannels(): void {
    const group = s.groups.find((g) => g.key === s.selectedGroup);
    channelsTitleEl.innerHTML =
      `<span>${esc(group ? group.label : '')}</span>` +
      `<span class="muted">${s.syncing ? 'Aktualisiere … ' : ''}${
        s.visible.length ? s.channelIndex + 1 + ' / ' + s.visible.length : ''
      }</span>`;

    if (!s.visible.length) {
      channelsEl.innerHTML = `<div class="empty">${
        s.selectedGroup === FAV
          ? 'Noch keine Favoriten. OK lange drücken (oder Rot) auf einem Kanal.'
          : p.deviceToken
            ? 'Keine Kanäle. Im Home Assistant unter GMBL TV eine Playlist für diesen TV auswählen.'
            : 'Keine Kanäle. Einstellungen → Mit Home Assistant verbinden.'
      }</div>`;
      return;
    }
    const count = rowsFit(channelsEl);
    s.channelOffset = windowStart(s.channelIndex, s.channelOffset, count, s.visible.length);
    channelsEl.innerHTML = s.visible
      .slice(s.channelOffset, s.channelOffset + count)
      .map((c, i) => {
        const idx = s.channelOffset + i;
        const focused = s.zone === 'channels' && idx === s.channelIndex;
        const playing = c.id === s.playingId;
        const cls = 'row channel' + (focused ? ' focused' : '') + (playing ? ' playing' : '');
        return (
          `<div class="${cls}" data-channel="${idx}">` +
          `<span class="num">${c.number}</span>${logoHtml(c)}` +
          `<span class="name">${esc(c.name)}</span>` +
          `<span class="epg">Kein EPG</span>` +
          (isFav(c) ? `<span class="fav">${ICONS.star}</span>` : '') +
          (playing ? '<span class="live-dot"></span>' : '') +
          '</div>'
        );
      })
      .join('');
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
           <div class="info-epg">Programminfos (EPG) kommen im nächsten Schritt</div>
           <div class="info-hints">OK: abspielen · OK nochmal: Vollbild · OK lang / Rot: Favorit · ←: Gruppen</div>`
        : '<div class="info-epg">Keine Kanäle geladen</div>');
  }

  function drawPreview(): void {
    previewEmptyEl.style.display = s.playingId ? 'none' : '';
    const c = currentPlaying();
    overlayEl.className = 'overlay' + (s.fullscreen && s.overlay ? ' show' : '');
    overlayEl.innerHTML = c
      ? `<div class="overlay-bar">${logoHtml(c)}
           <div class="overlay-main">
             <div class="info-name"><span class="num">${c.number}</span>${esc(c.name)}${isFav(c) ? `<span class="fav">${ICONS.star}</span>` : ''}</div>
             <div class="muted">${esc(c.group)} · Programminfos folgen mit EPG</div>
           </div>
           <div class="overlay-side"><div class="clock">${clock()}</div><div class="muted">▲▼ Kanal · OK Info · Zurück</div></div>
         </div>`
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
         <div class="muted">Playlists, EPG und Zugangsdaten verwaltest du im Home Assistant unter „GMBL TV“. Favoriten, Watchlist und Serienfortschritt werden als Nächstes darüber abgeglichen.</div>
       </div>
       <div class="muted foot">GMBL TV 0.2 · ${esc(PLATFORM_LABEL[platform])} · Zurück: schließen</div>`;
  }

  function drawConnect(): void {
    const c = s.c;
    const items = connectItems();
    const spinner = '<div class="spinner" aria-hidden="true"></div>';
    let body = '';
    switch (c.phase) {
      case 'search':
        body = `<h2>Suche GMBL Sync im Heimnetz</h2>${spinner}<p class="muted">${esc(c.progress || 'Einen Moment …')}</p>`;
        break;
      case 'loading':
        body = `<h2>${esc(c.message)}</h2>${spinner}`;
        break;
      case 'code':
        body =
          `<p class="muted">Im Home Assistant unter <strong>GMBL TV → TV koppeln</strong> diesen Code eingeben:</p>` +
          `<div class="pair-code">${esc(c.code.slice(0, 3))}<span></span>${esc(c.code.slice(3))}</div>` +
          `<p class="muted">Server ${esc(hostOf(c.server))} · Code gilt 15 Minuten</p>` +
          `<p class="waiting">Warte auf Bestätigung …</p>`;
        break;
      case 'notfound':
        body =
          `<h2>GMBL Sync nicht gefunden</h2>` +
          `<p class="muted">${esc(
            c.message || 'Läuft das GMBL-TV-Add-on im Home Assistant? Du kannst die Adresse auch selbst eingeben.',
          )}</p>`;
        break;
      case 'manual':
        body =
          `<h2>Manuell verbinden</h2>` +
          `<p class="muted">IP-Adresse von Home Assistant. Die Zifferntasten der Fernbedienung gehen auch.</p>` +
          `<div class="ip-field">${esc(c.manual) || '<span class="muted">z. B. ' + MANUAL_DEFAULT + '</span>'}<span class="caret"></span>` +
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
      `<div class="connect-card panel"><div class="connect-brand"><span class="brand-mark">G</span><span>GMBL TV</span></div>` +
      `<div class="connect-body">${body}</div>${actions}</div>`;
  }

  // ---------- input ----------
  function handle(a: Action): void {
    if (s.screen === 'connect') handleConnect(a);
    else if (s.fullscreen) handleFullscreen(a);
    else if (s.screen === 'settings') handleSettings(a);
    else if (s.zone === 'nav') handleNav(a);
    else if (s.zone === 'groups') handleGroups(a);
    else handleChannels(a);
    render();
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
      } else backOrExit();
    } else if (a === 'up' || a === 'down' || a === 'left' || a === 'right') moveConnectFocus(a);
  }

  function backOrExit(): void {
    if (Date.now() - s.lastBackAt < 2000) exitApp(platform);
    else {
      s.lastBackAt = Date.now();
      toast('Nochmal Zurück zum Beenden');
    }
  }

  function handleFullscreen(a: Action): void {
    if (a === 'up' || a === 'chUp') zap(-1);
    else if (a === 'down' || a === 'chDown') zap(1);
    else if (a === 'ok') {
      if (s.overlay) {
        s.overlay = false;
        clearTimeout(overlayTimer);
      } else showOverlay();
    } else if (a === 'left' || a === 'right') showOverlay();
    else if (a === 'red') toggleFavorite(currentPlaying());
    else if (a === 'back') {
      s.fullscreen = false;
      s.overlay = false;
    }
  }

  function handleNav(a: Action): void {
    if (a === 'up') s.navIndex = clamp(s.navIndex - 1, 0, NAV.length - 1);
    else if (a === 'down') s.navIndex = clamp(s.navIndex + 1, 0, NAV.length - 1);
    else if (a === 'right' || a === 'back') s.zone = 'groups';
    else if (a === 'ok') {
      const id = NAV[s.navIndex].id;
      if (id === 'live') s.zone = 'channels';
      else if (id === 'settings') openSettings();
      else toast(NAV[s.navIndex].label + ' kommt in einer späteren Version');
    }
  }

  function handleGroups(a: Action): void {
    if (a === 'up') s.groupIndex = clamp(s.groupIndex - 1, 0, s.groups.length - 1);
    else if (a === 'down') s.groupIndex = clamp(s.groupIndex + 1, 0, s.groups.length - 1);
    else if (a === 'left') s.zone = 'nav';
    else if (a === 'right' || a === 'back') s.zone = 'channels';
    else if (a === 'ok') {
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
    if (a === 'up') s.channelIndex = clamp(s.channelIndex - 1, 0, max);
    else if (a === 'down') s.channelIndex = clamp(s.channelIndex + 1, 0, max);
    else if (a === 'chUp') s.channelIndex = clamp(s.channelIndex - page, 0, max);
    else if (a === 'chDown') s.channelIndex = clamp(s.channelIndex + page, 0, max);
    else if (a === 'left') {
      s.zone = 'groups';
      const gi = s.groups.findIndex((g) => g.key === s.selectedGroup);
      s.groupIndex = gi >= 0 ? gi : 0;
    } else if (a === 'ok') playChannel(focusedChannel());
    else if (a === 'red') toggleFavorite(focusedChannel());
    else if (a === 'back') backOrExit();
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
      s.zone = 'channels';
    }
    if (s.screen === 'settings') {
      const now = settingRows();
      s.settingsRow = clamp(s.settingsRow, 0, now.length - 1);
      s.settingsCol = clamp(s.settingsCol, 0, now[s.settingsRow].items.length - 1);
    }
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
  document.addEventListener('keydown', (e) => {
    if (s.screen === 'connect' && s.c.phase === 'manual') {
      const ch = typedChar(e);
      if (ch || e.keyCode === 8) {
        e.preventDefault();
        padPress(ch || '⌫');
        render();
        return;
      }
    }
    const a = toAction(e);
    if (!a) return;
    e.preventDefault();
    if (a === 'ok') {
      if (e.repeat || okDown) return;
      okDown = true;
      longFired = false;
      okTimer = window.setTimeout(() => {
        longFired = true;
        if (s.screen === 'main' && !s.fullscreen && s.zone === 'channels') {
          toggleFavorite(focusedChannel());
          render();
        }
      }, LONG_PRESS_MS);
      return;
    }
    handle(a);
  });
  document.addEventListener('keyup', (e) => {
    if (toAction(e) !== 'ok') return;
    e.preventDefault();
    clearTimeout(okTimer);
    const wasDown = okDown;
    okDown = false;
    if (wasDown && !longFired) handle('ok');
  });

  // Mouse / touch – handy for testing in a desktop browser.
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest(
      '[data-nav],[data-group],[data-channel],[data-setting],[data-connect]',
    ) as HTMLElement | null;
    if (!el) {
      if (s.fullscreen) handle('ok');
      return;
    }
    if (el.dataset.nav) {
      s.zone = 'nav';
      s.navIndex = +el.dataset.nav;
    } else if (el.dataset.group) {
      s.zone = 'groups';
      s.groupIndex = +el.dataset.group;
    } else if (el.dataset.channel) {
      s.zone = 'channels';
      s.channelIndex = +el.dataset.channel;
    } else if (el.dataset.setting) {
      const [r, i] = el.dataset.setting.split(':');
      s.settingsRow = +r;
      s.settingsCol = +i;
    } else if (el.dataset.connect) {
      s.c.focus = +el.dataset.connect;
    }
    handle('ok');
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
      if (s.screen !== 'main' || s.fullscreen) return;
      handle(e.deltaY > 0 ? 'down' : 'up');
    },
    { passive: true },
  );

  window.addEventListener('resize', render);
  setInterval(render, 30000); // clock

  // ---------- boot ----------
  applyTheme(p.mode, p.accent);
  const cached = storage.loadChannels();
  if (cached && cached.length) setChannels(cached);

  if (p.server && p.deviceToken) {
    s.screen = 'main';
    syncFromServer(false); // shows cached channels at once, reloads only when the panel changed something
  } else if (p.standalone) {
    s.screen = 'main';
    if (!s.channels.length) loadDemo();
  } else {
    openConnect();
  }
  render();
}
