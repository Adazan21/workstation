// Look changes land without reloading the desktop window. Styles still swap in place (app.js, restyle). Anything else loads a fresh copy of
// the page in a frame, unseen and untouchable while it starts; once it is up and has drawn, it fades in over the page you were using, and
// that page goes to sleep (the window's own first page) or goes away (an earlier copy). The window itself stays, so nothing flashes.
//   Kept across: what you typed in the box (and where the cursor was), the open chat, the part you were in, and the keyboard.
//   Never blank: a copy that breaks while starting (its script never ran to the end) is dropped after 15 s and the page you see stays.
//   Nothing left behind: a copy that goes stops listening (link.js, pagehide), so only one page ever hears the engine.
//   An old window (its first page started before this hot.js, so its own hot.js is the one before) still drives the swaps: a copy it makes
//   does the rest itself (oldTop below), so even then nothing can be clicked while it starts, it shows only once ready, and no ghost stays.
import { host } from './link.js'
const framed = window !== window.top
const origin = location.origin

/// the page you are using now: the newest copy, or this window's own page
const liveWin = () => { try { return document.getElementById('hot')?.contentWindow ?? window } catch { return window } }

/// what must survive a fresh copy, kept where the fresh copy looks for it (app.js reads draft and back as it starts)
export function keepDraft() {
  try {
    const w = liveWin(), s = w.document?.getElementById('say'), S = w.__ws
    if (s?.value) sessionStorage.draft = s.value; else delete sessionStorage.draft
    if (S?.focus === 'chat' && S.chat) sessionStorage.back = S.chat; else delete sessionStorage.back
  } catch {}
}

/// start the page over in place: from a copy in a frame, the window's own page does it
export function softReload() {
  if (framed) { try { top.postMessage({ t: 'hot.swap' }, origin) } catch { location.reload() } return }
  swap()
}

/// the page's script ran to its end (app.js calls this last): a copy that never gets here is broken and is never shown
export function hotReady() { window.__hotRan = true; if (oldTop) fromOldTop() }

let pending = null, busy = false, again = false, stop = null

/// the page you were using (captured as a swap starts): the part, the open chat, Files, the typing bar
function stateOf(was) { try { const S = was.__ws, f = was.__files?.state; return { part: S?.focus, chat: S?.focus === 'chat' ? S.chat : null, files: f?.open && f.cur ? (f.cur.place ? { place: f.cur.place } : { path: f.cur.path }) : null, typing: !!was.document.body?.classList.contains('askopen') } } catch { return {} } }
/// wait until copy w is ready to be shown, then done(); fail() if it never comes up (its script never ran to the end) within 15 s. Ready: its
/// script ran, the engine answered (or 8 s went by), it went where you were, its shape has formed and the bar's springs are still
function whenReady(w, st, done, fail) {
  const { part, chat, files, typing } = st, t0 = performance.now(); let upAt = 0, wentAt = 0, drewAt = 0, t = 0, over = false
  const look = () => {
    if (over) return
    const S = w.__ws, now = performance.now()
    if (!w.__hotRan || !S) { if (now - t0 > 15000) { over = true; fail?.() } else t = setTimeout(look, 50); return }
    if (!upAt && (S.up || now - t0 > 8000)) upAt = now /* up, or the engine is not answering (the page you see would say the same) */
    if (!upAt) return void (t = setTimeout(look, 50))
    if (!wentAt) { wentAt = now; try { if (part && part !== 'core' && (part !== 'chat' || !chat) && S.focus !== part) w.__go?.(part) /* Conversations with no chat picked (a new one) comes back too; a picked chat comes back by itself */; if (files) w.__files?.open(files); if (typing && !w.document.body.classList.contains('askopen')) w.__askOpen?.(true, { hand: true }) /* as your choice, so the desktop's page and the bar's window agree (bar3d.js askOpen) */ } catch {} } /* the part you were in, Files where you were, the typing bar open (the chat comes back by itself) */
    if (!drewAt && w.__drew) drewAt = now
    const bw = !!w.document.body?.classList.contains('barwin'), drawn = bw || (drewAt ? now - drewAt > 2800 : now - upAt > 4000) /* the look's shape formed (it gathers in the first 2.5 s after its first picture); the bar's window has none */
    const still = !w.__bar3d?.running?.() || now - upAt > 6000 /* the bar's keys have sprung in and stopped */
    const chatBack = !chat || S.chat === chat || now - upAt > 3000, settled = now - wentAt > (part && part !== 'core' && part !== 'chat' || files ? 1200 : typing ? 800 : 0) /* its flight there over, the bar's spring still */
    if (!drawn || !still || !chatBack || !settled) return void (t = setTimeout(look, 50))
    over = true; w.requestAnimationFrame(() => w.requestAnimationFrame(done)) /* once more drawn with everything in place */
  }
  t = setTimeout(look, 50); return () => { over = true; clearTimeout(t) }
}
/// what you did while the copy started: the box as it is now (typed on, or cleared) and where the cursor was
function carry(was, w) {
  let had = false, onSay = false, sel = null
  try {
    const s0 = was.document.getElementById('say'), s1 = w.document.getElementById('say'); had = was.document.hasFocus(); onSay = !!s0 && was.document.activeElement === s0
    if (s0 && s1) { if (s1.value !== s0.value) { s1.value = s0.value; s1.oninput?.() } sel = [s0.selectionStart, s0.selectionEnd] }
    delete sessionStorage.draft
  } catch {}
  return { had, onSay, sel }
}

/* a copy (this page in a frame of the window): while it starts nothing of it takes the keyboard. Its start focuses the box, and a frame's own
   focus() would pull the keyboard out of the page you are typing in (inert on the frame does not stop that). Once it shows, focus works as ever */
const me = (() => { try { return framed && window.parent === window.top && frameElement?.parentElement === top.document.documentElement ? frameElement : null } catch { return null } })()
const oldTop = (() => { try { return !!me && !top.__hot } catch { return false } })() /* the window's first page runs the hot.js before this one */
if (oldTop) { me.setAttribute('data-hot', ''); if (me.id !== 'hot') { me.setAttribute('data-hot-pending', ''); me.style.pointerEvents = 'none' } } /* what the new window's page does for a copy: a page of its own, and until it shows, it neither takes clicks nor reshapes the bar's window (link.js) */
if (me) { const unseen = () => { try { return !!frameElement?.hasAttribute('data-hot-pending') } catch { return false } }
  if (unseen()) { const P = HTMLElement.prototype, f = P.focus, s = HTMLInputElement.prototype.select, t = HTMLTextAreaElement.prototype.select, wf = window.focus
    P.focus = function (...a) { if (!unseen()) return f.apply(this, a) }; HTMLInputElement.prototype.select = function () { if (!unseen()) return s.call(this) }; HTMLTextAreaElement.prototype.select = function () { if (!unseen()) return t.call(this) }; window.focus = function () { if (!unseen()) return wf.call(window) } } }

/* a copy an old window's page made: that page shows it the moment it says "hot.ready" (at once, no fade), so it says so only once ready,
   with what you typed meanwhile brought across first. Once shown it takes clicks, gives the bar's window its shape, and hides the old page
   whole (the old hot.js left it drawn under the bar's window: a ghost of the old bar) */
function fromOldTop() {
  let was = null; try { was = top.document.getElementById('hot')?.contentWindow ?? top } catch { return }
  whenReady(window, stateOf(was), () => {
    try { was = top.document.getElementById('hot')?.contentWindow ?? top } catch {}
    const { had, onSay, sel } = carry(was, window)
    try { parent.postMessage({ t: 'hot.ready' }, origin) } catch {}
    const t0 = performance.now(), shown = () => {
      if (!me.isConnected) return
      if (me.id !== 'hot') return void (performance.now() - t0 < 20000 && setTimeout(shown, 50))
      me.removeAttribute('data-hot-pending'); me.style.pointerEvents = ''
      if (had) { try { window.focus(); const s = document.getElementById('say'); if (onSay && s) { s.focus({ preventScroll: true }); if (sel) s.setSelectionRange(sel[0], sel[1]) } } catch {} } /* the old page's own focus came while this copy still refused it */
      const z = shapeOf(window); if (z) host({ t: 'bar.zone', rects: z.rects, keys: z.keys })
      requestAnimationFrame(() => requestAnimationFrame(() => { try { if (top.__asleep && !top.__hot) { top.document.body.style.display = 'none'; top.__look?.covered?.(true) } } catch {} })) /* only once this copy has been drawn in its place */
    }
    shown()
  })
}

function swap() {
  if (framed) return
  if (busy) { again = true; return }
  busy = true
  keepDraft()
  const was = liveWin(), st = stateOf(was)
  const frame = document.createElement('iframe')
  frame.title = 'Workstation'
  frame.setAttribute('allow', 'autoplay; clipboard-read; clipboard-write; fullscreen; gamepad')
  frame.setAttribute('tabindex', '-1')
  frame.setAttribute('data-hot', '') /* a page of its own (link.js) */
  frame.setAttribute('data-hot-pending', '') /* still starting: its shape waits (link.js) */
  frame.inert = true /* while it starts it can neither be clicked nor take the keyboard (its own start focuses the box) */
  const u = new URL(location.href)
  u.searchParams.set('v', String(Date.now()))
  frame.src = u.pathname + u.search + u.hash
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;padding:0;background:transparent;opacity:0;pointer-events:none;z-index:2147483646'
  document.documentElement.append(frame)
  pending = frame
  const drop = () => { /* it never came up: the page you see stays, and the copy goes without a trace */
    if (pending !== frame) return
    bye(frame); pending = null; busy = false
    if (again) { again = false; swap() }
  }
  let w = null; try { w = frame.contentWindow } catch {}
  stop = w ? whenReady(w, st, () => reveal(frame, was), drop) : (drop(), null)
}

/* the bar's window is shaped to what its page draws (barwin.js, bar.zone). Through a swap its shape is both pages' together, then the new one's */
const toHost = o => { try { window.chrome?.webview?.postMessage('H' + JSON.stringify(o)) } catch {} }
const shapeOf = x => { try { return x?.__barwin?.sent?.() ?? null } catch { return null } }
const fade = (n, a, b, ms) => n.animate([{ opacity: a }, { opacity: b }], { duration: ms, easing: 'cubic-bezier(.25,.6,.3,1)', fill: 'forwards' }).finished.catch(() => {})
let ownLook = null

function reveal(frame, was) {
  if (pending !== frame) return
  pending = null; stop = null
  const w = frame.contentWindow, d = w.document, { had, onSay, sel } = carry(was, w)
  for (const f of document.querySelectorAll('iframe[data-hot-old]')) bye(f) /* a fade cut short by the next copy */
  const prev = was === window ? null : [...document.querySelectorAll('iframe')].find(f => f !== frame && f.contentWindow === was)
  const a = shapeOf(was), b = shapeOf(w); if (b) toHost({ t: 'bar.zone', rects: [...(a?.rects ?? []), ...b.rects], keys: !!(a?.keys || b.keys) })
  frame.id = 'hot'; frame.removeAttribute('data-hot-pending'); frame.inert = false; frame.removeAttribute('tabindex'); frame.style.pointerEvents = ''
  if (prev) { prev.removeAttribute('id'); prev.dataset.hotOld = '1'; try { prev.contentWindow.__asleep = true } catch {} } /* the old copy falls silent now, goes once the new one covers it */
  else { ownLook = window.__look; window.__asleep = true; try { ownLook?.covered?.(true) } catch {} } /* this window's own page: silent at once, hidden once covered */
  if (had) { try { w.focus(); const s = d.getElementById('say'); if (onSay && s) { s.focus({ preventScroll: true }); if (sel) s.setSelectionRange(sel[0], sel[1]) } } catch {} }
  /* the new copy fades in over the old one, then the old one fades out under it: never a frame of nothing, never a jump (on the bar's
     see-through window, what the old page had and the new one has not goes softly). Less motion keeps these calm fades */
  frame.style.opacity = '1'
  fade(frame, 0, 1, 240).then(() => fade(prev ?? document.body, 1, 0, 180)).then(() => {
    if (prev) bye(prev); else sleepTop()
    const c = shapeOf(w); if (c) toHost({ t: 'bar.zone', rects: c.rects, keys: c.keys })
    for (const x of frame.getAnimations()) x.cancel()
    busy = false; if (again) { again = false; swap() }
  })
}

/// a copy leaving: silent first, then gone (its link.js stops listening as its page hides)
function bye(f) { try { f.contentWindow.__asleep = true } catch {} f.remove() }

/// the window's own page under the copies: silent, still, and out of the way (it cannot be unloaded without reloading the window). What
/// tools look for on the window (__ws, __go) leads to the page you see; __live is that page's window
function sleepTop() {
  window.__asleep = true
  try { ownLook?.covered?.(true) } catch {}
  document.body.style.display = 'none' /* no layout, no paint, no animations: it costs nothing while it waits */
  for (const x of document.body.getAnimations()) x.cancel()
  for (const k of ['__ws', '__go']) try { Object.defineProperty(window, k, { configurable: true, get: () => { const w = liveWin(); return w === window ? undefined : w[k] } }) } catch {}
}

if (!framed) addEventListener('message', e => {
  if (e.origin !== origin || !e.data || typeof e.data !== 'object') return
  if (e.data.t === 'hot.swap') swap()
})
/* the state of it, for checks (tests/hot-page-test.mjs) */
if (!framed) { window.__hot = { get busy() { return busy }, get pending() { return !!pending } }; Object.defineProperty(window, '__live', { configurable: true, get: liveWin }) }
