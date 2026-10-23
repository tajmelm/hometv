export type ThemeMode = 'light' | 'dark' | 'glass';
export type Accent = 'blue' | 'red' | 'green' | 'yellow' | 'orange';

export const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Hell' },
  { id: 'dark', label: 'Dunkel' },
  { id: 'glass', label: 'Glas' },
];

export const ACCENTS: { id: Accent; label: string; color: string; onAccent: string }[] = [
  { id: 'blue', label: 'Blau', color: '#2F7BFF', onAccent: '#FFFFFF' },
  { id: 'red', label: 'Rot', color: '#E5484D', onAccent: '#FFFFFF' },
  { id: 'green', label: 'Grün', color: '#2FBF71', onAccent: '#0C1410' },
  { id: 'yellow', label: 'Gelb', color: '#F5C518', onAccent: '#17140A' },
  { id: 'orange', label: 'Orange', color: '#FF8A1F', onAccent: '#1A0F05' },
];

export function applyTheme(mode: ThemeMode, accent: Accent): void {
  const a = ACCENTS.find((x) => x.id === accent) || ACCENTS[0];
  const root = document.documentElement;
  root.setAttribute('data-mode', mode);
  const hex = a.color.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  root.style.setProperty('--accent', a.color);
  root.style.setProperty('--accent-rgb', r + ',' + g + ',' + b);
  root.style.setProperty('--on-accent', a.onAccent);
}
