import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, isValid, ops, mix, svg, describe } from '../gen/shape.js';

test('validates codes like ShapeDefinition.isValidShortKey', () => {
  for (const ok of ['CuCuCuCu', '----CuCu', 'RuCw--Cw:----Ru--', 'CbCuCbCu:Sr------:--CrSrCr:CwCwCwCw']) assert.ok(isValid(ok), ok);
  for (const bad of ['', 'CuCuCu', '--------', 'CxCuCuCu', 'Cu-uCuCu', 'XuCuCuCu', 'CuCuCuCu:CuCuCuCu:CuCuCuCu:CuCuCuCu:CuCuCuCu', 'CuCuCuCu:']) assert.ok(!isValid(bad), bad);
});

test('rotations', () => {
  assert.equal(ops.rotateCW('Cu------'), '--Cu----');
  assert.equal(ops.rotateCCW('Cu------'), '------Cu');
  assert.equal(ops.rotate180('CuRu----:Sr------'), '----CuRu:----Sr--');
});

test('cutter keeps left (BL, TL) and right (TR, BR) halves and drops empty layers', () => {
  assert.deepEqual(ops.cut('CuRuSuWu'), ['----SuWu', 'CuRu----']);
  assert.deepEqual(ops.cut('CuCu----:Ru------'), [null, 'CuCu----:Ru------']);
  assert.deepEqual(ops.cut('----CuCu:Ru------'), ['----CuCu', 'Ru------']);
  assert.deepEqual(ops.cutQuad('CuRuSuWu'), ['Cu------', '--Ru----', '----Su--', '------Wu']);
});

test('stacker fuses fitting halves and stacks overlaps', () => {
  assert.equal(ops.stack('RuRu----', '----CuCu'), 'RuRuCuCu');
  assert.equal(ops.stack('RuRuRuRu', 'Cu------'), 'RuRuRuRu:Cu------');
  // the top shape falls until it rests on something
  assert.equal(ops.stack('Ru------', '--Cu----:Cu------'), 'RuCu----:Cu------');
  // more than four layers are cut off
  assert.equal(ops.stack('CuCuCuCu:CuCuCuCu:CuCuCuCu', 'RuRuRuRu:RuRuRuRu'), 'CuCuCuCu:CuCuCuCu:CuCuCuCu:RuRuRuRu');
});

test('painting and additive mixing', () => {
  assert.equal(ops.paint('CuRu----:Sw------', 'r'), 'CrRr----:Sr------');
  assert.equal(mix('r', 'g'), 'y');
  assert.equal(mix('r', 'c'), 'w');
  assert.equal(mix('b', 'u'), 'b');
  assert.equal(mix('p', 'y'), 'w');
});

test('svg and description', () => {
  const s = svg('CrRg--Sb:Wy------');
  assert.match(s, /^<svg class="shape"/);
  assert.equal((s.match(/<path /g) ?? []).length, 4);
  assert.equal(svg('nope'), '');
  assert.equal(describe('CuCuCuCu'), 'Layer 1: full uncolored circle');
  assert.equal(parse('Cu------')[0][0].c, 'u');
});
