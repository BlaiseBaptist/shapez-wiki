// shapez.io shape codes: parse, validate, render to SVG and apply the game's operations.
// Shared by the site generator (Node) and the browser (Shape Lab). Mirrors
// src/js/game/shape_definition.js and src/js/game/colors.js from the game.
//
// A code is 1–4 layers joined by ":"; each layer is 4 quadrants, each two characters:
// subshape (C circle, R rect, S star, W windmill, - empty) then color (r g b y p c w u, - if empty).
// Quadrants run clockwise from the top right: TR, BR, BL, TL.

export const SUBSHAPES = { C: 'Circle', R: 'Rectangle', S: 'Star', W: 'Windmill' };
export const COLORS = {
  r: ['Red', '#ff666a'], g: ['Green', '#78ff66'], b: ['Blue', '#66a7ff'], y: ['Yellow', '#fcf52a'],
  p: ['Purple', '#dd66ff'], c: ['Cyan', '#00fcff'], w: ['White', '#ffffff'], u: ['Uncolored', '#aaaaaa'],
};
// Additive mixing as in the game: red=1, green=2, blue=4; uncolored is 0, white is 7.
const BITS = { u: 0, r: 1, g: 2, y: 3, b: 4, p: 5, c: 6, w: 7 };
const FROM_BITS = Object.fromEntries(Object.entries(BITS).map(([k, v]) => [v, k]));
export const mix = (a, b) => FROM_BITS[BITS[a] | BITS[b]];

/** @returns {Array<Array<{s:string,c:string}|null>>|null} layers, or null if the code is not valid in game */
export function parse(code) {
  if (typeof code !== 'string') return null;
  const parts = code.trim().split(':');
  if (!parts.length || parts.length > 4) return null;
  const layers = [];
  for (const p of parts) {
    if (p.length !== 8) return null;
    const q = [null, null, null, null];
    let any = false;
    for (let i = 0; i < 4; i++) {
      const s = p[i * 2], c = p[i * 2 + 1];
      if (s === '-') { if (c !== '-') return null; continue; }
      if (!SUBSHAPES[s] || !COLORS[c]) return null;
      q[i] = { s, c }; any = true;
    }
    if (!any) return null;
    layers.push(q);
  }
  return layers;
}
export const isValid = code => parse(code) !== null;
export const stringify = layers => layers.map(q => q.map(x => x ? x.s + x.c : '--').join('')).join(':');
const clone = layers => layers.map(q => q.map(x => x && { ...x }));

// Game operations; each takes and returns codes (null for "nothing comes out").
const keep = (layers, quads) => {
  const out = clone(layers).map(q => q.map((x, i) => quads.includes(i) ? x : null)).filter(q => q.some(Boolean));
  return out.length ? stringify(out) : null;
};
export const ops = {
  rotateCW: c => stringify(parse(c).map(q => [q[3], q[0], q[1], q[2]])),
  rotateCCW: c => stringify(parse(c).map(q => [q[1], q[2], q[3], q[0]])),
  rotate180: c => stringify(parse(c).map(q => [q[2], q[3], q[0], q[1]])),
  // Cutter: left half (BL, TL) and right half (TR, BR).
  cut: c => [keep(parse(c), [2, 3]), keep(parse(c), [0, 1])],
  cutQuad: c => [0, 1, 2, 3].map(i => keep(parse(c), [i])),
  paint: (c, color) => stringify(parse(c).map(q => q.map(x => x && { s: x.s, c: color }))),
  // Stacker: `top` falls onto `bottom` until it rests on something; at most 4 layers remain.
  stack(bottom, top) {
    const lower = parse(bottom), upper = parse(top);
    const high = [-1, -1, -1, -1], low = [4, 4, 4, 4];
    lower.forEach((q, l) => q.forEach((x, i) => { if (x) high[i] = Math.max(high[i], l); }));
    upper.forEach((q, l) => q.forEach((x, i) => { if (x) low[i] = Math.min(low[i], l); }));
    const at = Math.max(1 - Math.min(...low.map((v, i) => v - high[i])), 0);
    const merged = clone(lower);
    while (merged.length < at + upper.length) merged.push([null, null, null, null]);
    upper.forEach((q, l) => q.forEach((x, i) => { merged[at + l][i] ||= x && { ...x }; }));
    return stringify(merged.slice(0, 4));
  },
};

// SVG of a code, drawn like ShapeDefinition.internalGenerateShapeBuffer: a 23-unit viewbox,
// 10-unit quadrants, each layer 0.22 smaller than the one below.
export function svg(code, { size = 64, title = true } = {}) {
  const layers = parse(code);
  if (!layers) return '';
  const Q = 10, H = Q / 2;
  const OFF = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  let body = '';
  layers.forEach((q, li) => {
    const k = Math.max(0.1, 0.9 - li * 0.22), d = Q * k;
    q.forEach((x, i) => {
      if (!x) return;
      const ox = -H, oy = H - d, m = d * 0.4;
      const path = {
        R: `M${ox} ${oy}h${d}v${d}h${-d}z`,
        S: `M${ox} ${oy + m}L${ox + d} ${oy}L${ox + d - m} ${oy + d}L${ox} ${oy + d}z`,
        W: `M${ox} ${oy + m}L${ox + d} ${oy}L${ox + d} ${oy + d}L${ox} ${oy + d}z`,
        C: `M${-H} ${H}L${-H} ${H - d}A${d} ${d} 0 0 1 ${-H + d} ${H}z`,
      }[x.s];
      const r = (n => +n.toFixed(3));
      body += `<path transform="translate(${OFF[i][0] * H} ${OFF[i][1] * H}) rotate(${i * 90})" d="${path.replace(/-?\d+\.?\d*(e-?\d+)?/g, v => r(+v))}" fill="${COLORS[x.c][1]}"/>`;
    });
  });
  const t = title ? `<title>${code}</title>` : '';
  return `<svg class="shape" xmlns="http://www.w3.org/2000/svg" viewBox="-11.5 -11.5 23 23" width="${size}" height="${size}" role="img" aria-label="${code}">${t}<circle r="${Q * 1.15}" fill="rgba(40,50,65,.1)"/><g stroke="#55575a" stroke-width=".75" stroke-linejoin="round">${body}</g></svg>`;
}

// Plain-English description, e.g. "Layer 1: red circle (TR), …".
export function describe(code) {
  const layers = parse(code);
  if (!layers) return 'Invalid shape code';
  const POS = ['top right', 'bottom right', 'bottom left', 'top left'];
  return layers.map((q, l) => {
    const parts = q.map((x, i) => x && `${COLORS[x.c][0].toLowerCase()} ${SUBSHAPES[x.s].toLowerCase()} (${POS[i]})`).filter(Boolean);
    const same = q.every(x => x && x.s === q[0].s && x.c === q[0].c);
    return `Layer ${l + 1}: ${same ? `full ${COLORS[q[0].c][0].toLowerCase()} ${SUBSHAPES[q[0].s].toLowerCase()}` : parts.join(', ')}`;
  }).join('; ');
}
