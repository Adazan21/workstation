// The whole-desktop edition's notifications. With no Explorer, Windows' own pop-ups and its notification list don't show (Explorer
// draws them), so apps' notifications come here instead: the shell core reads them (src/shell/Notify.cs) and this shows them in the
// desktop's glass:
//   - a pop-up in front of apps, at the bottom right above the bar (on the bar's own window, which is always on top: barwin.js), with
//     the app's picture and name, the words, its pictures, its own buttons and boxes (Reply, Snooze for...) and Open and Dismiss.
//     It goes by itself after a few seconds (not while the pointer is on it or you are typing in it; reminders, alarms and calls stay
//     until answered) and stays in the list. At most three at a time. None while a game fills the screen, or in quiet hours.
//   - the list, at the top of the clock key's calendar (Win+N, quick.js): grouped by app, newest first, a click opens one, and each
//     app's group and the whole list can be cleared. Quiet hours are switched there, with how long as answers to tap.
//   - the clock key counts what is new, with a glow, until the list is looked at.
// Nothing here runs in the Alongside edition: it waits for {t:'shell'} as quick.js does, on the main screen's bar only.
// Asks the core (as {t:'shell.do', id:'n<number>'}): notes.list, notes.open, notes.dismiss, notes.clear, notes.quiet, notes.seen,
// notes.access; hears {t:'shell.ev', ev: note.added | note.removed | notes.changed}.
import { el, host, on as hear, emit, ago, clock, rest } from './link.js' /* rest: where the bar stands in its place, even while it is hidden (bar3d.js) */
import { calm, go as spring, next, flip, placesBy, swipe, press } from './motion.js' /* springs: pop-ups arrive with momentum, push each other, are thrown away (refinement pass 2) */

const STAY = 7000 /* how long a pop-up stays */, URGENT = ['reminder', 'alarm', 'incomingCall', 'urgent'], MOST = 3, PER_APP = 3
const pic = s => typeof s === 'string' && /^data:image\/(png|jpeg|gif|webp|bmp|svg\+xml);base64,/.test(s) ? s : null

export function notes({ S }) {
  let shell = false, linked = false, made = false, seq = 0, sum = null, list = [], askQuiet = false
  const waiting = new Map(), pops = new Map() /* note id -> its pop-up */, open = new Set() /* apps shown whole in the list */
  const ask = (what, o = {}) => new Promise(ok => { const id = 'n' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The desktop\'s shell did not answer.' }) }, 15000) })
  const say = t => emit({ t: 'toast', text: t })
  const tried = async (what, o) => { const r = await ask(what, o); if (!r.ok) say(r.error || 'That did not work.'); return r }
  const stack = el('div', { id: 'note3d', 'aria-live': 'polite', 'aria-label': 'Notifications' })
  const sec = el('section', { class: 'nlist', 'aria-label': 'Notifications' })

  // ---- what the core says
  function take(r) { if (!r?.ok || !r.data || !Array.isArray(r.data.notes)) return false; const { notes: l, ...s } = r.data; list = l; sum = s; paint(); return true }
  async function load() { take(await ask('notes.list')) }
  function added(d) {
    const n = d.note; if (!n || n.id == null) return
    list = [n, ...list.filter(x => x.id !== n.id)].sort((a, b) => b.time - a.time); if (sum) sum.unread = d.unread ?? sum.unread
    if (d.pop && !document.body.classList.contains('full3d') && !window.__island?.takes?.(n, d)) pop(n) /* a game fills the screen: listed and counted, never popped up. With the island on, every notification drops from its notch instead (island-glance.js) and never also pops up here; it is still listed */
    paint()
  }
  function removed(d) { list = list.filter(x => x.id !== d.note); if (sum) sum.unread = d.unread ?? sum.unread; drop(d.note); paint() }

  // ---- the pop-ups
  // one arrives with momentum out of the clock key on the bar: it is drawn in its place first (for the bar's window to measure), then flies
  // from the key, lands past its place and settles; the ones already there are pushed along by it, each a moment after the one before,
  // like a row of weights nudged from one end. Swiped sideways it is thrown off with the speed of the hand (put away into the list)
  const cardsNow = () => [...stack.querySelectorAll(':scope>.nt:not(.gone)')]
  function pop(n) {
    const old = pops.get(n.id); if (old) { pops.delete(n.id); clearTimeout(old.t); old.node.remove() }
    const urgent = URGENT.includes(n.scenario), card = el('div', { class: 'nt glass3d' + (urgent ? ' urgent' : ''), role: urgent ? 'alertdialog' : 'group', 'aria-label': (n.app || 'An app') + ': ' + (n.title || 'Notification'), 'data-id': String(n.id) }, ...face(n, true))
    const was = placesBy(cardsNow(), c => c.dataset.id)
    const p = { node: card, t: 0, urgent }; pops.set(n.id, p); stack.prepend(card)
    while (cardsNow().length > MOST) leave(+cardsNow().at(-1).dataset.id, false, true) /* the oldest makes way, without closing the gap twice */
    const hold = () => { clearTimeout(p.t); p.t = 0 }, later = ms => { hold(); if (!urgent && pops.get(n.id) === p) p.t = setTimeout(() => leave(n.id), ms) }
    card.addEventListener('pointerenter', hold); card.addEventListener('pointerleave', () => { if (!card.contains(document.activeElement) && !card.classList.contains('swiping')) later(3000) })
    card.addEventListener('focusin', hold); card.addEventListener('focusout', e => { if (!card.contains(e.relatedTarget) && !card.matches(':hover')) later(3000) })
    swipe(card, { early: true, done: flight => leave(n.id, flight), held: on => on ? hold() : card.matches(':hover') || later(3000) })
    later(STAY); placeStack(); arrive(card, was)
  }
  function arrive(card, was) {
    if (calm()) return
    card.style.opacity = '0'
    next(() => {
      card.style.opacity = ''; if (!card.isConnected) return
      const k = document.getElementById('clock3dkey')?.getBoundingClientRect(), r = card.getBoundingClientRect(), dx = k?.width ? (k.left + k.width / 2 - (r.left + r.width / 2)) * .4 : 60, dy = k?.width ? (k.top + k.height / 2 - (r.top + r.height / 2)) * .4 : 40
      card.style.transformOrigin = dx >= 0 ? '85% 100%' : '15% 100%'; card.classList.add('flying') /* in front of the others while it lands */
      const a = spring(card, [{ transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(.6)` }, { transform: 'none' }], 'land', { id: 'arrive' }); if (a) a.finished.then(() => card.classList.remove('flying'), () => card.classList.remove('flying')); card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'cubic-bezier(.2,.7,.3,1)' })
      shove(was, 30)
    })
  }
  /* the others glide to where they now stand, each a beat after the one nearer the change, landing with a little give */
  function shove(was, beat = 24) { if (calm()) return; let i = 0; for (const c of cardsNow()) { const o = was.get(c.dataset.id); if (!o) continue; const r = c.getBoundingClientRect(), dy = o.top - r.top; if (Math.abs(dy) < .5) continue; spring(c, [{ transform: `translateY(${dy.toFixed(1)}px)` }, { transform: 'none' }], 'key', { delay: i++ * beat, fill: 'backwards' }) } }
  /* off the screen (it stays in the list): it slips away to the side, or was thrown (thrown: already gone from sight), and the rest close up */
  function leave(id, thrown, quiet) {
    const p = pops.get(id); if (!p) return; pops.delete(id); clearTimeout(p.t); if (p.node.contains(document.activeElement)) document.activeElement.blur(); p.node.classList.add('gone')
    const n = p.node, end = () => { const was = quiet ? null : placesBy(cardsNow(), c => c.dataset.id); n.remove(); if (was) shove(was) }
    if (calm()) return setTimeout(end, 0)
    if (thrown) return Promise.resolve(thrown).then(end) /* thrown: gone from the list of pop-ups at once, taken off when its flight ends */
    for (const a of n.getAnimations()) if (a.id === 'arrive') a.finish()
    n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(44px) scale(.96)' }], { duration: 210, easing: 'cubic-bezier(.4,0,.9,.5)', fill: 'forwards' }).finished.then(end, end)
  }
  function drop(id) { leave(id) }
  function placeStack() {
    const A = rest(document.getElementById('ask')), shelf = rest(document.getElementById('shelf3d')), ap = document.getElementById('ap3d'), apr = ap?.children.length ? ap.getBoundingClientRect() : null
    const low = !A || A.top > innerHeight / 2, room = A ? innerWidth - A.right - 40 : 0
    stack.style.right = '24px'; stack.style.width = room >= 320 ? Math.min(392, room) + 'px' : ''
    if (!low) { stack.style.bottom = ''; stack.style.top = Math.round((apr ? apr.bottom : A.bottom) + 16) + 'px'; stack.style.flexDirection = 'column' } /* the bar at the top (Day): under it, newest at the top */
    else { stack.style.top = ''; stack.style.flexDirection = 'column-reverse'; stack.style.bottom = Math.round(apr ? innerHeight - apr.top + 10 : room >= 320 ? innerHeight - A.top + 14 : innerHeight - Math.min(A.top, shelf?.top ?? A.top) + 46) + 'px' } /* newest nearest the bar */
  }
  addEventListener('resize', () => { if (pops.size) placeStack() })

  // what one notification shows, in a pop-up (full) or in the list (small)
  function face(n, full) {
    const app = el('span', { class: 'ntapp' }, pic(n.icon) ? el('img', { src: n.icon, alt: '' }) : el('i', { class: 'ntnoicon', 'aria-hidden': 'true' }, (n.app || '?').slice(0, 1).toUpperCase()), el('b', {}, n.app || 'An app'), el('small', { title: n.time ? new Date(n.time).toLocaleString() : '' }, n.time ? (Date.now() - n.time < 6e4 ? 'now' : ago(n.time)) : ''))
    const x = el('button', { class: 'ntx', type: 'button', 'data-k': 'n:x:' + n.id, 'aria-label': 'Dismiss', title: 'Dismiss', onclick: e => { e.stopPropagation(); dismiss(n) } }, '×')
    const words = el('span', { class: 'ntwords' }, n.title && el('b', {}, n.title), ...(n.lines ?? []).slice(0, full ? 8 : 2).map(l => el('span', { class: 'ntline' }, l)), full && n.attribution && el('small', { class: 'ntvia' }, n.attribution))
    const body = el('button', { class: 'ntbody', type: 'button', 'data-k': 'n:open:' + n.id, 'aria-label': 'Open: ' + [n.title, ...(n.lines ?? [])].filter(Boolean).join('. '), onclick: () => go(n) }, pic(n.avatar) && el('img', { class: 'ntav' + (n.round ? ' round' : ''), src: n.avatar, alt: '' }), words, !full && pic(n.image ?? n.heroImage) && el('img', { class: 'ntthumb', src: pic(n.image ?? n.heroImage), alt: '' }))
    const prog = n.progress != null && n.progressValue != null && (n.progress || n.progressValue !== 0) && el('div', { class: 'ntprog' }, n.progress && el('small', {}, n.progress), el('span', { class: 'vbar' + (n.progressValue < 0 ? ' busy' : ''), style: `--v:${Math.round(Math.max(0, n.progressValue) * 100)}%` }, el('i')))
    if (!full) return [el('div', { class: 'nthead' }, app, x), body, prog, buttons(n, false)].filter(Boolean)
    return [el('div', { class: 'nthead' }, app, x), pic(n.heroImage) && el('img', { class: 'nthero', src: n.heroImage, alt: '' }), body, pic(n.image) && el('img', { class: 'ntimg', src: n.image, alt: '' }), prog, boxes(n), buttons(n, true)].filter(Boolean)
  }
  // its boxes: a reply box (Enter sends it with its button), or a list to pick from (tapped, as every answer here)
  const typed = new Map() /* note id -> {input id: value} */
  function boxes(n) {
    const ins = (n.inputs ?? []).filter(i => i.id); if (!ins.length) return null
    const v = typed.get(n.id) ?? {}; typed.set(n.id, v)
    return el('div', { class: 'ntboxes' }, ins.map(i => {
      if (i.type === 'selection') { v[i.id] ??= i.value ?? i.choices?.[0]?.id ?? ''; return el('div', { class: 'ntpick', role: 'group', 'aria-label': i.title || 'Choose' }, i.title && el('small', {}, i.title), (i.choices ?? []).map(c => el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:pick:' + n.id + ':' + c.id, 'aria-pressed': String(v[i.id] === c.id), onclick: e => { v[i.id] = c.id; for (const b of e.currentTarget.parentNode.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget)) } }, c.content || c.id))) }
      const send = (n.buttons ?? []).find(b => b.input === i.id)
      return el('label', { class: 'ntin' }, i.title && el('small', {}, i.title), el('input', { type: 'text', 'data-k': 'n:in:' + n.id + ':' + i.id, placeholder: i.placeholder || 'Type a reply', value: v[i.id] ?? '', maxLength: 2000, oninput: e => { v[i.id] = e.target.value }, onkeydown: e => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); go(n, send) } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.blur() } } }))
    }))
  }
  // its own buttons (as the app made them), then Open and Dismiss unless it has its own
  function buttons(n, full) {
    const own = (n.buttons ?? []).filter(b => !b.context), hasDismiss = own.some(b => b.how === 'system' && b.args === 'dismiss')
    const btn = (k, words, fn, cls = '', img) => el('button', { class: 'btn ' + cls, type: 'button', 'data-k': k, onclick: e => { e.stopPropagation(); fn() } }, pic(img) && el('img', { src: img, alt: '' }), words)
    const l = [...own.map(b => btn('n:b:' + n.id + ':' + b.id, b.content || 'Button', () => go(n, b), '', b.image)), !own.some(b => b.how !== 'system') && btn('n:go:' + n.id, 'Open', () => go(n), 'main'), full && !hasDismiss && btn('n:dismiss:' + n.id, 'Dismiss', () => dismiss(n))].filter(Boolean)
    if (!full) return own.length ? el('div', { class: 'ntbtns small' }, l.slice(0, 3)) : null
    return el('div', { class: 'ntbtns' + (l.length > 3 ? ' many' : '') }, l)
  }

  // ---- what tapping does
  async function go(n, b) {
    const v = typed.get(n.id) ?? {}, inputs = Object.fromEntries(Object.entries(v).filter(([, x]) => x != null))
    if (b?.input && !String(inputs[b.input] ?? '').trim() && (n.inputs ?? []).find(i => i.id === b.input)?.type !== 'selection') { const box = document.querySelector(`#note3d [data-k="n:in:${n.id}:${b.input}"],#island [data-k="n:in:${n.id}:${b.input}"],.nlist [data-k="n:in:${n.id}:${b.input}"]`); if (box) { box.focus(); return } }
    leave(n.id); fin(n); if (S.closeCal && !b?.how?.startsWith('system')) S.closeCal()
    const r = await tried('notes.open', { note: n.id, ...(b ? { button: b.id } : {}), ...(Object.keys(inputs).length ? { inputs } : {}) })
    if (r.ok && r.data?.way === 'snooze') say('Snoozed for ' + (r.data.minutes >= 60 && r.data.minutes % 60 === 0 ? r.data.minutes / 60 + (r.data.minutes === 60 ? ' hour' : ' hours') : r.data.minutes + ' minutes') + '.')
    typed.delete(n.id)
  }
  /* the island's card for a note with buttons (island-glance.js) is told when one is pressed or the note is dismissed, and goes */
  const ends = new Map(), fin = n => { const f = ends.get(n.id); ends.delete(n.id); f?.() }
  const dismiss = n => { leave(n.id); fin(n); typed.delete(n.id); tried('notes.dismiss', { note: n.id }) }
  // put away from the list: what goes is lifted off as copies (no buttons in them) that are thrown to the right one after another, top to
  // bottom (a cascade when it is a whole group or everything), while the list itself is drawn again and what stays glides up into the gap
  const fx = el('div', { id: 'nfx3d', 'aria-hidden': 'true' })
  function fling(nodes, beat = 34) {
    nodes = nodes.filter(x => x.getClientRects().length); if (calm() || !nodes.length) return
    const box = sec.closest('#cal3d')?.getBoundingClientRect(); if (!box) return
    Object.assign(fx.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' }); if (!fx.isConnected) stack.append(fx) /* inside the pop-ups' corner, which the bar's own window shows (app.css: body.barwin shows only its parts) */
    nodes.forEach((x, i) => {
      const r = x.getBoundingClientRect(), g = x.cloneNode(true); g.removeAttribute('data-id'); for (const b of g.querySelectorAll('[data-k]')) b.removeAttribute('data-k')
      Object.assign(g.style, { position: 'absolute', margin: '0', left: r.left - box.left + 'px', top: r.top - box.top + 'px', width: r.width + 'px', height: r.height + 'px', boxSizing: 'border-box' }); fx.append(g); x.style.visibility = 'hidden'
      setTimeout(() => { if (x.isConnected) x.style.visibility = '' }, 1500) /* the shell said no: it comes back */
      g.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${Math.round(box.width * .25)}px) rotate(1deg)`, opacity: .9, offset: .35 }, { transform: `translateX(${Math.round(box.width * 1.05)}px) rotate(3deg)`, opacity: 0 }], { duration: 330, delay: Math.min(12, i) * beat, easing: 'cubic-bezier(.45,0,.7,.4)', fill: 'both' }).finished.then(() => { g.remove(); if (!fx.childElementCount) fx.remove() })
    })
  }

  // ---- the list, in the clock key's calendar (quick.js asks for it with S.notesPanel each time it draws)
  const groups = () => { const m = new Map(); for (const n of list) { const k = (n.aumid || n.app || '?').toLowerCase(); if (!m.has(k)) m.set(k, { key: k, aumid: n.aumid, app: n.app, icon: n.icon, notes: [] }); m.get(k).notes.push(n) } return [...m.values()] }
  function quietWords() { const q = sum?.quiet; if (!q?.on) return null; return q.until ? 'Quiet until ' + (new Date(q.until).toDateString() === new Date().toDateString() ? clock(q.until) : new Date(q.until).toLocaleDateString([], { weekday: 'short' }) + ' ' + clock(q.until)) : 'Quiet until you turn it off' }
  /* minutes from now to 8 in the morning (tomorrow's, or today's if it is still night) */
  const toMorning = () => { const d = new Date(), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() >= 8 ? 1 : 0), 8, 0); return Math.max(1, Math.round((m - d) / 6e4)) }
  async function quiet(on, minutes) { askQuiet = false; const r = await tried('notes.quiet', { on, ...(minutes ? { minutes } : {}) }); if (r.ok && r.data) { sum = { ...sum, ...r.data }; paint() } }
  function paintList() {
    if (!sum) return sec.replaceChildren()
    const f = document.activeElement, k = sec.contains(f) ? f.dataset?.k : null, q = sum.quiet?.on, gs = groups()
    const head = el('div', { class: 'nhead' }, el('h4', {}, 'Notifications', list.length ? el('small', {}, ' · ' + list.length) : null),
      el('button', { class: 'btn qchip nquiet' + (q ? ' on' : ''), type: 'button', 'data-k': 'n:quiet', 'aria-pressed': String(!!q), onclick: () => { if (q) quiet(false); else { askQuiet = !askQuiet; paint() } } }, q ? 'Quiet hours on' : 'Quiet hours'),
      list.length > 0 && el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:clear', onclick: () => { fling([...sec.querySelectorAll('.nghead,.nitem,.nmore')], 26); for (const n of list) leave(n.id); tried('notes.clear') } }, 'Clear all'))
    const parts = [head]
    if (askQuiet && !q) parts.push(el('div', { class: 'nask', role: 'group', 'aria-label': 'Quiet hours: for how long?' }, el('b', {}, 'No pop-ups for how long?'), el('small', {}, 'Everything still goes in this list. Alarms and calls still show.'), el('div', { class: 'nanswers' },
      el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:q:60', onclick: () => quiet(true, 60) }, 'For 1 hour'),
      el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:q:morning', onclick: () => quiet(true, toMorning()) }, 'Until 8 in the morning'),
      el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:q:off', onclick: () => quiet(true) }, 'Until I turn it off'),
      el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:q:no', onclick: () => { askQuiet = false; paint() } }, 'Not now'))))
    if (q) parts.push(el('div', { class: 'nline' }, el('span', { class: 'qcut' }, quietWords()), el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:q:end', onclick: () => quiet(false) }, 'Turn off')))
    if (sum.windowsOff) parts.push(el('p', { class: 'nwarn' }, 'Apps can\'t send notifications: "Get notifications from apps" is switched off in Windows.'))
    if (sum.source === 'none') parts.push(el('div', { class: 'nask' }, el('b', {}, 'Windows isn\'t letting Workstation read your notifications.'), el('small', {}, 'Windows will ask you once, then remember.'), el('div', { class: 'nanswers' }, el('button', { class: 'btn qchip main', type: 'button', 'data-k': 'n:access', onclick: () => tried('notes.access').then(r => { if (r.ok) load() }) }, 'Ask Windows'), el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:access:no', onclick: () => { sum = { ...sum, source: 'later' }; paint() } }, 'Not now'))))
    if (!list.length) parts.push(el('p', { class: 'nempty muted' }, 'No notifications', el('small', {}, 'New ones from your apps show here.')))
    const box = el('div', { class: 'ngroups' })
    for (const g of gs) {
      const whole = open.has(g.key), shown = whole ? g.notes : g.notes.slice(0, PER_APP)
      box.append(el('div', { class: 'ngroup', role: 'group', 'aria-label': g.app || 'An app' },
        el('div', { class: 'nghead' }, pic(g.icon) ? el('img', { src: g.icon, alt: '' }) : el('i', { class: 'ntnoicon', 'aria-hidden': 'true' }, (g.app || '?').slice(0, 1).toUpperCase()), el('b', { class: 'qcut' }, g.app || 'An app'), el('small', {}, String(g.notes.length)),
          el('button', { class: 'btn qchip', type: 'button', 'data-k': 'n:gclear:' + g.key, 'aria-label': 'Clear ' + (g.app || 'this app') + '\'s notifications', onclick: e => { fling([...e.currentTarget.closest('.ngroup').children]); for (const n of g.notes) leave(n.id); tried('notes.clear', g.aumid ? { app: g.aumid } : {}).then(() => { if (!g.aumid) for (const n of g.notes) tried('notes.dismiss', { note: n.id }) }) } }, 'Clear')),
        shown.map(n => el('div', { class: 'nitem' + (n.unread ? ' new' : ''), 'data-id': String(n.id) }, ...face(n, false).slice(1), el('button', { class: 'ntx', type: 'button', 'data-k': 'n:lx:' + n.id, 'aria-label': 'Dismiss', title: 'Dismiss', onclick: e => { fling([e.currentTarget.closest('.nitem')]); dismiss(n) } }, '×'), el('small', { class: 'nwhen' }, n.time ? ago(n.time) : ''))),
        g.notes.length > PER_APP && el('button', { class: 'nmore', type: 'button', 'data-k': 'n:more:' + g.key, onclick: () => { if (whole) open.delete(g.key); else open.add(g.key); paint() } }, whole ? 'Show fewer' : 'Show ' + (g.notes.length - PER_APP) + ' more')))
    }
    if (gs.length) parts.push(box)
    const live = !!sec.closest('#cal3d:not([hidden])') && sec.childElementCount > 0, was = live ? placesBy(sec.querySelectorAll(LIST), listKey) : null, scroll = sec.querySelector('.ngroups')?.scrollTop ?? 0
    sec.replaceChildren(...parts)
    const ng = sec.querySelector('.ngroups'); if (ng) ng.scrollTop = scroll
    for (const it of sec.querySelectorAll('.nitem')) { const n = list.find(x => String(x.id) === it.dataset.id); if (n) swipe(it, { done: () => dismiss(n) }) } /* swiped off the list: gone for good, as the cross */
    if (live) flip(was, sec.querySelectorAll(LIST), { key: listKey, stagger: 18, rise: 8, limit: innerHeight })
    if (k) { const n = [...sec.querySelectorAll('[data-k]')].find(x => x.dataset.k === k); (n ?? sec.closest('#cal3d') ?? sec).focus({ preventScroll: true }) }
  }
  const LIST = '.nhead,.nask,.nline,.nwarn,.nempty,.nghead,.nitem,.nmore'
  const listKey = n => n.classList.contains('nitem') ? 'i' + n.dataset.id : n.classList.contains('nghead') ? 'g' + (n.querySelector('[data-k]')?.dataset.k ?? n.textContent) : n.classList.contains('nmore') ? n.dataset.k : n.className.split(' ')[0]
  S.notesPanel = closeCal => {
    if (!shell || !linked || !sum) return null
    S.closeCal = closeCal; paintList()
    if (sum.unread > 0) { clearTimeout(S.notesPanel.t); S.notesPanel.t = setTimeout(() => { if (sec.closest('#cal3d:not([hidden])')) ask('notes.seen').then(r => { if (r.ok && r.data) { sum = { ...sum, ...r.data }; for (const n of list) n.unread = false; paint() } }) }, 1500) } /* looked at for a moment: nothing is new any more */
    return sec
  }

  // ---- the clock key: how many are new, and a glow
  S.notesWord = () => { const u = sum?.unread ?? 0; return u > 0 ? u + (u === 1 ? ' new notification' : ' new notifications') : sum?.quiet?.on ? 'quiet hours' : '' }
  function badge() {
    const k = document.getElementById('clock3dkey'), f = k?.querySelector('.face3d'); if (!f) return
    const u = sum?.unread ?? 0; let b = f.querySelector('.nbadge')
    if (u > 0) { if (!b) { b = el('i', { class: 'nbadge', 'aria-hidden': 'true' }); f.append(b) } const up = u > (+k.getAttribute('data-notes') || 0); b.textContent = u > 99 ? '99+' : String(u); k.setAttribute('data-notes', String(u)); if (up) spring(b, [{ scale: '.3' }, { scale: '1' }], 'pop') /* one more: the count pops up and settles */ } else { b?.remove(); k.removeAttribute('data-notes') }
    k.toggleAttribute('data-quiet', !!sum?.quiet?.on)
    S.paintClockKey?.()
  }
  function paint() { badge(); const c = sec.closest('#cal3d:not([hidden])'); if (c) { const h0 = c.offsetHeight; paintList(); S.placeCal?.(h0) } } /* the calendar's height follows the list on a spring */

  function make() {
    if (made) return; made = true
    document.head.append(el('link', { rel: 'stylesheet', href: new URL('./notes.css', import.meta.url).href }))
    document.body.append(stack)
    press(stack, '.btn,.ntx') /* the list's buttons press with the calendar's (quick.js) */
  }
  hear('shell', m => { if (S.screen || m.barwin && !S.barwin) return; /* the bar's page has it, as quick.js */ shell = true; linked = !!m.on; make(); if (linked) load() })
  hear('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } })
  hear('shell.ev', m => {
    if (!shell) return; const d = m.data ?? {}
    if (m.ev === 'note.added') { if (sum) added(d); else load() }
    else if (m.ev === 'note.removed') removed(d)
    else if (m.ev === 'notes.changed') { const had = sum?.source; sum = { ...sum, ...d }; if (had !== d.source && d.source !== 'none') load(); else paint() }
  })
  window.__notes = { list: () => list, sum: () => sum, quiet: (on, minutes) => quiet(on, minutes) /* the island's Quick settings tab */, pops: () => [...pops.keys()], pop, leave,
    /* the island on: a note's own buttons, reply boxes and choices (Snooze, Dismiss, Answer, Reply...) on its card, as the pop-up has them; urgent ones stay until one is pressed */
    actions: (n, end) => { const urgent = URGENT.includes(n.scenario); if (!urgent && !(n.buttons ?? []).some(b => !b.context) && !(n.inputs ?? []).some(i => i.id)) return null; ends.set(n.id, end); return { node: el('div', { class: 'gacts' }, boxes(n), buttons(n, true)), urgent } } }
}
