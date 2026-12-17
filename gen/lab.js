// Shape Lab: render a code and apply building operations to it.
import { svg, describe, isValid, ops, COLORS } from './shape.js';

const $ = id => document.getElementById(id);
const code = $('code'), top = $('top'), out = $('out');
const params = new URLSearchParams(location.search);
if (params.get('s')) code.value = params.get('s');

function chip(c, label = '') {
  if (!c) return `<span class="schip muted">${label}nothing</span>`;
  return `<button class="schip" data-code="${c}" title="Use this shape">${svg(c, { size: 56, title: false })}${label ? `<span class="muted">${label}</span>` : ''}<code>${c}</code></button>`;
}
function show() {
  const c = code.value.trim(), ok = isValid(c);
  $('valid').textContent = ok ? '' : 'not a valid shape code';
  $('view').innerHTML = ok ? svg(c, { size: 192 }) : '';
  $('desc').textContent = ok ? describe(c) : '';
  document.querySelectorAll('.labops button').forEach(b => { b.disabled = !ok || (b.dataset.op === 'stack' && !isValid(top.value.trim())); });
  if (ok) history.replaceState(null, '', `?s=${encodeURIComponent(c)}`);
}
document.querySelector('.lab').addEventListener('click', ev => {
  const pick = ev.target.closest('[data-code]');
  if (pick) { code.value = pick.dataset.code; show(); return; }
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const c = code.value.trim();
  if (b.dataset.paint) out.innerHTML = chip(ops.paint(c, b.dataset.paint), `painted ${COLORS[b.dataset.paint][0].toLowerCase()} `);
  else if (b.dataset.op === 'cut') { const [l, r] = ops.cut(c); out.innerHTML = chip(l, 'left ') + chip(r, 'right '); }
  else if (b.dataset.op === 'cutQuad') out.innerHTML = ops.cutQuad(c).map((x, i) => chip(x, ['TR ', 'BR ', 'BL ', 'TL '][i])).join('');
  else if (b.dataset.op === 'stack') out.innerHTML = chip(ops.stack(c, top.value.trim()));
  else if (b.dataset.op) out.innerHTML = chip(ops[b.dataset.op](c));
});
code.addEventListener('input', show);
top.addEventListener('input', show);
show();
