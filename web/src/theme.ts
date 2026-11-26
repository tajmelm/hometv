export type ThemeMode = 'light' | 'dark' | 'glass';
export type Accent = 'hometv' | 'blue' | 'red' | 'green' | 'yellow' | 'orange' | 'graphite';

export const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Hell' },
  { id: 'dark', label: 'Dunkel' },
  { id: 'glass', label: 'Glas' },
];

interface AccentDef {
  id: Accent;
  label: string;
  /** Solid colour for text, borders and outlines. */
  color: string;
  onAccent: string;
  /** Fill for focused elements and progress bars – a gradient for the logo theme. */
  fill?: string;
  /** Two background glows in the glass theme (r,g,b). */
  glow?: [string, string];
}

/** Colours taken from the HomeTV logo: neon cyan → electric blue → violet magenta. */
export const LOGO_GRADIENT = 'linear-gradient(100deg, #12b8ff 0%, #3f6bff 45%, #8a3dff 75%, #d43cff 100%)';

export const ACCENTS: AccentDef[] = [
  {
    id: 'hometv',
    label: 'HomeTV',
    color: '#5a6cff',
    onAccent: '#FFFFFF',
    fill: LOGO_GRADIENT,
    glow: ['18,184,255', '196,60,255'],
  },
  { id: 'blue', label: 'Blau', color: '#2F7BFF', onAccent: '#FFFFFF' },
  { id: 'red', label: 'Rot', color: '#E5484D', onAccent: '#FFFFFF' },
  { id: 'green', label: 'Grün', color: '#2FBF71', onAccent: '#0C1410' },
  { id: 'yellow', label: 'Gelb', color: '#F5C518', onAccent: '#17140A' },
  { id: 'orange', label: 'Orange', color: '#FF8A1F', onAccent: '#1A0F05' },
  {
    id: 'graphite',
    label: 'Grau',
    color: '#A1A1A8',
    onAccent: '#FFFFFF',
    fill: 'linear-gradient(100deg, #9a9aa1 0%, #3a3a3e 100%)',
    glow: ['150,150,158', '70,70,76'],
  },
];

/** What the settings show as colour sample. */
export function accentSwatch(a: AccentDef): string {
  return a.fill || a.color;
}

export function applyTheme(mode: ThemeMode, accent: Accent, season?: Season | null): void {
  const root = document.documentElement;
  // a holiday design takes over: glass look in its own colours
  if (season || !MODES.some((m) => m.id === mode)) mode = 'glass';
  if (season) root.setAttribute('data-season', season);
  else root.removeAttribute('data-season');
  const a = season ? SEASONS[season].def : ACCENTS.find((x) => x.id === accent) || ACCENTS[0];
  root.setAttribute('data-mode', mode);
  root.setAttribute('data-accent', season ? 'season' : a.id);
  const hex = a.color.replace('#', '');
  const rgb = parseInt(hex.slice(0, 2), 16) + ',' + parseInt(hex.slice(2, 4), 16) + ',' + parseInt(hex.slice(4, 6), 16);
  root.style.setProperty('--accent', a.color);
  root.style.setProperty('--accent-rgb', rgb);
  root.style.setProperty('--on-accent', a.onAccent);
  root.style.setProperty('--accent-fill', a.fill || a.color);
  root.style.setProperty('--glow1-rgb', a.glow ? a.glow[0] : rgb);
  root.style.setProperty('--glow2-rgb', a.glow ? a.glow[1] : rgb);
}

export const UI_SCALES: { value: number; label: string }[] = [
  { value: 1, label: 'Normal' },
  { value: 1.15, label: 'Groß' },
  { value: 1.3, label: 'Sehr groß' },
  { value: 1.45, label: 'Riesig' },
];

/** Everything is sized in rem, so one factor on the root scales text and layout together. */
export function applyScale(scale: number | undefined): void {
  document.documentElement.style.setProperty('--ui-scale', String(scale || 1));
}

// ---------- holiday designs (optional, on by default) ----------
export type Season = 'halloween' | 'nikolaus' | 'christmas' | 'newyear' | 'easter';

export const SEASONS: Record<Season, { label: string; when: string; def: AccentDef }> = {
  halloween: {
    label: 'Halloween',
    when: '28.10.–1.11.',
    def: {
      id: 'orange',
      label: 'Halloween',
      color: '#FF7A18',
      onAccent: '#FFFFFF',
      fill: 'linear-gradient(100deg, #ffb01f 0%, #ff6a1a 45%, #c0392b 70%, #8e3dff 100%)',
      glow: ['255,110,20', '140,40,220'],
    },
  },
  nikolaus: {
    label: 'Nikolaus & Krampus',
    when: '6.12.',
    def: {
      id: 'red',
      label: 'Nikolaus & Krampus',
      color: '#E8B33A',
      onAccent: '#1A0D05',
      fill: 'linear-gradient(100deg, #f2c94c 0%, #e8913a 40%, #c0262f 75%, #7a1420 100%)',
      glow: ['192,38,47', '90,40,20'],
    },
  },
  christmas: {
    label: 'Weihnachten',
    when: '1.12.–30.12.',
    def: {
      id: 'red',
      label: 'Weihnachten',
      color: '#E0303A',
      onAccent: '#FFFFFF',
      fill: 'linear-gradient(100deg, #b3121f 0%, #e0303a 45%, #e8613c 70%, #d9a530 100%)',
      glow: ['200,30,45', '20,140,80'],
    },
  },
  newyear: {
    label: 'Silvester & Neujahr',
    when: '31.12.–1.1.',
    def: {
      id: 'yellow',
      label: 'Silvester & Neujahr',
      color: '#F5C84B',
      onAccent: '#1A1405',
      fill: 'linear-gradient(100deg, #ffe08a 0%, #f5b83b 35%, #e5487a 70%, #8a4dff 100%)',
      glow: ['245,184,59', '138,77,255'],
    },
  },
  easter: {
    label: 'Ostern',
    when: 'Karwoche bis Ostermontag',
    def: {
      id: 'green',
      label: 'Ostern',
      color: '#8AC926',
      onAccent: '#1A1A1A',
      fill: 'linear-gradient(100deg, #ffd166 0%, #a8e05f 40%, #7ad3f0 70%, #f49ac1 100%)',
      glow: ['255,209,102', '244,154,193'],
    },
  },
};

/** Easter Sunday (Gregorian calendar, anonymous algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** The holiday design for a day: Halloween 28.10.–1.11., Christmas 1.–30.12., New Year 31.12.–1.1., Easter Monday of Holy Week to Easter Monday. */
export function seasonOn(date: Date = new Date()): Season | null {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 10 && d >= 28) || (m === 11 && d === 1)) return 'halloween';
  if (m === 12 && d === 6) return 'nikolaus';
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return 'newyear';
  if (m === 12 && d <= 30) return 'christmas';
  const easter = easterSunday(date.getFullYear());
  const day = new Date(date.getFullYear(), date.getMonth(), d).getTime();
  const from = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 6).getTime();
  const to = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 1).getTime();
  if (day >= from && day <= to) return 'easter';
  return null;
}
