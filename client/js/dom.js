// Tiny DOM helpers. Player-supplied strings (names, chat) only ever go through textContent.
export const $ = (sel) => document.querySelector(sel);

export function el(tag, opts = {}, children = []) {
  const n = document.createElement(tag);
  if (opts.class) n.className = opts.class;
  if (opts.text !== undefined) n.textContent = String(opts.text);
  if (opts.style) Object.assign(n.style, opts.style);
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) n.setAttribute(k, v);
  for (const c of [].concat(children)) if (c) n.append(c);
  return n;
}

export const kbd = (text, cls) => el('kbd', { text, class: cls });

export function playerName(p, extraClass = '') {
  return el('span', { class: `pname ${extraClass}`.trim(), text: p?.name ?? '?', style: { color: p?.color ?? 'inherit' } });
}

export function swatch(p) {
  return el('span', { class: 'swatch', text: p?.slot ?? '', style: { background: p?.color ?? '#b8c4cc' } });
}

export function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const TOAST_MS = 3000;

export function toast(text, kind = 'info', { persistent = false } = {}) {
  const box = $('#toasts');
  const t = el('div', { class: `toast ${kind === 'info' ? '' : kind}`.trim(), text });
  box.append(t);
  announce(text);
  if (!persistent) {
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 160);
    }, TOAST_MS);
  }
  while (box.children.length > 4) box.firstChild.remove();
  return t;
}

export function announce(text) {
  const live = $('#live');
  live.textContent = '';
  // A fresh text node makes screen readers re-announce identical messages.
  requestAnimationFrame(() => { live.textContent = text; });
}

export function show(node, visible = true) {
  node.hidden = !visible;
}
