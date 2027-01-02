// Workstation's own apps in windows of their own (the whole-desktop edition, src/AppWindow.cs): Files, Windows settings, Calculator, Clock,
// the snip's picture viewer, and the others that replace what needs Explorer as they come. Each is a normal window: in front, a key on the 3D bar, in Alt+Tab, minimise,
// maximise, resize, snap (Win+arrows), several at once, its size and place remembered. Its page is app.html?app=<name> (apppage.js).
//
// OPENING ONE, from any page module:
//     import { openApp } from './appwin.js'
//     openApp('files', { target: { path: 'C:\\Users' } })        a new Files window there (Explorer's way: every folder opened is a new window)
//     openApp('settings', { page: 'display' }, { reuse: true })  the Settings window comes forward on Display (a new one if none is open)
//     openApp('calc'); openApp('clock', { tab: 'alarms' }); openApp('snip', { pic: { path, name, folder }, mark: true })
//   It returns true when a window is opening. It returns false when this Workstation has no app windows (the Alongside edition, which has
//   Explorer; Workstation.exe started with --apps-on-desk; a page not told yet) or the app is not in APPS below: then do what you did before,
//   e.g. draw it on the page. appWindows() says which it will be, once the host has said so ({t:'shell', apps:true}).
//   A window's own page can open another app the same way (Files opening Settings, say).
//
// ADDING AN APP: one entry in APPS below, and a module whose mount function draws it:
//     export function mount({ root, args, S, title, close, toast, state }) { ...; return { again(args) { ... } } }
//       root        the element to draw into: it fills the window under the title bar (the title bar is the window's own: icon, title,
//                   minimise, maximise, close; nothing to draw for it)
//       args        what openApp was given (an object; it goes through JSON)
//       S           { app, look, prefs, screen: 0 }: prefs are the person's settings, kept up to date ('engine' and 'prefs.sync')
//       title(text) the window's title, for Alt+Tab and the bar's key: title('Display') shows as "Display - Settings"
//       close()     closes the window; toast(text) shows a short note in it; state { max, active } is kept up to date
//       ask(what, o) a request for the shell core ({t:'shell.do'}), answered to this window: a promise of { ok, data, error }
//       resize(w, h) the page's new size in page pixels (Calculator's modes): the window follows unless maximised
//     again(args) takes new args when openApp(..., { reuse: true }) finds the window already open (or when the first ones were still loading).
//   The page talks to the engine and the host as every page does (link.js: engine(), host(), on()); its requests for the shell core
//   ({t:'shell.do', id, ...}) are answered to it alone. It hears 'engine', 'prefs.sync', 'shell', 'shell.ev' and 'power' from the host;
//   name any other message type every page hears in hear: [...] (e.g. 'apps', 'voices'). The desktop's toasts are never sent to it.
//   An entry: name (on the title bar and the bar's key), icon (an SVG: the title bar, the bar's key, Alt+Tab), size [w, h] and min [w, h] in
//   page pixels, reuse (openApp brings the open window forward unless told { reuse: false }), hear, load: () => the module's mount function.
import { host, engine, on } from './link.js'
import { OWN_APPS } from './own.js' /* Sticky notes, Sound recorder, Camera, Photos, Music, Videos */

const FOLDER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0ae38"/><stop offset="1" stop-color="#d48a1c"/></linearGradient><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffdb74"/><stop offset="1" stop-color="#f5b43a"/></linearGradient></defs><path d="M5 15.5A5.5 5.5 0 0 1 10.5 10h13.2a5.5 5.5 0 0 1 3.9 1.6L32 16h21.5a5.5 5.5 0 0 1 5.5 5.5v26a5.5 5.5 0 0 1-5.5 5.5h-43A5.5 5.5 0 0 1 5 47.5z" fill="url(#b)"/><path d="M5 26a5.5 5.5 0 0 1 5.5-5.5h43A5.5 5.5 0 0 1 59 26v21.5a5.5 5.5 0 0 1-5.5 5.5h-43A5.5 5.5 0 0 1 5 47.5z" fill="url(#f)"/><path d="M10.5 22.2h43a3.8 3.8 0 0 1 3.8 3.8" fill="none" stroke="#fff6cf" stroke-opacity=".75" stroke-width="1.6" stroke-linecap="round"/></svg>'

const GEAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8dbaff"/><stop offset="1" stop-color="#3f6fd8"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="15" fill="#1b2233"/><path fill="url(#g)" fill-rule="evenodd" d="M28.6 13h6.8l1.2 6.1a16 16 0 0 1 4.3 2.5l5.9-2 3.4 5.9-4.7 4.1a16 16 0 0 1 0 5l4.7 4.1-3.4 5.9-5.9-2a16 16 0 0 1-4.3 2.5L35.4 51h-6.8l-1.2-6.1a16 16 0 0 1-4.3-2.5l-5.9 2-3.4-5.9 4.7-4.1a16 16 0 0 1 0-5l-4.7-4.1 3.4-5.9 5.9 2a16 16 0 0 1 4.3-2.5zM32 25.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z"/></svg>'
const CALC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="10" y="4" width="44" height="56" rx="10" fill="#1f2636"/><rect x="16" y="10" width="32" height="12" rx="3" fill="#9fd2ff"/><g fill="#3a4560"><rect x="16" y="27" width="8" height="7" rx="2"/><rect x="28" y="27" width="8" height="7" rx="2"/><rect x="40" y="27" width="8" height="7" rx="2"/><rect x="16" y="38" width="8" height="7" rx="2"/><rect x="28" y="38" width="8" height="7" rx="2"/><rect x="16" y="49" width="8" height="6" rx="2"/><rect x="28" y="49" width="8" height="6" rx="2"/></g><rect x="40" y="38" width="8" height="17" rx="2" fill="#5b9bff"/></svg>'
const CLOCK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="#1f2636"/><circle cx="32" cy="32" r="22" fill="#eef1f7"/><g stroke="#1f2636" stroke-width="3.4" stroke-linecap="round"><path d="M32 32V17"/><path d="M32 32l9 6"/></g><circle cx="32" cy="32" r="2.6" fill="#ff6464"/></svg>'
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="10" width="52" height="44" rx="9" fill="#1f2636"/><rect x="11" y="15" width="42" height="34" rx="5" fill="#3f6fd8"/><path d="M11 43l12-12 9 9 7-6 14 12v3H11z" fill="#9fd2ff"/><circle cx="42" cy="24" r="4.5" fill="#ffd23f"/></svg>'
const sheet = href => { if (!document.querySelector(`link[href="${href}"]`)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href })) }

/* Windows settings (winset.js): one window, brought forward on the page asked for */
async function settingsApp() {
  const { winSettings } = await import('./winset.js')
  return ({ root, args, title }) => {
    sheet(new URL('./winset.css', import.meta.url).href)
    const made = winSettings({ root, page: typeof args.page === 'string' ? args.page : 'display' })
    const name = () => { const t = root.querySelector('.ws-tab[aria-current=page]'); title((t?.querySelector('b') ?? t?.firstChild)?.textContent?.trim() ?? '') }
    new MutationObserver(name).observe(root.querySelector('.ws-nav') ?? root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] }); name() /* its list of pages is drawn again on every move */
    return { again: a => { if (typeof a.page === 'string' && a.page !== made.page) made.go(a.page) } }
  }
}
/* Calculator and Clock (tools.js mountTool): the same module as on the desktop, filling the window */
const toolApp = tool => async () => {
  const { mountTool } = await import('./tools.js')
  return async ({ root, args, S, toast, ask, resize }) => {
    const mod = await mountTool(tool, root, { S, engine, toast, ask, hear: f => on('shell.ev', m => { if (/^clock\./.test(m.ev ?? '')) f(m.ev, m.data ?? {}) }) })
    if (args.tab) mod.show?.(args.tab)
    root.addEventListener('twinsize', e => { const d = e.detail ?? {}; if (d.w > 0 && d.h > 0) resize(d.w, d.h) }) /* Calculator's modes are different sizes */
    return { again: a => { if (a.tab) mod.show?.(a.tab) } }
  }
}
/* the snip's picture, big, with its pen (tools.js snipView): a window per picture */
async function snipApp() {
  const { snipView } = await import('./tools.js')
  return async ({ root, args, toast, title, close, ask }) => {
    sheet(new URL('./tools.css', import.meta.url).href); const pic = args.pic ?? {}; title(pic.name ?? '')
    const v = await snipView(pic, !!args.mark, { ask, toast, browse: p => openApp('files', { target: { path: p } }), root, done: close })
    if (!v) root.replaceChildren(Object.assign(document.createElement('div'), { className: 'appfail', textContent: 'The picture could not be shown.' }))
    return {}
  }
}

export const APPS = {
  files: { name: 'Files', icon: FOLDER, size: [1180, 740], min: [520, 360], reuse: false, load: async () => (await import('./fileswin.js')).filesApp },
  settings: { name: 'Windows settings', icon: GEAR, size: [1100, 720], min: [640, 440], reuse: true, load: settingsApp },
  calc: { name: 'Calculator', icon: CALC, size: [344, 560], min: [300, 440], reuse: true, load: toolApp('calc') },
  clock: { name: 'Clock', icon: CLOCK, size: [480, 640], min: [380, 480], reuse: true, load: toolApp('clock') },
  snip: { name: 'Snip', icon: PICTURE, size: [1100, 760], min: [480, 360], reuse: false, load: snipApp },
  ...OWN_APPS,
}

let can = null
on('shell', m => { if ('apps' in m) can = !!m.apps })
/// true once the host has said apps open in windows of their own
export const appWindows = () => !!can
const extra = () => window.__wsApps && typeof window.__wsApps === 'object' ? window.__wsApps : {} /* checks only (tests/shell-appwin-page-test.mjs): a tiny app of their own */
export const appDef = app => typeof app !== 'string' ? null : Object.hasOwn(APPS, app) ? APPS[app] : Object.hasOwn(extra(), app) ? extra()[app] : null
export function openApp(app, args = {}, o = {}) {
  const d = appDef(app); if (!d || !can) return false
  host({ t: 'app.open', app, args: args && typeof args === 'object' ? args : {}, reuse: o.reuse ?? !!d.reuse, name: d.name, size: d.size, min: d.min })
  return true
}
window.__openApp = openApp /* for parts that load without importing (and checks) */
