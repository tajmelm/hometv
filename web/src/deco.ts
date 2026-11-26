import type { Season } from './theme';

/**
 * Static decorations for the holiday designs, drawn as small inline SVGs (own artwork, no
 * images to load). They sit in otherwise empty spots: the info panel, next to the channel list
 * title and below the last channel.
 */
export type DecoSlot = 'info' | 'title' | 'bottom' | 'nav';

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



// ---------- Nikolaus and Krampus (6 December) ----------

function nikolaus(x: number, y: number, s: number, full: boolean): string {
  const body = full
    ? // red cloak with gold trim, golden crozier, sack
      '<path d="M-24 18 Q-30 60 -28 78 L28 78 Q30 60 24 18 Q0 10 -24 18 Z" fill="#b51f2a"/>' +
      '<path d="M-3 22 L-3 78 M3 22 L3 78" stroke="#e8b33a" stroke-width="3"/>' +
      '<path d="M-26 76 L26 76" stroke="#e8b33a" stroke-width="3"/>' +
      '<path d="M34 -40 Q46 -40 46 -28 Q46 -18 36 -20 Q42 -24 40 -30 Q38 -34 34 -32 Z" fill="#e8b33a"/>' +
      '<rect x="32.5" y="-34" width="3.4" height="112" rx="1.5" fill="#d9a530"/>' +
      '<circle cx="34" cy="22" r="5" fill="#f3c4a0"/>' +
      '<path d="M-44 40 Q-52 74 -34 78 Q-20 80 -22 56 Q-26 38 -44 40 Z" fill="#8a5a33"/>' +
      '<path d="M-40 42 Q-34 34 -28 44" stroke="#5b3d22" stroke-width="2" fill="none"/>'
    : '';
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    body +
    // mitre with gold border and cross
    '<path d="M-17 -12 L-17 -36 Q-12 -54 0 -62 Q12 -54 17 -36 L17 -12 Z" fill="#c0262f"/>' +
    '<path d="M-17 -12 L-17 -36 Q-12 -54 0 -62 Q12 -54 17 -36 L17 -12" stroke="#e8b33a" stroke-width="2.4" fill="none"/>' +
    '<path d="M0 -48 L0 -26 M-7 -40 L7 -40" stroke="#e8b33a" stroke-width="3.2" stroke-linecap="round"/>' +
    '<rect x="-18" y="-15" width="36" height="6" rx="2" fill="#e8b33a"/>' +
    // face and long beard
    '<circle cx="0" cy="0" r="13" fill="#f3c4a0"/>' +
    '<circle cx="-4.5" cy="-2" r="1.7" fill="#2b1b14"/><circle cx="4.5" cy="-2" r="1.7" fill="#2b1b14"/>' +
    '<path d="M-14 2 C-18 24 -8 40 0 44 C8 40 18 24 14 2 C10 9 6 10 0 10 C-6 10 -10 9 -14 2 Z" fill="#fbfbfb"/>' +
    '<ellipse cx="-5" cy="7" rx="6" ry="3" fill="#eeeeee"/><ellipse cx="5" cy="7" rx="6" ry="3" fill="#eeeeee"/>' +
    '<circle cx="0" cy="3.5" r="2.6" fill="#e4897a"/>' +
    '</g>'
  );
}

function krampus(x: number, y: number, s: number, full: boolean): string {
  const body = full
    ? // shaggy fur, chain and birch rod
      '<path d="M-24 14 L-30 78 L-20 72 L-14 80 L-6 72 L2 80 L10 72 L18 80 L26 72 L30 78 L24 14 Q0 6 -24 14 Z" fill="#3b2a22"/>' +
      '<path d="M-18 24 l-3 10 M-8 30 l-2 12 M4 26 l-1 12 M14 32 l2 10 M-12 50 l-2 10 M8 52 l1 10" stroke="#5a4034" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M-26 34 Q0 46 26 30" stroke="#9aa0a8" stroke-width="3" stroke-dasharray="4 3" fill="none"/>' +
      '<g stroke="#a06a3a" stroke-width="1.8" stroke-linecap="round"><path d="M30 40 L46 -10 M32 40 L50 -6 M28 40 L42 -12 M31 40 L54 0"/></g>' +
      '<path d="M26 36 L36 44" stroke="#c0262f" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="28" cy="38" r="5" fill="#3b2a22"/>'
    : '';
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    body +
    // horns
    '<path d="M-10 -12 Q-26 -30 -14 -52 Q-18 -30 -4 -16 Z" fill="#e8dcc0"/>' +
    '<path d="M10 -12 Q26 -30 14 -52 Q18 -30 4 -16 Z" fill="#e8dcc0"/>' +
    '<path d="M-16 -30 l4 2 M-17 -38 l4 1 M16 -30 l-4 2 M17 -38 l-4 1" stroke="#b9ab8c" stroke-width="1.2"/>' +
    // shaggy head, ears, glowing eyes, fangs and long tongue
    '<path d="M-17 -6 Q-20 -20 -8 -20 Q0 -24 8 -20 Q20 -20 17 -6 L19 8 L13 6 L12 16 L6 12 L0 18 L-6 12 L-12 16 L-13 6 L-19 8 Z" fill="#3b2a22"/>' +
    '<path d="M-17 -10 L-28 -14 L-18 -4 Z M17 -10 L28 -14 L18 -4 Z" fill="#3b2a22"/>' +
    '<ellipse cx="0" cy="2" rx="10" ry="9" fill="#6b4a3b"/>' +
    '<path d="M-8 -6 L-2 -4 L-7 -2 Z M8 -6 L2 -4 L7 -2 Z" fill="#ffcf3a"/>' +
    '<path d="M-6 6 L6 6" stroke="#1a100c" stroke-width="2"/>' +
    '<path d="M-4 6 l1.4 3.4 1.4 -3.4 Z M2 6 l1.4 3.4 1.4 -3.4 Z" fill="#fff"/>' +
    '<path d="M-2 7 Q-3 18 2 24 Q6 20 2 7 Z" fill="#d6304a"/>' +
    '</g>'
  );
}

function bell(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<path d="M-8 6 Q-8 -8 0 -9 Q8 -8 8 6 L10 8 L-10 8 Z" fill="#e8b33a"/>' +
    '<circle cx="0" cy="9.5" r="2.4" fill="#c58f22"/><path d="M-3 -3 Q-4 2 -4 5" stroke="#fff" stroke-opacity=".5" stroke-width="1.4" fill="none"/>' +
    '</g>'
  );
}


// ---------- New Year: fireworks and sparklers ----------

function firework(x: number, y: number, r: number, color: string): string {
  let rays = '';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    rays +=
      `<line x1="${(c * r * 0.28).toFixed(1)}" y1="${(s * r * 0.28).toFixed(1)}" x2="${(c * r * 0.86).toFixed(1)}" y2="${(s * r * 0.86).toFixed(1)}"/>` +
      `<circle cx="${(c * r).toFixed(1)}" cy="${(s * r).toFixed(1)}" r="${(r * 0.06).toFixed(1)}" fill="${color}" stroke="none"/>`;
  }
  return (
    `<g transform="translate(${x} ${y})" stroke="${color}" stroke-width="${Math.max(1, r * 0.05).toFixed(1)}" stroke-linecap="round">` +
    `<circle r="${r * 1.05}" fill="${color}" opacity=".12" stroke="none"/>` +
    rays +
    `<circle r="${r * 0.12}" fill="#fff" stroke="none"/>` +
    '</g>'
  );
}

function sparkler(x: number, y: number, s: number, angle: number): string {
  let sparks = '';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const len = i % 2 ? 9 : 14;
    sparks += `<line x1="0" y1="0" x2="${(Math.cos(a) * len).toFixed(1)}" y2="${(Math.sin(a) * len).toFixed(1)}"/>`;
  }
  return (
    `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">` +
    '<line x1="0" y1="0" x2="0" y2="46" stroke="#8b8f98" stroke-width="2.4" stroke-linecap="round"/>' +
    '<line x1="0" y1="0" x2="0" y2="18" stroke="#3a3a40" stroke-width="3.2" stroke-linecap="round"/>' +
    `<g stroke="#ffe7a0" stroke-width="1.4" stroke-linecap="round">${sparks}</g>` +
    '<circle r="5" fill="#fff6d0"/><circle r="11" fill="#ffd25a" opacity=".25"/>' +
    '</g>'
  );
}

function skyline(w: number, y: number): string {
  const blocks = [
    [0, 26], [40, 40], [70, 30], [110, 52], [140, 34], [190, 44], [230, 28], [270, 58], [300, 36], [350, 46],
    [400, 30], [440, 62], [470, 38], [520, 48], [570, 32], [610, 54], [650, 36], [700, 44], [750, 30], [790, 50], [840, 34], [870, 42],
  ];
  return (
    '<g fill="#0b0d1e" opacity=".9">' +
    blocks
      .filter(([x]) => x < w)
      .map(([x, h], i) => {
        const bw = (blocks[i + 1] ? blocks[i + 1][0] : w) - x;
        let win = '';
        for (let wy = y - h + 6; wy < y - 6; wy += 9)
          for (let wx = x + 5; wx < x + bw - 6; wx += 9)
            if ((wx * 7 + wy * 3) % 5 < 2) win += `<rect x="${wx}" y="${wy}" width="3" height="4" fill="#ffd97a" opacity=".7"/>`;
        return `<rect x="${x}" y="${y - h}" width="${bw}" height="${h}"/>${win}`;
      })
      .join('') +
    '</g>'
  );
}

const NY_TEXT = (x: number, y: number, size: number, anchor = 'middle') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="sans-serif" font-weight="700" font-size="${size}" fill="#ffe08a">{YEAR}</text>`;

// ---------- small scenes for the open menu bar ----------

function reindeerBody(x: number, y: number, s: number, lead: boolean): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    // legs (galloping)
    '<g stroke="#7a5230" stroke-width="3.2" stroke-linecap="round">' +
    '<path d="M-14 6 L-22 16 M-8 7 L-12 18 M10 7 L16 17 M15 5 L24 12"/></g>' +
    // body, tail, neck, head
    '<ellipse cx="0" cy="0" rx="19" ry="9" fill="#a8743f"/>' +
    '<ellipse cx="-4" cy="3" rx="11" ry="5" fill="#c9965f"/>' +
    '<path d="M-18 -4 l-6 -4 2 6 Z" fill="#f4e9da"/>' +
    '<path d="M13 -4 Q20 -14 24 -18 L29 -14 Q24 -8 19 2 Z" fill="#a8743f"/>' +
    '<ellipse cx="29" cy="-17" rx="8" ry="5.5" fill="#a8743f" transform="rotate(-15 29 -17)"/>' +
    '<g stroke="#5b3d22" stroke-width="2" stroke-linecap="round" fill="none">' +
    '<path d="M25 -21 L21 -32 M23 -27 L17 -29 M22 -31 L24 -37"/><path d="M29 -22 L31 -33 M30 -28 L36 -31"/></g>' +
    '<circle cx="28" cy="-19" r="1.3" fill="#1d120a"/>' +
    `<circle cx="36.5" cy="-15.5" r="${lead ? 3 : 2}" fill="${lead ? '#ff3b3b' : '#3a2616'}"/>` +
    (lead ? '<circle cx="36.5" cy="-15.5" r="5" fill="#ff3b3b" opacity=".25"/>' : '') +
    '</g>'
  );
}

function sleigh(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    // sack with gifts
    '<path d="M-30 -10 Q-38 -34 -20 -36 Q-6 -36 -12 -10 Z" fill="#8a5a33"/>' +
    '<rect x="-26" y="-42" width="9" height="8" fill="#1f8a4c"/><rect x="-18" y="-46" width="8" height="10" fill="#3b6fd6"/>' +
    santa(2, -18, 0.55) +
    // sleigh body and runner
    '<path d="M-36 -12 L22 -12 Q34 -12 34 -22 L40 -22 Q42 4 18 6 L-30 6 Q-40 6 -36 -12 Z" fill="#c81f2c"/>' +
    '<path d="M-34 -8 L26 -8" stroke="#f3c64b" stroke-width="2"/>' +
    '<path d="M-38 14 L28 14 Q40 14 42 4" stroke="#d9b44a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<path d="M-26 6 L-26 14 M10 6 L10 14" stroke="#d9b44a" stroke-width="2.4"/>' +
    '</g>'
  );
}

function stars(list: [number, number, number][]): string {
  return list
    .map(([x, y, r]) => `<path d="M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z" fill="#fff6c8" opacity=".8"/>`)
    .join('');
}

function bunnyWithBasket(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    // basket on the back with eggs
    '<path d="M-34 -30 L-6 -30 L-10 -4 L-30 -4 Z" fill="#c9965f"/>' +
    '<path d="M-33 -24 L-7 -24 M-32 -17 L-8 -17 M-31 -10 L-9 -10" stroke="#9a6a3f" stroke-width="1.5"/>' +
    '<path d="M-20 -30 Q-20 -48 -8 -40" stroke="#9a6a3f" stroke-width="2" fill="none"/>' +
    egg(-28, -34, 0.42, '#ffd166', '#f49ac1', 21) + egg(-19, -37, 0.42, '#7ad3f0', '#fff', 22) + egg(-11, -33, 0.42, '#f49ac1', '#a8e05f', 23) +
    // body, feet, arm
    '<ellipse cx="0" cy="0" rx="16" ry="20" fill="#efe9e4"/>' +
    '<ellipse cx="2" cy="5" rx="9" ry="12" fill="#fbf8f5"/>' +
    '<ellipse cx="-8" cy="20" rx="9" ry="4" fill="#e6dfd8"/><ellipse cx="10" cy="20" rx="9" ry="4" fill="#e6dfd8"/>' +
    '<path d="M-8 -12 L-20 -26" stroke="#9a6a3f" stroke-width="2"/>' +
    '<ellipse cx="12" cy="-2" rx="4" ry="7" fill="#efe9e4" transform="rotate(-20 12 -2)"/>' +
    '<circle cx="-15" cy="6" r="5" fill="#fff"/>' +
    bunny(4, -28, 0.75) +
    '</g>'
  );
}

function scarecrow(x: number, y: number, s: number): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    '<rect x="-2.5" y="-20" width="5" height="70" fill="#6b4a2b"/>' +
    '<rect x="-34" y="-12" width="68" height="5" fill="#6b4a2b"/>' +
    // shirt with patches and straw hands
    '<path d="M-30 -14 L30 -14 L22 0 L14 -4 L16 30 L-16 30 L-14 -4 L-22 0 Z" fill="#3f6f9e"/>' +
    '<path d="M-14 -4 L16 -4 M-15 6 L15 6 M-15 16 L15 16 M-6 -14 L-6 30 M6 -14 L6 30" stroke="#2c4f72" stroke-width="1.4"/>' +
    '<rect x="4" y="10" width="8" height="8" fill="#c0392b"/>' +
    '<path d="M-30 -14 l-6 -3 M-30 -12 l-7 1 M-30 -10 l-6 4 M30 -14 l6 -3 M30 -12 l7 1 M30 -10 l6 4" stroke="#e4b04a" stroke-width="1.6"/>' +
    '<path d="M-14 30 l-2 6 M-8 30 l-1 7 M0 30 l0 6 M8 30 l1 7 M14 30 l2 6" stroke="#e4b04a" stroke-width="1.6"/>' +
    // sack head with stitched face, hat
    '<circle cx="0" cy="-26" r="13" fill="#d9b98a"/>' +
    '<path d="M-6 -29 l3 3 M-3 -29 l-3 3 M3 -29 l3 3 M6 -29 l-3 3" stroke="#3a2616" stroke-width="1.6"/>' +
    '<path d="M-7 -19 Q0 -15 7 -19" stroke="#3a2616" stroke-width="1.4" fill="none"/>' +
    '<path d="M-6 -19 l0 2 M-2 -17.6 l0 2 M2 -17.6 l0 2 M6 -19 l0 2" stroke="#3a2616" stroke-width="1"/>' +
    '<path d="M-22 -36 L22 -36 L14 -40 L8 -54 L-9 -54 L-14 -40 Z" fill="#6b4a2b"/>' +
    '<rect x="-12" y="-42" width="24" height="3.5" fill="#c0392b"/>' +
    // crow on the arm
    '<g transform="translate(26 -18)"><ellipse cx="0" cy="0" rx="6" ry="4" fill="#1d1d24"/><circle cx="5" cy="-3" r="3" fill="#1d1d24"/>' +
    '<path d="M7.5 -3 l4 1 -4 1 Z" fill="#e4b04a"/><path d="M-5 0 l-6 2 5 1 Z" fill="#1d1d24"/></g>' +
    '</g>'
  );
}

const svg = (w: number, h: number, body: string) =>
  `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

// ---------- the scenes ----------

const SCENES: Record<Season, Record<DecoSlot, string>> = {
  nikolaus: {
    nav: svg(
      200,
      170,
      stars([[24, 18, 2.5], [96, 14, 2], [176, 22, 3], [150, 58, 2]]) + nikolaus(62, 82, 0.9, true) + krampus(148, 86, 0.85, true) +
        '<path d="M0 160 Q60 150 110 158 T200 154 L200 170 L0 170 Z" fill="#fff" opacity=".2"/>',
    ),
    info: svg(260, 90, bell(30, 30, 1.1) + bell(70, 44, 0.9) + nikolaus(140, 58, 0.62, false) + krampus(218, 58, 0.62, false)),
    title: svg(
      420,
      40,
      '<path d="M4 6 Q210 26 416 6" stroke="#e8b33a" stroke-width="1.4" fill="none" opacity=".8"/>' +
        [50, 110, 170, 250, 310, 370]
          .map((x, i) => {
            const y = 6 + 20 * (1 - Math.pow((x - 210) / 206, 2)) * 0.9 + 5;
            return i % 2 ? stars([[x, y + 3, 6]]) : bell(x, y, 0.75);
          })
          .join(''),
    ),
    bottom: svg(
      900,
      70,
      snow(900, 62) + nikolaus(250, 46, 0.62, false) + bell(320, 56, 0.9) + krampus(600, 48, 0.62, false) + bell(530, 56, 0.9) +
        tree(80, 60, 0.85) + tree(830, 60, 0.85),
    ),
  },
  christmas: {
    nav: svg(
      200,
      170,
      stars([[20, 20, 3], [60, 12, 2], [110, 28, 2.5], [170, 16, 3], [150, 60, 2], [30, 70, 2]]) +
        '<circle cx="168" cy="40" r="14" fill="#fff6d6" opacity=".9"/><circle cx="174" cy="36" r="13" fill="#1a1020" opacity=".9"/>' +
        '<path d="M92 104 Q120 96 140 86 M98 110 Q126 104 150 96" stroke="#d9b44a" stroke-width="1.2" fill="none"/>' +
        reindeerBody(150, 82, 0.75, true) + reindeerBody(124, 96, 0.75, false) + sleigh(60, 118, 0.95) +
        '<path d="M6 160 Q60 146 110 156 T200 150 L200 170 L0 170 Z" fill="#fff" opacity=".2"/>',
    ),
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
    nav: svg(
      200,
      170,
      '<circle cx="150" cy="38" r="22" fill="#ffd98a" opacity=".85"/>' + bat(60, 24, 0.6) + bat(110, 46, 0.45) +
        scarecrow(70, 100, 1) + ghost(160, 112, 0.95) + pumpkin(120, 152, 0.6, true) +
        '<path d="M0 162 Q50 154 100 160 T200 158 L200 170 L0 170 Z" fill="#2a1838" opacity=".6"/>',
    ),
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
  newyear: {
    nav: svg(
      200,
      170,
      firework(48, 40, 26, '#ffd25a') + firework(140, 30, 20, '#e5487a') + firework(110, 78, 16, '#8a4dff') +
        '<text x="100" y="118" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="17" fill="#fff">Happy New Year</text>' +
        NY_TEXT(100, 142, 22) + sparkler(36, 136, 0.7, -25) + sparkler(166, 136, 0.7, 25),
    ),
    info: svg(260, 90, firework(40, 36, 26, '#ffd25a') + firework(110, 30, 18, '#e5487a') + NY_TEXT(190, 58, 30) + sparkler(244, 20, 0.6, 20)),
    title: svg(
      420,
      40,
      [40, 100, 160, 220, 280, 340, 390]
        .map((x, i) => {
          const y = 10 + (i % 2) * 14;
          return i % 3 === 1 ? stars([[x, y + 4, 6]]) : firework(x, y + 6, 9, ['#ffd25a', '#e5487a', '#8a4dff'][i % 3]);
        })
        .join(''),
    ),
    bottom: svg(
      900,
      70,
      skyline(900, 70) + firework(150, 20, 16, '#ffd25a') + firework(420, 14, 12, '#e5487a') + firework(700, 18, 15, '#8a4dff') +
        sparkler(60, 26, 0.6, -20) + sparkler(850, 26, 0.6, 20),
    ),
  },
  easter: {
    nav: svg(
      200,
      170,
      '<circle cx="160" cy="34" r="16" fill="#ffe58a" opacity=".8"/>' + grass(200, 160) + bunnyWithBasket(110, 132, 1.15) +
        egg(36, 152, 0.6, '#f49ac1', '#fff', 24) + egg(178, 154, 0.55, '#a8e05f', '#7ad3f0', 25),
    ),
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
  if (!season) return '';
  // the coming year: on 31 December already next year's number
  const now = new Date();
  const year = String(now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear());
  return `<div class="deco deco-${slot}" aria-hidden="true">${SCENES[season][slot].replace(/\{YEAR\}/g, year)}</div>`;
}
