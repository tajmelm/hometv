export type ThemeMode = 'light' | 'dark' | 'glass' | 'graphite' | 'mono';
export type Accent = 'hometv' | 'blue' | 'red' | 'green' | 'yellow' | 'orange';

export const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Hell' },
  { id: 'dark', label: 'Dunkel' },
  { id: 'glass', label: 'Glas' },
  { id: 'graphite', label: 'Grau' },
  { id: 'mono', label: 'Schwarz-Weiß' },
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
];

/** What the settings show as colour sample. */
export function accentSwatch(a: AccentDef): string {
  return a.fill || a.color;
}

export function applyTheme(mode: ThemeMode, accent: Accent): void {
  const a = ACCENTS.find((x) => x.id === accent) || ACCENTS[0];
  const root = document.documentElement;
  root.setAttribute('data-mode', mode);
  root.setAttribute('data-accent', a.id);
  const hex = a.color.replace('#', '');
  const rgb = parseInt(hex.slice(0, 2), 16) + ',' + parseInt(hex.slice(2, 4), 16) + ',' + parseInt(hex.slice(4, 6), 16);
  root.style.setProperty('--accent', a.color);
  root.style.setProperty('--accent-rgb', rgb);
  root.style.setProperty('--on-accent', a.onAccent);
  root.style.setProperty('--accent-fill', a.fill || a.color);
  root.style.setProperty('--glow1-rgb', a.glow ? a.glow[0] : rgb);
  root.style.setProperty('--glow2-rgb', a.glow ? a.glow[1] : rgb);
  if (mode === 'mono') {
    // black and white only: focus = white with black text, the colour choice is ignored
    root.style.setProperty('--accent', '#ffffff');
    root.style.setProperty('--accent-rgb', '255,255,255');
    root.style.setProperty('--on-accent', '#000000');
    root.style.setProperty('--accent-fill', '#ffffff');
  }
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
