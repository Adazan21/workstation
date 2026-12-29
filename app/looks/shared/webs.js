/* AI browsers: the invisible Edge windows chats and helpers use by themselves (app/webs.mjs). They never take over the screen, but you can always watch.
   pill   while any is open, a small glass pill sits just right of the typing bar: how many, and what they are doing. It glows in the desktop's needs-you colour when one needs you,
          with Take over right on it.
   strip  press the pill: each browser with a live picture (streamed only while the strip is open, a frame or so a second), its site, the chat it
          works for, its latest steps, Watch and Stop.
   watch  big and live in a glass panel, with everything it did beside it. Take over lets you click and type into it (for human checks and
          sign-ins); the AI waits until you give it back. Nothing streams while nobody watches. */
import { engine, on, el } from './link.js'

const NS = 'http://www.w3.org/2000/svg'
const ico = d => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); for (const x of d.split('|')) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', x); s.append(p) } return s }
const ICON = { globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18|M3.6 9h16.8|M3.6 15h16.8|M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9|M12 3c-2.4 2.5-3.6 5.5-3.6 9s1.2 6.5 3.6 9', eye: 'M2.5 12s3.5-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z|M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6', stop: 'M7.5 7.5h9v9h-9z', hand: 'M8 12.5V6.8a1.4 1.4 0 0 1 2.8 0V11|M10.8 10.6V5.4a1.4 1.4 0 0 1 2.8 0v5.2|M13.6 10.8V6.6a1.4 1.4 0 0 1 2.8 0v6|M16.4 11.2a1.4 1.4 0 0 1 2.8 0v2.6c0 3.9-2.7 6.7-6.6 6.7c-2.5 0-4-1-5.3-2.8l-2.6-3.6a1.4 1.4 0 0 1 2.2-1.7L8 13.6', shut: 'M6.5 6.5l11 11|M17.5 6.5l-11 11', back: 'M14.5 6l-6 6l6 6' }
const plain = s => String(s ?? '').replace(/\[[a-z]\d+\]\s*/g, '').replace(/\s+/g, ' ').trim() /* "Clicked [b3] Search" reads "Clicked Search" */
const site = u => { try { const x = new URL(u); return x.protocol === 'about:' ? 'New page' : (x.host.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname : '')).replace(/\/$/, '') } catch { return u || 'New page' } }
const host = u => { try { return new URL(u).host.replace(/^www\./, '') || 'a page' } catch { return 'a page' } }
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function aiWebs(S, { open } = {}) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./webs.css', import.meta.url).href }))
  let list = [], strip = false, big = null, beat = 0, lastSent = ''
  const pics = new Map() /* id: the newest small picture, kept so a row never flashes empty */, logs = new Map() /* id: its whole log, asked for when watched; the list brings the newest steps */

  /* ---- the pill */
  const orb = () => el('span', { class: 'worb' }, ico(ICON.globe))
  const p1 = el('b'), p2 = el('small'), takeChip = el('span', { class: 'wtake', role: 'button', tabindex: 0, onclick: e => { e.stopPropagation(); const n = list.find(x => x.state === 'needs'); if (n) watch(n.id, true) }, onkeydown: e => { if (e.key === 'Enter') e.currentTarget.click() } }, 'Take over')
  const pillBtn = el('button', { class: 'wpill', type: 'button', 'aria-expanded': 'false', 'aria-label': 'AI browsers', onclick: () => setStrip(!strip) }, orb(), el('span', { class: 'wtx' }, p1, p2), takeChip)
  const rows = el('div', { class: 'wlist' })
  const panel = el('section', { class: 'wstrip', role: 'dialog', 'aria-label': 'AI browsers' }, el('header', { class: 'wshead' }, el('b', {}, 'AI browsers'), el('small', {}, 'Private and invisible. Watch or take over any time.')), rows)
  const box = el('div', { id: 'webs', class: 'w-gone' }, panel, pillBtn); document.body.append(box)

  /* ---- the big view */
  const wTitle = el('b'), wSub = el('small'), chip = el('span', { class: 'wchip' }), frame = el('img', { class: 'wframe', alt: '', draggable: 'false' })
  const hint = el('div', { class: 'whint' }), steps = el('ol', { class: 'wsteps' })
  const bTake = el('button', { type: 'button', class: 'wbtn wgo', onclick: () => { const b = cur(); if (b) take(!b.took) } }, ico(ICON.hand), el('span', {}, 'Take over'))
  const bStop = el('button', { type: 'button', class: 'wbtn', onclick: () => { if (big) engine({ t: 'webs.stop', id: big }) } }, ico(ICON.stop), el('span', {}, 'Stop'))
  const bShut = el('button', { type: 'button', class: 'wicon', title: 'Close', 'aria-label': 'Close', onclick: () => unwatch() }, ico(ICON.shut))
  const screen = el('div', { class: 'wscreen', tabindex: 0, 'aria-label': 'The AI browser\'s page' }, frame, hint)
  const owner = el('button', { type: 'button', class: 'wown', onclick: () => { const b = cur(); if (b?.chat && open) { unwatch(); open(b.chat) } } })
  const watchPane = el('section', { id: 'webwatch', role: 'dialog', 'aria-label': 'Watching an AI browser', hidden: true },
    el('div', { class: 'wedge' }),
    el('header', { class: 'whead' }, orb(), el('div', { class: 'wtitle' }, wTitle, wSub), chip, el('div', { class: 'wgap' }), bTake, bStop, bShut),
    el('div', { class: 'wbody' }, el('div', { class: 'wstage' }, screen), el('aside', { class: 'wlog' }, el('h5', {}, 'What it did'), owner, steps, el('p', { class: 'wnote' }, 'Every step is logged. The log cannot be turned off.'))))
  const veil = el('div', { id: 'webveil', hidden: true, onclick: () => { if (!cur()?.took) unwatch() } }); document.body.append(veil, watchPane)

  const cur = () => list.find(x => x.id === big); let tookAt = 0, hintOff = 0
  const mood = b => b.state === 'needs' ? 'needs' : b.state === 'you' ? 'you' : b.state === 'busy' ? 'busy' : 'idle'
  const word = b => ({ needs: 'Needs you', you: 'You are in control', busy: 'Working', idle: 'Waiting' })[mood(b)]
  const latest = b => plain(b.steps?.at(-1)?.text) || 'Opened'

  function paintPill() {
    const n = list.length, need = list.find(x => x.state === 'needs'), you = list.find(x => x.state === 'you'), busy = list.find(x => x.state === 'busy'), lead = need ?? you ?? busy ?? [...list].sort((a, b) => (b.last ?? 0) - (a.last ?? 0))[0]
    box.classList.toggle('w-gone', !n); box.classList.toggle('w-needs', !!need); box.classList.toggle('w-busy', !need && !!busy); box.classList.toggle('w-you', !need && !!you)
    if (!n) { setStrip(false); return }
    p1.textContent = need ? 'Needs you' : n === 1 ? 'AI browser' : `${n} AI browsers`
    p2.textContent = need ? 'Human check on ' + host(need.url) : you ? 'You are using ' + host(you.url) : lead ? (lead.state === 'busy' ? latest(lead) : 'On ' + host(lead.url)) : ''
    takeChip.hidden = !need; pillBtn.title = list.map(b => `${host(b.url)} for ${b.owner}`).join('\n')
  }
  function row(b) {
    const r = rows.querySelector(`[data-id="${b.id}"]`) ?? (() => {
      const img = el('img', { class: 'wpic', alt: '', draggable: 'false' }), x = el('article', { class: 'wrow', 'data-id': b.id },
        el('button', { type: 'button', class: 'wthumb', title: 'Watch', 'aria-label': 'Watch', onclick: () => watch(b.id) }, img, el('i', { class: 'wsweep' })),
        el('div', { class: 'wmeta' }, el('b', { class: 'wname' }), el('small', { class: 'wurl' }), el('small', { class: 'wfor' }), el('ol', { class: 'wmini' })),
        el('div', { class: 'wbtns' }, el('button', { type: 'button', class: 'wbtn wsee', onclick: () => watch(b.id, mood(list.find(y => y.id === b.id) ?? b) === 'needs') }, ico(ICON.eye), el('span')), el('button', { type: 'button', class: 'wbtn wend', onclick: () => engine({ t: 'webs.stop', id: b.id }) }, ico(ICON.stop), el('span', {}, 'Stop'))))
      const p = pics.get(b.id); if (p) img.src = p; return x })()
    r.className = 'wrow m-' + mood(b) + (pics.has(b.id) ? '' : ' wblank')
    r.querySelector('.wname').textContent = b.title || host(b.url); r.querySelector('.wurl').textContent = site(b.url)
    r.querySelector('.wfor').textContent = 'For ' + b.owner + (b.who ? ' · ' + b.who : '')
    r.querySelector('.wmini').replaceChildren(...(b.steps ?? []).slice(-3).reverse().map((s, i) => el('li', { class: (s.k ? 'k-' + s.k : '') + (i ? '' : ' wnow') }, plain(s.text))))
    const see = r.querySelector('.wsee'), nd = mood(b) === 'needs'; see.classList.toggle('wgo', nd); if (see.dataset.k !== String(nd)) { see.dataset.k = String(nd); see.firstChild.replaceWith(ico(nd ? ICON.hand : ICON.eye)) } see.lastChild.textContent = nd ? 'Take over' : 'Watch'
    return r
  }
  function paintRows() { const keep = list.map(row); rows.replaceChildren(...keep); for (const m of [pics, logs]) for (const id of m.keys()) if (!list.some(b => b.id === id)) m.delete(id) }
  function paintWatch() {
    const b = cur(); if (!b) { if (big) unwatch(); return }
    watchPane.className = (watchPane.classList.contains('w-show') ? 'w-show ' : '') + 'm-' + mood(b) + (b.took ? ' w-took' : '') /* w-show comes a frame later, so it glides in */
    wTitle.textContent = b.title || host(b.url); wSub.textContent = site(b.url); chip.textContent = word(b)
    owner.textContent = 'For ' + b.owner + (b.who ? ' · ' + b.who : ''); owner.disabled = !open
    bTake.lastChild.textContent = b.took ? 'Give back' : 'Take over'; bTake.classList.toggle('wgo', !b.took)
    if (b.took && !tookAt) tookAt = Date.now(); if (!b.took) tookAt = 0
    hint.textContent = b.took ? (Date.now() - tookAt < 5000 ? 'Your clicks and typing go to the page now. The AI waits. Give back when you are done.' : '') : mood(b) === 'needs' ? 'It stopped at a human check. Press Take over, do the check, then give it back.' : ''
    hint.hidden = !hint.textContent; if (b.took && hint.textContent) { clearTimeout(hintOff); hintOff = setTimeout(paintWatch, 5100) }
    const all = logs.get(b.id) ?? [], top = all.at(-1)?.n ?? 0, log = [...all, ...(b.steps ?? []).filter(s => s.n > top)]
    const was = steps.childElementCount; steps.replaceChildren(...log.map(s => el('li', { class: s.k ? 'k-' + s.k : '' }, el('time', {}, clock(s.at)), el('span', {}, plain(s.text)))))
    if (steps.childElementCount !== was) steps.scrollTop = steps.scrollHeight
  }

  /* ---- what is watched: said now, and again every few seconds while anything is (the engine stops the pictures if it stops hearing) */
  const watching = () => { const m = { t: 'webs.watching', thumbs: strip && !document.hidden ? list.map(b => b.id) : [], big: document.hidden ? null : big }, k = JSON.stringify(m); if (k !== lastSent || m.thumbs.length || m.big) { lastSent = k; engine(m) } }
  const keepUp = () => { clearInterval(beat); beat = strip || big ? setInterval(watching, 4000) : 0; watching() }
  document.addEventListener('visibilitychange', keepUp)

  function setStrip(onNow) {
    onNow = !!onNow && list.length > 0; if (onNow === strip) return; strip = onNow
    box.classList.toggle('w-open', strip); pillBtn.setAttribute('aria-expanded', String(strip)); if (strip) paintRows(); keepUp()
  }
  function watch(id, takeNow) {
    big = id; engine({ t: 'webs.log', id }); setStrip(false); watchPane.hidden = false; veil.hidden = false; frame.removeAttribute('src'); const p = pics.get(id); if (p) frame.src = p
    requestAnimationFrame(() => { watchPane.classList.add('w-show'); veil.classList.add('w-show') }); paintWatch(); keepUp()
    if (takeNow) take(true); else screen.focus({ preventScroll: true })
  }
  function unwatch() { if (big) engine({ t: 'webs.take', id: big, on: false }) /* always handed back on close, even if Take over was pressed a moment ago */; big = null; watchPane.classList.remove('w-show'); veil.classList.remove('w-show'); setTimeout(() => { if (!big) { watchPane.hidden = true; veil.hidden = true } }, 260); keepUp() }
  function take(onNow) { if (!big) return; engine({ t: 'webs.take', id: big, on: !!onNow }); if (onNow) screen.focus({ preventScroll: true }) }

  /* ---- taking over: your clicks, scrolls and keys go to the page, at its own size (1280 by 800) */
  const where = e => { const r = frame.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }
  const mods = e => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0)
  const btn = e => ['left', 'middle', 'right'][e.button] ?? 'none'
  const send = ev => { const b = cur(); if (b?.took) engine({ t: 'webs.input', id: b.id, e: ev }) }
  let moveAt = 0
  screen.addEventListener('pointermove', e => { const now = performance.now(); if (now - moveAt < 16) return; moveAt = now; send({ type: 'mouse', kind: 'mouseMoved', ...where(e), button: e.buttons ? 'left' : 'none', buttons: e.buttons, mods: mods(e) }) })
  screen.addEventListener('pointerdown', e => { if (!cur()?.took) return; e.preventDefault(); screen.focus({ preventScroll: true }); screen.setPointerCapture(e.pointerId); send({ type: 'mouse', kind: 'mousePressed', ...where(e), button: btn(e), buttons: e.buttons, clicks: e.detail || 1, mods: mods(e) }) })
  screen.addEventListener('pointerup', e => { if (!cur()?.took) return; send({ type: 'mouse', kind: 'mouseReleased', ...where(e), button: btn(e), buttons: e.buttons, clicks: e.detail || 1, mods: mods(e) }) })
  screen.addEventListener('wheel', e => { if (!cur()?.took) return; e.preventDefault(); send({ type: 'wheel', ...where(e), dx: e.deltaX, dy: e.deltaY, mods: mods(e) }) }, { passive: false })
  screen.addEventListener('contextmenu', e => { if (cur()?.took) e.preventDefault() })
  const keyOf = (e, kind) => ({ type: 'key', kind, key: e.key, code: e.code, vk: e.keyCode, mods: mods(e), text: kind === 'keyDown' ? (e.key === 'Enter' ? '\r' : e.key.length === 1 ? e.key : '') : '' })
  screen.addEventListener('keydown', e => { if (!cur()?.took) { if (e.key === 'Escape') unwatch(); return } e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && /^[vV]$/.test(e.key)) return; /* the paste event brings the text */ e.preventDefault(); send(keyOf(e, e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey || e.key === 'Enter' ? 'keyDown' : 'rawKeyDown')) })
  screen.addEventListener('keyup', e => { if (!cur()?.took) return; e.stopPropagation(); e.preventDefault(); send(keyOf(e, 'keyUp')) })
  screen.addEventListener('paste', e => { if (!cur()?.took) return; e.preventDefault(); const t = e.clipboardData?.getData('text/plain'); if (t) send({ type: 'text', text: t }) })
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (big && !cur()?.took) { unwatch(); e.stopPropagation() } else if (strip) setStrip(false) })
  addEventListener('pointerdown', e => { if (strip && !box.contains(e.target)) setStrip(false) }, true)

  /* ---- where the pill sits: just right of the typing bar, or above its right end when there is no room; hidden with the bar */
  const GAP = 14; let at = ''
  function place() {
    const b = document.getElementById('bar'), r = b?.getBoundingClientRect(), cs = b && getComputedStyle(b)
    if (!r || r.width < 40 || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05) { box.classList.add('w-nobar'); return } box.classList.remove('w-nobar')
    const edge = [...document.querySelectorAll('.qhelp')].map(n => n.getBoundingClientRect()).filter(q => q.width && q.bottom > r.top - 30 && q.top < r.bottom + 30).reduce((m, q) => Math.min(m, q.left), document.documentElement.clientWidth) /* the help "?" beside the bar stays clear */
    const w = pillBtn.offsetWidth || 230, side = r.right + GAP + w <= edge - 8, x = side ? r.right + GAP : r.right - w, y = side ? (r.top + r.bottom) / 2 : r.top - GAP - 25
    const k = `${Math.round(x)},${Math.round(y)}`; if (k !== at) { at = k; box.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`; box.classList.toggle('w-above', !side); panel.style.left = Math.min(0, document.documentElement.clientWidth - 12 - (x + 460)) + 'px' } /* the strip stays on the screen */
  }
  addEventListener('resize', place); setInterval(() => { if (!document.hidden && list.length) place() }, 500)
  let follow = 0; const chase = until => { cancelAnimationFrame(follow); const go = n => { place(); follow = n < until ? requestAnimationFrame(go) : 0 }; follow = requestAnimationFrame(go) }
  const watchBar = () => { const b = document.getElementById('bar'); if (!b || b.__websWatch) return; b.__websWatch = 1; b.addEventListener('transitionrun', () => chase(performance.now() + 750)); new ResizeObserver(place).observe(b) }

  on('webs', m => { const had = list.length; list = m.list ?? []; if (list.length && !had) { watchBar(); requestAnimationFrame(place) } paintPill(); if (strip) paintRows(); if (big) paintWatch(); if (list.length !== had) keepUp() })
  on('webs.log', m => { logs.set(m.id, m.steps ?? []); if (m.id === big) paintWatch() })
  on('webs.frame', m => { const src = 'data:image/jpeg;base64,' + m.data; if (m.big) { if (m.id === big) frame.src = src; return } pics.set(m.id, src); const img = rows.querySelector(`[data-id="${m.id}"] .wpic`); if (img) { img.src = src; img.closest('.wrow')?.classList.remove('wblank') } })
  engine({ t: 'webs.list' })
  return { open: () => setStrip(true), watch, state: () => ({ list, strip, big }) }
}
