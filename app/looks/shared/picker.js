// The menu at the left of the chat box: which conversation the box talks to, with your favourites first.
// It opens out of the box, a light glides to the row you point at, and rows slide to their new place when you mark a favourite.
import { el, ago } from './link.js'
const STAR = 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z', calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches, EASE = 'cubic-bezier(.2,.85,.2,1)'
const pic = (d, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s }
export const star = (on, fn, name) => { const b = el('button', { class: 'star' + (on ? ' on' : ''), type: 'button', title: on ? 'Remove from favorites' : 'Add to favorites', 'aria-label': (on ? 'Remove from favorites: ' : 'Add to favorites: ') + name, 'aria-pressed': String(on), onclick: e => { e.stopPropagation(); fn() } }); b.append(pic(STAR, 'st')); return b }

/// rows(): every conversation as { key, name, state, at, fav, tag }. now(): the one the box is set to, or null for a new one
export function picker({ button, box, rows, now, pick, fresh, folder, mark, done }) {
  let open = false, q = '', on = 0, list = [], sig = '', face = ''
  const say = el('span', { class: 'cname' }), dot = el('i'); button.append(dot, say, pic('M7 14.5l5-5 5 5', 'chev'))
  const find = el('input', { class: 'cfind', placeholder: 'Find a conversation', 'aria-label': 'Find a conversation', autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-controls': 'convlist', 'aria-expanded': 'true' }), glow = el('div', { class: 'cglow' }), body = el('div', { class: 'cbody', id: 'convlist', role: 'listbox', 'aria-label': 'Conversations' }), sheet = el('div', { id: 'convs', hidden: true }, find, body, el('div', { class: 'cfoot' }, el('button', { type: 'button', onclick: () => { shut(); fresh() } }, 'New conversation'), el('button', { type: 'button', onclick: () => { shut(); folder() } }, 'New in another folder')))
  box.append(sheet)
  const WORD = { work: 'Working', wait: 'Needs you' }
  const line = r => { const n = el('div', { class: 'conv ' + (r.state ?? ''), role: 'option', id: 'cv-' + r.key, 'data-key': r.key, 'aria-selected': String(r.key === now()?.key), onclick: () => choose(r), onpointermove: () => { const i = list.findIndex(x => x.key === r.key); if (i !== on) { on = i; light() } } }, el('i'), el('b', {}, r.name), el('small', {}, WORD[r.state] ?? r.tag ?? ago(r.at)), star(r.fav, () => { mark(r); draw(true); find.focus() }, r.name)); return n }
  function light(jump) {
    const r = list[on], n = r && body.querySelector(`[data-key="${CSS.escape(r.key)}"]`); body.querySelector('.conv.at')?.classList.remove('at'); glow.style.opacity = n ? 1 : 0; if (!n) return find.removeAttribute('aria-activedescendant')
    n.classList.add('at'); find.setAttribute('aria-activedescendant', n.id); if (jump) glow.style.transition = 'none'; glow.style.transform = `translateY(${n.offsetTop}px)`; if (jump) { glow.offsetWidth; glow.style.transition = '' }
  }
  function draw(slide) {
    const l = q.trim().toLowerCase(), all = rows().filter(r => !l || l.split(/\s+/).every(w => r.name.toLowerCase().includes(w))), fav = all.filter(r => r.fav), rest = all.filter(r => !r.fav), k = JSON.stringify([l, now()?.key, all.map(r => [r.key, r.name, r.state, r.fav, r.tag ?? ago(r.at)])]); if (k === sig) return; sig = k
    const was = new Map([...body.querySelectorAll('.conv')].map(n => [n.dataset.key, n.offsetTop])), held = list[on]?.key, top = body.scrollTop; list = [...fav, ...rest]; on = Math.max(0, list.findIndex(r => r.key === held))
    body.replaceChildren(...[glow, fav.length && el('h3', {}, 'Favorites'), ...fav.map(line), rest.length && el('h3', {}, fav.length ? 'Recent' : 'Conversations'), ...rest.map(line), !list.length && el('p', { class: 'cnone' }, 'No conversation with that name')].filter(Boolean)); body.scrollTop = top; light(!slide)
    if (slide && !calm()) for (const n of body.querySelectorAll('.conv')) { const d = (was.get(n.dataset.key) ?? n.offsetTop) - n.offsetTop; if (d) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 380, easing: EASE }) }
  }
  function show() {
    if (open) return; open = true; q = find.value = ''; sig = ''; list = []; sheet.getAnimations().forEach(a => a.cancel()); sheet.hidden = false; button.setAttribute('aria-expanded', 'true'); draw(); on = Math.max(0, list.findIndex(r => r.key === now()?.key)); body.scrollTop = 0; light(true); body.querySelector('.at')?.scrollIntoView({ block: 'nearest' }); find.focus()
    if (!calm()) { const down = getComputedStyle(sheet).bottom === 'auto' || sheet.offsetTop > 0; sheet.animate([{ opacity: 0, transform: `translateY(${down ? -12 : 16}px) scale(.97)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE }) }
  }
  function shut() { if (!open) return; open = false; button.setAttribute('aria-expanded', 'false'); if (calm()) { sheet.hidden = true; return } const a = sheet.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.985)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }); a.onfinish = () => { if (!open) sheet.hidden = true; a.cancel() } }
  const choose = r => { shut(); if (r) pick(r) }
  button.onclick = () => { if (open) { shut(); done() } else show() }
  find.oninput = () => { q = find.value; draw(); on = 0; light(true); body.scrollTop = 0 }
  find.onkeydown = e => { const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (step && list.length) { e.preventDefault(); on = (on + step + list.length) % list.length; light(); body.querySelector('.at')?.scrollIntoView({ block: 'nearest' }) } else if (e.key === 'Enter') { e.preventDefault(); if (list[on]) choose(list[on]) } }
  addEventListener('pointerdown', e => { if (open && !sheet.contains(e.target) && !button.contains(e.target)) shut() }, true)
  addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); open ? (shut(), done()) : show() } else if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); done() } }, true)
  return {
    show, shut, get open() { return open },
    /// the name on the box itself; it changes with a small lift so you notice when it does
    tell() {
      const t = now(), name = t?.name ?? 'New conversation', k = JSON.stringify([t?.key, name]); button.className = t?.state ?? ''; button.title = t ? 'The chat box talks to: ' + name : 'Your next message starts a new conversation'; button.setAttribute('aria-label', button.title + '. Choose another')
      if (k !== face) { const first = !face; face = k; say.textContent = name; if (!first && !calm()) say.animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE }) } if (open) draw()
    },
  }
}
