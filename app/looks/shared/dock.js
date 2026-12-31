// Panels inside the desktop, all drawn here as the same glass: a program's own window (Blender, the Godot editor... Dock.cs), Discord (Discord.cs) and
// the desktop's own web browser (Browser.cs; its tabs, address bar, start view and downloads strip are browser.js, built on the same panel()).
// An app: the engine asks with {t:'dock.ask', pid, mode, name}; the window docks it on the right with the desktop moved over ('side'), over the
// whole desktop ('full'), or gives it back ('off'), and tells every change as {t:'dock', pid, mode, name, on, why, exe, title, veil, ms, rect, inner,
// area, free, round} (rects in device pixels from the page's top left). Discord is asked with {t:'discord', on | mode | room | focus | quit} and told
// the same way as {t:'discord.dock', ...}. When both are up they sit side by side, Discord on the far right.
// Here: the glass panel round each. Its header holds the name and icon, what Tiffany is doing in it, a small Ask box and the ways out; the window
// itself sits in the hole below it (it draws above the page, so nothing here may sit where it is: the header's menu opens inside the header).
// The Ask box opens Tiffany's column (studio/ai.js) beside it, and the window makes room ({t:'dock.room', w}, {t:'discord', room}). Beside the
// desktop, the desktop keeps only its own part of the screen: innerWidth says so, so every look lays itself out there as it did when the page was narrower.
// Discord's Tiffany reads the open channel only when asked (her buttons here, or a chat): the engine's {t:'discord.do'} passes through here to the window.
import { on, emit, host, engine, el } from './link.js'
import { aiPanel } from './studio/ai.js'
import { browserPane } from './browser.js'
const NS = 'http://www.w3.org/2000/svg'
const ico = (d, box = 16) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${box} ${box}`); s.setAttribute('aria-hidden', 'true'); for (const x of d.split('|')) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', x); s.append(p) } return s }
const ICON = { dside: 'M2.5 3.5h11v9h-11z|M9.5 3.5v9', dfull: 'M2.5 6V2.5H6|M10 2.5h3.5V6|M13.5 10v3.5H10|M6 13.5H2.5V10', dshut: 'M4.5 4.5l7 7|M11.5 4.5l-7 7', more: 'M4.5 6.5L8 10l3.5-3.5', dmenu: 'M3.7 8h.01|M8 8h.01|M12.3 8h.01', dquit: 'M8 2.7v4.6|M5 4.7a4.6 4.6 0 1 0 6 0', dout: 'M9.2 3h3.8v3.8|M13 3L7.6 8.4|M11.4 9.6v3.4H3V4.6h3.4', dimp: 'M8 2.6v7|M5.2 6.8L8 9.6l2.8-2.8|M3 11v2.4h10V11', ddid: 'M3 4.2h.01|M3 8h.01|M3 11.8h.01|M5.8 4.2h7.2|M5.8 8h7.2|M5.8 11.8h4.6' }
/* Discord's mark, for its header (a 24-unit box) */
const CLYDE = 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z'
const STUDIO = n => /blender/i.test(n ?? '') ? 'blender' : /godot/i.test(n ?? '') ? 'godot' : null
const COL = 340 /* Tiffany's column beside the window, in CSS pixels (the window is made that much narrower) */
export function docks(S) {
  const icons = S.icons ??= new Map(), ais = {}, panes = []; let free = 0, seam = '', dragging = false, laid = 0, late = 0
  try { Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => free || document.documentElement.clientWidth }) } catch {} /* beside a panel the desktop is only its own part wide */
  /* the desktop keeps what every panel leaves: none of it if one fills the screen. While an edge is dragged its picture follows at once, but laying
     everything in it out again is the slow part: that happens a few times a second, and once more when you let go */
  const CALM = 110
  function settle() {
    const k = devicePixelRatio || 1, b = document.body.classList, live = panes.filter(p => p.st.on && p.st.rect), full = live.some(p => p.st.mode === 'full'), side = live.length > 0 && !full
    const fs = live.map(p => p.st.free).filter(v => v > 0), nf = side && fs.length ? Math.min(...fs) / k : 0, turned = b.contains('docked') !== side || b.contains('dockfull') !== full, right = nf ? document.documentElement.clientWidth - nf + 'px' : '0px'
    if (seam !== nf + right) { seam = nf + right; document.body.style.setProperty('--dfree', nf ? nf + 'px' : '100%'); document.body.style.setProperty('--dright', right) }
    b.toggle('docked', side); b.toggle('dockfull', full); b.toggle('dockon', live.length > 0); b.toggle('dockbusy', panes.some(p => p.st.busy))
    const wait = nf !== free && dragging && !turned ? CALM - (performance.now() - laid) : 0; if (wait > 0) { late ||= setTimeout(() => { late = 0; settle() }, wait); return }
    clearTimeout(late); late = 0; if (nf === free && !turned) return; free = nf; laid = performance.now(); dispatchEvent(new Event('resize')) /* the desktop lays itself out in what it keeps: its panels glide there */
  }
  /* one glass panel. o: id, label, ask(mode), shut(), focus(), room(w), what(name) -> whose Tiffany, mark() -> its picture, menu: [[words, fn, icon]], words.
     The browser adds: title (its tabs, in place of the name), bar (a second row under the header), foot (a strip under the hole), hole (its own views
     inside the hole, for when no page is showing there), side (above Tiffany in her column) and lay(g, m) (told where the hole is, to place those) */
  function panel(o) {
    const st = { on: false, mode: 'off', pid: 0, name: '', busy: false }
    let shown = false, out = 0, open = false, app = null, ai = null, done = 0, shutMenu = 0, note = '', noteEnd = 0
    const btn = (k, title, fn) => el('button', { type: 'button', class: 'db ' + k, title, 'aria-label': title, onclick: fn }, ico(ICON[k]))
    const pic = el('div', { class: 'dpic', 'aria-hidden': 'true' }), nm = el('b', { class: 'dname' }), sub = el('small', { class: 'dsub' })
    const chip = el('div', { class: 'dchip', role: 'status', hidden: true }, el('i'), el('span'))
    const text = el('input', { class: 'dtext', type: 'text', placeholder: 'Ask Tiffany…', enterkeyhint: 'send', autocomplete: 'off', spellcheck: false,
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (open && !text.value) fold(false); text.blur(); o.focus() } } })
    const more = el('button', { type: 'button', class: 'dmore', title: 'Steps and replies', 'aria-label': 'Steps and replies', 'aria-expanded': 'false', onclick: () => fold(!open) }, ico(ICON.more))
    const box = el('div', { class: 'dask', onpointerdown: e => { if (e.target === box || e.target.tagName === 'I') { e.preventDefault(); text.focus() } } }, el('i', { class: 'dorb' }), text, more)
    const side = btn('dside', 'Beside the desktop', () => o.ask('side')), full = btn('dfull', 'Fill the screen', () => o.ask('full')), shut = btn('dshut', o.words?.shut ?? 'Close', () => o.shut())
    /* the header's menu: it opens inside the header, sliding in beside the buttons (below the header is the window, which draws over anything here) */
    const items = (o.menu ?? []).map(([words, fn, k]) => el('button', { type: 'button', role: 'menuitem', class: 'dmi ' + (k ?? ''), tabindex: -1, title: o.words?.[k] ?? words, onclick: () => { menu(false); fn() } }, ...(ICON[k] ? [ico(ICON[k])] : []), el('span', {}, words)))
    const list = items.length ? el('div', { class: 'dmenu', role: 'menu', 'aria-label': (o.label || '') + ' menu' }, items) : null
    const dots = list ? el('button', { type: 'button', class: 'db dmenub', title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => menu(!pane.classList.contains('menu')) }, ico(ICON.dmenu)) : null
    const head = el('header', { class: 'dhead', ondblclick: e => { if (!e.target.closest('button,input,.dask,.dmenu,[role=tab]')) o.ask(st.mode === 'full' ? 'side' : 'full') } }, pic, o.title ?? el('div', { class: 'dtitle' }, nm, sub), chip, o.title ? null : el('div', { class: 'dgap' }), box, list, el('div', { class: 'dbtns' }, dots, side, full, shut))
    const veil = el('div', { class: 'dveil' }, el('i'), el('span'))
    const hole = el('div', { class: 'dhole', onclick: e => { if (e.target === hole || e.target === veil) o.focus() } }, o.hole, veil), col = el('div', { class: 'dcol' }, o.side)
    /* the panel's left edge: drag it to make the panel wider or narrower (double-click: its usual width; arrow keys too). The window lays it out and
       says it can (resize in what it tells); the width is kept here, in CSS pixels, without Tiffany's column */
    const WIDE = 'panelWide.' + o.wide, wide = (w, live) => host({ t: 'dock.wide', id: o.wide, w: Math.round(w), live: !!live }), keepWide = w => { try { if (w) localStorage.setItem(WIDE, Math.round(w)); else localStorage.removeItem(WIDE) } catch {} }
    const now = () => st.area ? st.area.w / (devicePixelRatio || 1) - (st.room ? st.room + 10 : 0) : 0, set = w => { w = Math.max(360, w); keepWide(w); wide(w) }
    /* one width a frame, and the next only once the window has answered the last (or took too long): widths never queue up behind the hand */
    let drag = null, tick = 0; const next = () => { if (!tick) tick = requestAnimationFrame(push) }
    function push() { tick = 0; if (!drag || !drag.moved || Math.round(drag.w) === drag.sent) return; if (drag.asked && performance.now() - drag.asked < 120) return next(); drag.sent = Math.round(drag.w); drag.asked = performance.now(); wide(drag.w, true) }
    const moveDrag = e => { if (!drag) return; if (e.buttons === 0) { endDrag(); return } if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return; drag.moved = true; drag.w = Math.max(360, drag.from + drag.x - e.clientX); next() }
    const ends = ['pointerup', 'pointercancel', 'blur'], endDrag = () => { if (!drag) return; const d = drag; drag = null; removeEventListener('pointermove', moveDrag, true); for (const t of ends) removeEventListener(t, endDrag, true); cancelAnimationFrame(tick); tick = 0; dragging = false; grip.classList.remove('on'); pane.classList.remove('drag'); settle(); if (d.moved) set(d.w); else wide(d.kept) }
    const grip = el('div', { class: 'dgrip', role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Resize ' + (o.label || 'panel'), title: 'Drag to resize. Double-click for the usual width.',
      onpointerdown: e => { if (e.button || !st.area) return; e.preventDefault(); let kept = 0; try { kept = +localStorage.getItem(WIDE) || 0 } catch {} drag = { x: e.clientX, from: now(), w: now(), moved: false, kept, sent: 0, asked: 0 }; dragging = true; pane.classList.add('drag'); try { grip.setPointerCapture(e.pointerId) } catch {} addEventListener('pointermove', moveDrag, true); for (const t of ends) addEventListener(t, endDrag, true); grip.classList.add('on') }, /* followed over the whole page, and the capture keeps it coming over the windows on top */
      ondblclick: () => { keepWide(0); wide(0) },
      onkeydown: e => { const by = e.key === 'ArrowLeft' ? 40 : e.key === 'ArrowRight' ? -40 : 0; if (by && now()) { e.preventDefault(); set(now() + by) } } }, el('i'))
    try { const w = +localStorage.getItem(WIDE); if (w > 0) wide(w) } catch {}
    const pane = el('section', { id: o.id, class: 'dockpane' + (o.kind ? ' ' + o.kind : ''), 'aria-label': o.label, hidden: true }, el('div', { class: 'dedge' }), head, o.bar, hole, o.foot, col, grip); document.body.append(pane)
    function menu(v) { if (!list) return; clearTimeout(shutMenu); pane.classList.toggle('menu', v); dots.setAttribute('aria-expanded', v); items.forEach(b => { b.tabIndex = v ? 0 : -1 }); if (v) { shutMenu = setTimeout(() => menu(false), 6000); requestAnimationFrame(() => items[0].focus({ preventScroll: true })) } }
    if (list) { pane.addEventListener('keydown', e => { if (e.key === 'Escape' && pane.classList.contains('menu')) { e.stopPropagation(); menu(false); dots.focus() } }); addEventListener('pointerdown', e => { if (pane.classList.contains('menu') && !list.contains(e.target) && !dots.contains(e.target)) menu(false) }, true) }
    const put = (n, x, y, w, h) => { const s = n.style; s.left = x + 'px'; s.top = y + 'px'; s.width = Math.max(0, w) + 'px'; s.height = Math.max(0, h) + 'px' }
    const face = () => { const m = o.mark?.(), p = !m && st.exe && icons.get(st.exe), k = (st.name || '?').trim()[0]?.toUpperCase() ?? '?'; for (const n of [pic, veil.firstChild]) n.replaceChildren(m ? m.cloneNode(true) : p ? el('img', { src: p, alt: '' }) : el('b', {}, k)); if (!m && st.exe && !icons.has(st.exe)) { icons.set(st.exe, null); host({ t: 'icon', path: st.exe }) } }
    on('icon', m => { if (m.path && m.path === st.exe) { if (m.data) icons.set(m.path, m.data); face() } })
    /* Tiffany's column: the studio's own conversation, opened from the Ask box. Its own input is hidden: the Ask box is the one */
    function fold(v) { if (!ai) v = false; if (v === open) return; open = v; more.setAttribute('aria-expanded', v); pane.classList.toggle('asking', v); pane.classList.remove('news'); if (v) { ai.fold(false); ai.recall() } o.room(v ? COL : 0) }
    function send() { const t = text.value.trim(); if (!t || !ai) return; text.value = ''; ai.ask(t); fold(true) }
    /* the chip: what Tiffany is doing; a calm note (no beat) stays for its time, and comes back once she is done */
    function busy(t, calm) { if (!t && note && Date.now() < noteEnd) { t = note; calm = true } chip.hidden = !t; if (t) chip.lastChild.textContent = t; chip.classList.toggle('calm', !!calm); st.busy = !!t && !calm; pane.classList.toggle('busy', st.busy); settle() }
    on('studio.busy', m => { if (app && m.app === app) { clearTimeout(done); busy(m.on ? m.text || 'Tiffany is working…' : '') } })
    on('studio.reply', m => { if (!app || m.app !== app) return; const run = (m.steps ?? []).find(s => s.state === 'run'); clearTimeout(done); if (!m.done) busy('Tiffany · ' + (run?.label ?? 'thinking…')); else { busy('Tiffany · done'); done = setTimeout(() => busy(''), 1600) } if (!open && m.text) pane.classList.add('news') })
    function studio(name) {
      const k = o.what(name); if (k === app) return; app = k; ai = k ? ais[k] ??= aiPanel({ el, engine, on, app: k, fill: t => { text.value = t; text.focus(); text.setSelectionRange(t.length, t.length) } }) : null; col.replaceChildren(...(ai ? [ai.node] : [])); box.hidden = !ai; busy('')
      if (ai && !ai.node.dataset.dk) { ai.node.dataset.dk = '1'; ai.node.addEventListener('fold', e => { if (e.detail && open) fold(false) }) } text.placeholder = o.words?.ask ?? 'Ask Tiffany to… in ' + (name || 'the app')
      if (o.side) col.prepend(o.side)
    }
    function lay(m) {
      const k = devicePixelRatio || 1, r = m.rect, n = m.inner, x = (n.x - r.x) / k, y = (n.y - r.y) / k, w = n.w / k, h = n.h / k, W = r.w / k, H = r.h / k
      pane.style.setProperty('--dms', (m.ms ?? 300) + 'ms'); pane.style.setProperty('--hh', y + 'px'); pane.style.setProperty('--hr', (m.round ?? 10) + 'px'); put(pane, r.x / k, r.y / k, W, H); put(hole, x, y, w, h)
      const cx = x + w + x; put(col, cx, y, W - cx - x, h); col.style.visibility = m.room ? '' : 'hidden'; o.lay?.({ x, y, w, h, W, H, foot: m.foot ?? 0 }, m)
    }
    function tell(m) {
      const was = st.on; Object.assign(st, m); if (drag) drag.asked = 0; if (was && !m.on && app) engine({ t: 'studio.stop', app, closed: true }) /* you closed the app: its Tiffany stops, finished or not */; const f = !!m.on && m.mode === 'full'
      if (m.on && m.rect) {
        clearTimeout(out); studio(m.name); nm.textContent = m.name || ''; sub.textContent = m.title && m.title !== m.name ? m.title : ''; sub.title = m.title || ''; face()
        veil.lastChild.textContent = 'Opening ' + (m.name || 'the app'); pane.classList.toggle('veil', !!m.veil); pane.classList.toggle('full', f); pane.classList.toggle('sizes', !!m.resize && !f)
        if (!shown) { pane.classList.add('still'); pane.classList.remove('show'); pane.hidden = false; lay(m); void pane.offsetWidth; pane.classList.remove('still'); requestAnimationFrame(() => pane.classList.add('show')); shown = true } else lay(m)
        if (!m.room && open) { open = false; pane.classList.remove('asking'); more.setAttribute('aria-expanded', 'false') }
      } else if (shown) { shown = false; menu(false); pane.classList.remove('show', 'asking', 'news'); open = false; more.setAttribute('aria-expanded', 'false'); if (document.activeElement && pane.contains(document.activeElement)) document.activeElement.blur(); out = setTimeout(() => { pane.hidden = true }, (m.ms ?? 300) + 40); note = ''; busy('') }
      side.setAttribute('aria-pressed', !!m.on && m.mode === 'side'); full.setAttribute('aria-pressed', f); settle()
    }
    chip.addEventListener('click', () => { if (ai) fold(true) }) /* what Tiffany is doing: her column, with her steps */
    const it = { st, tell, pane, items, open: () => { if (ai) fold(true) }, note: (t, ms) => { note = t; noteEnd = Date.now() + ms; clearTimeout(done); busy(t, true); done = setTimeout(() => { note = ''; busy('') }, ms) } }; panes.push(it); return it
  }

  /* a program's own window (Dock.cs). Close means close: the app quits the way it would if you closed its window (it still asks to save unsaved work) */
  const appPane = panel({ id: 'dockpane', wide: 'dock', label: 'Docked app', what: STUDIO,
    ask: mode => host({ t: 'dock', pid: appPane.st.pid, mode, name: appPane.st.name }), focus: () => host({ t: 'dock.focus' }), room: w => host({ t: 'dock.room', w }),
    shut: () => { const n = (appPane.st.name || '').toLowerCase(); if (/blender/.test(n)) engine({ t: 'blender.stop' }); else if (/godot/.test(n)) engine({ t: 'godot.stop' }); else host({ t: 'dock', pid: appPane.st.pid, mode: 'off', name: appPane.st.name }) } })
  S.dock = appPane.st
  on('dock.ask', m => { if (m.pid) host({ t: 'dock', pid: m.pid, mode: m.mode === 'full' || m.mode === 'off' ? m.mode : 'side', name: m.name || '' }) })
  on('dock', m => {
    const was = appPane.st.on, pm = appPane.st.mode; appPane.tell(m)
    if (!m.on && m.why === 'nowindow') emit({ t: 'toast', text: (m.name || 'The app') + ' did not open a window to dock' })
    if (was !== !!m.on || pm !== m.mode || m.why) engine({ t: 'dock.state', pid: m.pid, mode: m.mode, name: m.name, on: !!m.on, why: m.why || null }) /* so the engine (and the studio helpers) know where the app is */
  })

  /* Discord (Discord.cs): × only puts it away, so a call carries on and the count still comes; Quit Discord in the menu closes it fully */
  const discordPane = panel({ id: 'discordpane', wide: 'discord', kind: 'discord', label: 'Discord', what: () => 'discord', mark: () => ico(CLYDE, 24),
    ask: mode => host({ t: 'discord', mode }), focus: () => host({ t: 'discord', focus: true }), room: w => host({ t: 'discord', room: w }), shut: () => host({ t: 'discord', on: false }),
    menu: [['Quit Discord', () => host({ t: 'discord', quit: true }), 'dquit']], words: { shut: 'Put away (a call carries on)', dquit: 'Closes Discord fully. A call ends.', ask: 'Ask Tiffany about this channel…' } })
  S.discordPane = discordPane.st
  on('discord.dock', m => discordPane.tell(m))
  on('discord.drafted', () => discordPane.note('Draft ready · you press Enter to send', 9000))
  on('discord.do', m => host(m)) /* one of Tiffany's Discord tools (app/studio/discord.mjs): the window runs it and answers the engine itself */

  /* the desktop's own web browser (Browser.cs): its panel is browser.js, on the same panel() */
  S.browserPane = browserPane({ S, panel, ico, el, on, emit, host, engine })

  host({ t: 'dock', tell: true }); host({ t: 'discord', frame: true }); host({ t: 'browser', frame: true }) /* after a reload: what is docked now; and this page draws Discord's and the browser's panels */
  return { st: appPane.st, ask: (pid, mode, name) => host({ t: 'dock', pid, mode, name }) }
}
