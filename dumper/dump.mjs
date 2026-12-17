// Dump shapez.io game data from the game's own source tree into one JSON file.
// Usage: node dumper/dump.mjs <shapez.io checkout> <out data.json> [icons dir]
// Reads the regular-mode levels and upgrades, building definitions, speeds from the
// config and the English translations. Nothing here is typed in by hand except the
// map from each building variant to the speed formula its getAdditionalStatistics uses,
// and dump() fails if that map and the source disagree.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import YAML from 'yaml';

// Text from `start` through the brace that closes the first `{` after it.
export function block(src, start) {
  const i = src.indexOf(start);
  if (i < 0) throw new Error(`not found: ${start}`);
  let depth = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'" || c === '`') { const q = c; for (k++; k < src.length && src[k] !== q; k++) if (src[k] === '\\') k++; continue; }
    if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); continue; }
    if (c === '/' && src[k + 1] === '*') { k = src.indexOf('*/', k) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(i, k + 1);
  }
  throw new Error(`unbalanced: ${start}`);
}
const literal = s => vm.runInNewContext(`(${s})`);

// Build-time flags for the full (standalone) game.
const FLAGS = { G_IS_DEV: false, G_IS_STANDALONE: true, G_IS_STEAM_DEMO: false, G_WEGAME_VERSION: false, G_CHINA_VERSION: false, WEB_STEAM_SSO_AUTHENTICATED: false };
const keyProxy = () => new Proxy({}, { get: (_, k) => k });

export function levels(root) {
  const src = fs.readFileSync(path.join(root, 'src/js/game/modes/levels.js'), 'utf8')
    .replace(/^import[\s\S]*?;\s*$/gm, '').replace(/^export /gm, '');
  const ctx = { ...FLAGS, enumHubGoalRewards: keyProxy() };
  vm.runInNewContext(src + '\n;globalThis.__out = { levels: STANDALONE_LEVELS(), finalGameShape };', ctx);
  return ctx.__out;
}

export function upgrades(root, finalGameShape) {
  const reg = fs.readFileSync(path.join(root, 'src/js/game/modes/regular.js'), 'utf8');
  const utils = fs.readFileSync(path.join(root, 'src/js/core/utils.js'), 'utf8');
  const head = reg.slice(reg.indexOf('export const rocketShape'), reg.indexOf('const upgradesCache'));
  const src = [head.replace(/^export /gm, ''), 'const upgradesCache = {};', block(utils, 'export function findNiceValue').replace(/^export /, ''),
    block(utils, 'export function findNiceIntegerValue').replace(/^export /, ''),
    block(reg, 'function generateUpgrades('), 'globalThis.__out = { upgrades: generateUpgrades(false, 1), rocketShape, preparementShape };'].join('\n');
  const ctx = { ...FLAGS, finalGameShape, MOD_SIGNALS: { modifyUpgrades: { dispatch() {} } }, ShapeDefinition: { fromShortKey() {} } };
  vm.runInNewContext(src, ctx);
  return ctx.__out;
}

export function config(root) {
  const src = fs.readFileSync(path.join(root, 'src/js/core/config.js'), 'utf8');
  const num = k => { const m = src.match(new RegExp(`\\b${k}:\\s*([\\d.]+)`)); if (!m) throw new Error(`config: ${k}`); return +m[1]; };
  const belt = num('beltSpeedItemsPerSecond');
  const minerDiv = src.match(/minerSpeedItemsPerSecond = globalConfig\.beltSpeedItemsPerSecond \/ ([\d.]+)/);
  if (!minerDiv) throw new Error('config: miner speed');
  return {
    beltSpeed: belt,
    minerSpeed: belt / +minerDiv[1],
    wiresSpeed: num('wiresSpeedItemsPerSecond'),
    buildingSpeeds: literal(block(src, 'buildingSpeeds:').replace(/^buildingSpeeds:\s*/, '')),
    tunnelRange: literal(src.match(/undergroundBeltMaxTilesByTier:\s*(\[[^\]]*\])/)[1]),
  };
}

// Which speed each variant shows in game (getAdditionalStatistics → hub_goals.js).
// kind: the upgrade that scales it; factor × beltSpeed (or minerSpeed) at tier 0.
const SPEED = {
  'belt:default': ['belt', 'belt'], 'underground_belt:default': ['belt', 'belt'], 'underground_belt:tier2': ['belt', 'belt'],
  'filter:default': ['belt', 'belt'],
  'balancer:default': ['belt', 'balancer', 1], 'balancer:merger': ['belt', 'balancer', 0.5], 'balancer:merger-inverse': ['belt', 'balancer', 0.5],
  'balancer:splitter': ['belt', 'balancer', 0.5], 'balancer:splitter-inverse': ['belt', 'balancer', 0.5],
  'miner:default': ['miner', 'miner'], 'miner:chainable': ['miner', 'miner'],
  'cutter:default': ['processors', 'cutter'], 'cutter:quad': ['processors', 'cutterQuad'],
  'rotater:default': ['processors', 'rotater'], 'rotater:ccw': ['processors', 'rotaterCCW'], 'rotater:rotate180': ['processors', 'rotater180'],
  'stacker:default': ['processors', 'stacker'],
  'mixer:default': ['painting', 'mixer'],
  'painter:default': ['painting', 'painter'], 'painter:mirrored': ['painting', 'painter'], 'painter:double': ['painting', 'painterDouble'], 'painter:quad': ['painting', 'painterQuad'],
};
function speedOf(cfg, id, variant) {
  const s = SPEED[`${id}:${variant}`];
  if (!s) return null;
  const [upgrade, kind, mult = 1] = s;
  const base = kind === 'belt' ? cfg.beltSpeed : kind === 'miner' ? cfg.minerSpeed : kind === 'balancer' ? cfg.beltSpeed * 2 * mult
    : cfg.beltSpeed * cfg.buildingSpeeds[kind];
  if (!(base > 0)) throw new Error(`no speed for ${id}:${variant}`);
  return { upgrade, base, ...(variant === 'double' ? { perOperation: 2 } : {}) };
}

export function buildings(root, cfg, tr, levelList) {
  const dir = path.join(root, 'src/js/game/buildings');
  const firstLevel = reward => { const i = levelList.findIndex(l => l.reward === reward); return i < 0 ? null : i + 1; };
  // reward → [[MetaX, variant]] from tutorial_goals_mappings.js
  const map = fs.readFileSync(path.join(root, 'src/js/game/tutorial_goals_mappings.js'), 'utf8');
  const metaFile = Object.fromEntries([...map.matchAll(/import \{([^}]*)\} from "\.\/buildings\/(\w+)"/g)].flatMap(([, names, f]) => names.split(',').map(n => [n.trim(), f])));
  const variantUnlock = {};
  for (const [, reward, body] of map.matchAll(/\[enumHubGoalRewards\.(\w+)\]:\s*typed\(\[([\s\S]*?)\]\),/g))
    for (const [, meta, v] of body.matchAll(/\[(Meta\w+),\s*([\w.]+)\]/g)) {
      const variant = v === 'defaultBuildingVariant' ? 'default' : null;
      variantUnlock[`${metaFile[meta]}:${variant ?? v.split('.')[1]}`] = reward;
    }
  const out = [];
  const hidden = new Set();
  const reg = fs.readFileSync(path.join(root, 'src/js/game/modes/regular.js'), 'utf8');
  for (const [, m] of block(reg, 'this.hiddenBuildings = [').matchAll(/Meta(\w+)Building/g)) hidden.add(m.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase());
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const id = src.match(/super\("(\w+)"\)/)?.[1];
    if (!id) continue;
    // Variant constants: enumXVariants.key → "value"
    const vals = {};
    for (const [, name, body] of src.matchAll(/export const (\w+) = (\{[^}]*\})/g)) {
      try { const o = literal(body); for (const [k, v] of Object.entries(o)) vals[`${name}.${k}`] = v; } catch {}
    }
    // Unlock keys use the enum name, e.g. enumCutterVariants.quad → "quad"
    for (const [k, reward] of Object.entries(variantUnlock)) {
      const [bf, v] = k.split(':');
      if (bf === f.replace('.js', '') && !k.endsWith(':default')) {
        const enumKey = Object.keys(vals).find(e => e.endsWith('.' + v));
        if (enumKey && vals[enumKey] !== v) { variantUnlock[`${bf}:${vals[enumKey]}`] = reward; delete variantUnlock[k]; }
      }
    }
    let dims = { default: [1, 1] };
    try {
      const g = block(src, 'getDimensions(');
      const sw = /switch/.test(g);
      if (!sw) { const m = g.match(/new Vector\((\d+),\s*(\d+)\)/); if (m) dims.default = [+m[1], +m[2]]; }
      else {
        let pending = [];
        for (const line of g.split('\n')) {
          const c = line.match(/case ([\w.]+):/); if (c) pending.push(c[1] === 'defaultBuildingVariant' ? 'default' : vals[c[1]] ?? c[1]);
          if (/default:/.test(line)) pending.push('*');
          const v = line.match(/new Vector\((\d+),\s*(\d+)\)/);
          if (v) { for (const p of pending) dims[p] = [+v[1], +v[2]]; pending = []; }
        }
      }
    } catch {}
    const layer = /getLayer\(\)\s*\{\s*return "wires"/.test(src) ? 'wires' : 'regular';
    const color = src.match(/getSilhouetteColor\([^)]*\)\s*\{\s*return "(#[0-9a-fA-F]+)"/)?.[1] ?? null;
    const unlockReward = src.match(/getIsUnlocked\(root\)\s*\{\s*return root\.hubGoals\.isRewardUnlocked\(enumHubGoalRewards\.(\w+)\)/)?.[1] ?? null;
    const t = tr.buildings[id] ?? {};
    const variants = Object.keys(t).filter(k => t[k] && typeof t[k] === 'object' && 'name' in t[k]);
    if (!variants.length) variants.push('default');
    const hasStats = /getAdditionalStatistics/.test(src);
    out.push({
      id, layer, color, puzzleOnly: hidden.has(id),
      unlock: unlockReward ? { reward: unlockReward, level: firstLevel(unlockReward) } : null,
      variants: variants.map(v => {
        const file = f.replace('.js', '');
        // Mirrored variants (merger-inverse, splitter-inverse) unlock with their base variant.
        const reward = v === 'default' ? unlockReward : variantUnlock[`${file}:${v}`] ?? variantUnlock[`${file}:${v.replace(/-inverse$/, '')}`] ?? unlockReward;
        const speed = speedOf(cfg, id, v);
        if (hasStats && !speed && !['hub', 'underground_belt', 'reader', 'storage', 'trash'].includes(id) && !/return \[\];\s*\}\s*$/.test(block(src, 'getAdditionalStatistics('))) {
          throw new Error(`${id}:${v} shows a speed in game but SPEED has no entry`);
        }
        return {
          variant: v,
          name: t[v]?.name ?? (id === 'hub' ? 'Hub' : id),
          description: t[v]?.description ?? '',
          size: dims[v] ?? dims['*'] ?? dims.default,
          unlock: reward ? { reward, level: firstLevel(reward) } : null,
          speed,
          ...(id === 'underground_belt' ? { range: cfg.tunnelRange[v === 'tier2' ? 1 : 0] } : {}),
        };
      }),
    });
  }
  return out;
}

const SPRITES = 'res_raw/sprites/buildings';
const SPRITE_ALIAS = { 'belt:default': 'belt_top', 'underground_belt:default': 'underground_belt_entry', 'underground_belt:tier2': 'underground_belt_entry-tier2', 'logic_gate:default': 'logic_gate' };
function copyIcons(root, list, dest) {
  fs.mkdirSync(path.join(dest, 'buildings'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'tutorials'), { recursive: true });
  const cp = (from, to) => { const p = path.join(root, from); if (!fs.existsSync(p)) return false; fs.copyFileSync(p, path.join(dest, to)); return true; };
  for (const b of list) {
    cp(`res/ui/building_icons/${b.id}.png`, `buildings/${b.id}-toolbar.png`) && (b.toolbarIcon = true);
    for (const v of b.variants) {
      const key = v.variant === 'default' ? b.id : `${b.id}-${v.variant}`;
      const names = [SPRITE_ALIAS[`${b.id}:${v.variant}`], key, b.id].filter(Boolean);
      v.icon = names.some(n => cp(`${SPRITES}/${n}.png`, `buildings/${key}.png`)) ? `buildings/${key}.png`
        : cp(`res/ui/building_icons/${b.id}.png`, `buildings/${key}.png`) ? `buildings/${key}.png` : null;
      v.tutorial = cp(`res/ui/building_tutorials/${key}.png`, `tutorials/${key}.png`) ? `tutorials/${key}.png` : null;
    }
  }
}

export function dump(root, iconsDir) {
  const tr = YAML.parse(fs.readFileSync(path.join(root, 'translations/base-en.yaml'), 'utf8'), { maxAliasCount: -1 });
  const { levels: lv, finalGameShape } = levels(root);
  const { upgrades: up, rocketShape, preparementShape } = upgrades(root, finalGameShape);
  const cfg = config(root);
  const list = buildings(root, cfg, tr, lv);
  if (iconsDir) copyIcons(root, list, iconsDir);
  let commit = null;
  try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
  const KEEP = 20; // tiers 1–20 in full; the remaining endgame tiers follow one formula
  const rewardNames = Object.fromEntries(Object.entries(tr.storyRewards).map(([k, v]) => [k, { title: v.title, desc: v.desc }]));
  return {
    game: 'shapez.io',
    version: fs.readFileSync(path.join(root, 'version'), 'utf8').trim(),
    commit,
    config: cfg,
    shapes: { final: finalGameShape, rocket: rocketShape, preparement: preparementShape },
    levels: lv.map((l, i) => ({ level: i + 1, shape: l.shape, required: l.required, reward: l.reward, throughputOnly: !!l.throughputOnly })),
    rewards: rewardNames,
    upgrades: Object.fromEntries(Object.entries(up).map(([k, tiers]) => [k, {
      name: tr.shopUpgrades[k]?.name ?? k,
      totalTiers: tiers.length,
      tiers: tiers.slice(0, KEEP).map((t, i) => ({ tier: i + 1, improvement: t.improvement, required: t.required.map(r => ({ shape: r.shape, amount: r.amount })) })),
    }])),
    buildings: list,
    tips: (tr.tips ?? []).map(String),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [root, out, icons] = process.argv.slice(2);
  if (!root || !out) { console.error('usage: node dumper/dump.mjs <shapez.io checkout> <out.json> [icons dir]'); process.exit(2); }
  const data = dump(path.resolve(root), icons && path.resolve(icons));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(data, null, 1));
  console.log(`dumped shapez.io ${data.version}: ${data.levels.length} levels, ${data.buildings.length} buildings`);
}
