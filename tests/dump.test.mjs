// Runs the dumper against vendor/shapez.io (fetched by build.sh). Skips without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { block, dump } from '../dumper/dump.mjs';
import { isValid } from '../gen/shape.js';

const SRC = new URL('../vendor/shapez.io', import.meta.url).pathname;
const have = fs.existsSync(`${SRC}/src/js/game/modes/levels.js`);

test('block() finds the matching brace past strings and comments', () => {
  const src = 'x; function f() { const s = "}"; // }\n /* } */ if (1) { return 2; } } tail';
  assert.equal(block(src, 'function f'), 'function f() { const s = "}"; // }\n /* } */ if (1) { return 2; } }');
});

test('dumps levels, upgrades and buildings from the game source', { skip: !have && 'run ./build.sh first' }, () => {
  const d = dump(SRC);
  assert.ok(d.levels.length >= 20);
  assert.deepEqual(d.levels[0], { level: 1, shape: 'CuCuCuCu', required: d.levels[0].required, reward: 'reward_cutter_and_trash', throughputOnly: false });
  for (const l of d.levels) assert.ok(isValid(l.shape), l.shape);
  for (const u of Object.values(d.upgrades)) for (const t of u.tiers) for (const r of t.required) assert.ok(isValid(r.shape) && r.amount > 0, r.shape);
  assert.deepEqual(Object.keys(d.upgrades), ['belt', 'miner', 'processors', 'painting']);
  const b = id => d.buildings.find(x => x.id === id);
  const v = (id, variant = 'default') => b(id).variants.find(x => x.variant === variant);
  assert.equal(v('belt').speed.base, 2);
  assert.equal(v('miner').speed.base, 0.4);
  assert.equal(v('balancer').speed.base, 4);
  assert.equal(v('balancer', 'merger').speed.base, 2);
  assert.equal(v('cutter').speed.base, 0.5);
  assert.equal(v('stacker').speed.base, 0.25);
  assert.deepEqual(v('cutter', 'quad').size, [4, 1]);
  assert.deepEqual(v('painter', 'double').size, [2, 2]);
  assert.equal(v('underground_belt', 'tier2').range, 9);
  assert.equal(v('cutter', 'quad').unlock.reward, 'reward_cutter_quad');
  assert.equal(v('balancer', 'merger-inverse').unlock.reward, 'reward_merger');
  assert.equal(b('belt').unlock, null);
  assert.equal(b('logic_gate').layer, 'wires');
  assert.ok(b('goal_acceptor').puzzleOnly);
});
