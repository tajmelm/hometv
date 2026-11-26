import type { Season } from './theme';

/**
 * Static decorations for the holiday designs, drawn as small inline SVGs (own artwork, no
 * images to load). They sit in otherwise empty spots: the info panel, next to the channel list
 * title and below the last channel.
 */
export type DecoSlot = 'info' | 'title' | 'bottom';

// ---------- building blocks (each draws around its own origin) ----------

function bauble(x: number, y: number, r: number, color: string, hang: number): string {
  return (
    `<g transform="translate(${x} ${y})">` +
    `<line x1="0" y1="${-hang}" x2="0" y2="${-r - 4}" stroke="#e8d9a8" stroke-width="1.2" opacity=".7"/>` +
    `<rect x="-4.5" y="${-r - 6}" width="9" height="6" rx="1.5" fill="#d8b24a"/>` +
    `<circle r="${r}" fill="${color}"/>` +
    `<path d="M${-r * 0.92} ${-r * 0.15} Q0 ${r * 0.25} ${r * 0.92} ${-r * 0.15}" stroke="#fff" stroke-opacity=".35" stroke-width="${r * 0.14}" fill="none"/>` +
    `<ellipse cx="${-r * 0.38}" cy="${-r * 0.42}" rx="${r * 0.22}" ry="${r * 0.14}" fill="#fff" opacity=".55" transform="rotate(-30 ${-r * 0.38} ${-r * 0.42})"/>` +
    '</g>'
  );
}

function santa(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    // hat
    '<path d="M-22 -10 C-18 -34 4 -46 24 -40 C14 -36 12 -24 22 -10 Z" fill="#d62a35"/>' +
    '<circle cx="25" cy="-40" r="5.5" fill="#fff"/>' +
    // face
    '<circle cx="0" cy="4" r="16" fill="#f3c4a0"/>' +
    '<circle cx="-9" cy="8" r="4" fill="#f08b8b" opacity=".6"/><circle cx="9" cy="8" r="4" fill="#f08b8b" opacity=".6"/>' +
    '<circle cx="-5.5" cy="1" r="1.9" fill="#2b1b14"/><circle cx="5.5" cy="1" r="1.9" fill="#2b1b14"/>' +
    // beard and moustache
    '<path d="M-19 6 C-22 26 -10 40 0 42 C10 40 22 26 19 6 C14 14 8 16 0 16 C-8 16 -14 14 -19 6 Z" fill="#fff"/>' +
    '<ellipse cx="-6" cy="12" rx="7" ry="3.6" fill="#f2f2f2"/><ellipse cx="6" cy="12" rx="7" ry="3.6" fill="#f2f2f2"/>' +
    '<circle cx="0" cy="8" r="3.2" fill="#e4897a"/>' +
    // brim
    '<rect x="-24" y="-14" width="48" height="10" rx="5" fill="#fff"/>' +
    '</g>'
  );
}

function reindeer(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    // antlers
    '<g stroke="#6b4a2b" stroke-width="3" stroke-linecap="round" fill="none">' +
    '<path d="M-8 -14 L-16 -34 M-12 -24 L-22 -26 M-15 -31 L-10 -40"/>' +
    '<path d="M8 -14 L16 -34 M12 -24 L22 -26 M15 -31 L10 -40"/></g>' +
    // ears
    '<ellipse cx="-17" cy="-8" rx="7" ry="3.5" fill="#9a6a3f" transform="rotate(-25 -17 -8)"/>' +
    '<ellipse cx="17" cy="-8" rx="7" ry="3.5" fill="#9a6a3f" transform="rotate(25 17 -8)"/>' +
    // head and snout
    '<ellipse cx="0" cy="2" rx="14" ry="17" fill="#a8743f"/>' +
    '<ellipse cx="0" cy="13" rx="9.5" ry="7.5" fill="#d9b48a"/>' +
    '<circle cx="-5.5" cy="-2" r="2" fill="#24160d"/><circle cx="5.5" cy="-2" r="2" fill="#24160d"/>' +
    '<circle cx="-4.8" cy="-2.7" r=".7" fill="#fff"/><circle cx="6.2" cy="-2.7" r=".7" fill="#fff"/>' +
    '<circle cx="0" cy="9" r="4.6" fill="#e02f2f"/><circle cx="-1.4" cy="7.6" r="1.3" fill="#fff" opacity=".6"/>' +
    '</g>'
  );
}

function gift(x: number, y: number, w: number, h: number, box: string, ribbon: string): string {
  return (
    `<g transform="translate(${x} ${y})">` +
    `<rect x="${-w / 2}" y="${-h}" width="${w}" height="${h}" rx="2" fill="${box}"/>` +
    `<rect x="${-w / 2 - 2}" y="${-h - 4}" width="${w + 4}" height="7" rx="2" fill="${box}" opacity=".85"/>` +
    `<rect x="-2.5" y="${-h - 4}" width="5" height="${h + 4}" fill="${ribbon}"/>` +
    `<path d="M0 ${-h - 4} C-10 ${-h - 16} -14 ${-h - 4} 0 ${-h - 4} C14 ${-h - 4} 10 ${-h - 16} 0 ${-h - 4}" fill="none" stroke="${ribbon}" stroke-width="3"/>` +
    '</g>'
  );
}

function tree(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<rect x="-3" y="-6" width="6" height="8" fill="#6b4a2b"/>' +
    '<path d="M0 -46 L14 -26 L8 -26 L18 -12 L10 -12 L20 -4 L-20 -4 L-10 -12 L-18 -12 L-8 -26 L-14 -26 Z" fill="#1f8a4c"/>' +
    '<circle cx="-6" cy="-16" r="2" fill="#e0303a"/><circle cx="7" cy="-9" r="2" fill="#f3c64b"/><circle cx="3" cy="-28" r="2" fill="#e0303a"/>' +
    '<path d="M0 -52 l2 4.5 5 .5 -3.8 3.2 1.2 4.8 -4.4 -2.6 -4.4 2.6 1.2 -4.8 -3.8 -3.2 5 -.5 Z" fill="#f3c64b"/>' +
    '</g>'
  );
}

function pumpkin(x: number, y: number, s: number, lit: boolean): string {
  const face = lit
    ? '<path d="M-11 -4 l5 -7 5 7 Z M1 -4 l5 -7 5 7 Z" fill="#ffd34d"/>' +
      '<path d="M-12 5 q12 10 24 0 l-3 -1 -2 3 -3 -3 -2 3 -3 -3 -2 3 -3 -3 -3 1 Z" fill="#ffd34d"/>'
    : '';
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<rect x="-2.5" y="-24" width="5" height="9" rx="2" fill="#4f7a2a" transform="rotate(10)"/>' +
    '<ellipse cx="-12" cy="0" rx="12" ry="16" fill="#e06a12"/>' +
    '<ellipse cx="12" cy="0" rx="12" ry="16" fill="#e06a12"/>' +
    '<ellipse cx="0" cy="0" rx="13" ry="17" fill="#f2801c"/>' +
    face +
    '</g>'
  );
}

function ghost(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<path d="M-20 10 C-20 -16 -10 -26 0 -26 C10 -26 20 -16 20 10 L20 26 L13.3 20 L6.7 26 L0 20 L-6.7 26 L-13.3 20 L-20 26 Z" fill="#f4f1ff" opacity=".93"/>' +
    '<ellipse cx="-6.5" cy="-6" rx="3" ry="4.2" fill="#24203a"/><ellipse cx="6.5" cy="-6" rx="3" ry="4.2" fill="#24203a"/>' +
    '<ellipse cx="0" cy="5" rx="3.4" ry="4.4" fill="#24203a"/>' +
    '</g>'
  );
}

function bat(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<path d="M0 -4 C4 -10 8 -6 9 -2 C14 -8 22 -8 28 -2 C22 -2 20 4 22 8 C16 4 10 6 6 10 C4 6 2 5 0 5 C-2 5 -4 6 -6 10 C-10 6 -16 4 -22 8 C-20 4 -22 -2 -28 -2 C-22 -8 -14 -8 -9 -2 C-8 -6 -4 -10 0 -4 Z" fill="#2a1838"/>' +
    '<path d="M-3 -6 L-4.5 -11 L-1 -7 Z M3 -6 L4.5 -11 L1 -7 Z" fill="#2a1838"/>' +
    '<circle cx="-1.8" cy="-2" r=".9" fill="#ffb347"/><circle cx="1.8" cy="-2" r=".9" fill="#ffb347"/>' +
    '</g>'
  );
}

function egg(x: number, y: number, s: number, base: string, deco: string, kind: number): string {
  const pattern =
    kind % 3 === 0
      ? `<path d="M-11.5 -2 l4 -4 4 4 4 -4 4 4 4 -4 3.5 3.5" stroke="${deco}" stroke-width="2.4" fill="none"/>`
      : kind % 3 === 1
        ? `<circle cx="-4" cy="-6" r="2.2" fill="${deco}"/><circle cx="5" cy="-2" r="2.2" fill="${deco}"/><circle cx="-2" cy="5" r="2.2" fill="${deco}"/><circle cx="6" cy="8" r="1.6" fill="${deco}"/>`
        : `<rect x="-12" y="-3" width="24" height="4" fill="${deco}"/><rect x="-11" y="5" width="22" height="2.4" fill="${deco}" opacity=".7"/>`;
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<clipPath id="eggclip' + kind + '"><path d="M0 -17 C9 -17 13 -4 13 4 C13 12 7 17 0 17 C-7 17 -13 12 -13 4 C-13 -4 -9 -17 0 -17 Z"/></clipPath>' +
    `<path d="M0 -17 C9 -17 13 -4 13 4 C13 12 7 17 0 17 C-7 17 -13 12 -13 4 C-13 -4 -9 -17 0 -17 Z" fill="${base}"/>` +
    `<g clip-path="url(#eggclip${kind})">${pattern}</g>` +
    '<ellipse cx="-4.5" cy="-8" rx="2.4" ry="4" fill="#fff" opacity=".45"/>' +
    '</g>'
  );
}

function bunny(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<ellipse cx="-8" cy="-30" rx="6" ry="18" fill="#efeae6" transform="rotate(-10 -8 -30)"/>' +
    '<ellipse cx="9" cy="-30" rx="6" ry="18" fill="#efeae6" transform="rotate(12 9 -30)"/>' +
    '<ellipse cx="-8" cy="-29" rx="2.8" ry="12" fill="#f7b8c8" transform="rotate(-10 -8 -29)"/>' +
    '<ellipse cx="9" cy="-29" rx="2.8" ry="12" fill="#f7b8c8" transform="rotate(12 9 -29)"/>' +
    '<ellipse cx="0" cy="0" rx="18" ry="16" fill="#f6f2ee"/>' +
    '<circle cx="-6.5" cy="-3" r="2.2" fill="#3a2a2a"/><circle cx="6.5" cy="-3" r="2.2" fill="#3a2a2a"/>' +
    '<circle cx="-5.8" cy="-3.8" r=".8" fill="#fff"/><circle cx="7.2" cy="-3.8" r=".8" fill="#fff"/>' +
    '<path d="M-2.6 3 L2.6 3 L0 6 Z" fill="#f08aa6"/>' +
    '<path d="M0 6 Q-3 9 -5 8 M0 6 Q3 9 5 8" stroke="#c98a8a" stroke-width="1.1" fill="none"/>' +
    '<circle cx="-11" cy="5" r="3.4" fill="#f7b8c8" opacity=".55"/><circle cx="11" cy="5" r="3.4" fill="#f7b8c8" opacity=".55"/>' +
    '<path d="M-6 6 L-18 4 M-6 7.5 L-18 9 M6 6 L18 4 M6 7.5 L18 9" stroke="#bdb2aa" stroke-width=".8"/>' +
    '</g>'
  );
}

function grass(w: number, y: number): string {
  let d = `M0 ${y}`;
  for (let x = 0; x <= w; x += 8) d += ` L${x + 4} ${y - 9 - ((x * 7) % 6)} L${x + 8} ${y}`;
  return `<path d="${d} L${w} ${y + 6} L0 ${y + 6} Z" fill="#7bc96f" opacity=".55"/>`;
}

function snow(w: number, y: number): string {
  return (
    `<path d="M0 ${y} Q${w * 0.15} ${y - 10} ${w * 0.3} ${y - 2} T${w * 0.6} ${y - 3} T${w} ${y - 4} L${w} ${y + 8} L0 ${y + 8} Z" fill="#fff" opacity=".22"/>`
  );
}

const svg = (w: number, h: number, body: string) =>
  `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

// ---------- the scenes ----------

const SCENES: Record<Season, Record<DecoSlot, string>> = {
  christmas: {
    info: svg(
      260,
      90,
      bauble(40, 52, 15, '#d62a35', 52) + bauble(95, 36, 12, '#d9a530', 36) + bauble(150, 58, 16, '#1f8a4c', 58) +
        bauble(205, 40, 11, '#3b6fd6', 40) + santa(240, 50, 0.85),
    ),
    title: svg(
      420,
      40,
      '<path d="M4 8 Q105 30 210 8 T416 8" stroke="#1f8a4c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
        '<path d="M4 8 Q105 30 210 8 T416 8" stroke="#2fae64" stroke-width="1.5" stroke-dasharray="3 5" fill="none"/>' +
        bauble(55, 26, 6, '#d62a35', 6) + bauble(110, 30, 6, '#d9a530', 6) + bauble(165, 24, 6, '#3b6fd6', 6) +
        bauble(255, 24, 6, '#d62a35', 6) + bauble(310, 30, 6, '#d9a530', 6) + bauble(365, 26, 6, '#1f8a4c', 6),
    ),
    bottom: svg(
      900,
      70,
      snow(900, 62) + tree(60, 60, 1) + gift(115, 62, 22, 18, '#d62a35', '#f3c64b') + gift(142, 62, 16, 13, '#1f8a4c', '#fff') +
        reindeer(330, 38, 0.8) + santa(450, 34, 0.75) + reindeer(570, 38, 0.8) +
        gift(760, 62, 20, 16, '#3b6fd6', '#fff') + gift(785, 62, 14, 11, '#d9a530', '#d62a35') + tree(845, 60, 0.85),
    ),
  },
  halloween: {
    info: svg(
      260,
      90,
      bat(40, 22, 0.9) + ghost(110, 46, 1) + bat(170, 16, 0.6) + pumpkin(220, 66, 1, true),
    ),
    title: svg(
      420,
      40,
      '<path d="M4 6 Q210 26 416 6" stroke="#6b4a8a" stroke-width="1.5" fill="none"/>' +
        [40, 95, 150, 205, 260, 315, 370]
          .map((x, i) => {
            const y = 6 + 20 * (1 - Math.pow((x - 210) / 206, 2)) * 0.9;
            return `<path d="M${x - 11} ${y} L${x + 11} ${y} L${x} ${y + 16} Z" fill="${i % 2 ? '#8e3dff' : '#ff7a18'}" opacity=".9"/>`;
          })
          .join(''),
    ),
    bottom: svg(
      900,
      70,
      pumpkin(60, 50, 0.9, true) + pumpkin(105, 56, 0.6, false) + ghost(250, 34, 0.75) + bat(400, 18, 0.7) +
        pumpkin(520, 52, 0.75, true) + ghost(660, 30, 0.6) + pumpkin(800, 50, 0.9, true) + pumpkin(845, 56, 0.55, false),
    ),
  },
  easter: {
    info: svg(
      260,
      90,
      egg(40, 60, 1, '#ffd166', '#f49ac1', 0) + egg(85, 66, 0.85, '#7ad3f0', '#fff', 1) + egg(128, 62, 0.95, '#f49ac1', '#a8e05f', 2) +
        bunny(210, 64, 0.95),
    ),
    title: svg(
      420,
      40,
      '<path d="M4 6 Q210 26 416 6" stroke="#e9d8a6" stroke-width="1.2" fill="none" opacity=".7"/>' +
        [50, 110, 170, 250, 310, 370]
          .map((x, i) => {
            const y = 6 + 20 * (1 - Math.pow((x - 210) / 206, 2)) * 0.9 + 9;
            const cols = ['#ffd166', '#7ad3f0', '#f49ac1', '#a8e05f'];
            return egg(x, y, 0.5, cols[i % 4], '#fff', i + 3);
          })
          .join(''),
    ),
    bottom: svg(
      900,
      70,
      grass(900, 64) + egg(70, 52, 0.8, '#ffd166', '#f49ac1', 6) + egg(100, 56, 0.6, '#a8e05f', '#fff', 7) + bunny(240, 46, 0.75) +
        egg(420, 54, 0.7, '#7ad3f0', '#ffd166', 8) + egg(450, 56, 0.55, '#f49ac1', '#fff', 9) + egg(640, 52, 0.8, '#a8e05f', '#7ad3f0', 10) +
        bunny(800, 46, 0.7) + egg(860, 56, 0.6, '#ffd166', '#a8e05f', 11),
    ),
  },
};

export function decoHtml(season: Season | null, slot: DecoSlot): string {
  return season ? `<div class="deco deco-${slot}" aria-hidden="true">${SCENES[season][slot]}</div>` : '';
}
