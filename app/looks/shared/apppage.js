// The page of an app window (src/AppWindow.cs; app.html?app=<name>&look=<look>): one of Workstation's apps on its own, filling the window
// under the title bar the window draws itself. It tells its window it is ready (and what news it wants), takes what to open ({t:'app.args'},
// again whenever the window is reused), and tells its window its title and icon (app.title, app.icon). The app itself is a module named in
// appwin.js's list, which says how to write one.
import { appDef } from './appwin.js'
import { host, on, hear, el } from './link.js'
import { glassLayer } from './glassart.js'

const at = new URLSearchParams(location.search), id = at.get('app') ?? '', def = appDef(id)
const S = { app: id, look: at.get('look') || 'jarvis', prefs: {}, screen: 0, screens: 1, appwin: true }, state = { max: false, active: true }
window.__ws = S
if (/^[a-z][a-z0-9-]{0,31}$/.test(id)) document.body.classList.add('app-' + id)
const root = el('main', { id: 'approot' }), note = el('div', { id: 'toast', role: 'status', hidden: true })
document.body.append(root, note)
// the glass's motif for each small app (glassart.js), and its own accent: Calculator a prism grid, Clock rings round a dial, Sticky notes paper
// fibres, Sound recorder a level meter, Camera a lens's iris, Photos bokeh, Music waveform ribbons, Videos film grain. It lies under the app
// (#appglass), painted once for the window's size, turned a little by the hand over the page; Files and Windows settings draw their own
const ART = { calc: ['prism', '#4fc3ff'], clock: ['rings', '#ffb347'], stickies: ['fibres', '#ffd257'], recorder: ['bars', '#ff6b6b'], camera: ['iris', '#8fb8ff'], photos: ['bokeh', '#ff8fb1'], music: ['waves', '#d07bff'], video: ['grain', '#ff7a45'] }
if (Object.hasOwn(ART, id)) {
  const [motif, accent] = ART[id], g = el('div', { id: 'appglass', 'aria-hidden': 'true' }); document.body.classList.add('app-art'); document.body.style.setProperty('--e3', accent); document.body.style.setProperty('--ga', accent)
  document.body.prepend(g); glassLayer(g, motif, { pointer: document.documentElement, edge: 16 }).el.classList.add('gxa-flat')
}

// the person's settings: Less motion, larger text, OLED black (as settings.js applies them on the desktop)
const comfort = () => { const p = S.prefs ?? {}, B = document.body.classList; B.toggle('still', !!p.calm); B.toggle('lessmotion', !!p.calm); B.toggle('big', !!p.big); B.toggle('oled', p.oled !== false); const k = +p.glassTint; document.documentElement.style.setProperty('--glass-k', String(p.glassTint == null || !Number.isFinite(k) ? 1 : Math.min(2, Math.max(0, k)))) /* Glass tint from Settings > Look */ }
on('engine', m => { if (m.prefs) { S.prefs = { ...S.prefs, ...m.prefs }; comfort() } })
on('prefs.sync', m => { S.prefs = { ...S.prefs, ...(m.prefs ?? {}) }; comfort() })
on('app.state', m => { if ('max' in m) state.max = !!m.max; if ('active' in m) state.active = !!m.active; if (m.glass) { document.documentElement.classList.add('glass'); document.body.classList.add('glass') } /* true glass (AppWindow.cs Glass, Files): Windows' Acrylic behind a see-through page */ document.body.classList.toggle('inactive', !state.active); document.body.classList.toggle('max', state.max) })
comfort()

// a short note in this window: the app's own (emit({t:'toast'}) or toast()); the desktop's are never sent here
let fade = 0; const toast = t => { const s = String(t ?? '').trim(); note.textContent = s; note.hidden = !s; clearTimeout(fade); fade = setTimeout(() => { note.hidden = true }, 6000) }
on('toast', m => toast(m.text))
on('restyle', () => { for (const l of document.querySelectorAll('link[rel=stylesheet]')) l.href = l.href.replace(/\?.*$/, '') + '?v=' + Date.now() }) /* a change to the look's styles lands in an open app window too, in place (the desktop's page does the same: app.js) */

const name = def?.name ?? 'Workstation'
const title = t => { const s = String(t ?? '').trim(), full = !s || s === name ? name : `${s} - ${name}`; if (document.title === full) return; document.title = full; host({ t: 'app.title', text: full }) }
const close = () => host({ t: 'app.close' })
const resize = (w, h) => { if (w > 0 && h > 0) host({ t: 'app.size', w: Math.round(w), h: Math.round(h) }) }
let cseq = 0; const asked = new Map(); on('shell.re', m => { const f = asked.get(m.id); if (f) { asked.delete(m.id); f(m) } })
const askCore = (what, o = {}) => new Promise(ok => { const id = 'app' + ++cseq; asked.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (asked.delete(id)) ok({ ok: false, error: 'The desktop\'s shell did not answer.' }) }, 30000) })
addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'w' && !e.defaultPrevented) { e.preventDefault(); close() } }) /* Ctrl+W closes the window, as in Explorer */
addEventListener('contextmenu', e => { if (!e.target.closest?.('input,textarea,[contenteditable]:not([contenteditable=false]),.thread')) e.preventDefault() }) /* never the browser's own right-click menu (Back, Refresh, Save as, Print...: Refresh or Back took the app away) anywhere an app has no menu of its own; only in a box you type in (cut, copy, paste), as on the desktop's page (app.js) */

// the app: loaded once, given the first args; later ones (a reused window) go to its again()
let app = null, loading = false; const queue = []
on('app.args', async m => {
  const args = m.args && typeof m.args === 'object' && !Array.isArray(m.args) ? m.args : {}
  if (app) return app.again?.(args)
  queue.push(args); if (loading) return; loading = true
  try { const mount = await def.load(); app = (await mount({ root, args: queue.shift(), S, title, close, toast, state, ask: askCore, resize })) ?? {} }
  catch (e) { app = {}; root.replaceChildren(el('div', { class: 'appfail' }, el('b', {}, name + ' could not start'), el('p', {}, String(e?.message ?? e)))) }
  for (const a of queue.splice(0)) app.again?.(a)
})

if (!def) { app = {}; root.replaceChildren(el('div', { class: 'appfail' }, el('b', {}, 'This app is not part of this Workstation'), el('p', {}, 'Update Workstation, or open it from the desktop.'))) } /* never a blank window */

// its icon, drawn from the app's SVG: the window's title bar, Alt+Tab and the bar's key
async function icon(svg, n = 64) { const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await img.decode(); const c = el('canvas', { width: n, height: n }); c.getContext('2d').drawImage(img, 0, 0, n, n); return c.toDataURL('image/png') }
if (def?.icon) icon(def.icon).then(png => host({ t: 'app.icon', png })).catch(() => {})
hear(); host({ t: 'ready', hear: [...(Array.isArray(def?.hear) ? def.hear : []), 'restyle'] }); title('')
window.__app = { get id() { return id }, get loaded() { return !!app }, state, S }
