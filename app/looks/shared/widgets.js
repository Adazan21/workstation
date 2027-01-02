// Widgets: small cards on the desktop (the clock, the day, a note, or one you make: a name and the words it shows). All free, nothing sold.
// The shop opens from its key on the 3D bar; the cards stand under Conversations and can be taken off again.
import { el, engine, on as hear } from './link.js'
import { feel, calm } from './motion.js'

const BUILT = [
  { id: 'clock', name: 'Clock', note: 'The time, kept up to date', free: true },
  { id: 'note', name: 'Note', note: 'A few words you write', free: true },
  { id: 'day', name: 'Today', note: 'The day and the date', free: true },
]

export function widgets({ S }) {
  if (S.screen) return
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./widgets.css', import.meta.url).href }))
  const keep = p => { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }) }
  const mine = () => Array.isArray(S.prefs?.widgets) ? S.prefs.widgets : []
  const custom = () => Array.isArray(S.prefs?.widgetShop) ? S.prefs.widgetShop : []
  const bar = !!S.barwin

  const desk = bar ? null : el('div', { id: 'widgets', 'aria-label': 'Widgets on the desktop', hidden: true })
  if (desk) document.body.append(desk)

  const shop = el('div', { id: 'wshop', role: 'dialog', 'aria-label': 'Widgets', hidden: true })
  /* the shop's key is a key of the 3D bar, beside quick settings and the clock, with the same springs and label (bar3d.js extra) */
  const ICO = '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M17 13.5v7M13.5 17h7"/>'
  const openBtn = bar ? el('button', { id: 'wshopkey', class: 'k3', type: 'button', 'data-name': 'Widgets', 'aria-label': 'Widgets', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => show(shop.hidden) }) : null
  if (openBtn) { openBtn.dataset.w = '48'; openBtn.dataset.wt = '39'; openBtn.dataset.lead = '1' } /* its width in the row, normal and smaller, for the bar's count of what fits (bar3d.js lay) */
  if (openBtn) openBtn.style.setProperty('--ico', `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICO}</svg>`)}")`)
  document.body.append(shop)

  function show(open) {
    shop.hidden = !open; openBtn?.setAttribute('aria-expanded', String(!!open)); openBtn?.toggleAttribute('data-on', !!open)
    if (shop.hidden) return
    paintShop(); placeShop()
    if (!calm()) { const f = feel('pane'); shop.animate([{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: f.duration, easing: f.easing }) }
  }
  addEventListener('pointerdown', e => { if (!shop.hidden && !shop.contains(e.target) && !openBtn?.contains(e.target)) show(false) }, true)
  addEventListener('keydown', e => { if (e.key === 'Escape' && !shop.hidden) { e.preventDefault(); e.stopImmediatePropagation(); show(false); openBtn?.focus() } }, true)
  function paintShop() {
    const name = el('input', { type: 'text', maxlength: '40', placeholder: 'Widget name', 'aria-label': 'Widget name' })
    const words = el('input', { type: 'text', maxlength: '140', placeholder: 'What it shows', 'aria-label': 'What the widget shows' })
    const who = el('input', { type: 'text', maxlength: '40', placeholder: 'Your name, if you want', 'aria-label': 'Your name' })
    const note = el('p', { class: 'werr', hidden: true })
    const add = el('button', { type: 'button', class: 'main', onclick: () => {
      const n = name.value.trim(), w = words.value.trim()
      note.hidden = true
      if (!n || !w) { note.hidden = false; note.textContent = 'A widget needs a name and the words it shows.'; return }
      const id = 'own-' + Date.now().toString(36)
      keep({ widgetShop: [...custom(), { id, name: n, note: w, by: who.value.trim(), free: true }], widgets: [...mine(), id] })
      paintShop(); paintDesk()
    } }, 'Add widget')
    const card = (w, owned) => el('article', { class: 'wcard' }, el('b', {}, w.name), el('small', {}, (w.note || '') + (w.by ? ' · by ' + w.by : '')),
      el('button', { type: 'button', onclick: () => { keep({ widgets: owned ? mine().filter(x => x !== w.id) : [...mine(), w.id] }); paintShop(); paintDesk() } }, owned ? 'Remove' : 'Add'))
    shop.replaceChildren(
      el('header', {}, el('div', {}, el('h2', {}, 'Widgets'), el('small', {}, 'All free')), el('button', { type: 'button', onclick: () => show(false) }, 'Close')),
      el('p', {}, 'Put one on your desktop, or make your own.'),
      el('div', { class: 'wgrid' }, ...BUILT.map(w => card(w, mine().includes(w.id))), ...custom().map(w => card(w, mine().includes(w.id)))),
      el('form', { class: 'wadd', onsubmit: e => { e.preventDefault(); add.click() } }, el('h3', {}, 'Make your own'), name, words, who, note, add))
  }
  function paintDesk() {
    const all = [...BUILT, ...custom()]
    const cards = mine().map(id => {
      const w = all.find(x => x.id === id); if (!w) return null
      return el('article', { class: 'wd', 'data-id': id }, el('b', {}, w.name), el('span', {}, textOf(w)))
    }).filter(Boolean)
    if (!desk) return
    desk.replaceChildren(...cards)
    desk.hidden = !cards.length
    setTimeout(placeDesk, 0)
  }
  function textOf(w) {
    if (w.id === 'clock') return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    if (w.id === 'day') return new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
    if (w.id === 'note') return w.note || S.prefs?.widgetNote || 'A note'
    return w.note || ''
  }
  /* the shop opens just above its key, standing on the bar's keys like quick settings */
  function placeShop() {
    if (!openBtn || shop.hidden) return
    const k = openBtn.getBoundingClientRect(), K = document.getElementById('shelf3d')?.getBoundingClientRect(); if (!k.width || !K?.width) return
    const bottom = Math.round(innerHeight - K.top + 22), w = shop.offsetWidth
    shop.style.left = Math.round(Math.max(16, Math.min(innerWidth - w - 16, k.left + k.width / 2 - w / 2))) + 'px'; shop.style.right = 'auto'
    shop.style.top = 'auto'; shop.style.bottom = bottom + 'px'; shop.style.height = ''; shop.style.maxHeight = Math.max(320, Math.min(620, innerHeight - bottom - 24)) + 'px'
  }
  /* the cards on the desktop stand in the left column under Conversations, clear of the names below it; as many as there is room for */
  function placeDesk() {
    if (!desk || desk.hidden) return
    const spots = [...document.querySelectorAll('#labels .spot')].map(n => [n, n.getBoundingClientRect()]).filter(([, r]) => r.width && r.left < innerWidth * .3).sort((a, b) => a[1].top - b[1].top)
    const first = spots[0]?.[1], next = spots[1]?.[1], top = Math.round(first ? first.bottom + 26 : 120), room = (next ? next.top - 26 : innerHeight * .5) - top
    desk.style.left = Math.round(first ? first.left : 44) + 'px'; desk.style.top = top + 'px'
    let used = 0; for (const c of desk.children) { c.hidden = false; const h = c.offsetHeight + 10; c.hidden = used + h > room + 10; if (!c.hidden) used += h }
    for (const [n] of spots.slice(0, 2)) if (!n.__wd) { n.__wd = 1; ro.observe(n) } /* the names grow and shrink (a busy chat says more): follow them */
  }
  const ro = new ResizeObserver(() => setTimeout(placeDesk, 0))
  /* the clock and the day change once a minute: their words are set then, on the minute, not redrawn every second */
  const tick = () => { if (desk && !desk.hidden) for (const c of desk.querySelectorAll('.wd[data-id=clock] span,.wd[data-id=day] span')) { const t = textOf({ id: c.parentNode.dataset.id }); if (c.textContent !== t) c.textContent = t } setTimeout(tick, 60000 - Date.now() % 60000 + 40) }
  setTimeout(tick, 60000 - Date.now() % 60000 + 40)
  addEventListener('resize', () => { placeShop(); placeDesk() })
  hear('engine', m => { if (m.prefs) { S.prefs = { ...S.prefs, ...m.prefs }; paintDesk(); if (shop && !shop.hidden) paintShop() } })
  hear('prefs.sync', m => { if (m.prefs && ('widgets' in m.prefs || 'widgetShop' in m.prefs)) { S.prefs = { ...S.prefs, ...m.prefs }; paintDesk(); if (shop && !shop.hidden) paintShop() } })
  hear('shell', m => { if (!openBtn || S.screen || m.barwin && !S.barwin) return; window.__bar3d?.extra?.(openBtn) }) /* on the bar with the other keys, once it is the taskbar */
  paintDesk(); setTimeout(placeDesk, 1500) /* the names settle into place after the first frames */
  window.__widgets = { show }
}
