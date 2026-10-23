export interface Channel {
  /** Stable ID across devices – basis for favourites and later LAN sync. */
  id: string;
  number: number;
  name: string;
  url: string;
  logo?: string;
  group: string;
  tvgId?: string;
}

interface Pending {
  name: string;
  attrs: Record<string, string>;
}

const ATTR = /([\w-]+)="([^"]*)"/g;

export function parseM3u(text: string): Channel[] {
  const out: Channel[] = [];
  let pending: Pending | null = null;
  let extGrp: string | null = null;

  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (/^#EXTINF/i.test(line)) {
      pending = parseExtinf(line);
      continue;
    }
    if (/^#EXTGRP:/i.test(line)) {
      extGrp = line.slice(line.indexOf(':') + 1).trim();
      continue;
    }
    if (line.charAt(0) === '#') continue;
    if (!pending) continue;

    const a = pending.attrs;
    const tvgId = a['tvg-id'] || undefined;
    const group = a['group-title'] || extGrp || 'Ohne Gruppe';
    const chno = parseInt(a['tvg-chno'] || '', 10);

    out.push({
      id: makeId(tvgId, pending.name, group),
      number: isNaN(chno) ? out.length + 1 : chno,
      name: pending.name,
      url: line,
      logo: a['tvg-logo'] || undefined,
      group,
      tvgId,
    });
    pending = null;
    extGrp = null;
  }
  return dedupeIds(out);
}

function parseExtinf(line: string): Pending {
  // The channel name follows the first comma that is not inside quotes.
  let inQuotes = false;
  let comma = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) {
      comma = i;
      break;
    }
  }
  const header = comma >= 0 ? line.slice(0, comma) : line;
  const name = comma >= 0 ? line.slice(comma + 1).trim() : '';

  const attrs: Record<string, string> = {};
  ATTR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR.exec(header))) attrs[m[1].toLowerCase()] = m[2];

  return { name: name || attrs['tvg-name'] || 'Unbenannt', attrs };
}

function makeId(tvgId: string | undefined, name: string, group: string): string {
  return tvgId ? 'tvg:' + tvgId : 'n:' + (group + '|' + name).toLowerCase();
}

function dedupeIds(list: Channel[]): Channel[] {
  const seen = new Map<string, number>();
  for (const c of list) {
    const n = seen.get(c.id) || 0;
    seen.set(c.id, n + 1);
    if (n > 0) c.id = c.id + '#' + n;
  }
  return list;
}
