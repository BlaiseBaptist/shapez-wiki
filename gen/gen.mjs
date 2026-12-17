// Static site generator for the self-hosted shapez.io wiki.
// Input: build/data.json from dumper/dump.mjs, with building sprites already in $OUT/icons.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { svg, describe, COLORS, SUBSHAPES, mix, ops } from './shape.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = process.env.DATA ?? path.join(ROOT, 'build/data.json');
const OUT = process.env.OUT ?? path.join(ROOT, 'build/site');
const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const asset = f => `/assets/${f}?v=${crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'gen', f))).digest('hex').slice(0, 10)}`;

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Game text carries a little HTML (<strong>, <br>); keep only those tags.
const rich = s => esc(s).replace(/&lt;(\/?)(strong|b|br|i|em|code)\s*\/?&gt;/gi, (_, sl, t) => `<${sl}${t.toLowerCase()}>`);
function fmt(n, digits = 2) {
  if (n === null || n === undefined) return '—';
  if (Math.abs(n) >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return String(+n.toFixed(digits));
}
const roman = n => { let s = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { s += r; n -= v; } return s; };
const shapeLink = (code, size = 40) => `<a class="shp" href="/lab/?s=${encodeURIComponent(code)}" title="${esc(code)} — open in the Shape Lab">${svg(code, { size, title: false })}</a>`;
const shapeChip = (code, amount) => `<span class="schip">${shapeLink(code, 32)}${amount !== undefined ? `<b class="amt">${fmt(amount)}</b>` : ''}<code>${esc(code)}</code></span>`;

// Speed multipliers: tier 1 is the start (×1); buying upgrade i adds tiers[i].improvement.
const UPG = data.upgrades;
const mult = (upgrade, tier) => 1 + UPG[upgrade].tiers.slice(0, tier - 1).reduce((a, t) => a + t.improvement, 0);
const SHOWN_TIERS = Math.min(...Object.values(UPG).map(u => u.tiers.length)) + 1;

const B = data.buildings;
const vurl = (b, v) => `/building/${b.id}/${v.variant === 'default' ? '' : `#${v.variant}`}`;
const icon = (v, cls = 'ic') => v.icon ? `<img class="${cls}" src="/icons/${v.icon}" alt="" loading="lazy">` : '';
const bIcon = b => b.toolbarIcon ? `/icons/buildings/${b.id}-toolbar.png` : b.variants[0].icon ? `/icons/${b.variants[0].icon}` : '';
// Variants that share a name (Painter / mirrored Painter) get the variant in brackets.
const vname = (b, v) => v.variant !== 'default' && b.variants.some(x => x !== v && x.name === v.name) ? `${v.name} (${v.variant.endsWith('-inverse') || v.variant === 'mirrored' ? 'mirrored' : v.variant})` : v.name;
const chip = (b, v = b.variants[0]) => `<a class="chip" href="${vurl(b, v)}">${icon(v)}<span>${esc(vname(b, v))}</span></a>`;
const reward = k => data.rewards[k] ?? { title: k, desc: '' };
const unlockText = u => !u ? '<span class="muted">from the start</span>' : u.level ? `<a href="/levels/#level-${u.level}">Level ${u.level}</a>` : `<span class="muted">${esc(reward(u.reward).title)}</span>`;
const category = b => b.puzzleOnly ? 'puzzle' : b.id === 'hub' ? 'special' : b.layer;
const CATS = [['regular', 'Regular layer'], ['wires', 'Wires layer'], ['special', 'Special'], ['puzzle', 'Puzzle DLC only']];
const unlockedBy = new Map(); // reward → [[building, variant]]
for (const b of B) for (const v of b.variants) if (v.unlock?.reward) (unlockedBy.get(v.unlock.reward) ?? unlockedBy.set(v.unlock.reward, []).get(v.unlock.reward)).push([b, v]);

// Sister wikis on the same machine, each on its own tailnet name (factorio-wiki/hosting/nginx.conf).
const SISTERS = [['https://factorio.tail2b35ba.ts.net/', 'Factorio'], ['https://mindustry.tail2b35ba.ts.net/', 'Mindustry']];
const NAV = [['/buildings/', 'Buildings'], ['/levels/', 'Levels'], ['/upgrades/', 'Upgrades'], ['/shapes/', 'Shapes & Colors'], ['/lab/', 'Shape Lab'], ['/tips/', 'Tips']];
function page({ title, body, crumbs = [], desc = '', scripts = '' }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · shapez.io Wiki</title><meta name="description" content="${esc(desc)}">
<link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="${asset('base.css')}"><link rel="stylesheet" href="${asset('style.css')}"></head>
<body><header class="top"><a class="brand" href="/"><img src="/favicon.svg" alt="">shapez.io&nbsp;Wiki</a>
<nav>${NAV.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}${SISTERS.map(([h, l]) => `<a class="sister" href="${h}">${l}&nbsp;Wiki&nbsp;↗</a>`).join('')}</nav>
<div class="search"><input id="q" type="search" placeholder="Search…  ( / )" autocomplete="off"><div id="results"></div></div></header>
<main>${crumbs.length ? `<div class="crumbs">${crumbs.map(([h, l]) => h ? `<a href="${h}">${esc(l)}</a>` : `<span>${esc(l)}</span>`).join(' › ')}</div>` : ''}${body}</main>
<footer>Generated from shapez.io <b>${esc(data.version)}</b>${data.commit ? ` (<a href="https://github.com/tobspr-games/shapez.io/tree/${esc(data.commit)}">${esc(data.commit.slice(0, 7))}</a>)` : ''} game source · built ${new Date().toISOString().slice(0, 10)} · not affiliated with tobspr Games<br>Sister wikis: ${SISTERS.map(([h, l]) => `<a href="${h}">${l}</a>`).join(' · ')}</footer>
<script src="${asset('app.js')}" defer></script>${scripts}</body></html>`;
}
function write(rel, html) {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, html);
}
const speedCell = v => v.speed ? `<td data-v="${v.speed.base}">${fmt(v.speed.base)}/s${v.speed.perOperation ? ` <span class="muted">×${v.speed.perOperation}</span>` : ''}</td>` : '<td data-v="">—</td>';

// ---------- buildings ----------
function buildingsIndex() {
  const sections = CATS.map(([cat, label]) => {
    const rows = B.filter(b => category(b) === cat).flatMap(b => b.variants.map(v => `<tr><td>${chip(b, v)}</td>
<td data-v="${v.size[0] * v.size[1]}">${v.size.join('×')}</td>${speedCell(v)}<td>${v.speed ? esc(UPG[v.speed.upgrade].name) : '—'}</td><td data-v="${v.unlock?.level ?? 0}">${unlockText(v.unlock)}</td></tr>`));
    if (!rows.length) return '';
    return `<h2>${label}</h2><table class="data sortable"><thead><tr><th>Building</th><th data-num>Size</th><th data-num>Base speed</th><th>Upgrade</th><th data-num>Unlocked</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }).join('');
  write('buildings/index.html', page({ title: 'Buildings', crumbs: [['/', 'Home'], [null, 'Buildings']], desc: 'Every shapez.io building and variant with size, speed and unlock level.',
    body: `<h1>Buildings</h1><p class="muted">Base speeds are at upgrade tier I. Click a column to sort. Speeds scale with the shop upgrade named beside them; see each building for every tier.</p>${sections}` }));
}
function buildingPage(b) {
  const tiers = Array.from({ length: SHOWN_TIERS }, (_, i) => i + 1);
  const variants = b.variants.map(v => {
    const stats = [
      ['Size', `${v.size.join(' × ')} tiles`],
      ['Layer', b.layer === 'wires' ? 'Wires' : 'Regular'],
      v.speed && ['Speed (tier I)', `${fmt(v.speed.base)} items/s${v.speed.perOperation ? ` (paints ${v.speed.perOperation} shapes per operation)` : ''}`],
      v.speed && ['Upgrade', `<a href="/upgrades/#${v.speed.upgrade}">${esc(UPG[v.speed.upgrade].name)}</a>`],
      v.range && ['Range', `${v.range} tiles`],
      ['Unlocked', `${unlockText(v.unlock)}${v.unlock?.reward && !['no_reward'].includes(v.unlock.reward) ? ` <span class="muted">· ${esc(reward(v.unlock.reward).title)}</span>` : ''}`],
      b.puzzleOnly && ['Availability', 'Puzzle DLC only; hidden in regular games'],
    ].filter(Boolean);
    const speedTable = v.speed ? `<details><summary>Speed at every upgrade tier</summary><table class="data compact"><thead><tr><th>Tier</th>${tiers.map(t => `<th>${roman(t)}</th>`).join('')}</tr></thead>
<tbody><tr><th>Items/s</th>${tiers.map(t => `<td data-v="">${fmt(v.speed.base * mult(v.speed.upgrade, t))}</td>`).join('')}</tr></tbody></table></details>` : '';
    return `<section class="variant" id="${esc(v.variant)}"><div class="hero">${v.icon ? `<div class="bigicon">${icon(v, '')}</div>` : ''}<div>
<h2>${esc(v.name)}${v.variant !== 'default' ? ` <span class="badge">${esc(v.variant)}</span>` : ''}</h2><p class="desc">${rich(v.description)}</p>
<table class="stats">${stats.map(([k, val]) => `<tr><th>${k}</th><td>${val}</td></tr>`).join('')}</table>${speedTable}</div>
${v.tutorial ? `<figure class="tut"><img src="/icons/${v.tutorial}" alt="How the ${esc(v.name)} works" loading="lazy"></figure>` : ''}</div></section>`;
  }).join('');
  write(`building/${b.id}/index.html`, page({ title: b.variants[0].name, desc: b.variants[0].description.replace(/<[^>]+>/g, ''),
    crumbs: [['/', 'Home'], ['/buildings/', 'Buildings'], [null, b.variants[0].name]],
    body: `<h1>${bIcon(b) ? `<img class="h1ic" src="${bIcon(b)}" alt="">` : ''}${esc(b.variants[0].name)}</h1>${variants}` }));
}

// ---------- levels ----------
function levelsPage() {
  const rows = data.levels.map(l => {
    const r = reward(l.reward), unlocks = unlockedBy.get(l.reward) ?? [];
    const first = unlocks.filter(([b, v]) => v.unlock.level === l.level);
    return `<section class="level" id="level-${l.level}"><div class="lvshape">${shapeLink(l.shape, 96)}</div><div>
<h2><a href="#level-${l.level}">Level ${l.level}</a> <span class="muted">· ${esc(r.title)}</span></h2>
<p>Deliver <b>${fmt(l.required)}</b>${l.throughputOnly ? ' <b>per second</b>' : ''} × <code>${esc(l.shape)}</code> <span class="muted">(${esc(describe(l.shape))})</span></p>
${first.length ? `<p class="chips">${first.map(([b, v]) => chip(b, v)).join('')}</p>` : ''}
<p class="rdesc">${rich(r.desc)}</p></div></section>`;
  }).join('');
  write('levels/index.html', page({ title: 'Levels', crumbs: [['/', 'Home'], [null, 'Levels']], desc: 'Every shapez.io story level: the shape to deliver, how many, and what it unlocks.',
    body: `<h1>Levels</h1><p class="muted">The ${data.levels.length} story levels of a regular game. Click a shape to take it apart in the Shape Lab. After level ${data.levels.length}, freeplay asks for random shapes at a throughput.</p>${rows}` }));
}

// ---------- upgrades ----------
function upgradesPage() {
  const sections = Object.entries(UPG).map(([id, u]) => {
    const users = B.filter(b => !b.puzzleOnly).flatMap(b => b.variants.filter(v => v.speed?.upgrade === id).map(v => [b, v]));
    const rows = u.tiers.map((t, i) => `<tr><td class="nw">${roman(t.tier)} → ${roman(t.tier + 1)}</td><td class="nw" data-v="${mult(id, t.tier + 1)}">×${fmt(mult(id, t.tier))} → ×${fmt(mult(id, t.tier + 1))}</td>
<td><span class="schips">${t.required.map(r => shapeChip(r.shape, r.amount)).join('')}</span></td></tr>`).join('');
    return `<h2 id="${id}">${esc(u.name)}</h2><p class="chips">${users.map(([b, v]) => chip(b, v)).join('')}</p>
<table class="data"><thead><tr><th>Tier</th><th>Speed</th><th>Cost</th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted">${u.totalTiers} tiers in all; the ones after ${roman(u.tiers.length)} continue the same pattern with growing amounts.</p>`;
  }).join('');
  write('upgrades/index.html', page({ title: 'Upgrades', crumbs: [['/', 'Home'], [null, 'Upgrades']], desc: 'shapez.io shop upgrades: cost and speed of every tier.',
    body: `<h1>Upgrades</h1><p class="muted">Shop upgrades raise building speeds. A tier's cost includes the shapes of earlier tiers again, at higher amounts. Keep every upgrade on the same tier and your ratios stay the same.</p>${sections}` }));
}

// ---------- shapes & colors ----------
function shapesPage() {
  const C = Object.keys(COLORS);
  const sub = Object.entries(SUBSHAPES).map(([k, n]) => `<div class="tile">${shapeLink(`${k}u${k}u${k}u${k}u`, 64)}<b>${n}</b><code>${k}</code></div>`).join('');
  const col = Object.entries(COLORS).map(([k, [n, hex]]) => `<div class="tile">${shapeLink(`C${k}C${k}C${k}C${k}`, 64)}<b>${n}</b><code>${k}</code><span class="muted">${hex}</span></div>`).join('');
  const mixRows = C.map(a => `<tr><th>${COLORS[a][0]}</th>${C.map(b => { const m = mix(a, b); return `<td><span class="dot" style="background:${COLORS[m][1]}"></span>${COLORS[m][0]}</td>`; }).join('')}</tr>`).join('');
  const ex = (label, input, out) => `<tr><td>${label}</td><td>${[].concat(input).map(c => shapeChip(c)).join(' ')}</td><td>${[].concat(out).map(c => c ? shapeChip(c) : '<span class="muted">nothing</span>').join(' ')}</td></tr>`;
  const s = 'RuCwSrWb';
  const body = `<h1>Shapes & Colors</h1>
<h2>Shape codes</h2>
<p>Every shape has a short code. A layer is four quadrants, read clockwise from the <b>top right</b>: top right, bottom right, bottom left, top left. Each quadrant is a subshape letter followed by a color letter, or <code>--</code> when empty. Up to four layers are joined with <code>:</code>, bottom layer first.</p>
<p>${shapeChip(s)} = ${esc(describe(s))}.</p>
<h2>Subshapes</h2><div class="grid">${sub}</div>
<h2>Colors</h2><div class="grid">${col}</div>
<h2>Mixing</h2><p class="muted">The Color Mixer adds colors: red, green and blue combine like light. Uncolored is the absence of color.</p>
<div class="scroll"><table class="data mix"><thead><tr><th></th>${C.map(c => `<th>${COLORS[c][0]}</th>`).join('')}</tr></thead><tbody>${mixRows}</tbody></table></div>
<h2>Operations</h2>
<table class="data ops"><thead><tr><th>Building</th><th>In</th><th>Out</th></tr></thead><tbody>
${ex('Cutter (halves; left then right)', 'CuRuSuWu', ops.cut('CuRuSuWu'))}
${ex('Cutter (Quad)', 'CuRuSuWu', ops.cutQuad('CuRuSuWu'))}
${ex('Rotator (clockwise)', 'CuRu----', ops.rotateCW('CuRu----'))}
${ex('Rotator (CCW)', 'CuRu----', ops.rotateCCW('CuRu----'))}
${ex('Rotator (180°)', 'CuRu----', ops.rotate180('CuRu----'))}
${ex('Stacker: halves fuse', ['RuRu----', '----CuCu'], ops.stack('RuRu----', '----CuCu'))}
${ex('Stacker: overlap stacks', ['RuRuRuRu', 'Cu------'], ops.stack('RuRuRuRu', 'Cu------'))}
${ex('Painter (red)', 'RuCuRuCu:Sw------', ops.paint('RuCuRuCu:Sw------', 'r'))}
</tbody></table>
<p class="muted">The stacker drops the right input onto the left one until it rests on something, so shapes with gaps fall into them. Anything above four layers is lost. Try any combination in the <a href="/lab/">Shape Lab</a>.</p>
<h2>Milestone shapes</h2><p class="schips">${shapeChip(data.shapes.final)} <span class="muted">final story shape (level 20)</span></p>
<p class="schips">${shapeChip(data.shapes.rocket)} <span class="muted">rocket (level 26, endgame upgrades)</span></p>
<p class="schips">${shapeChip(data.shapes.preparement)} <span class="muted">endgame upgrade shape</span></p>`;
  write('shapes/index.html', page({ title: 'Shapes & Colors', crumbs: [['/', 'Home'], [null, 'Shapes & Colors']], desc: 'How shapez.io shape codes work, the colors, color mixing and what each building does to a shape.', body }));
}

function labPage() {
  const colorBtns = Object.entries(COLORS).map(([k, [n, hex]]) => `<button class="btn" data-paint="${k}" title="Paint ${n}"><span class="dot" style="background:${hex}"></span>${n}</button>`).join('');
  const body = `<h1>Shape Lab</h1><p class="muted">Type a shape code, or click any shape on the wiki. Apply building operations to see what comes out. Click a result to keep working on it.</p>
<div class="lab"><label>Shape <input id="code" value="CuRuSuWu" spellcheck="false" autocomplete="off"></label><span id="valid"></span>
<div id="view"></div><p id="desc" class="muted"></p>
<div class="labops"><button class="btn" data-op="rotateCW">Rotate ↻</button><button class="btn" data-op="rotateCCW">Rotate ↺</button><button class="btn" data-op="rotate180">Rotate 180°</button>
<button class="btn" data-op="cut">Cut halves</button><button class="btn" data-op="cutQuad">Cut quad</button></div>
<div class="labops">${colorBtns}</div>
<div class="labops"><label>Stack this on top <input id="top" value="----CuCu" spellcheck="false" autocomplete="off"></label><button class="btn" data-op="stack">Stack</button></div>
<h3>Result</h3><div id="out" class="schips"></div></div>`;
  write('lab/index.html', page({ title: 'Shape Lab', crumbs: [['/', 'Home'], [null, 'Shape Lab']], desc: 'Render any shapez.io shape code and try the cutter, rotator, stacker and painter on it.',
    body, scripts: `<script type="module" src="${asset('lab.js')}"></script>` }));
}

function tipsPage() {
  write('tips/index.html', page({ title: 'Tips', crumbs: [['/', 'Home'], [null, 'Tips']], desc: 'Loading-screen tips from shapez.io.',
    body: `<h1>Tips</h1><p class="muted">The loading-screen tips from the game.</p><ul class="tips">${data.tips.map(t => `<li>${rich(t)}</li>`).join('')}</ul>` }));
}

function home() {
  const cards = [['/buildings/', 'Buildings', `${B.reduce((a, b) => a + b.variants.length, 0)} variants`], ['/levels/', 'Levels', `${data.levels.length} story levels`],
    ['/upgrades/', 'Upgrades', `${Object.keys(UPG).length} upgrade lines`], ['/shapes/', 'Shapes & Colors', 'codes, colors, mixing'], ['/lab/', 'Shape Lab', 'try any operation'], ['/tips/', 'Tips', `${data.tips.length} tips`]];
  const tiles = B.filter(b => !b.puzzleOnly && b.id !== 'hub').sort((a, b) => (a.unlock?.level ?? 0) - (b.unlock?.level ?? 0)).map(b => `<a class="tile" href="/building/${b.id}/"><img src="${bIcon(b)}" alt="" loading="lazy"><span>${esc(b.variants[0].name)}</span></a>`).join('');
  write('index.html', page({ title: 'Home', desc: 'An ad-free shapez.io reference generated from the game source.',
    body: `<div class="welcome"><img class="logo" src="/logo.png" alt="shapez.io"><h1>shapez.io Wiki</h1><p>An ad-free reference generated straight from the game's source: every building, level, upgrade and shape, plus a lab to try shape operations.</p>
<input id="bigq" type="search" placeholder="Search buildings, levels, shapes…" autocomplete="off"><p>${shapeLink(data.shapes.rocket, 96)}</p></div>
<ul class="cards">${cards.map(([h, l, s]) => `<li><a href="${h}"><b>${l}</b><span class="muted">${s}</span></a></li>`).join('')}</ul>
<h2>Buildings</h2><div class="grid">${tiles}</div>` }));
}

function searchIndex() {
  const idx = [];
  for (const b of B) for (const v of b.variants) idx.push({ n: vname(b, v), i: `${b.id} ${v.variant}`, t: b.puzzleOnly ? 'Puzzle' : 'Building', u: vurl(b, v), ic: v.icon ? `/icons/${v.icon}` : '', h: b.puzzleOnly ? 1 : 0 });
  for (const l of data.levels) idx.push({ n: `Level ${l.level}: ${reward(l.reward).title}`, i: l.shape, t: 'Level', u: `/levels/#level-${l.level}`, ic: '', h: 0 });
  for (const [id, u] of Object.entries(UPG)) idx.push({ n: u.name, i: `${id} upgrade`, t: 'Upgrade', u: `/upgrades/#${id}`, ic: '', h: 0 });
  for (const [h, l] of NAV) idx.push({ n: l, i: h, t: 'Page', u: h, ic: '', h: 0 });
  fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(idx));
}

// ---------- run ----------
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
for (const f of ['base.css', 'style.css', 'app.js', 'shape.js', 'lab.js']) fs.copyFileSync(path.join(ROOT, 'gen', f), path.join(OUT, 'assets', f));
fs.copyFileSync(path.join(ROOT, 'assets/logo.png'), path.join(OUT, 'logo.png'));
fs.copyFileSync(path.join(ROOT, 'assets/icon.svg'), path.join(OUT, 'favicon.svg'));
home(); buildingsIndex(); for (const b of B) buildingPage(b); levelsPage(); upgradesPage(); shapesPage(); labPage(); tipsPage(); searchIndex();
write('404.html', page({ title: 'Not found', body: `<section class="notfound"><h1>Not found</h1><p>${shapeLink('----CuCu', 96)}</p><p>That page was cut in half. Try the search above, or go <a href="/">home</a>.</p></section>` }));
console.log(`site: ${B.length} buildings, ${data.levels.length} levels → ${OUT}`);
