// The island's tabs other than the music (island-tabs.js holds the frame and the music): each one builds its body when its tab opens and
// forgets it when the tab closes, so nothing here runs while the island rests. Nothing ticks.
//   volume     every app playing sound, each with its own level and mute, and the speakers' own (the shell core's sessions: gamebar.sound,
//              gamebar.volume, the ones the Game Bar uses; read when the tab opens and after a change)
//   tasks      today's list, kept in settings (islandTasks); what was done on an earlier day is cleared when the list next opens
//   clip       the last 24 things copied (ClipHistory.cs: clip.list, clip.copy): a click puts one back on the clipboard
//   shelf      files dropped on the island are held here (islandShelf: their paths), and dragged out again into any app (Windows' own
//              drag: files.dragout, as Files does)
//   apps       the apps pinned to the 3D bar, to start or bring forward with one click (their keys do the work)
import { el, host, on as hear } from './link.js'
import { calm } from './motion.js'
import { glyph } from './island-face.js'

export const TG = {
  music: '<path fill="currentColor" d="M6 3.2 13 2v8.6a2 2 0 1 1-1.4-1.9V5L7.4 5.8v6.3a2 2 0 1 1-1.4-1.9z"/>',
  volume: '<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M10.4 5.6a3.4 3.4 0 0 1 0 4.8M12.3 3.8a6 6 0 0 1 0 8.4"/>',
  tasks: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M2 4l1.3 1.3L5.6 3M2 9.5l1.3 1.3 2.3-2.3M8 4.3h6M8 9.8h6M8 13.5h4"/>',
  clip: '<rect x="3.2" y="2.8" width="9.6" height="11.4" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="currentColor" d="M5.8 1.6h4.4v2.4H5.8z"/>',
  shelf: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M1.8 4.2h4.3l1.4 1.5h6.7v7.5H1.8z"/>',
  apps: '<rect x="2.2" y="2.2" width="4.6" height="4.6" rx="1.3" fill="currentColor"/><rect x="9.2" y="2.2" width="4.6" height="4.6" rx="1.3" fill="currentColor"/><rect x="2.2" y="9.2" width="4.6" height="4.6" rx="1.3" fill="currentColor"/><rect x="9.2" y="9.2" width="4.6" height="4.6" rx="1.3" fill="currentColor"/>',
  mute: '<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M10.5 6l4 4M14.5 6l-4 4"/>',
  x: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  check: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M3.5 8.4l3 3 6-6.6"/>',
  file: '<path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" d="M4 1.8h5.2L12.5 5v9.2H4z"/><path fill="none" stroke="currentColor" stroke-width="1.4" d="M9 1.8V5.3h3.4"/>'
}

let seq = 0; const waits = new Map()
hear('shell.re', m => { const f = waits.get(m.id); if (f) { waits.delete(m.id); f(m) } })
/* a question for the shell core, answered once (or { ok: false } after a while) */
export const ask = (what, o = {}, ms = 8000) => new Promise(ok => { const id = 'isl' + ++seq; waits.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waits.delete(id)) ok({ ok: false, error: 'No answer.' }) }, ms) })
const btn = (g, label, fn, cls = '') => el('button', { class: 'tbtn ' + cls, type: 'button', title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); fn(e) } }, glyph(g))
const none = (b, p) => el('div', { class: 'tnone st' }, el('b', {}, b), p && el('span', {}, p))

// ctx: { prefs(), keep(p), relayout(), glance(v): show a card, say(text) }
export function tools(ctx) {
  // ---------------------------------------------------------------- volume
  function volume() {
    const list = el('div', { class: 'tmix' }, none('Reading the sound…'))
    let last = 0
    const row = (name, lv, mu, set) => {
      const r = el('input', { type: 'range', min: 0, max: 100, value: Math.round(lv * 100), 'aria-label': name + ' volume' })
      const m = btn(mu ? TG.mute : TG.volume, mu ? 'Unmute ' + name : 'Mute ' + name, () => { mu = !mu; m.replaceChildren(glyph(mu ? TG.mute : TG.volume)); m.classList.toggle('on', mu); set({ mute: mu }) }, mu ? 'on' : '')
      r.style.setProperty('--f', r.value + '%')
      r.oninput = () => { r.style.setProperty('--f', r.value + '%'); const now = performance.now(); if (now - last > 50) { last = now; set({ level: r.value / 100 }) } clearTimeout(r.t); r.t = setTimeout(() => set({ level: r.value / 100 }), 60) }
      return el('div', { class: 'tmrow st' }, m, el('span', { class: 'tmname' }, name), r)
    }
    ask('gamebar.sound').then(a => {
      if (!a.ok) { list.replaceChildren(none('The sound did not answer', a.error)); return }
      const d = a.data ?? {}, apps = (d.apps ?? []).slice(0, 5)
      const rows = []
      if (d.master >= 0) rows.push(row('Speakers', d.master, !!d.muted, o => ask('gamebar.volume', { master: true, ...o })))
      for (const x of apps) rows.push(row(x.name || 'App', x.level ?? 1, !!x.muted, o => ask('gamebar.volume', { pid: x.pid, ...o })))
      if (!rows.length) rows.push(none('No sound playing'))
      list.replaceChildren(...rows); ctx.resized?.()
      if (!calm()) rows.forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 35, easing: 'cubic-bezier(.2,.9,.3,1.1)', fill: 'backwards' }))
    })
    return { node: list, h: () => 24 + Math.max(1, list.children.length) * 42 }
  }

  // ---------------------------------------------------------------- tasks
  const today = () => new Date().toDateString()
  const allTasks = () => Array.isArray(ctx.prefs()?.islandTasks) ? ctx.prefs().islandTasks : []
  function tasks() {
    const kept = allTasks().filter(x => !x.done || x.day === today())
    if (kept.length !== allTasks().length) ctx.keep({ islandTasks: kept })
    const list = el('div', { class: 'tlist' })
    const input = el('input', { class: 'tadd', type: 'text', placeholder: 'Add a task for today', maxLength: 200, 'aria-label': 'Add a task' })
    const paint = () => {
      const l = allTasks()
      list.replaceChildren(...(l.length ? l.map(x => el('div', { class: 'ttask st' + (x.done ? ' done' : '') },
        el('button', { class: 'tcheck', type: 'button', 'aria-label': x.done ? 'Not done' : 'Done', 'aria-pressed': String(!!x.done), onclick: () => { ctx.keep({ islandTasks: allTasks().map(y => y.id === x.id ? { ...y, done: !y.done, day: today() } : y) }); paint() } }, glyph(TG.check)),
        el('span', {}, x.text), btn(TG.x, 'Remove', () => { ctx.keep({ islandTasks: allTasks().filter(y => y.id !== x.id) }); paint(); ctx.resized?.() }))) : [none('Nothing for today yet', 'Type one below and press Enter.')]))
    }
    input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim()) { ctx.keep({ islandTasks: [...allTasks(), { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: input.value.trim(), done: false, day: today() }].slice(-30) }); input.value = ''; paint(); ctx.resized?.() } else if (e.key === 'Escape') input.blur() }
    paint()
    return { node: el('div', { class: 'ttasks' }, list, el('div', { class: 'taddrow st' }, input)), h: () => 70 + Math.min(5, Math.max(1, allTasks().length)) * 36 }
  }

  // ---------------------------------------------------------------- clipboard
  function clip() {
    const list = el('div', { class: 'tclip' }, none('Reading the clipboard…'))
    let n = 0
    ask('clip.list').then(a => {
      const d = a.data ?? {}
      if (!a.ok) return list.replaceChildren(none('The clipboard history did not answer', a.error))
      if (d.on === false) return list.replaceChildren(none('Clipboard history is off', 'Turn it on in the clipboard panel (Win+V) and what you copy shows here.'))
      const items = (d.items ?? []).slice(0, 24)
      if (!items.length) return list.replaceChildren(none('Nothing copied yet', 'Copy something and it shows here.'))
      n = items.length; ctx.resized?.()
      list.replaceChildren(...items.map(x => el('button', { class: 'tcl st', type: 'button', title: 'Copy again', onclick: async e => { const b = e.currentTarget, r = await ask('clip.copy', { key: x.key }); b.classList.add(r.ok ? 'got' : 'bad'); setTimeout(() => b.classList.remove('got', 'bad'), 900) } },
        x.kind === 'image' && x.thumb ? el('img', { src: x.thumb, alt: '' }) : el('span', { class: 'tclk' }, x.kind === 'files' ? glyph(TG.file) : glyph(TG.clip)),
        el('span', { class: 'tclt' }, x.kind === 'image' ? 'A picture, ' + x.w + ' × ' + x.h : (x.text || '').replace(/\s+/g, ' ').slice(0, 160)))))
    })
    return { node: list, h: () => n ? Math.min(236, 8 + Math.ceil(n / 2) * 50) : 90 }
  }

  // ---------------------------------------------------------------- shelf
  const held = () => Array.isArray(ctx.prefs()?.islandShelf) ? ctx.prefs().islandShelf : []
  function shelf() {
    const list = el('div', { class: 'tshelf' })
    const paint = () => {
      const l = held()
      list.replaceChildren(...(l.length ? l.map(x => {
        const n = el('div', { class: 'tfile st', title: x.path + '\nDrag it into any app' }, el('span', { class: 'tfico' }, (x.name.split('.').pop() || '').slice(0, 4).toUpperCase() || glyph(TG.file)), el('span', { class: 'tfname' }, x.name), btn(TG.x, 'Let it go', () => { ctx.keep({ islandShelf: held().filter(y => y.path !== x.path) }); paint(); ctx.resized?.() }))
        n.addEventListener('pointerdown', e => dragOut(e, n, x))
        return n
      }) : [none('Drop files here to hold them', 'Then drag them out into any app.')]))
    }
    paint(); shelfPaint = paint
    return { node: el('div', { class: 'tshelfw' }, list), h: () => held().length ? 24 + Math.min(4, Math.ceil(held().length / 2)) * 46 : 110 }
  }
  let shelfPaint = null
  function dragOut(e, n, x) {
    if (e.button !== 0 || e.target.closest('.tbtn')) return
    const x0 = e.clientX, y0 = e.clientY
    const mv = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return; end(); n.classList.add('out'); ask('files.dragout', { items: [x.path] }, 120000).then(r => { n.classList.remove('out'); if (r.ok && r.data?.moved) { ctx.keep({ islandShelf: held().filter(y => y.path !== x.path) }); shelfPaint?.() } }) } /* Windows' own drag takes it from here, into any app */
    const end = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', end, true) }
    addEventListener('pointermove', mv, true); addEventListener('pointerup', end, true)
  }
  /* files dropped on the island: the window reads their real paths (Workstation.cs: drop.paths) */
  const dropWait = new Map()
  hear('drop.paths', m => { const f = dropWait.get(m.id); if (f) { dropWait.delete(m.id); f(m) } })
  function take(files) {
    const wv = window.chrome?.webview; if (!wv?.postMessageWithAdditionalObjects || !files?.length) { ctx.say?.('Files cannot be held here on this version of Windows\' web view.'); return }
    const id = 'isl-drop-' + Date.now().toString(36)
    dropWait.set(id, m => { const l = (m.paths ?? []).filter(p => typeof p === 'string' && p); if (!l.length) return; const now = held().filter(x => !l.includes(x.path)); ctx.keep({ islandShelf: [...now, ...l.map(p => ({ path: p, name: p.split(/[\\/]/).pop() || p, at: Date.now() }))].slice(-24) }); shelfPaint?.(); ctx.resized?.() })
    setTimeout(() => dropWait.delete(id), 5000)
    try { wv.postMessageWithAdditionalObjects('H' + JSON.stringify({ t: 'drop.paths', id }), files) } catch { dropWait.delete(id) }
  }

  // ---------------------------------------------------------------- apps
  function apps() {
    const keys = [...document.querySelectorAll('#shelf3d .pin3d')]
    const grid = el('div', { class: 'tapps' }, ...(keys.length ? keys.slice(0, 12).map(k => el('button', { class: 'tapp st', type: 'button', title: k.dataset.name || 'App', onclick: () => k.click() }, k.dataset.icon ? el('img', { src: k.dataset.icon, alt: '' }) : el('i', {}, (k.dataset.name || '?').slice(0, 1)), el('small', {}, (k.dataset.name || '').split(' · ')[0]))) : [none('No pinned apps', 'Pin apps to the 3D bar and they show here.')]))
    return { node: grid, h: () => keys.length > 6 ? 196 : 112 }
  }

  try { localStorage.removeItem('island.timer') } catch { } /* the timer tab is gone: its saved countdown too */
  return { volume, tasks, clip, shelf, apps, take }
}
