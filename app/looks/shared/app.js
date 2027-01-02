import { pace } from './pace.js'
import { settings } from './settings.js'
import { team } from './team.js'
import { usage } from './use.js'
import { more } from './more.js'
import { glass } from './glass.js'
import { picker, star } from './picker.js'
import { edge } from './edge.js'
import { dropdowns } from './dropdown.js'
import { viewing } from './view.js'
import { askText, sure } from './dialog.js'
import { chatControls } from './chatctl.js' /* a chat's mode, model and effort, and the answers on Claude's cards */
import { sites } from './site.js'
import { restarter } from './restart.js' /* Restart Workstation from inside */
import { photo } from '../studio/photo.js' /* studio.photo */
import { docks } from './dock.js'
import { studio, studioHints } from './studio.js' /* studio: Godot */
import { pill } from './pill.js'
import { spareList } from './spare.js' /* spare-time tasks in Conversations */
import { taskman } from './tasks.js'
import { pcScanView } from './scan.js' /* Scan and optimise in This PC */
import { homeOf, isUsual, local, keepLocal } from './screens.js'
import { engine, host, on, hear, el, svg, ago, gb, big, size, base, clock, when, md } from './link.js'
import { softReload, hotReady } from './hot.js' /* look changes land in place: a fresh copy of the page takes over, and this window stays */
import { polish } from './polish.js' /* chat: copy, try again, times, find, keys, your own answer, the box growing */
import { videoStudio } from './studio/video.js' /* studio: video */
import { motionStudio } from './studio/motion.js' /* studio: Motion */
import { webStudio } from './studio/web.js' /* studio: web */
import { bar3d } from './bar3d.js' /* the 3D bar */
import { launcher } from './launcher.js' /* the whole-desktop edition's Start: launcher, Run box, power menu */
import { trayCorner } from './quick.js' /* the whole-desktop edition: quick settings, the clock and calendar, the volume pop-up and AutoPlay */
import { filesWin } from './fileswin.js' /* Files: the whole-desktop edition's own file window, in Explorer's place */
import { tools } from './tools.js' /* the whole-desktop edition: our own Calculator, Clock and the screen snip's note */
import { notes } from './notes.js' /* the whole-desktop edition: apps' notifications, as Workstation's own (Explorer draws Windows' own) */
import { island } from './island.js' /* the optional island, the Discord pill, docking, and the widgets shop */
import { widgets } from './widgets.js'
import { studioPart } from './studiopart.js' /* the Studio section: Photo, Video, Blender and Godot in one place */
import { aiWebs } from './webs.js' /* AI browsers: the pill right of the bar, live pictures, watch and take over */
import { talk as aloud, stop as hushVoice, onState as voiceState } from './voice-out.js' /* her voice: her own (Kokoro, on this PC) when installed and chosen, else Windows' */
import { freshChat } from './fresh.js' /* Fresh chat: a long chat carries on in a new one */
import { checklist, planFrom, stepDetail, stepsFrom } from './checklist.js' /* the plan, this turn's steps, and the helpers over a chat */
import { frost } from './frost.js' /* frosted glass at low resolution */
import { prefsToHost } from './browser.js' /* the setup's browser choices reach the browser at once */
import { barwin } from './barwin.js' /* the whole-desktop edition: the bar and its panels in a window of their own, in front of apps */
import { typing } from './typing.js' /* the whole-desktop edition: emoji, clipboard history and voice typing, in place of Windows' own (they need Explorer) */
const $ = q => document.querySelector(q), C = { blue: '#5b9bff', green: '#35d399', amber: '#f5b44a', red: '#ff6464', quiet: '#5a6680' }
const S = { focus: 'core', snap: null, up: false, chats: new Map(), items: new Map(), live: new Map(), chat: undefined, apps: [], desktop: [], skills: [], pins: [], icons: new Map(), where: null, home: '', mode: 'default', dir: null, file: null, term: [], tcwd: '', trun: false, auto: false, covered: false, limits: {}, can: { commands: [], efforts: [] }, pics: [], files: [], hist: { cpu: [], gpu: [] }, hover: null, find: '' }
// ---- if the screen breaks, it says so and starts over by itself; at most 3 times in 5 minutes, so it never loops
{ let errs = []; const over = el('div', { id: 'oops', hidden: true }, el('b', {}, 'Something went wrong'), el('span', {}, 'Restarting the screen. Your chats keep going.'))
  const restart = () => { if (!over.hidden) return; let n = []; try { n = JSON.parse(sessionStorage.restarts || '[]').filter(t => Date.now() - t < 3e5) } catch {} over.hidden = false
    if (n.length >= 3) { over.lastChild.textContent = 'It keeps happening. Your chats are safe.'; over.append(el('button', { class: 'btn main', onclick: () => { sessionStorage.restarts = '[]'; (window.top || window).location.reload() } }, 'Try again')); return }
    sessionStorage.restarts = JSON.stringify([...n, Date.now()]); try { const s = document.getElementById('say'); if (s?.value) sessionStorage.draft = s.value; if (S.focus === 'chat' && S.chat) sessionStorage.back = S.chat } catch {} setTimeout(() => softReload(), 1800) }
  const note = t => { try { engine({ t: 'screen.err', text: (S.focus ? '[' + S.focus + '] ' : '') + t }) } catch {} } /* kept in data/screen.log */
  try { const b = sessionStorage.why; if (b) { sessionStorage.removeItem('why'); setTimeout(() => note('came back after: ' + b), 3000) } } catch {}
  addEventListener('error', e => { if (window.__asleep) return; note('error: ' + (e.message || e.error?.message || 'unknown') + (e.filename ? ' at ' + e.filename.split('/').slice(-2).join('/') + ':' + e.lineno : '')); errs = [...errs.filter(t => Date.now() - t < 1e4), Date.now()]; if (errs.length > 15) { try { sessionStorage.why = 'too many errors' } catch {} restart() } })
  /* GPU self-test (data/gpu-probe.flag): about 12 s per step, the card's total use from the sensors, frames drawn, then everything put back */
  on('gpu.probe', async m => { const nap = ms => new Promise(r => setTimeout(r, ms)), css = t => { const s = document.createElement('style'); s.textContent = t; document.head.append(s); return s }
    const fps = () => new Promise(r => { let n = 0, seen = window.__ran, t0 = performance.now(); const f = () => { if (window.__ran !== seen) { seen = window.__ran; n++ } if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(Math.round(n / 2)) }; requestAnimationFrame(f) })
    const step = async name => { await nap(4000); const g = []; for (let i = 0; i < 8; i++) { g.push(+S.snap?.gpu?.pct || 0); await nap(1000) } const f = await fps(); note('gpu probe: ' + name + ': gpu ' + Math.round(g.reduce((a, b) => a + b, 0) / g.length) + '%, drawn ' + f + ' fps') }
    const cv = [...document.querySelectorAll('canvas')].map(c => c.width + 'x' + c.height).join(' ')
    const mem = performance.memory, imgs = [...document.images].filter(i => i.complete && i.naturalWidth), px = imgs.reduce((a, i) => a + i.naturalWidth * i.naturalHeight, 0)
    note('gpu probe: memory. js heap ' + Math.round((mem?.usedJSHeapSize ?? 0) / 1048576) + ' of ' + Math.round((mem?.totalJSHeapSize ?? 0) / 1048576) + ' MB, ' + document.getElementsByTagName('*').length + ' elements, ' + imgs.length + ' pictures (' + Math.round(px * 4 / 1048576) + ' MB decoded), chats held ' + S.chats.size + ' with ' + [...S.items.values()].reduce((a, l) => a + l.length, 0) + ' items, ' + (S.apps?.length ?? 0) + ' apps, ' + (S.desktop?.length ?? 0) + ' desktop items')
    note('gpu probe: start. screen ' + innerWidth + 'x' + innerHeight + ' at ' + devicePixelRatio + 'x, canvases ' + cv + ', ' + document.getAnimations().length + ' animations running, focus ' + S.focus + ', look ' + (S.prefs?.look ?? '') + ', detail ' + (S.prefs?.detail ?? '') + ', gfx ' + (S.prefs?.gfx ?? ''))
    if (Array.isArray(m.steps)) { const added = []; for (const x of m.steps.slice(0, 12)) { if (x?.css) added.push(css(String(x.css))); if (x && 'paused' in x) window.__sc?.set({ covered: !!x.paused }); if (x?.scene) window.__scene?.(String(x.scene)) /* hover a part's scene, as the mouse does */; if (x?.gfx) { S.forceGfx = String(x.gfx); window.__gfx?.apply?.(); if (x.settle) await nap(Math.min(60, +x.settle) * 1000) } /* a mode just for this test: put back at the end, never saved */ const keep = x?.touch ? setInterval(() => dispatchEvent(new PointerEvent('pointermove', { bubbles: true })), 1000) : null; if (x?.touch) dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
      if (x?.list) { await nap(1500); const seen = new Map(); for (let i = 0; i < 6; i++) { for (const a of document.getAnimations()) { const t = a.effect?.target, k = (a.transitionProperty ? 'transition ' + a.transitionProperty : 'animation ' + (a.animationName ?? '')) + ' on ' + (t ? t.tagName.toLowerCase() + (t.id ? '#' + t.id : '') + (typeof t.className === 'string' && t.className ? '.' + t.className.trim().split(/\s+/).slice(0, 3).join('.') : '') + (a.effect?.pseudoElement ?? '') : '?') + (t?.parentElement ? ' in ' + (t.parentElement.id ? '#' + t.parentElement.id : t.parentElement.className && typeof t.parentElement.className === 'string' ? '.' + t.parentElement.className.trim().split(/\s+/)[0] : t.parentElement.tagName.toLowerCase()) : ''); if (a.playState === 'running') seen.set(k, (seen.get(k) ?? 0) + 1) } await nap(250) } note('gpu probe: running now (' + seen.size + '): ' + [...seen].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => k + ' x' + n).join(' | ')) }
      await step(String(x?.name ?? '?').slice(0, 80)); clearInterval(keep) } added.forEach(s => s.remove()); window.__sc?.set({ covered: !!S.covered }); if (S.forceGfx) { delete S.forceGfx; window.__gfx?.apply?.() } return note('gpu probe: done, all back as it was') } /* steps from the flag: each css adds up */
    await step('1 everything on'); window.__sc?.set({ covered: true }); await step('2 3D scene paused')
    const a = css('*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important}'); await step('3 + glass blur off')
    const b = css('*,*::before,*::after{animation:none!important;transition:none!important}'); await step('4 + animations off')
    window.__sc?.set({ covered: false }); await step('5 3D back on, blur and animations still off')
    a.remove(); b.remove(); window.__sc?.set({ covered: !!S.covered }); note('gpu probe: done, all back as it was') })
  setInterval(() => engine({ t: 'gpu.probe?' }), 20000) /* asked again and again: a request sent while the engine restarts is never lost */
  const leanFilm = () => { try { const want = !!S.lean || !!S.barwin; if (look && look.__lean !== want) { look.__lean = want; look.covered?.(want || !!S.covered) } if (S.barwin && look) barFilm() } catch {} }
  /* the bar's own window never shows the 3D film (only the bar and its panels): once it rests, its canvas gives back its picture (a
     screen-sized drawing buffer with depth, held in the graphics process). Its context is kept: a lost one makes the film start the page
     over (world.js). The jarvis look makes no world there at all */
  const barFilm = () => { const c = document.getElementById('scene'); if (c && (c.width > 1 || c.height > 1)) { c.width = 1; c.height = 1 } } /* Lean graphics: the 3D film rests and its graphics memory is freed; checked again so it holds from the start and after a look changes */
  addEventListener('wslean', leanFilm); setInterval(leanFilm, 2000)
  addEventListener('unhandledrejection', e => note('promise: ' + String(e.reason?.message ?? e.reason ?? '').slice(0, 300)))
  document.addEventListener('webglcontextlost', e => note('graphics context lost on ' + (e.target?.id || e.target?.tagName || 'a canvas')), true)
  setInterval(() => { if (window.__asleep) return; const r = window.__ran; if (r && !document.hidden && performance.now() - r < 2000 && r - (window.__drew ?? window.__ranFirst) > 6000) { note('the screen went dark: frames ran but nothing was drawn'); try { sessionStorage.why = 'the screen went dark' } catch {} restart() } }, 3000) // frames run but nothing is drawn: the screen went dark
  document.body.append(over) }
window.__ws = S; window.__go = id => focus(id); try { frost({ S }) } catch (e) { console.error(e) } const beat = pace(S)
// With several monitors each part lives on exactly one of them: the first has your work, the others the PC, the schedule and the apps, unless you chose otherwise (Settings > System > Screens).
const at = new URLSearchParams(location.search); S.screen = +at.get('s') || 0; S.screens = +at.get('n') || 1; S.barwin = at.get('bar') === '1' /* the whole-desktop edition's bar window (src/BarWindow.cs, barwin.js): only the bar and its panels, on a see-through page */; if (S.barwin) { document.documentElement.classList.add('barwin'); document.body.classList.add('barwin') }
const MAP = local(); S.custom = S.screens > 1 && !isUsual(S.screens, MAP) /* a spread of your own: the look packs the names to fit */
const BRAINY = location.pathname.split('/')[1] === 'jarvis' // the Brain screen exists in the Tiffany look
const own = id => !S.barwin /* the bar's window shows no parts: they open on the desktop's page, as on another monitor */ && (id === 'core' || (id !== 'brain' || BRAINY) && homeOf(id, S.screens, MAP) === S.screen); if (S.screen) document.body.classList.add('side')
const toast = t => { if (S.nobar) return host({ t: 'bar.relay', to: 'bar', fn: 'toast', args: [t] }) /* the bar's window shows it, in front of apps */; const b = $('#toast'); b.textContent = t; b.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { b.hidden = true }, 6000) }
const act = (label, fn, cls = '') => el('button', { class: 'btn ' + cls, onclick: e => { e.stopPropagation(); fn() } }, label)
const row = (dot, title, right, sub, fn, cls = '') => el(fn ? 'button' : 'div', { class: 'row ' + cls, onclick: fn && (e => { e.stopPropagation(); fn() }) }, el('i', { class: dot }), el('b', {}, title), el('small', {}, right), sub && el('p', {}, sub))
const empty = (t, ...x) => el('div', { class: 'empty' }, el('div', {}, t), ...x)
const scroll = (...k) => el('div', { class: 'scroll' }, ...k)
const nameFor = p => { const l = projects().filter(x => x.cwd === p); return l.length === 1 || /^scratch-\d/.test(base(p)) && l.length ? l[0].name : base(p) }
const favs = () => S.prefs?.favs ?? [], isFav = key => favs().some(f => f.key === key)
// favourites come first and stay in the list however long ago they were used
const projects = () => [...favs().map(f => S.snap?.projects.find(p => p.key === f.key) ?? (f.cwd && S.snap ? { last: 0, ...f } : null)).filter(Boolean), ...(S.snap?.projects ?? []).filter(p => !isFav(p.key) && !S.prefs?.hidden?.includes(p.key))].slice(0, Math.max(12, favs().length)).map(p => S.prefs?.names?.[p.key] ? { ...p, name: S.prefs.names[p.key] } : p)
// one row per folder, for what belongs to a folder and not to a conversation
const folders = () => projects().filter((p, i, l) => l.findIndex(q => q.cwd === p.cwd) === i)
const elsewhere = () => (S.snap?.sessions ?? []).filter(s => ![...S.chats.values()].some(c => !c.see && c.session === s.key && !(c.joined && s.host))).map(s => ({ ...s, name: S.prefs?.names?.[s.key] ?? s.name, status: asked(s.key) ? 'waiting' : s.status }))
const asked = key => S.asks?.find(a => a.session === key)
const mine = () => [...S.chats.values()].filter(c => !c.see && !c.quick && !(c.joined && S.snap?.sessions?.some(s => s.key === c.session && s.host))).sort((a, b) => b.needs - a.needs || b.at - a.at)

// ---- what matters now
const leadName = () => S.team?.models.find(m => m.id === S.team.lead)?.name ?? 'Claude', leadOf = c => S.team?.models.find(m => m.id === ({ 'codex-astra': 'codex' }[c?.chosen ?? c?.lead] ?? c?.chosen ?? c?.lead))?.name /* an answer from the old second Codex entry shows as Codex */ ?? S.team?.models.find(m => m.id === S.team.lead)?.name ?? 'Claude', away = () => { const m = S.team?.models.find(m => m.id === S.team.lead); return m ? !m.ready && m.kind === 'claude' : S.snap?.signedIn === false }
const quicks = () => [...S.chats.values()].filter(c => c.quick)
function quickNeeds() {
  const c = quicks().find(c => c.needs), i = c && (S.items.get(c.id) ?? []).findLast(x => x.k === 'ask' && !x.done); if (!i) return null
  const q = i.tool === 'AskUserQuestion' && i.input?.questions, one = q?.[0]?.options?.length ? q[0] : null, inp = i.input ?? {}, ok = () => Date.now() - (i.born ?? 0) > 700
  if (one) return { k: 'waiting', color: C.amber, title: 'Tiffany has a question', sub: one.question, ask: 'Answer here:', replies: one.options.map(o => o.label), reply: t => ok() && engine({ t: 'chat.answer', id: c.id, rid: i.rid, ok: true, input: { ...inp, answers: Object.fromEntries(q.map(x => [x.question, x === one ? t : 'Your call'])) } }) }
  const what = String(inp.command ?? inp.what ?? inp.file_path ?? inp.url ?? c.title).slice(0, 160)
  return { k: 'waiting', color: C.amber, title: 'Tiffany ' + wants(i.tool), sub: what, ask: 'Answer here:', replies: ['Allow', 'No'], reply: t => ok() && engine({ t: 'chat.answer', id: c.id, rid: i.rid, ok: t === 'Allow' }) }
}
function spareOk() { const l = S.spare?.ready ?? []; if (!l.length) return null; const x = l[0]
  return { k: 'waiting', color: C.amber, title: l.length > 1 ? l.length + ' spare-time tasks finished' : 'A spare-time task finished', sub: 'Waiting for your OK before anything changes in ' + (l.length > 1 ? 'your projects' : x.project || 'your project'), ask: 'Your call:', replies: l.length > 1 ? ['Show them'] : ['Approve and apply', 'View changes'], reply: t => t === 'Approve and apply' ? engine({ t: 'spare.push', key: x.key }) : t === 'View changes' ? engine({ t: 'spare.view', key: x.key }) : document.getElementById('spare-badge')?.click() } }
function status() {
  { const q = quickNeeds(); if (q) return q }
  const need = mine().filter(c => c.needs), busy = mine().filter(c => c.busy), wait = elsewhere().filter(x => x.status === 'waiting'), work = elsewhere().filter(x => x.status === 'busy')
  if (need.length) { const c = need[0], i = (S.items.get(c.id) ?? []).findLast(x => x.k === 'ask' && !x.done), q = i?.tool === 'AskUserQuestion' && i.input?.questions, one = q?.length === 1 && !q[0].multiSelect && q[0].options?.length ? q[0] : null // a choice Claude offered can be picked right here
    return { k: 'waiting', color: C.amber, title: need.length > 1 ? `${need.length} answers are needed` : `${leadOf(c)} needs your answer`, sub: one ? one.question : c.title, replies: one ? one.options.map(o => o.label) : undefined, reply: one ? t => { if (Date.now() - (i.born ?? 0) > 700) { engine({ t: 'chat.answer', id: c.id, rid: i.rid, ok: true, input: { ...i.input, answers: { [one.question]: t } } }); openChat(c.id) } } : undefined, go: () => toQuestion(c) } }
  if (wait.length) return { k: 'waiting', color: C.amber, title: wait.length > 1 ? `${wait.length} answers are needed` : asked(wait[0].key) ? `Claude ${wants(asked(wait[0].key).tool)}` : 'A session needs you', sub: wait[0].name, open: wait[0], go: () => follow(wait[0]) }
  const lone = S.asks?.[0]; if (lone) return { k: 'waiting', color: C.amber, title: `Claude ${wants(lone.tool)}`, sub: 'Open it to answer', go: () => engine({ t: 'chat.follow', session: lone.session, name: 'Claude Code' }) } // a chat too new to be in the list
  const qs = openQuestions(); if (qs.length) { const [c, x] = qs[0]; return { k: 'waiting', color: C.amber, title: qs.length > 1 ? `${qs.length} questions for you` : `${leadOf(c)} asked you something`, sub: x.q, replies: replies(c, x), reply: t => reply(c, t), go: () => toQuestion(c) } }
  { const q = quicks().filter(c => c.busy); if (q.length) return { k: 'busy', color: C.green, title: q.length > 1 ? `Tiffany is on ${q.length} things` : 'Tiffany is on it', sub: q[0].title, ask: '', replies: ['Stop'], reply: () => q.forEach(c => engine({ t: 'chat.stop', id: c.id })) } }
  { const o = spareOk(); if (o) return o } /* after your questions, before anything that is just working */
  const n = busy.length + work.length, first = busy[0] ?? work[0]
  if (n) return { k: 'busy', color: C.green, title: n > 1 ? `${busy.length ? 'Your AIs are' : 'Claude is'} working on ${n} things` : `${busy[0] ? leadOf(busy[0]) : 'Claude'} is working`, sub: first.title ?? first.name, go: () => busy[0] ? openChat(busy[0].id) : follow(first) }
  if (!S.up || !S.snap) return { k: 'idle', color: C.quiet, title: 'Starting up', sub: 'Reading your projects and PC' }
  return { k: 'idle', color: C.blue, title: away() ? 'Sign in to start' : 'Ready when you are', sub: away() ? 'Everything here works; chatting needs your Claude account, or another AI in the lead' : 'Type below, or pick a project' }
}

const keepNames = p => { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }); paint('chat', true); refresh(); bar() }
// ---- parts: each has a small form, a full form, and a weight that grows with how much it matters
const spark = (a, w = 150, h = 30, fill = true) => { const n = 60, v = a.slice(-n), x = i => (w * (n - v.length + i)) / (n - 1), y = q => h - 2 - (q / 100) * (h - 5); if (v.length < 2) return svg(w, h, ''); const d = v.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(''); return svg(w, h, `${fill ? `<path d="${d}L${w},${h}L${x(0)},${h}Z" fill="${C.blue}" opacity=".14"/>` : ''}<path d="${d}" fill="none" stroke="${C.blue}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`) }
const meter = p => el('div', { class: 'meter' }, el('div', { style: `width:${Math.min(100, p)}%;background:${p >= 94 ? C.red : p >= 88 ? C.amber : C.blue}` }))
const tight = (dot, a, b, sub, fn, cls) => row(dot, a, b, sub, fn, cls)
const START = [['What changed here', 'Look at this folder and tell me what changed most recently and what looks unfinished.'], ['Find problems', 'Look through this project for bugs or risks. List the most important first. Do not change anything yet.'], ['Plan my next step', 'Read this project and suggest the three most useful next steps, with the reason for each.'], ['Tidy up', 'Suggest what could be cleaned up in this folder. Ask before changing or deleting anything.']]
const startSkill = (text) => { S.chat = null; if (S.focus !== 'chat') focus('chat'); send(text, true) }
const chip = (t, sub, fn) => el('button', { class: 'chip', title: sub, onclick: e => { e.stopPropagation(); fn() } }, el('b', {}, t), sub && el('span', {}, sub))
const skillGrid = n => el('div', { class: 'chips' }, START.map(([t, p]) => chip(t, 'In ' + nameFor(S.where), () => startSkill(p))), S.skills.slice(0, n).map(k => chip(k.name.replace(/[-_]/g, ' '), k.about, () => startSkill('/' + k.name))))
const tm = taskman({ S, el, engine, on, own: id => own(id) && !(id === 'pc' && S.scanOpen) /* the scan in its place: no readings */, toast: t => toast(t) })
const scan = pcScanView({ S, el, engine, on, open: () => { S.scanOpen = true; tm.sync(); if (S.focus === 'pc') paint('pc', true); else focus('pc') }, close: () => { S.scanOpen = false; tm.sync(); paint('pc', true) }, changed: () => { if (S.focus !== 'pc') paint('pc') } }) /* Scan and optimise: in place of the program list, until Back to programs */
const pcLeft = () => { if (S.scanOpen) return scan.root(); const r = tm.root(), t = r.querySelector('.tmtop'); if (t && !t.contains(scan.button())) t.append(scan.button()); return r }
const uses = usage({ S, act, engine, projects, follow: p => follow(p), openChat: id => openChat(id), scroll })
const STUDIO = studioPart({ S, row: (...a) => row(...a), act, toast: t => toast(t), changed: () => { if (!S.covered && look) refresh() } })
const parts = {
  skills: { side: 'L', title: 'Start something', weight: () => 1, need: () => 46 + Math.ceil((START.length + Math.min(4, S.skills.length)) / 2) * 76, note: () => S.skills.length ? `${S.skills.length} of your skills` : '', small: () => scroll(skillGrid(4)), full: () => scroll(skillGrid(99)) },
  /* Conversations: All, Claude, Codex and Grok. Each model keeps its own chats; All shows every one with a mark for its AI. Drop a chat on a model to switch it. */
  chat: { side: 'L', grow: 1, need: () => 76 + Math.min(10, shownConvos().length) * 58, title: 'Conversations', weight: () => 1.35 + (shownConvos().some(x => x.wait) ? .6 : shownConvos().some(x => x.work) ? .25 : 0), alert: () => mine().some(c => c.needs), note: () => { const l = shownConvos(), w = l.filter(x => x.wait).length, n = l.filter(x => x.work).length; return w ? `${w} waiting` : n ? `${n} working` : '' },
    small: () => scroll(chatRows(false)), full: () => el('div', { class: 'split' }, el('div', { class: 'cvside' }, cvTop(), scroll(chatRows(true))), talk()) },
  files: { side: 'L', hidden: true, need: () => 60 + Math.min(8, S.dir?.rows.length ?? 1) * 38, title: 'Files', weight: () => .85, note: () => S.dir ? nameFor(S.dir.path) : '',
    small: () => S.dir ? scroll(S.dir.rows.slice(0, 12).map(f => fileRow(f))) : empty('Pick a project to see its files'),
    full: () => S.dir ? el('div', { class: 'split' }, el('div', {}, el('div', { class: 'btns fileops' }, act('New file', () => fileOps.make(false)), act('New folder', () => fileOps.make(true)), (document.body.classList.contains('desk3d') || S.nobar /* the whole-desktop edition with the bar on its own window */) && act('Browse in Files', () => window.__files?.open(S.dir.path))), scroll(S.dir.up && row('', '‹  ' + nameFor(S.dir.up), '', null, () => browse(S.dir.up)), S.dir.rows.map(f => fileRow(f)))), viewer()) : empty('No folder open', act('Open my user folder', () => browse(S.home))) },
  pc: { side: 'R', need: () => 300, title: 'This PC', weight: () => 1.45, note: () => S.snap?.top?.[0] && S.snap.top[0].pct > 20 ? `${S.snap.top[0].name} leads the GPU` : '', small: pcSmall, full: pcFull },
  use: { side: 'R', need: () => 260, title: 'Tokens', weight: () => .8, note: () => S.tok?.rate ? `${big(S.tok.rate)} a minute` : '', small: () => scroll(uses.tight().map(uses.limitRow)), full: () => uses.whole() },
  runs: { side: 'R', need: () => 60 + Math.max(1, S.snap?.jobs.length ?? 0) * 58, title: 'Coming up', weight: () => .8 + Math.min(.4, (S.snap?.jobs.length ?? 0) * .12), note: () => S.snap?.subagentsRunning ? `${S.snap.subagentsRunning} ${S.snap.subagentsRunning > 1 ? 'helpers' : 'helper'} working` : '',
    small: () => scroll(S.snap?.jobs.length ? S.snap.jobs.map(j => row('b', j.name, j.at ? clock(j.at) : 'Repeats', 'In ' + j.project)) : el('p', { class: 'muted' }, 'Nothing scheduled.')), full: runsFull },
  apps: { side: 'R', hidden: true, grow: .6, need: () => 60 + Math.ceil(tileApps().length / 4) * 84, title: 'Desktop and apps', weight: () => 1, note: () => '', small: () => scroll(el('div', { class: 'icons' }, tileApps().map(a => icon(a)))), full: appsFull },
  studio: STUDIO.part,
  /* the terminal has no name on screen any more: it opens by itself when you run a > command from the bar, and Back closes it */
  term: { side: 'R', hidden: true, need: () => 70 + Math.min(9, S.term.length || 1) * 21, title: 'Terminal', weight: () => S.trun ? 1.1 : .62, note: () => S.trun ? 'Running' : nameFor(S.tcwd), small: () => el('div', { class: 'term' }, el('div', { class: 'out' }, S.term.length ? S.term.slice(-9).map(line) : el('span', { class: 'muted' }, 'Run commands without leaving the desktop.'))), full: termFull },
  brain: { side: 'L', need: () => 60 + Math.min(6, wiki().length || 1) * 38, title: 'Brain', weight: () => .8, note: () => S.brain?.raw ? `${S.brain.raw} new ${S.brain.raw === 1 ? 'note' : 'notes'}` : '', small: () => wiki().length ? scroll(wiki().slice(0, 8).map(pageRow)) : empty('Nothing remembered yet'), full: brainFull },
  core: { title: 'Overview', weight: () => 1, need: () => 210, note: () => '', small: () => look.small(), full: () => look.full() },
}
if (!BRAINY) delete parts.brain
const tileApps = () => { const l = [...S.desktop, ...S.pins.map(p => S.apps.find(a => a.path === p)).filter(Boolean)]; return l.filter((a, i) => l.findIndex(b => b.name === a.name) === i) }
const isOpen = c => !!S.snap?.sessions?.some(s => s.key === c.session)
const rowOf = c => S.snap?.sessions?.find(s => s.key === c?.session)
const realOf = c => c?.copy && c.from ? S.snap?.sessions?.find(s => s.key === c.from) : null
// ---- conversations: one row per conversation even when it is a session, a desktop chat and open in the Claude app all at once
function convos() {
  const made = mine().filter(c => !realOf(c)), other = elsewhere(), out = [], had = new Set(), add = x => { out.push(x); had.add(x.key) }
  for (const p of projects()) { const c = made.find(c => c.session === p.key), s = other.find(s => s.key === p.key); add({ key: p.key, p, c, s, name: p.name, cwd: p.cwd ?? c?.cwd ?? s?.cwd, at: Math.max(p.last || 0, c?.at || 0, s?.since || 0), wait: !!(c?.needs || s?.status === 'waiting' || p.waiting || asked(p.key)), work: !!(c?.busy || s?.status === 'busy' || p.busy), live: !!s }) }
  for (const s of other) if (!had.has(s.key)) { const c = made.find(c => c.session === s.key); add({ key: s.key, s, c, name: s.name, cwd: s.cwd ?? c?.cwd, at: s.since || 0, wait: s.status === 'waiting' || !!c?.needs, work: s.status === 'busy' || !!c?.busy, live: true, agent: s.kind !== 'session' }) }
  for (const c of made) if (!(c.session && had.has(c.session)) && !out.some(x => x.c === c)) add({ key: c.session ?? c.id, c, name: S.prefs?.names?.[c.session] ?? c.title, cwd: c.cwd, at: c.at || 0, wait: !!c.needs, work: !!c.busy })
  for (const x of out) { x.starry = !x.agent && !!(x.p || x.s || x.c?.session); x.fav = x.starry && isFav(x.key); x.id = x.c?.id ?? 'see-' + x.key; x.on = S.focus === 'chat' && (S.chat === x.id || S.chat === 'see-' + x.key); x.go = () => x.c ? openChat(x.c.id) : x.agent ? toast('That is a background agent.') : follow(x.p ?? x.s) }
  return out.sort((a, b) => b.fav - a.fav || b.wait - a.wait || b.work - a.work || b.at - a.at)
}
const TABS = ['all', 'claude', 'codex', 'grok'], TABNAME = { all: 'All', claude: 'Claude', codex: 'Codex', grok: 'Grok' }
const tabOrder = () => { const o = Array.isArray(S.prefs?.chatTabs) ? S.prefs.chatTabs.filter(k => TABS.includes(k)) : []; for (const k of TABS) if (!o.includes(k)) o.push(k); return o }
const chatTab = () => TABS.includes(S.chatTab) ? S.chatTab : TABS.includes(S.prefs?.chatTab) ? S.prefs.chatTab : 'all'
const setTab = k => { if (!TABS.includes(k)) return; S.chatTab = k; S.prefs = { ...S.prefs, chatTab: k }; engine({ t: 'prefs', prefs: { chatTab: k } }); paint('chat', true) }
const saveTabs = order => { S.prefs = { ...S.prefs, chatTabs: order }; engine({ t: 'prefs', prefs: { chatTabs: order } }); paint('chat', true) }
const modelOfChat = c => c && !c.see ? S.team?.models.find(m => m.id === (c.chosen ?? S.team?.lead)) ?? null : null /* Claude Code sessions and watched Claude app chats are Claude's */ /* the AI its next message goes to: its own, or the lead (engine.mjs leadOf) */
const kindOf = x => { const m = modelOfChat(x.c); if (m?.kind === 'claude' || m?.kind === 'codex' || m?.kind === 'grok') return m.kind; if (m) return 'other'; return 'claude' }
const shownConvos = () => { const tab = chatTab(), l = convos(); return tab === 'all' ? l : l.filter(x => kindOf(x) === tab) }
const tabModel = () => { const tab = chatTab(), all = S.team?.models ?? []; if (tab === 'claude') { const lead = all.find(m => m.id === S.team?.lead); return lead?.kind === 'claude' ? lead.id : all.find(m => m.kind === 'claude' && m.ready)?.id ?? all.find(m => m.kind === 'claude')?.id } if (tab === 'codex') return all.find(m => m.id === 'codex')?.id ?? all.find(m => m.kind === 'codex')?.id; if (tab === 'grok') return all.find(m => m.kind === 'grok')?.id; return undefined }
const askName = () => { const id = tabModel(); return (id && S.team?.models.find(m => m.id === id)?.name) || leadName() }
const whoMark = x => { const k = kindOf(x), name = k === 'other' ? modelOfChat(x.c)?.name ?? 'AI' : TABNAME[k] ?? 'Claude'; return el('i', { class: 'who who-' + k, title: name, 'aria-label': name }, k === 'claude' ? 'C' : k === 'codex' ? 'X' : k === 'grok' ? 'G' : '·') }
const cvSub = x => x.wait ? 'Waiting for your answer' : x.work ? 'Working now' : x.c ? (x.c.copy ? 'Desktop copy. ' : '') + (x.c.last ?? '').replace(/[*`#]+/g, '') : [x.live ? 'Open in the Claude app' : '', x.cwd && nameFor(x.cwd) !== x.name ? nameFor(x.cwd) : '', x.p?.today ? big(x.p.today) + ' tokens today' : ''].filter(Boolean).join(' · ') || (x.agent ? 'A background agent' : 'Claude Code session')
function wipe(x) {
  const desk = x.c && !x.c.see && !x.p && !x.s
  sure({ title: 'Delete this conversation?', text: desk ? 'It is removed from this desktop.' : 'It leaves this list. A chat that is also in the Claude app stays there.', ok: 'Delete', danger: true }).then(y => {
    if (!y) return
    if (x.c) engine({ t: 'chat.forget', id: x.c.id })
    if (x.p || x.s || x.c?.session) keepNames({ hidden: [...new Set([...(S.prefs?.hidden ?? []), x.key])] })
  })
}
function dropOn(kind, id) {
  if (kind === 'all' || !id) return
  const x = convos().find(v => v.id === id || v.c?.id === id); if (!x) return
  if (kindOf(x) === kind) return
  const all = S.team?.models ?? [], m = kind === 'claude' ? all.find(v => v.kind === 'claude' && v.id === (x.c?.chosen ?? x.c?.lead)) ?? all.find(v => v.kind === 'claude' && v.ready) ?? all.find(v => v.kind === 'claude') : kind === 'codex' ? all.find(v => v.id === 'codex') ?? all.find(v => v.kind === 'codex') : all.find(v => v.kind === 'grok')
  if (!m) return toast(TABNAME[kind] + ' is not ready on this PC.')
  if (!x.c) { toast('Open this conversation here first, then drop it onto ' + TABNAME[kind] + '.'); x.go(); return }
  engine({ t: 'chat.model', id: x.c.id, model: m.id })
}
function cvTabs() {
  const order = tabOrder(), now = chatTab(), box = el('div', { class: 'cvtabs', role: 'tablist', 'aria-label': 'Models' })
  for (const k of order) {
    const b = el('button', { class: 'cvtab' + (k === now ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(k === now), draggable: 'true', 'data-tab': k, title: k === 'all' ? 'Every conversation' : TABNAME[k] + ' conversations. Drop a chat here to switch it.', onclick: () => setTab(k) }, TABNAME[k])
    b.ondragstart = e => { e.dataTransfer.setData('application/x-tab', k); e.dataTransfer.effectAllowed = 'move'; b.classList.add('drag') }
    b.ondragend = () => { b.classList.remove('drag'); box.querySelectorAll('.over').forEach(n => n.classList.remove('over')) }
    b.ondragover = e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; b.classList.add('over') }
    b.ondragleave = () => b.classList.remove('over')
    b.ondrop = e => {
      e.preventDefault(); b.classList.remove('over')
      const tab = e.dataTransfer.getData('application/x-tab'), convo = e.dataTransfer.getData('application/x-convo')
      if (tab && tab !== k) { const o = tabOrder().filter(x => x !== tab); o.splice(o.indexOf(k), 0, tab); saveTabs(o) }
      else if (convo) dropOn(k, convo)
    }
    box.append(b)
  }
  return box
}
function cvTop() {
  const hid = S.prefs?.hidden?.length
  return el('div', { class: 'cvtop' }, el('div', { class: 'cvbtns' }, el('button', { class: 'btn cvnew', type: 'button', onclick: () => fresh() }, 'New'), hid ? el('button', { class: 'btn cvhid', type: 'button', onclick: () => keepNames({ hidden: [] }) }, 'Show hidden') : null), cvTabs(), plus.box)
}
const dragChip = (e, n, x) => {
  const chip = el('div', { class: 'cvdrag' }, whoMark(x), el('div', { class: 'cvdragtxt' }, el('b', {}, x.name), el('p', {}, cvSub(x))))
  document.body.append(chip); n._chip = chip
  const box = chip.getBoundingClientRect(), w = Math.round(box.width), h = Math.round(box.height)
  try { e.dataTransfer.setDragImage(chip, Math.round(w / 2), Math.round(h / 2)) } catch {}
}
const cvRow = x => {
  const go = e => { e.stopPropagation(); x.go() }
  const del = el('button', { class: 'cvdel', type: 'button', title: 'Delete', 'aria-label': 'Delete ' + x.name, onclick: e => { e.stopPropagation(); wipe(x) } }, '×')
  const n = el('div', { class: 'row cv' + (x.on ? ' on' : '') + (x.fav ? ' fav' : ''), role: 'button', tabindex: 0, draggable: 'true', title: x.name, onclick: go, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e) } } }, chatTab() === 'all' ? whoMark(x) : el('i', { class: x.wait ? 'a' : x.work ? 'g' : '' }), el('b', {}, x.name), el('small', {}, ago(x.at)), el('p', {}, cvSub(x)), x.starry ? star(x.fav, () => mark({ key: x.key, name: x.name, cwd: x.cwd }), x.name) : el('span', { class: 'star' }), del)
  n.ondragstart = e => { if (e.target.closest('button')) return e.preventDefault(); e.dataTransfer.setData('application/x-convo', x.id); e.dataTransfer.effectAllowed = 'move'; n.classList.add('drag'); dragChip(e, n, x) }
  n.ondragend = () => { n.classList.remove('drag'); n._chip?.remove(); n._chip = null }
  return n
}
function chatRows(all) {
  if (all && S.seek) return plus.found()
  const l = all ? shownConvos() : convos(), show = cvRow, oldRow = c => row('', c.title, ago(c.at), 'Old copy. ' + c.last.replace(/[*`#]+/g, ''), () => openChat(c.id), c.id === S.chat ? 'on' : '')
  if (!all) return l.length ? l.slice(0, 6).map(show) : el('p', { class: 'muted' }, 'Ask something below to start one.')
  const old = mine().filter(realOf).filter(c => chatTab() === 'all' || kindOf({ c }) === chatTab()), fav = l.filter(x => x.fav), now = l.filter(x => !x.fav && (x.wait || x.work)), rest = l.filter(x => !x.fav && !x.wait && !x.work)
  const empty = chatTab() === 'all' ? 'No conversations yet. Ask something below, or start one in a folder in the Claude app, and it shows up here.' : 'No ' + TABNAME[chatTab()] + ' conversations yet.'
  return [S.spareReady?.(), plus.waiting(), fav.length ? [el('h3', {}, 'Starred'), fav.map(show)] : null, now.length ? [el('h3', {}, 'Now'), now.map(show)] : null, rest.length ? [el('h3', {}, fav.length || now.length ? 'Recent' : 'Your conversations'), rest.slice(0, 60).map(show)] : null, S.spareRows?.(), old.length ? [el('h3', {}, 'Old copies'), old.map(oldRow)] : null, !l.length ? el('p', { class: 'muted' }, empty) : null]
}
// ---- PC
const share = (a, b) => b ? 100 * a / b : 0
/* the card's heat, whoever made it: Intel cards report none (said so rather than a made-up number), and a laptop's NVIDIA chip rests when idle */
const gpuHeat = g => g.asleep ? 'resting' : g.edge == null && g.hot == null ? 'no temperature reading' : g.hot == null ? `${g.edge}°` : `${g.edge ?? '–'}°, peak ${g.hot}°`
/* video memory: a card's own, or for a chip built into the processor the share of memory it borrows */
const vmem = g => g.igpu && g.sharedTotal ? { name: 'Graphics memory', used: (g.sharedUsed ?? 0) + (g.vramUsed ?? 0), total: g.sharedTotal + (g.vramTotal ?? 0) } : { name: 'Video memory', used: g.vramUsed, total: g.vramTotal }
function pcSmall() {
  const s = S.snap; if (!s) return empty('Reading sensors'); const g = s.gpu, G = (name, sub, mid, v) => el('div', { class: 'gauge' }, el('b', {}, name, el('small', {}, sub)), mid, el('span', { class: 'num' }, v))
  return scroll(g && G('GPU', gpuHeat(g), spark(S.hist.gpu), `${g.pct ?? '–'}%`), scan.line(row), G('CPU', s.cpu.coreTemp ? `${s.cpu.coreTemp}°` : `I/O die ${s.cpu.socTemp ?? '–'}°`, spark(S.hist.cpu), `${s.cpu.pct}%`), G('Memory', `${gb(s.mem.total - s.mem.used)} free`, meter(share(s.mem.used, s.mem.total)), `${Math.round(share(s.mem.used, s.mem.total))}%`), g && (v => G(v.name, `${gb(v.used)} used`, meter(share(v.used, v.total)), `${Math.round(share(v.used, v.total))}%`))(vmem(g)), topNow())
}
const topNow = () => { const t = tm.top(), gpu = !t && (S.snap?.top ?? []).filter(x => x.pct >= 5).slice(0, 3); const l = t ? t.map(g => [g.name, g.cpu.toFixed(1) + '%']) : gpu?.length ? gpu.map(x => [x.name, Math.min(100, x.pct) + '% GPU']) : null; return l ? el('div', { class: 'topnow' }, el('small', {}, 'Top now'), l.map(([n, v]) => el('span', {}, el('b', {}, n), ' ', v))) : null }
// ---- how the PC is shared while projects compete
const shareOf = cwd => S.prefs?.shares?.[cwd.toLowerCase()] ?? 50, same = (a, b) => a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase()
function tellShare() { if (!own('pc')) return; const ps = folders().map(p => ({ cwd: p.cwd, share: shareOf(p.cwd) })), on = !!S.prefs?.sharing, k = JSON.stringify([on, ps]); if (k !== S.shareKey && ps.length) { S.shareKey = k; engine({ t: 'share', on, projects: ps }) } }
function keepShare(p) { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }); tellShare() }
function shareRows(all) { const r = S.share?.rows ?? []; return folders().map(p => ({ p, r: r.find(x => same(x.cwd, p.cwd)) })).filter(x => x.r && (x.r.n || x.r.cpu)).sort((a, b) => b.r.cpu - a.r.cpu).slice(0, all ? 6 : 3) }
function shareBox(all) {
  const rows = shareRows(all), on = !!S.prefs?.sharing, sum = rows.reduce((a, x) => a + shareOf(x.p.cwd), 0) || 1
  const say = x => S.share?.active && x.r.threads ? `${x.r.threads} of ${S.share.cores} threads` : on && rows.length > 1 ? `${Math.round(shareOf(x.p.cwd) / sum * 100)}% when busy` : `${x.r.cpu}% now`
  if (!rows.length) return el('p', { class: 'muted' }, 'No project is running programs right now.')
  return el('div', { class: 'shares' }, rows.map(x => { const out = el('small', {}, say(x)), i = el('input', { type: 'range', min: 5, max: 100, step: 5, value: shareOf(x.p.cwd), 'aria-label': 'Share for ' + nameFor(x.p.cwd) }); i.onpointerdown = () => { S.sliding = true }; i.oninput = () => { S.sliding = true; out.textContent = 'Share ' + i.value }; i.onchange = () => { S.sliding = false; keepShare({ sharing: true, shares: { ...S.prefs?.shares, [x.p.cwd.toLowerCase()]: +i.value } }); refresh() }; return el('label', { class: 'share' }, el('span', {}, nameFor(x.p.cwd)), i, out) }),
    el('div', { class: 'shareend' }, el('small', {}, !on ? 'Move a slider to choose who gets more when projects compete.' : S.share?.active ? 'Competing now, so your split is in force.' : 'Nothing is competing, so everything runs at full speed.'), on && el('button', { class: 'btn', onclick: e => { e.stopPropagation(); keepShare({ sharing: false, shares: {} }); refresh() } }, 'Share evenly')))
}
addEventListener('pointerup', () => { S.sliding = false })
function pcFull() {
  const s = S.snap; if (!s) return el('div', { class: 'pcx' }, pcLeft(), empty('Reading sensors')); const g = s.gpu, ch = (n, v, side, a) => el('div', { class: 'chart' }, el('div', { class: 'muted' }, n), el('div', { class: 'num' }, v), el('div', { class: 'side' }, side.map(x => el('div', {}, x))), a, el('div', { class: 'time' }, el('span', {}, '2 minutes ago'), el('span', {}, 'now')))
  return el('div', { class: 'pcx' }, pcLeft(), el('div', { class: 'scroll vit' }, ...vitals()))
}
function vitals() {
  const s = S.snap, g = s.gpu, ch = (n, v, side, a) => el('div', { class: 'chart' }, el('div', { class: 'muted' }, n), el('div', { class: 'num' }, v), el('div', { class: 'side' }, side.map(x => el('div', {}, x))), a, el('div', { class: 'time' }, el('span', {}, '2 minutes ago'), el('span', {}, 'now')))
  return [el('h3', {}, 'Share between projects'), shareBox(true), el('div', { class: 'charts', style: 'margin-top:18px' }, g && ch(g.name, `${g.pct ?? '–'}%`, [g.edge != null ? `${g.edge}° now` : g.asleep ? 'Resting' : 'No temperature reading', g.hot != null ? `${g.hot}° hottest point` : '', g.watts ? `${g.watts} W` : '', g.fanPct != null ? `Fan ${g.fanPct}%` : ''], spark(S.hist.gpu, 600, 240)), ch(s.cpu.name, `${s.cpu.pct}%`, [s.cpu.coreTemp ? `${s.cpu.coreTemp}° cores` : 'Core temperature needs a sensor app', `${s.cpu.socTemp ?? '–'}° I/O die`], spark(S.hist.cpu, 600, 240))),
    el('h3', {}, 'Each CPU thread'), el('div', { class: 'cores' }, s.cpu.cores.map(c => el('div', {}, el('div', { style: `height:${Math.max(2, c)}%` })))),
    el('div', { class: 'charts', style: 'margin-top:18px' }, el('div', {}, el('h3', {}, 'Using the GPU'), s.top.length ? s.top.slice(0, 5).map(t => el('div', { class: 'gauge' }, el('b', {}, t.name), el('div', { class: 'meter' }, el('div', { style: `width:${Math.min(100, t.pct)}%` })), el('span', { class: 'num' }, Math.min(100, t.pct) + '%'))) : el('p', { class: 'muted' }, 'Nothing is leaning on it.')),
      el('div', {}, el('h3', {}, 'Memory and drives'), el('div', { class: 'gauge' }, el('b', {}, 'Memory'), meter(share(s.mem.used, s.mem.total)), el('small', {}, `${gb(s.mem.total - s.mem.used)} free`)), g && (v => el('div', { class: 'gauge' }, el('b', {}, v.name), meter(share(v.used, v.total)), el('small', {}, `${gb(v.total - v.used)} free`)))(vmem(g)), s.disks.map(d => el('div', { class: 'gauge' }, el('b', {}, 'Drive ' + d.name), meter(share(d.used, d.total)), el('small', {}, `${gb(d.total - d.used)} free`)))))]
}
/* while the task manager is open only the readings beside it are redrawn */
function pcSide() { const k = keyOf('pc', true); if (seen.pc === k) return; const v = nodes.pc.querySelector('.pcx .vit'); if (!v || !S.snap) return paint('pc'); seen.pc = k; if (S.sliding) return; const t = v.scrollTop; v.replaceChildren(...vitals().flat(3).filter(Boolean)); v.scrollTop = t; nodes.pc.querySelector('.note').textContent = parts.pc.note() }
function runsFull() {
  const s = S.snap; if (!s) return empty('Loading');
  return scroll(el('div', { class: 'charts' }, el('div', {}, el('h3', {}, 'Scheduled'), s.jobs.length ? s.jobs.map(j => row('b', j.name, j.at ? when(j.at) : 'Repeats', 'In ' + j.project)) : el('p', { class: 'muted' }, 'Nothing scheduled.'), el('h3', {}, 'Helpers in the last day'), s.subagents.length ? s.subagents.map(a => row(a.running ? 'g' : '', a.name, ago(a.at), a.type)) : el('p', { class: 'muted' }, 'None.')),
    el('div', {}, el('h3', {}, 'Workflow runs'), s.workflows.length ? s.workflows.map(w => row(w.status === 'running' ? 'g' : '', w.name, ago(w.at), `${w.status}, ${w.agents} agents, ${big(w.tokens)} tokens`)) : el('p', { class: 'muted' }, 'None yet.'))))
}
// ---- files
function browse(p, stay) { if (S.barwin) { if (!stay) S.desk?.('browse', p); return } /* Files is on the desktop's page */ S.dirWant = p; engine({ t: 'files.list', path: p }); if (!stay) focus('files') }
const fileRow = f => row(f.dir ? 'b' : '', f.name, f.dir ? '' : size(f.size), null, () => { const p = S.dir.path.replace(/\\$/, '') + '\\' + f.name; if (f.dir) browse(p); else leave(() => { engine({ t: 'files.read', path: p }); focus('files') }) }, S.file?.path?.endsWith('\\' + f.name) && S.focus === 'files' ? 'on' : '')
const discard = (dirty, drop, then) => { if (!dirty) { then(); return } sure({ title: 'Discard your changes?', text: 'They are not saved yet.', ok: 'Discard', danger: true }).then(y => { if (y) { drop(); then() } }) }
const leave = then => discard(S.file?.dirty, () => { S.file.dirty = false }, then)
const fileOps = { make: folder => askText({ title: folder ? 'New folder' : 'New file', value: folder ? 'New folder' : 'notes.txt', ok: 'Create' }).then(n => { if (n?.trim()) engine({ t: 'file.new', dir: S.dir.path, name: n.trim(), folder }) }), rename: f => askText({ title: 'Rename', value: f.name, ok: 'Rename' }).then(n => { if (n?.trim() && n.trim() !== f.name) leave(() => { S.fileOp = f.path; engine({ t: 'file.rename', path: f.path, name: n.trim() }) }) }), del: f => sure({ title: 'Move to the Recycle Bin?', text: f.name + ' can be brought back from the Recycle Bin.', ok: 'Move it', danger: true }).then(y => { if (y) leave(() => { S.fileOp = f.path; engine({ t: 'file.delete', path: f.path }) }) }) }
function viewer() {
  const f = S.file; if (!f) return empty('Choose a file to read or edit it here'); const p = f.path
  const top = el('div', { class: 'top' }, el('b', {}, f.name + (f.dirty ? ' (not saved)' : '')), f.kind === 'text' && act('Ask Claude about it', () => { pickWhere(S.dir.path); $('#say').value = `Look at ${f.path}: `; $('#say').focus() }), act('Open in its app', () => host({ t: 'open', path: p })), (S.fileActs ?? []).filter(a => a.fits(f)).map(a => act(a.t, () => { if (a.t === 'Edit in Photo') STUDIO.used('photo', f.path ?? p, f.name); a.go(f) })) /* studio.photo */, /project\.godot$/i.test(p) && act('Open in Workstation Engine', () => { STUDIO.used('godot', p.replace(/[\\/]project\.godot$/i, ''), base(p.replace(/[\\/]project\.godot$/i, ''))); engine({ t: 'godot.open', path: p }) }) /* studio: Godot */, /\.(mp4|m4v|mov|mkv|webm|avi|wmv)$/i.test(p) && act('Edit in Video', () => { STUDIO.used('video', p); window.__studio?.video?.open(p) }, 'main'), /\.blend\d*$/i.test(p) && act('Open in Blender', () => { STUDIO.used('blender', p); engine({ t: 'blender.open', path: p }) }, 'main') /* studio: blender */ /* studio: video */, act('Rename', () => fileOps.rename(f)), act('Delete', () => fileOps.del(f)), f.kind === 'text' && act('Save', saveFile, 'main'))
  return el('div', { class: 'view' }, top, f.kind === 'text' ? el('textarea', { value: f.text, spellcheck: false, 'aria-label': f.name, oninput: e => { f.text = e.target.value; if (!f.dirty) { f.dirty = true; top.firstChild.textContent = f.name + ' (not saved)' } } }) : f.kind === 'image' ? el('div', { class: 'pic' }, el('img', { src: f.data, alt: f.name })) : empty('This file opens in its own app', act('Open it', () => host({ t: 'open', path: p }))))
}
const saveFile = () => { const f = S.file; if (f?.kind === 'text' && f.dirty) engine({ t: 'files.write', path: f.path, text: f.text, at: f.at }) }
// ---- brain: the notes all your chats share. Pages on the left, the open one on the right to read or change.
const wiki = () => (S.brain?.pages ?? []).filter(p => p.kind === 'wiki'), since = t => ago(t) === 'now' ? 'just now' : ago(t) + ' ago'
const leavePage = then => discard(S.page?.dirty, () => { S.page.dirty = false }, then)
const openPage = p => leavePage(() => { if (S.page) S.page.dirty = false; S.pageWant = p; engine({ t: 'brain.read', path: p }); if (S.focus !== 'brain') focus('brain') })
const pageRow = p => row(Date.now() - p.at < 864e5 ? 'g' : p.kind === 'wiki' ? 'b' : '', p.title, ago(p.at), null, () => openPage(p.path), S.page?.path === p.path && S.focus === 'brain' ? 'on' : '')
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : '', noteName = n => n.replace(/^\d{4}-\d\d-\d\d-?/, '').replace(/-/g, ' ') || n
const noteRow = r => row(r.kept ? '' : 'g', noteName(r.name), ago(r.at), null, () => openPage(r.path), S.page?.path === r.path && S.focus === 'brain' ? 'on' : '')
const pickBrain = () => { S.folderFor = 'brain'; host({ t: 'folder' }) }
function brainList() { const b = S.brain, d = b.pages.filter(p => p.kind === 'done'), n = b.raw, rec = b.recent ?? []
  return [el('h3', {}, 'Pages'), wiki().map(pageRow), d.length ? [el('h3', {}, 'Finished work'), d.map(pageRow)] : null, el('p', { class: 'muted', style: 'margin:16px 0 10px' }, !b.on ? 'Off in Settings. Chats do not use it now.' : n ? `${n} new ${n === 1 ? 'note waits' : 'notes wait'}. Tidied tonight.` : b.tidied ? 'Tidied ' + since(b.tidied) + '.' : 'Chats add notes as you work.'), b.last ? el('p', { class: 'muted', style: 'margin:0 0 10px;overflow-wrap:anywhere' }, cap(b.last) + '.') : null,
    el('div', { class: 'btns' }, b.on && b.can !== false ? act(b.going ? 'Tidying…' : 'Tidy now', () => engine({ t: 'brain.tidy' }), n && !b.going ? 'main' : '') : null, act('Open folder', () => host({ t: 'open', path: b.dir }))),
    rec.length ? [el('h3', {}, 'Recently saved'), rec.map(noteRow)] : null,
    el('h3', {}, 'Folder'), el('p', { class: 'muted', style: 'margin:0 0 4px;overflow-wrap:anywhere', title: 'Where the notes are kept' }, b.dir), el('div', { class: 'btns' }, act('Choose another', pickBrain), b.usual === false ? act('Use the usual one', () => engine({ t: 'brain.dir' })) : null)] }
function brainFull() { return S.brain ? el('div', { class: 'split' }, el('div', {}, scroll(brainList())), pageView()) : empty('Opening your notes') }
function pageView() {
  const f = S.page; if (!f) return empty(wiki().length ? 'Pick a page to read or change it' : 'Nothing remembered yet', el('div', {}, 'Chats add notes as you work.'))
  const top = el('div', { class: 'top' }, el('b', {}, f.name + (f.dirty ? ' (not saved)' : '')), act('Save', savePage, 'main'))
  return el('div', { class: 'view' }, top, el('textarea', { value: f.text, spellcheck: false, 'aria-label': f.name, oninput: e => { f.text = e.target.value; if (!f.dirty) { f.dirty = true; top.firstChild.textContent = f.name + ' (not saved)' } } }))
}
const savePage = () => { const f = S.page; if (f?.dirty) engine({ t: 'brain.write', path: f.path, text: f.text, at: f.at }) }
// while you read or type there, only the list beside the page is redrawn
function brainSide() { const s = nodes.brain.querySelector('.split .scroll'); if (!s || !S.brain) return paint('brain', true); const t = s.scrollTop; s.replaceChildren(...brainList().flat(3).filter(Boolean)); s.scrollTop = t; nodes.brain.querySelector('.note').textContent = parts.brain.note() }
// ---- apps
const icon = (a, pin) => { const got = S.icons.get(a.path); if (got === undefined) { S.icons.set(a.path, null); host({ t: 'icon', path: a.path }) } const b = el('button', { class: 'app', title: a.name, onclick: e => { e.stopPropagation(); if (a.dir) browse(a.path); else { host({ t: 'open', path: a.path }); toast(`Opening ${a.name}`) } } }, got ? el('img', { src: got, alt: '' }) : el('div', { class: 'ph', 'data-icon': a.path }, a.name[0]), el('span', {}, a.name)); return pin ? el('div', { class: 'appbox' }, b, el('button', { class: 'pin', onclick: e => { e.stopPropagation(); S.pins = S.pins.includes(a.path) ? S.pins.filter(x => x !== a.path) : [...S.pins, a.path]; engine({ t: 'prefs', prefs: { pins: S.pins } }); paint('apps', true) } }, S.pins.includes(a.path) ? 'Unpin' : 'Pin')) : b }
const JUNK = /\b(help|documentation|dokumentation|manual|readme|release notes|on the web|website|uninstall|tutorial|faq|bug report|error report|releases and|\(x64\)|\(64-bit\)|setup|config file|license)\b/i
function appsFull() {
  const grid = el('div', { class: 'icons' }), fill = () => { const q = S.find.toLowerCase(); grid.replaceChildren(...S.apps.filter(a => q ? a.name.toLowerCase().includes(q) : !JUNK.test(a.name)).map(a => icon(a, true))) }; fill()
  return scroll(S.desktop.length > 0 && [el('h3', {}, 'On your desktop'), el('div', { class: 'icons' }, S.desktop.map(a => icon(a)))], S.pins.length > 0 && [el('h3', {}, 'Pinned'), el('div', { class: 'icons' }, S.pins.map(p => S.apps.find(a => a.path === p)).filter(Boolean).map(a => icon(a, true)))], el('h3', {}, 'All apps'), el('input', { class: 'find', placeholder: 'Find an app', value: S.find, oninput: e => { S.find = e.target.value; fill() } }), grid)
}
// ---- terminal
const line = l => el('div', { class: l.cmd ? 'cmd' : l.err ? 'er' : l.typed ? 'typed' : '' }, l.cmd ? `${base(l.cwd)}> ${l.text}` : l.text || ' ')
function termFull() {
  const out = el('div', { class: 'out' }, S.term.map(line)); setTimeout(() => { out.scrollTop = 1e9 })
  return el('div', { class: 'term' }, out, el('form', { onsubmit: e => { e.preventDefault(); const i = e.target.elements[0]; if (S.trun) { engine({ t: 'term.in', text: i.value }); S.term.push({ text: i.value, typed: 1 }); i.value = ''; paint('term', true); return } if (i.value.trim()) { sh(i.value); i.value = '' } } }, el('span', { class: 'cmd', style: 'margin:0' }, base(S.tcwd) + '>'), el('input', { 'aria-label': 'Command', placeholder: S.trun ? 'Running. Type an answer for it and press Enter' : 'Type a PowerShell command', onkeydown: e => { if (e.key === 'ArrowUp') { const h = S.term.filter(l => l.cmd); S.hi = Math.min(h.length, (S.hi ?? 0) + 1); e.target.value = h.at(-S.hi)?.text ?? '' } } }), S.trun ? [el('button', { class: 'btn' }, 'Send'), el('button', { class: 'btn', type: 'button', onclick: () => engine({ t: 'term.stop' }) }, 'Stop')] : el('button', { class: 'btn' }, 'Run')))
}
const sh = text => { if (text.trim() === 'cls' || text.trim() === 'clear') { S.term = []; return paint('term', true) } S.hi = 0; engine({ t: 'term.run', text, cwd: S.tcwd }) }
// ---- conversation
// the bar always talks to the conversation on screen: opening one points the bar at it
const follow = p => { S.chat = 'see-' + p.key; if (S.to !== S.chat) setTo(S.chat); S.prefs = { ...S.prefs, last: p.key }; engine({ t: 'prefs', prefs: { last: p.key } }); engine({ t: 'chat.follow', session: p.key, cwd: p.cwd, name: p.name }) }
// ---- the chat box is set to one conversation and stays with it, whatever you open or look at. Only you change that: in its menu, with
// "Talk here" above a conversation, or by starting a new one.
function barTo() {
  if (!S.to || S.focus !== 'chat') return null; const had = S.chats.get(S.to), key = S.to.startsWith('see-') ? S.to.slice(4) : had?.session, open = key && S.snap?.sessions?.find(s => s.key === key && s.kind === 'session'), made = key && [...S.chats.values()].find(c => !c.see && c.session === key && !c.fork)
  // the same conversation goes by another id once it is opened or closed in the Claude app
  const pinned = S.toPin === S.to && had && !had.see /* opened here on purpose: never re-routed to the Claude app's copy */, id = pinned ? S.to : made && !(made.joined && open?.host) ? made.id : S.to.startsWith('see-') || had?.joined && open?.host ? 'see-' + key : S.to, c = S.chats.get(id), see = id.startsWith('see-'), p = key && (S.snap?.projects.find(p => p.key === key) ?? favs().find(f => f.key === key))
  const busy = see ? open?.status === 'busy' : !!c?.busy, waits = !!c?.needs || see && open?.status === 'waiting' || !!asked(key), l = S.items.get(id)
  return { id, key: key ?? id, session: key, c, see, open: !!open, busy, waits, cwd: c?.cwd ?? open?.cwd ?? p?.cwd, name: S.prefs?.names?.[key] ?? open?.name ?? p?.name ?? c?.title ?? 'New conversation', state: waits ? 'wait' : busy ? 'work' : '', bad: l?.at(-1)?.k === 'err' }
}
const drafts = new Map(), swapDraft = (a, b) => { const s = $('#say'); if (!s || a === b) return; const v = s.value; if (v.trim()) drafts.set(a ?? '-', v); else drafts.delete(a ?? '-'); const n = drafts.get(b ?? '-') ?? ''; drafts.delete(b ?? '-'); if (n !== v) { s.value = n; s.oninput?.() } }
function setTo(id, keep) { if (!keep) swapDraft(S.to, id); S.to = id; S.prefs = { ...S.prefs, to: id }; engine({ t: 'prefs', prefs: { to: id } }); bar() }
// the engine keeps up with it also while something else is on screen
function tellTo(t) { const s = t?.see ? t.session : null, k = s ?? '-'; if (!S.up || S.screen || S.barwin || k === S.toKey) return; S.toKey = k; engine(s ? { t: 'chat.bar', session: s, cwd: t.cwd ?? S.home, name: t.name } : { t: 'chat.bar' }) }
const view = t => { if (t.see) { S.chat = t.id; follow({ key: t.session, cwd: t.cwd ?? S.home, name: t.name }) } else openChat(t.id) }
const fresh = () => { S.chat = null; setTo(null); S.focus === 'chat' ? paint('chat', true) : focus('chat'); $('#say').focus() }
const mark = p => { const on = isFav(p.key); S.prefs = { ...S.prefs, favs: on ? favs().filter(f => f.key !== p.key) : [...favs(), { key: p.key, name: p.name, cwd: p.cwd }] }; engine({ t: 'prefs', prefs: { favs: S.prefs.favs } }); paint('chat', true); refresh(); bar() }
// everything the box can be set to: your projects, and conversations that exist only on this desktop
function talks() {
  const made = mine().filter(c => !realOf(c)), P = projects().map(p => { const c = made.find(c => c.session === p.key), s = elsewhere().find(s => s.key === p.key); return { key: p.key, id: c?.id ?? 'see-' + p.key, name: p.name, cwd: p.cwd, at: p.last, fav: isFav(p.key), state: c?.needs || s?.status === 'waiting' || asked(p.key) ? 'wait' : c?.busy || s?.status === 'busy' || p.busy ? 'work' : '' } })
  return [...P, ...made.filter(c => !P.some(p => p.key === c.session)).map(c => ({ key: c.session ?? c.id, id: c.id, name: S.prefs?.names?.[c.session] ?? c.title, cwd: c.cwd, at: c.at, fav: isFav(c.session ?? c.id), state: c.needs ? 'wait' : c.busy ? 'work' : '' }))].sort((a, b) => b.at - a.at)
}
// above a conversation the box is not set to: one press sets it
const here = el('button', { class: 'btn here', type: 'button', hidden: true, onclick: () => { setTo(S.chat); $('#say').focus() } }, 'Talk here')
const inApp = c => S.snap?.sessions?.find(s => s.key === c.session)?.host, goApp = c => host({ t: 'open', path: 'claude://claude.ai/epitaxy/' + inApp(c) })
function openChat(id) { S.chat = id; if (S.to !== id) setTo(id); S.toPin = S.chats.get(id)?.see ? null : id /* you opened this chat here yourself: the bar sends to exactly it */; if (!S.items.has(id)) engine({ t: 'chat.open', id }); const c = S.chats.get(id); if (c) pickWhere(c.cwd); focus('chat') }
let thread = null, extras = null; const folded = new Set()
// Under the title: what Claude plans to do and how far it is, and how full its memory of this conversation is
const THINK = { '': 'Usual thinking', low: 'Quick', medium: 'Medium thinking', high: 'Thinks hard', xhigh: 'Thinks harder', max: 'Thinks hardest' }
// effort as a sliding bar with the same steps Claude itself offers: more effort thinks longer and uses more of your limits
const EFFORT = { '': 'Default', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' }
const effortSel = (v, fn, list = S.can.efforts) => { const l = ['', ...list], n = l.length - 1, i0 = Math.max(0, l.indexOf(v ?? '')), nm = i => EFFORT[l[i]] ?? l[i]
  // glides under the mouse; the nearest level's name shows while you drag, and it eases onto that level when you let go
  let at = i0, anim = 0, step = i0; const name = el('b', {}, nm(i0)), ticks = el('span', { class: 'ticks' }, l.map((_, i) => el('i', { style: `left:${n ? i / n * 100 : 0}%`, class: i === i0 ? 'on' : '' })))
  const r = el('input', { type: 'range', min: 0, max: n, step: 'any', value: i0, 'aria-label': 'Effort', 'aria-valuetext': nm(i0) }), rail = el('span', { class: 'rail' }, ticks, r), cv = el('canvas', { class: 'fx', 'aria-hidden': 'true' })
  const box = el('label', { class: 'effort-slide', title: 'How hard Claude thinks. More effort is slower and uses more of your limits.' }, cv, el('span', {}, 'Effort'), rail, name)
  // more effort: a burst of power from the knob; less: a calm breath that settles
  const bits = []; let ring = null, fxOn = 0, last = 0
  function fire(dir, i) { const p = n ? i / n : 0; box.style.setProperty('--p', p.toFixed(2)); for (const c of ['surge', 'calm']) box.classList.remove(c); name.classList.remove('up', 'down'); void box.offsetWidth; box.classList.add(dir > 0 ? 'surge' : 'calm'); name.classList.add(dir > 0 ? 'up' : 'down')
    if (document.body.classList.contains('still')) return; const B = box.getBoundingClientRect(), R = r.getBoundingClientRect(), x = R.left - B.left + 7 + (n ? +r.value / n : 0) * (R.width - 14) + 24, y = B.height / 2 + 24
    if (dir > 0) { for (let k = 0, m = 8 + Math.round(p * 20); k < m; k++) { const a = (Math.random() * 1.7 - .85) * Math.PI / 2 + (Math.random() < .25 ? Math.PI : 0), v = 50 + Math.random() * 140 * (.6 + p); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, g: 120, s: 1.6 + Math.random() * (2 + p * 2), rot: Math.random() * 6, spin: (Math.random() - .5) * 14, life: .35 + Math.random() * .35, age: 0, c: ['#ffffff', '#8ff3cd', '#5b9bff', '#b9fff0'][k % 4] }) } ring = { x, y, r: 3, to: 20 + p * 26, a: .95, age: 0, life: .45, c: '143,243,205' } }
    else { for (let k = 0; k < 7; k++) bits.push({ x: x + (Math.random() - .5) * 16, y: y - 6 + Math.random() * 4, vx: (Math.random() - .5) * 18, vy: 8 + Math.random() * 18, g: 0, s: 1.4 + Math.random() * 1.6, rot: Math.random() * 6, spin: (Math.random() - .5) * 2, life: .9 + Math.random() * .5, age: 0, c: '#8fb8ff' }); ring = { x, y, r: 30, to: 5, a: .55, age: 0, life: .9, c: '91,155,255' } }
    if (!fxOn) { fxOn = 1; last = performance.now(); requestAnimationFrame(tick) } }
  function tick(t) { const dt = Math.min(.05, (t - last) / 1000); last = t; const d = devicePixelRatio || 1, W = box.offsetWidth + 48, H = box.offsetHeight + 48; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.width = W + 'px'; cv.style.height = H + 'px' }
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H)
    if (ring) { ring.age += dt; const k = Math.min(1, ring.age / ring.life), e = 1 - Math.pow(1 - k, 3), rr = ring.r + (ring.to - ring.r) * e; g.beginPath(); g.arc(ring.x, ring.y, Math.max(.5, rr), 0, Math.PI * 2); g.strokeStyle = `rgba(${ring.c},${(ring.a * (1 - k)).toFixed(3)})`; g.lineWidth = 2.2 * (1 - k * .6); g.shadowColor = `rgba(${ring.c},.9)`; g.shadowBlur = 10; g.stroke(); if (k >= 1) ring = null }
    for (let k = bits.length - 1; k >= 0; k--) { const b = bits[k]; b.age += dt; if (b.age >= b.life) { bits.splice(k, 1); continue } b.vy += b.g * dt; b.vx *= 1 - dt * 1.5; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.spin * dt; const a = 1 - b.age / b.life
      g.save(); g.translate(b.x, b.y); g.rotate(b.rot); g.globalAlpha = a; g.fillStyle = b.c; g.shadowColor = b.c; g.shadowBlur = 8; g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s); g.restore() }
    if (bits.length || ring) requestAnimationFrame(tick); else { fxOn = 0; g.clearRect(0, 0, W, H) } }
  const paint = x => { const k = n ? x / n : 0, i = Math.round(x); r.style.setProperty('--k', k); name.textContent = nm(i); r.setAttribute('aria-valuetext', nm(i)); [...ticks.children].forEach((t, j) => t.classList.toggle('on', j === i)); if (i !== step) { const dir = Math.sign(i - step); step = i; fire(dir, i) } }
  const land = to => { cancelAnimationFrame(anim); const from = +r.value, t0 = performance.now(), go = t => { const p = Math.min(1, (t - t0) / 220), e = 1 - Math.pow(1 - p, 3); r.value = from + (to - from) * e; paint(+r.value); if (p < 1) anim = requestAnimationFrame(go); else { r.value = to; paint(to); if (to !== at) { at = to; fn(l[to]) } } }; anim = requestAnimationFrame(go) }
  r.oninput = () => { cancelAnimationFrame(anim); paint(+r.value) }; r.onchange = () => land(Math.round(+r.value))
  r.onkeydown = e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] ?? (e.key === 'Home' ? -n : e.key === 'End' ? n : 0); if (!d) return; e.preventDefault(); land(Math.max(0, Math.min(n, Math.round(+r.value) + d))) }
  paint(i0); return box }
function showExtras(id) {
  const c = S.chats.get(id); if (!extras || S.chat !== id || !c) return; const t = planFrom(c, S.items.get(id)), steps = stepsFrom(S.items.get(id)), pct = c.use ? Math.min(100, Math.round(c.use.n / c.use.of * 100)) : 0, k = JSON.stringify([id, t, steps.map(i => [i.name, i.state, stepDetail(i)]), c.helpers, pct, !!c.busy, uses.lifeOf(c)?.n, c.use?.n, plus.sum(c), c.fresh]); if (extras.k === k) return; const was = extras.querySelector('details.todo'); if (was && !was.open) folded.add(id); else if (was) folded.delete(id); const open = !folded.has(id); extras.k = k
  extras.replaceChildren(...[fc.meter(uses.strip(c, c.see ? null : () => plus.context(c)), c), ...plus.under(c), checklist({ ...c, items: S.items.get(id), todo: planFrom(c, S.items.get(id)) }, open),
    pct >= 50 && !c.see ? el('div', { class: 'memory' }, el('span', { class: 'muted' }, `Memory of this conversation: ${pct}% full`), !c.busy && act('Sum up to make room', () => engine({ t: 'chat.send', id, text: '/compact' }))) : null].filter(Boolean)); fc.sync(c, extras.parentNode) /* Fresh chat: its pill, and its card if open */
}
// ---- a question Claude asked that you have not answered stays pinned at the top of the chat with answers to tap, and shows on the home screen
function qDone() { try { return JSON.parse(localStorage.qdone || '[]') } catch { return [] } }
function question(c) { if (!c || c.busy || c.needs) return null; const it = S.items.get(c.id); if (!it) return null; const i = it.findLastIndex(x => x.k === 'text' || x.k === 'user'); if (i < 0 || it[i].k !== 'text' || qDone().includes(c.id + ':' + i)) return null
  const t = String(it[i].text).replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]/g, '').slice(-700), all = t.match(/[^.!?\n]*\?/g); const q = all?.at(-1)?.trim(); return q && q.length > 6 ? { q, key: c.id + ':' + i } : null }
window.__q = question
// questions from the last day nobody has answered, newest first
function openQuestions() { const now = Date.now(); return [...S.chats.values()].filter(c => now - (c.at ?? 0) < 864e5).map(c => [c, question(c)]).filter(x => x[1]).sort((a, b) => (b[0].at ?? 0) - (a[0].at ?? 0)) }
// answers to tap: a quick guess at once, then three better ones a small model writes from what Claude said
function replies(c, x) { if (S.prefs?.replies === false) return []; const R = S.rep ??= { got: new Map(), want: new Set() }, got = R.got.get(x.key); if (got) return got
  if (!R.want.has(x.key)) { R.want.add(x.key); const t = (S.items.get(c.id) ?? []).findLast(i => i.k === 'text')?.text; engine({ t: 'q.replies', key: x.key, q: x.q, ctx: String(t ?? '').slice(-900) }) } return quick(x.q) }
function quick(q) { const l = q.toLowerCase().replace(/^((so|and|also|ok|okay|then|great|done|if so|if not)[,.!]?\s+)+/, '')
  if (/^(want|shall i|should i|would you like|do you want|ok if|okay if|mind if|can i|could i|may i|ready)\b|\b(want me to|should i|shall i|would you like me|do you want me)\b/.test(l)) return ['Yes, go ahead', 'Not now', 'Tell me more first']
  if (/^(do|does|did|is|are|was|were|have|has|had|can|could|will|would|any)\b/.test(l)) return ['Yes', 'No', 'Not sure']
  return ['You decide', 'Tell me more first'] }
on('q.replies', m => { if (!Array.isArray(m.list) || !m.list.length) return; (S.rep ??= { got: new Map(), want: new Set() }).got.set(m.key, m.list.map(String).slice(0, 3)); pin(); refresh() })
// sends your answer to that conversation, wherever you are
function reply(c, t) { if (barTo()?.id !== c.id) setTo(c.id); send(t) }
// opens the conversation right at its question: the card to answer, or the pinned question with its answers
function toQuestion(c) { if (c.see) view({ id: c.id, see: true, session: c.session, cwd: c.cwd, name: c.title }); else openChat(c.id)
  let n = 0; const land = () => { const card = thread?.dataset.chat === c.id ? [...thread.querySelectorAll('.askcard:not(.done)')].at(-1) : null, at = card || (pinEl?.isConnected && !pinEl.hidden ? pinEl : null); if (!at) { if (++n < 14) setTimeout(land, 150); return }
    at.scrollIntoView({ block: card ? 'center' : 'nearest', behavior: 'smooth' }); at.classList.remove('flash'); void at.offsetWidth; at.classList.add('flash'); if (!card) $('#say').focus({ preventScroll: true }) }; setTimeout(land, 120) }
let pinEl = null
function pin() { if (!pinEl?.isConnected) return; const c = S.chats.get(S.chat), x = question(c), r = x ? replies(c, x) : [], k = x ? x.key + '|' + r.join('|') : ''; if (k === pinEl.dataset.k) return; pinEl.dataset.k = k; pinEl.hidden = !x; if (!x) return pinEl.replaceChildren()
  pinEl.replaceChildren(el('span', { class: 'pin' }, '?'), el('div', { class: 'pq' }, el('small', {}, 'Claude asked you'), el('b', {}, x.q), el('div', { class: 'qr' }, r.map(t => el('button', { class: 'qa', type: 'button', onclick: () => reply(c, t) }, t)), el('button', { class: 'qa own', type: 'button', onclick: () => $('#say').focus() }, 'Write my own'))), el('button', { class: 'x', type: 'button', title: 'Not needed', onclick: () => { localStorage.qdone = JSON.stringify([...qDone(), x.key].slice(-200)); pin(); refresh() } }, '×')) }
setInterval(pin, 800)
function talk() {
  const c = S.chats.get(S.chat); if (!c && barTo()) { thread = null; const t = barTo(); return empty('Your chat box is set to ' + t.name, act('Show it', () => view(t), 'main'), act('Start a new conversation', () => fresh())) } if (!c) { thread = null; const w = S.where; return empty(w ? `A new conversation in ${nameFor(w)}` : 'A new conversation', el('div', {}, 'Type below. ' + askName() + ' can read and change files in that folder, and asks before anything risky.'), away() && act('Sign in to Claude', () => engine({ t: 'signin' }), 'main'), el('div', { class: 'btns' }, (() => { const b = act('Compare models', () => plus.compareMenu(b)); return b })(), (() => { const b = act('Send later', () => plus.laterMenu(b)); return b })())) }
  thread = el('div', { class: 'thread', 'data-chat': c.id }); watchScroll(thread); stick = true; fillThread(); const own = !(c.see && isOpen(c))
  setTimeout(() => { showExtras(c.id); pin() }); pinEl = el('div', { class: 'pinq', hidden: true }); return el('div', { class: 'talk' }, S.spareBanner?.(c.id) /* a finished spare-time task: plain that nothing is applied yet */, el('div', { class: 'top' }, el('b', {}, c.title), el('span', { class: 'muted' }, c.see ? isOpen(c) ? 'Open in the Claude app. Sending from here moves it here' + (rowOf(c)?.jobs ? ', with its scheduled jobs.' : '.') : 'Closed in the Claude app. Reply to carry it on here.' : realOf(c) ? 'Old copy, separate from the real chat.' : c.copy ? 'Desktop copy. The Claude app does not see replies made here.' : ''), realOf(c) && act('Go to the real chat', () => follow(realOf(c)), 'main'), c.see && rowOf(c)?.host && S.prefs?.takeover === false && act('Take over', () => engine({ t: 'chat.take', id: c.id, effort: S.prefs?.effort })), here,   !own && el('small', { class: 'muted', title: 'This chat is still running in the Claude app. Your choices here apply when it moves to the desktop, which happens with your next message from here.' }, 'Applies from your next message here'), ctl.top(c), plus.menu(c)), pinEl, extras = el('div', { class: 'extras' }), plus.wrap(thread))
}
const setMode = m => { S.mode = m; S.prefs = { ...S.prefs, mode: m }; engine({ t: 'prefs', prefs: { mode: m } }) } // your last choice is used for the next conversation too
const modeSel = (v, fn) => el('select', { 'aria-label': 'What Claude may do', onchange: e => fn(e.target.value) }, [['default', 'Asks before changes'], ['auto', 'Just does it, asks if risky'], ['acceptEdits', 'Edits files freely'], ['plan', 'Plans only']].map(([k, t]) => el('option', { value: k, selected: k === v }, t)))
const ctl = chatControls({ S, act, effortSel, modeSel, setMode }) /* the header's controls follow the chat: Claude leaving plan mode shows at once */
const VERB = { Step: '', Browser: 'Used the browser', CronCreate: 'Scheduled', SendUserFile: 'Sent you a file', Bash: 'Ran', PowerShell: 'Ran', Read: 'Read', Edit: 'Edited', Write: 'Wrote', Grep: 'Searched', Search: 'Searched', Glob: 'Looked for', WebSearch: 'Searched the web', WebFetch: 'Read page', Agent: 'Sent a helper', Helper: 'Handed to', Task: 'Sent a helper', Plan: 'Checklist' }
const BARE = /^(read_file|grep|write|search_replace|glob|list_dir|todo_write|run_terminal_command|search_tool|read|edit|bash|checklist)$/i
const slot = () => el('div', { class: 'tool stacked', hidden: true, style: 'display:none' })
const planRow = i => i?.k === 'tool' && (i.name === 'Plan' || i.sum === 'todo_write' || i.sum === 'checklist')
const toolRun = i => i?.k === 'tool' && i.name !== 'Agent' && i.name !== 'Helper'
const stepSum = i => stepDetail(i)
function item(i, c) {
  { const f = fc.item(i, c); if (f) return f } /* Fresh chat: the handoff message, the links both ways, a question to the old chat */
  if (i.k === 'user') return px.you(el('div', { class: 'you' }, i.pics?.length ? el('div', { class: 'pics' }, i.pics.map(p => el('img', { src: p, alt: 'Picture you sent' }))) : null, i.text, i.way && el('small', { class: 'way' }, i.way), plus.tools(i, c)), i)
  if (i.k === 'text') { const l = S.items.get(c.id) ?? [], p = l.slice(0, l.indexOf(i)).reverse().find(x => x.k === 'text' && x.by); return px.reply(i.by && i.by !== (p?.by ?? 'Claude Opus') ? el('div', {}, el('div', { class: 'said' }, i.by), md(i.text)) : md(i.text), i, c) }
  if (i.k === 'aside' || i.k === 'duel') return plus.item(i, c)
  if (i.k === 'note') return el('div', { class: 'muted summed' }, i.text)
  if (i.k === 'tool' && i.diff) { const a = i.plus ?? i.diff.filter(x => x[0] === '+').length, d = i.minus ?? i.diff.filter(x => x[0] === '-').length, f = i.file ?? ''; return el('details', { class: 'tool edit ' + i.state }, el('summary', {}, el('b', {}, VERB[i.name] ?? 'Edited'), ' ', f.split(/[\\/]/).at(-1), a > 0 && el('span', { class: 'add' }, ' +' + a), d > 0 && el('span', { class: 'del' }, ' −' + d)), diffBox(i.diff), i.state === 'bad' && i.out ? el('pre', {}, i.out) : null, /^[a-z]:[\\/]/i.test(f) ? act('Open in Files', () => leave(() => { engine({ t: 'files.read', path: f }); focus('files') })) : null) }
  if (i.k === 'tool' && i.name === 'Agent') return helperCard(i, c)
  if (i.k === 'tool' && planRow(i)) return slot() /* the plan lives in the checklist, not as a row of its own */
  if (i.k === 'tool') return el('details', { class: 'tool ' + i.state }, el('summary', {}, el('b', {}, (i.by ? i.by + ': ' : '') + (VERB[i.name] ?? i.name)), ' ', stepSum(i)), i.out ? el('pre', {}, i.out) : null)
  if (i.k === 'err') { const [head, tip] = plainErr(i.text), u = (S.items.get(c.id) ?? []).findLast(x => x.k === 'user')
    return el('div', { class: 'oops' }, el('b', {}, head), tip ? el('span', {}, tip) : null, el('details', {}, el('summary', {}, 'Details'), el('pre', {}, i.text)), u && !c.busy && !c.see ? act('Try again', () => engine({ t: 'chat.send', id: c.id, text: u.text }), 'main') : null) }
  if (i.k === 'signin') return el('div', { class: 'askcard' }, el('h4', {}, 'Claude needs you to sign in'), el('div', {}, 'A window opens and walks you through it. Then ask again.'), el('div', { class: 'btns' }, act('Sign in', () => engine({ t: 'signin' }), 'main')))
  if (i.k === 'ask') return askCard(i, c)
}
const diffBox = d => el('pre', { class: 'diff' }, d.map(x => el('span', { class: x[0] === '+' ? 'add' : 'del' }, x + '\n')))
// ---- a helper at work: its last 3 steps under its line (all of them a press away), what it is saying, and a Stop for just that helper. Done, it folds back to one line.
const hcard = new Map() /* by helper: its fold open, every step shown, stopping, how many steps were drawn */
function helperCard(i, c) {
  const st = hcard.get(i.id) ?? hcard.set(i.id, {}).get(i.id), going = i.state === 'run', l = i.steps ?? [], n = i.stepsN ?? l.length, fresh = n - (st.n ?? n); st.n = n
  const step = (x, k) => el('div', { class: 'hstep ' + (x.st === 'run' && !going ? 'stopped' : x.st) + (k >= l.length - fresh ? ' new' : ''), title: x.e ?? '' }, el('b', {}, VERB[x.n] ?? x.n), ' ', x.s)
  const some = st.all || l.length <= 3 ? l : l.slice(-3), said = S.sub?.get(i.id) || (going ? i.said : ''), redraw = () => thread?.querySelector(`.tool.helper[data-tid="${CSS.escape(i.id)}"]`)?.replaceWith(helperCard(i, c))
  const stop = e => { e.stopPropagation(); st.stop = true; e.currentTarget.textContent = 'Stopping…'; e.currentTarget.disabled = true; engine({ t: 'chat.task.stop', id: c.id, task: i.task }); setTimeout(() => { if (st.stop && i.state === 'run') { st.stop = false; redraw() } }, 9000) }
  const live = going && (l.length || said || i.task) ? el('div', { class: 'hlive' }, l.length ? el('div', { class: 'hsteps' }, some.map((x, k) => step(x, l.length - some.length + k))) : null, el('div', { class: 'hsaid' }, said ?? ''), el('div', { class: 'hbar' }, l.length > 3 ? el('button', { class: 'hmore', type: 'button', onclick: e => { e.stopPropagation(); st.all = !st.all; redraw() } }, st.all ? 'Show fewer' : 'All ' + n + ' steps') : null, i.task ? el('button', { class: 'hstop', type: 'button', disabled: !!st.stop, onclick: stop }, st.stop ? 'Stopping…' : 'Stop helper') : null)) : null
  return el('div', { class: 'tool helper ' + i.state, 'data-tid': i.id }, el('details', { open: st.open || undefined, ontoggle: e => { st.open = e.target.open } }, el('summary', {}, el('b', {}, 'Helper'), ' ', i.sum, el('span', { class: 'brief' }, i.brief ? ' · ' + i.brief : going ? ' · working' : i.state === 'stopped' ? ' · stopped' : '')),
    el('div', { class: 'hand' }, i.ask ? [el('h5', {}, 'What it was asked'), md(i.ask)] : null, !going && l.length ? [el('h5', {}, n > l.length ? 'What it did, last ' + l.length + ' of ' + n : 'What it did'), el('div', { class: 'hsteps' }, l.map(x => step(x, -1)))] : null, i.report ? [el('h5', {}, 'What it found'), md(i.report)] : i.state === 'stopped' ? el('p', { class: 'muted' }, 'Stopped before it finished.') : i.out ? el('pre', {}, i.out) : null)), live)
}
on('chat.sub', m => { const s = S.sub ??= new Map(); if (m.text) s.set(m.tid, m.text); else s.delete(m.tid); const n = shown(m.id) && thread.querySelector(`.tool.helper[data-tid="${CSS.escape(m.tid)}"] .hsaid`); if (n) n.textContent = m.text || ((S.items.get(m.id) ?? []).find(x => x.id === m.tid)?.said ?? '') })
// ---- what you send while the AI works waits at the foot of the chat, in dimmer glass, until it reads it. Take back (or Up in an empty box) puts it back in the box.
const qNode = (c, q) => { const who = leadOf(c); return el('div', { class: 'you queued' + (q.lost ? ' lost' : ''), 'data-u': q.u, 'data-lost': q.lost ? '1' : '' }, q.pics?.length ? el('div', { class: 'pics' }, q.pics.map(p => el('img', { src: p, alt: 'Picture you sent' }))) : null, q.text, el('div', { class: 'qfoot' }, el('small', { class: 'qsay' }, q.lost ? 'Not sent. ' + who + ' stopped first' : who + ' reads this next'), el('button', { class: 'qback', type: 'button', title: q.lost ? 'Put it back in the box' : 'Put it back in the box before ' + who + ' reads it. Up does it too', onclick: e => { e.stopPropagation(); takeBack(c.id, q.u) } }, 'Take back'))) }
const qKey = c => (c.queue ?? []).map(q => q.u + (q.lost ? '!' : '')).join(), queueBox = c => el('div', { class: 'qbox', 'data-k': qKey(c) }, (c.queue ?? []).map(q => qNode(c, q)))
const qfade = n => { if (n.classList.contains('leaving')) return; n.classList.add('leaving'); n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px) scale(.97)' }], { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)' }).onfinish = () => n.remove() }
function requeue(id) { const box = thread?.querySelector(':scope>.qbox'), c = S.chats.get(id); if (!box || !c || box.dataset.k === qKey(c)) return; box.dataset.k = qKey(c); const l = c.queue ?? [], had = new Map([...box.children].filter(n => !n.classList.contains('leaving')).map(n => [n.dataset.u, n]))
  for (const [u, n] of had) { const q = l.find(q => q.u === u); if (!q) qfade(n); else if (!!n.dataset.lost !== !!q.lost) n.replaceWith(qNode(c, q)) } for (const q of l) if (!had.has(q.u)) box.append(qNode(c, q)) }
function takeBack(id, u) { const n = thread?.querySelector(`.qbox [data-u="${u}"]`); n?.classList.add('going'); engine({ t: 'chat.unsend', id, u }); setTimeout(() => n?.classList.remove('going'), 6000) }
const takeLast = () => { const c = barTo()?.c, q = c?.queue?.at(-1); if (!q) return false; takeBack(c.id, q.u); return true }
// the moment Claude reads one, it glides from the foot of the chat into its place and lights up once (before the usual handler below puts it there)
on('chat.item', m => { const u = m.item.k === 'user' && m.item.u, q = u && shown(m.id) && thread.querySelector(`:scope>.qbox [data-u="${u}"]`); if (!q) return; const a = q.getBoundingClientRect(); q.remove(); queueMicrotask(() => { const n = thread?.children[m.i]; if (!n?.classList.contains('you')) return; const b = n.getBoundingClientRect(); n.classList.add('landed'); if (!document.body.classList.contains('still')) n.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)`, opacity: .55 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' }) }) })
// taken back, or given back by Stop: the words go back in the box (after anything already typed), and the pictures with them
on('chat.takeback', m => { if (!own('chat')) return; const t = barTo(), s = $('#say'), pics = (m.pics ?? []).filter(p => p?.data && p.thumb); if (t?.id !== m.id && S.chat !== m.id) { drafts.set(m.id, [drafts.get(m.id), m.text].filter(Boolean).join('\n')); return toast('Your message is back in the box of that chat.' + (pics.length || m.had ? ' Its pictures were left out.' : '')) }
  if (t?.id !== m.id) setTo(m.id); s.value = [s.value.trimEnd(), m.text].filter(Boolean).join('\n'); S.pics.push(...pics.slice(0, 6 - S.pics.length)); showPics(); s.focus(); s.setSelectionRange(s.value.length, s.value.length); suggest(); if (m.had > pics.length) toast('Its pictures could not come back. Add them again.') })
const DOES = { Read: 'read something outside this folder', Bash: 'run a command', PowerShell: 'run a command', Write: 'write a file', Edit: 'edit a file', ExitPlanMode: 'start on this plan', WebFetch: 'read a web page', Desktop: 'do this on your PC' }
const wants = tool => tool === 'AskUserQuestion' ? 'has a question for you' : 'wants to ' + (DOES[tool] ?? 'use ' + tool.replace(/^mcp__/, '').replace(/__/g, ': '))
function askCard(i, c) {
  const send = (ok, x = {}) => Date.now() - (i.born ?? 0) > 700 && engine({ t: 'chat.answer', id: c.id, rid: i.rid, ok, ...x }), q = i.tool === 'AskUserQuestion' && i.input?.questions
  { const k = ctl.card(i, c, send, i.who ?? leadOf(c)); if (k) return k } /* a plan's ways to go, and answers given with a reason or for always (chatctl.js) */
  if (i.done) return el('div', { class: 'askcard done' }, i.picked ? Object.entries(i.picked).map(([a, b]) => el('div', {}, `${a} ${b}`)) : `${i.done === 'yes' ? 'You allowed' : i.done === 'no' ? 'You said no to' : 'No longer waiting on'} ${i.tool}`)
  if (q) { const pick = {}; const go = act('Send answer', () => { if (q.every(x => pick[x.question]?.length)) send(true, { input: { ...i.input, answers: Object.fromEntries(q.map(x => [x.question, pick[x.question].join(', ')])) } }); else toast('Pick an answer for each question first.') }, 'main'); return el('div', { class: 'askcard' }, q.map(x => [el('h4', {}, x.question), el('div', { class: 'btns', style: 'margin-bottom:12px' }, x.options.map(o => el('button', { class: 'btn', title: o.description ?? '', onclick: e => { const has = pick[x.question] ?? []; pick[x.question] = x.multiSelect ? (has.includes(o.label) ? has.filter(l => l !== o.label) : [...has, o.label]) : [o.label]; for (const b of e.target.parentNode.children) b.style.borderColor = pick[x.question].includes(b.textContent) ? C.clay ?? '#d97757' : '' } }, o.label)), px.other(x, pick, go))]), go) }
  const inp = i.input ?? {}, edits = (i.tool === 'Write' || i.tool === 'Edit') && (inp.new_string != null || inp.content != null) // a tool this page does not know shows everything it was given
  const what = i.tool === 'Desktop' ? inp.what : i.tool === 'Bash' || i.tool === 'PowerShell' ? inp.command : i.tool === 'WebFetch' ? inp.url : null
  return el('div', { class: 'askcard' }, el('h4', {}, `${i.who ?? leadOf(c)} ${wants(i.tool)}`), ctl.why(i), what && inp.description && el('div', { class: 'muted' }, inp.description), inp.dangerouslyDisableSandbox && el('div', { class: 'muted' }, 'It would run without the usual protection around commands.'), edits ? [el('div', { class: 'muted' }, inp.file_path), diffBox([...(inp.old_string ? inp.old_string.split('\n').map(x => '-' + x) : []), ...(inp.new_string ?? inp.content).split('\n').map(x => '+' + x)])] : i.tool === 'ExitPlanMode' && inp.plan ? md(inp.plan) : el('pre', {}, what ?? JSON.stringify(inp, null, 2)), ctl.btns(i, c, send))
}
const stacks = new Map() /* chat -> the start index of a stack you opened */
function stackHead(it, b) { for (let n = b; n >= 0 && toolRun(it[n]); n--) if (!planRow(it[n])) return n; return -1 }
function stackOf(c, it, a, b, head) {
  const cur = it[head], rows = []; for (let n = a; n <= b; n++) if (!planRow(it[n])) rows.push(item(it[n], c))
  const open = stacks.get(c.id) === a, more = Math.max(0, rows.length - 1)
  const box = el('details', { class: 'tool stack ' + (cur.state ?? ''), open: open || undefined, ontoggle: e => { if (e.target.open) stacks.set(c.id, a); else if (stacks.get(c.id) === a) stacks.delete(c.id) } },
    el('summary', {}, el('b', {}, (cur.by ? cur.by + ': ' : '') + (VERB[cur.name] ?? cur.name)), ' ', stepSum(cur), more ? el('span', { class: 'more' }, more + ' earlier') : null),
    rows.length ? el('div', { class: 'earlier' }, rows) : null)
  return box
}
function restack(id) {
  const c = S.chats.get(id), it = S.items.get(id); if (!thread || !c || !it || S.chat !== id) return
  for (let i = 0; i < it.length; ) {
    if (!toolRun(it[i])) { i++; continue }
    let b = i; while (b + 1 < it.length && toolRun(it[b + 1])) b++
    const head = stackHead(it, b), many = b > i || head !== b
    if (head < 0) { for (let n = i; n <= b; n++) thread.children[n]?.replaceWith(slot()) }
    else if (!many && head === i && b === i) { const node = item(it[i], c), old = thread.children[i]; if (old?.open) node.open = true; old?.replaceWith(node) }
    else for (let n = i; n <= b; n++) thread.children[n]?.replaceWith(n === b ? stackOf(c, it, i, b, head) : slot())
    i = b + 1
  }
}
function fillThread() { const c = S.chats.get(S.chat), it = S.items.get(S.chat); if (!thread || !c) return; thread.replaceChildren(...(it ?? []).map(i => item(i, c)), liveBox(c), queueBox(c)); restack(c.id); newest(); setTimeout(() => { if (thread) thread.scrollTop = 1e9; plus.jump(); plus.drawSoon() }) }
const liveBox = c => { const t = S.live.get(c.id); return el('div', { class: 'livebox' }, c.see && c.waits && !c.needs ? el('div', { class: 'askcard' }, el('h4', {}, 'Claude is waiting for your answer'), el('div', {}, 'It asked for a permission or a choice. This one can only be answered in the Claude app or on your phone.'), inApp(c) && el('div', { class: 'btns' }, act('Open it there', () => goApp(c), 'main'))) : t ? md(t) : '', c.busy && !c.needs && !(c.see && c.waits) ? uses.working(c) : '') }
// what was said last stands out; what came before steps back
const newest = () => { const l = thread?.querySelectorAll(':scope>.you') ?? []; l.forEach((n, i) => n.classList.toggle('last', i === l.length - 1)); thread?.classList.toggle('turns', l.length > 0) }
const near = () => thread && thread.scrollHeight - thread.scrollTop - thread.clientHeight < 140
// the chat follows new messages smoothly while you are at the bottom; scroll up and it stays put; sending takes you back down
let stick = true, grab = false
const followDown = force => { if (!thread) return; if (force) stick = true; if (stick) thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' }) }
const watchScroll = t => { t.addEventListener('wheel', e => { if (e.deltaY < 0) stick = false }, { passive: true }); t.addEventListener('pointerdown', () => { grab = true }); addEventListener('pointerup', () => { grab = false }); t.addEventListener('keydown', e => { if (/^(PageUp|Home|ArrowUp)$/.test(e.key) && e.target === t) stick = false }); t.addEventListener('scroll', () => { if (near()) stick = true; else if (grab) stick = false }, { passive: true }) }
const shown = id => thread?.isConnected && S.focus === 'chat' && S.chat === id
function relive(id) { if (!shown(id)) return; const b = thread.querySelector('.livebox'); b?.replaceWith(liveBox(S.chats.get(id))); requeue(id); followDown() }

// ---- the living layout: what you touch takes the centre, everything else makes room
let look = null, set = null
const arrange = () => { document.body.classList.toggle('chatting', S.focus === 'chat'); look?.arrange(); if (!S.barwin || !document.getElementById('barbox')?.textContent) { const t = document.getElementById('bar')?.style.top; document.body.classList.toggle('bartop', /px$/.test(t || '') && parseFloat(t) < innerHeight / 2) } /* the bar at the top (Day): the docked pill too (bar3d.css) */ }
/* The typing bar in the whole-desktop edition (bar3d.js askOpen): open while Conversations is open, put away elsewhere, unless Tiffany's key, typing
   or Escape chose otherwise (S.askHand, until the view changes or a conversation is opened). The desktop's page decides, as it lays the screen
   out round it; the bar's page follows what it is told (S.askDesk) and sends a press back. The Alongside edition ignores all of this. */
const askWant = () => S.barwin ? !!S.askDesk : S.askHand ?? S.focus === 'chat'
const askSync = () => { window.__askOpen?.(askWant()); if (!S.barwin) arrange() }
window.__askWant = askWant
window.__askHand = on => { if (S.barwin) { S.askDesk = !!on; S.desk?.('ask', !!on) } else { S.askHand = !!on; askSync(); S.mirror?.() } }
const nodes = {}
for (const id in parts) { const n = nodes[id] = el('section', { class: 'panel', 'data-id': id, 'aria-label': parts[id].title }, el('header'), el('div', { class: 'body' })); n.onclick = e => { if (S.focus === 'core' && !e.target.closest('button,input,select,a')) focus(id) }; n.onpointerenter = () => { clearTimeout(n.h); n.h = setTimeout(() => { S.hover = id; arrange() }, 260) }; n.onpointerleave = () => { clearTimeout(n.h); if (S.hover === id) { S.hover = null; n.h = setTimeout(arrange, 200) } }; $('#desk').append(n) }
on('show', m => { if (own(m.part)) focus(m.part) }); on('screens', m => { S.monitors = m.list; set?.draw() })
function focus(id) {
  const was = S.focus
  if (id === 'projects') id = 'chat' /* Projects is part of Conversations now */; if (!parts[id] && id !== 'core') return
  if (!own(id)) { if (id === 'chat' && S.chat) engine({ t: 'chat.go', id: S.chat }); /* the monitor that has the chats opens the same one */ return host({ t: 'show', part: id }) }
  if (S.focus === id) id === 'chat' && paint('chat', true); else { const old = S.focus; if (old === 'files' && S.file?.dirty) return leave(() => focus(id)); if (old === 'brain' && S.page?.dirty) return leavePage(() => focus(id)); if (old === 'files' && S.file) S.file.dirty = false; if (old === 'brain' && S.page?.dirty) S.page = null; S.focus = id; paint(old, true); paint(id, true); arrange() }
  if (id === 'chat' && S.chat === undefined && barTo()) view(barTo()); else if (id === 'chat' && S.chat === undefined) { const now = elsewhere().filter(x => x.kind === 'session').sort((a, b) => (b.key === S.prefs?.last) - (a.key === S.prefs?.last) || (b.status === 'busy') - (a.status === 'busy') || b.since - a.since)[0]; if (now) follow(now) }
  if (id === 'files' && !S.dir && (S.where || S.home)) browse(S.where || S.home, true)
  if (id === 'brain') { engine({ t: 'brain.list' }); if (!S.page && !S.pageWant && wiki()[0]) openPage(wiki()[0].path) }
  if (id === 'term') setTimeout(() => nodes.term.querySelector('input')?.focus(), 80); else if (id === 'chat' || id === 'core') $('#say').focus()
  if (id === 'chat' || was !== S.focus) { S.askHand = null; askSync() } /* opening Conversations, or any conversation, brings the typing bar; leaving puts it away */
  bar(); tm.sync()
}
const seen = {}
// what went wrong, in plain words, and what to do about it
function plainErr(t = '') { t = String(t)
  if (/overload|529|capacity/i.test(t)) return ['Claude is very busy right now.', 'Wait a minute, then try again.']
  if (/usage limit|rate.?limit|429|limit reached/i.test(t)) return ['You have reached a usage limit.', 'It resets on its own; the line above the ask bar shows when.']
  if (/not logged in|please run \/login|log ?in again|\b401\b|unauthori[sz]ed|authentication_error|invalid api key|oauth token has expired/i.test(t)) return ['You are signed out of Claude.', 'Sign in with the button in the bar, then try again.']
  if (/spawn \S*claude\S* ENOENT|claude\S* is not recognized|command not found: claude/i.test(t)) return ['Claude Code is not installed on this PC.', 'Install it, restart Workstation, then try again.']
  if (/ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|network|fetch failed|getaddrinfo|socket hang up/i.test(t)) return ['No connection to Claude.', 'Check your internet, then try again.']
  if (/prompt is too long|context.*(length|window)|too many tokens/i.test(t)) return ['This chat has grown too long.', 'Type /compact to shrink it, or start a new conversation.']
  if (/permission|denied|EACCES|EPERM/i.test(t)) return ['Windows did not allow that.', 'The file or folder may be in use or protected.']
  if (/ENOENT|not found|no such file/i.test(t)) return ['Something it needed is missing.', 'A file, folder or program may have moved.']
  return ['Claude could not finish that.', 'Try again, or say it another way.'] }
// a short help note on every open screen: what it is and what you can do there (help.js)
import { HELP } from './help.js'
function paint(id, force) {
  if (!own(id)) return
  if (S.sliding && id === 'pc') return
  const n = nodes[id], p = parts[id], full = S.focus === id, key = force ? {} : keyOf(id, full); if (!force && seen[id] === key) return; seen[id] = force ? keyOf(id, full) : key
  n.classList.toggle('focus', full); n.classList.toggle('alert', !!p.alert?.()); const old = n.querySelector('.scroll'), top = old?.scrollTop
  const h = n.firstChild, body = n.lastChild; if (id === 'core') h.hidden = true, h.style.display = 'none'; else h.replaceChildren(el('h2', {}, full ? p.title : el('button', { onclick: () => focus(id) }, p.title)), el('span', { class: 'note' }, p.note()), ...(full && HELP[id] ? [el('button', { class: 'help', type: 'button', 'aria-label': 'What is this?', 'aria-expanded': 'false', onclick: e => { const b = e.currentTarget, t = b.parentNode.nextSibling?.querySelector?.('.helptext'), n = t ?? el('div', { class: 'helptext' }, HELP[id]); if (t) t.remove(); else b.parentNode.parentNode.querySelector('.body').prepend(n); b.setAttribute('aria-expanded', String(!t)) } }, '?')] : []), ...(full && id !== 'chat' ? [el('button', { class: 'back', onclick: () => focus('core') }, 'Back')] : []))
  body.replaceChildren(full ? p.full() : p.small()); if (force) { body.style.animation = 'none'; body.offsetWidth; body.style.animation = '' } else { body.style.animation = 'none'; const s = n.querySelector('.scroll'); if (s && top) s.scrollTop = top }
}
const min = () => Math.floor(Date.now() / 60000)
function keyOf(id, full) { const s = S.snap; return JSON.stringify([full, parts[id].note(), id === 'pc' ? s?.t : id === 'core' ? (st => [st.title, st.sub, st.replies, min(), s?.signedIn])(status()) : id === 'chat' ? [mine().map(c => [c.id, c.title, c.busy, c.needs, ago(c.at), c.last, c.lead, c.chosen]), convos().map(x => [x.key, x.name, x.wait, x.work, x.fav, x.live, x.cwd, ago(x.at), x.p?.today, kindOf(x)]), S.chat, chatTab(), tabOrder().join(), S.prefs?.hidden?.length, s?.signedIn, S.later?.length, S.seek?.rows.length, S.seek?.on, S.spareKey] : id === 'runs' ? [s?.jobs, s?.subagents, s?.workflows, min()] : id === 'apps' ? [S.pins, S.desktop, S.apps.length] : id === 'skills' ? [S.skills.length, S.where] : id === 'term' ? [S.term.length, S.trun, S.tcwd] : id === 'studio' ? STUDIO.key() : id === 'brain' ? [S.brain?.on, S.brain?.raw, S.brain?.tidied, S.brain?.going, S.brain?.dir, S.brain?.pages.map(p => [p.path, p.title, ago(p.at)]), S.page?.path] : [S.dir?.path, S.dir?.rows.length, S.file?.path]]) }
function refresh() { if (S.covered || !look || S.barwin) return; for (const id in parts) { if (S.focus === id && ['files', 'apps', 'term', 'brain'].includes(id)) continue; if (id === 'chat' && S.focus === 'chat') { chatSide(); continue } if (id === 'pc' && S.focus === 'pc') { pcSide(); continue } paint(id) } look.update(status()); arrange() }
// The open conversation is never rebuilt under your cursor; only the list beside it is.
function chatSide() { const note = nodes.chat?.querySelector('.note'); if (!note) return paint('chat', true); const k = keyOf('chat', true); if (seen.chat === k) return; seen.chat = k; const side = nodes.chat.querySelector('.cvside'); if (side) { const t = side.querySelector('.scroll')?.scrollTop; side.replaceChildren(cvTop(), scroll(chatRows(true))); const s = side.querySelector('.scroll'); if (s && t) s.scrollTop = t } note.textContent = parts.chat.note() }

// ---- command bar: Claude by default; apps, folders and commands appear as you type
let hints = [], hi = 0, pane = null, mood = { at: 0, k: 'ready' }
function pickWhere(cwd) { S.where = cwd; if (!S.trun) S.tcwd = cwd; engine({ t: 'prefs', prefs: { where: cwd } }); if (S.dir?.path !== cwd) browse(cwd, true); bar() }
function bar() {
  const t = barTo(), c = t?.c; tellTo(t); talkTo.tell(); here.hidden = S.focus !== 'chat' || !S.chat || t?.id === S.chat; $('#where').classList.toggle('other', S.focus === 'chat' && !!S.chat && t?.id !== S.chat); here.title = t ? 'The chat box is set to ' + t.name + '. Press to talk to this one instead' : 'Set the chat box to this conversation'
  const b = $('#send'), stop = t?.busy && !t.see && !$('#say').value.trim(), go = aim(); b.textContent = stop ? 'Stop' : go === 'run' ? 'Run' : go === 'open' ? 'Open' : 'Ask'; b.classList.toggle('stop', !!stop); $('#ask').classList.toggle('typing', !!$('#say').value.trim()); $('#in').hidden = !away()
  $('#say').placeholder = !t ? S.focus !== 'chat' ? 'Give Tiffany a task, or type an app, folder or > command' : `Ask ${askName()}, or type an app, folder or > command` : S.focus === 'chat' && S.chat && t.id !== S.chat ? 'Reply to ' + t.name : t.see && t.open ? t.busy ? 'Claude is working. It reads this at its next step' : 'Reply to Claude' : t.see ? t.busy ? 'Claude is working. You can reply when it finishes' : 'Reply to carry on here' : realOf(c) ? 'Writes to this old copy, not the real chat' : t.busy && c ? leadOf(c) + ' is working. It reads this next' : 'Reply to ' + leadOf(c); S.mirror?.() /* the whole-desktop edition: the bar's window learns what the box talks to (barwin.js) */
}
// Where your words will go if you press Enter now, and otherwise what the conversation in front of you is doing: the colour of the chat box
const aim = () => { const q = $('#say').value.trim(), h = hints[hi]; return !q ? null : q.startsWith('>') ? 'run' : h?.a || h?.fits /* studio */ || h?.open /* studio: video */ || h?.i === '◆' || h?.i === '›' && h.s === 'Bring to the centre' ? 'open' : 'ask' }
const tone = () => { const a = aim(); if (a) return a; const t = barTo(); if (t) return t.state || (t.bad ? 'bad' : 'ready'); const k = S.focus === 'chat' ? '' : status().k; return k === 'waiting' ? 'wait' : k === 'busy' || k === 'working' ? 'work' : k === 'alert' ? 'bad' : 'ready' }
function suggest() {
  const q = $('#say').value.trim(), l = q.toLowerCase(); hints = []; hi = 0
  const at = plus.mention(), to = barTo(), now = S.focus === 'chat' && to?.c; if (at) hints = at
  else if (q.startsWith('>')) hints = [{ t: q.slice(1).trim() || 'Type a command', s: 'Run in ' + base(S.tcwd), i: '>', go: () => { focus('term'); sh(q.slice(1).trim()) } }]
  else if (/^\/[\w:-]*$/.test(q)) { const all = [...new Map([...S.skills.map(k => [k.name, { name: k.name, about: k.about, hint: '' }]), ...S.can.commands.map(k => [k.name, k]), ...plus.list().map(k => [k.name, k])]).values()], f = q.slice(1).toLowerCase(), fill = k => { const say = $('#say'); say.value = '/' + k.name + ' '; say.focus(); setTimeout(() => { say.value = '/' + k.name + ' '; suggest() }) }
    hints = all.filter(k => k.name.toLowerCase().includes(f)).sort((a, b) => b.name.toLowerCase().startsWith(f) - a.name.toLowerCase().startsWith(f) || a.name.length - b.name.length).slice(0, 7).map(k => ({ t: '/' + k.name, s: k.about, i: '/', go: () => k.hint && q.slice(1) !== k.name ? fill(k) : send('/' + k.name) })) }
  else if (q && now?.busy && !now.see && !q.startsWith('/')) hints = [{ t: q, s: 'Send to ' + leadOf(now) + ' while it works', i: '✳', go: ask }, ...(leadOf(now).startsWith('Claude') ? [{ t: q, s: 'Ask on the side. Claude keeps working', i: '›', go: () => plus.ask(q) }] : [])]
  else if (q && q.length < 28 && !(S.focus === 'chat' && to)) {
    const score = n => { n = n.toLowerCase(); return n.startsWith(l) ? 0 : n.split(/[\s_-]+/).some(w => w.startsWith(l)) ? 1 : 9 }
    const m = [...S.desktop.map(a => ({ t: a.name, s: a.dir ? 'Folder' : 'On your desktop', a, go: () => a.dir ? browse(a.path) : host({ t: 'open', path: a.path }) })), ...projects().map(p => ({ t: p.name, s: 'Project', i: '◆', go: () => follow(p) })), ...S.apps.map(a => ({ t: a.name, s: 'App', a, go: () => host({ t: 'open', path: a.path }) })), ...Object.entries(parts).filter(([id, p]) => !p.hidden && id !== 'core' && own(id)).map(([id, p]) => ({ t: p.title, s: 'Bring to the centre', i: '›', go: () => focus(id) })), { t: /^e/.test(l) ? 'Edit video' : 'Video', s: 'Open the video studio', i: '▶', open: 1, go: () => window.__studio?.video?.open() } /* studio: video */, { t: /^3/.test(l) ? '3D' : 'Blender', s: '3D studio. Tiffany can build in it live', i: '◆', open: 1, go: () => engine({ t: 'blender.open' }) } /* studio: blender */].map(x => [score(x.t), x]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].t.length - b[1].t.length).slice(0, 5).map(x => x[1])
    m.unshift(...(S.studios ?? []).filter(x => x.fits(l))) /* studio.photo */; m.unshift(...studioHints(l)) /* studio: Godot */
    if (m.length) hints = [{ t: q, s: to ? 'Send to ' + to.name : S.focus !== 'chat' ? 'Tiffany does it' : 'Ask ' + leadName(), i: '✳', go: ask }, ...m]
    // One short word that starts an app's name almost always means the app. In the middle of a conversation only its whole name does (Tab fills it in).
    if (m.length && ((m[0].open && m[0].t.toLowerCase() === l) /* studio: video */ || (to ? m[0].t.toLowerCase() === l : !q.includes(' ') && q.length > 2 && score(m[0].t) === 0))) hi = 1
    if (m[0]?.fits || m[0]?.exact) hi = 1 /* studio */
  }
  showHints(); bar(); pane?.key()
}
// ---- Tab completes what you are typing from the list that shows. Switched on in Settings, grey text also guesses the rest: an app, project or skill name, a command, or something you asked before.
const said = (() => { try { return JSON.parse(localStorage.said || '[]') } catch { return [] } })()
const remember = t => { const i = said.indexOf(t); if (i >= 0) said.splice(i, 1); said.unshift(t); said.length = Math.min(said.length, 200); try { localStorage.said = JSON.stringify(said) } catch {} }
function guess() {
  const say = $('#say'), q = say.value; if (!q.trim() || say.selectionStart !== q.length || say.selectionEnd !== q.length) return ''
  const l = q.toLowerCase(), fits = t => typeof t === 'string' && t.length > q.length && !t.includes('\n') && t.toLowerCase().startsWith(l) ? t : null, h = hints[hi]
  let g = (h && h.go !== ask ? fits(h.t) : null) ?? hints.map(x => x.go !== ask && fits(x.t)).find(Boolean)
  if (!g && q.startsWith('/')) g = S.skills.map(k => fits('/' + k.name)).find(Boolean)
  if (!g && q.startsWith('>')) g = S.term.filter(x => x.cmd).reverse().map(x => fits('> ' + x.text) ?? fits('>' + x.text)).find(Boolean)
  if (!g && q.length > 1) g = [...said, ...[...S.items.values()].flat().filter(i => i.k === 'user').map(i => i.text).reverse()].map(fits).find(Boolean)
  return g ? q + g.slice(q.length) : ''
}
const ghost = el('span', { id: 'ghost', 'aria-hidden': 'true' })
{ const say = $('#say'), w = el('span', { class: 'sayw' }); say.before(w); w.append(ghost, say); const cs = getComputedStyle(say); ghost.style.font = cs.font; ghost.style.letterSpacing = cs.letterSpacing
  say.addEventListener('focus', () => showGhost()); say.addEventListener('blur', () => ghost.replaceChildren()); say.addEventListener('keyup', e => { if (/^(Arrow|Home|End)/.test(e.key)) showGhost() }); say.addEventListener('click', () => showGhost()) }
function showGhost() { const say = $('#say'), g = S.prefs?.ghost === true && document.activeElement === say ? guess() : ''; if (!g || say.scrollWidth > say.clientWidth) return ghost.replaceChildren(); ghost.replaceChildren(el('i', {}, say.value), g.slice(say.value.length), el('kbd', {}, 'Tab')) }
// fills in the guess, or the highlighted suggestion; with text in the box, Tab never leaves it
function complete() { const say = $('#say'), pick = hints.length ? hints[hints[hi]?.go === ask ? 1 : hi] : null, g = (S.prefs?.ghost === true ? guess() : '') || (pick && pick.go !== ask ? pick.full ?? pick.t : ''); if (g && g !== say.value) { say.value = g; say.setSelectionRange(g.length, g.length); suggest() } return !!say.value.trim() }
function showHints() { const h = $('#hints'); h.hidden = !hints.length; h.replaceChildren(...hints.map((x, i) => { let pic = el('span', { class: 'ph' }, x.i ?? x.t[0]); if (x.a) { const g = S.icons.get(x.a.path); if (g) pic = el('img', { src: g, alt: '' }); else if (g === undefined) { S.icons.set(x.a.path, null); host({ t: 'icon', path: x.a.path }) } } return el('button', { class: 'hint' + (i === hi ? ' on' : ''), role: 'option', onclick: () => { hi = i; enter() } }, pic, el('b', {}, x.t), el('small', {}, x.s)) })); showGhost() }
const fc = freshChat({ S, act, toast, openChat: id => openChat(id), barTo: () => barTo(), talkHere: id => { if (barTo()?.id !== id) setTo(id) }, own: () => own('chat') })
const plus = more({ fresh: fc, aimed: () => barTo()?.c ?? null, talkHere: id => { if (barTo()?.id !== id) setTo(id) }, bring: () => { const t = barTo(); if (t && (S.chat !== t.id || S.focus !== 'chat')) { view(t); focus('chat') } }, S, $, act, host, toast, row, uses, focus: id => focus(id), follow, openChat, leave, shown, thread: () => thread, near, extras: id => showExtras(id), repaint: () => paint('chat', true), side: () => { seen.chat = null; if (S.focus === 'chat') chatSide() }, leadName, nameFor, suggest: () => suggest() })
const px = polish({ S, $, act, toast, barTo, fresh, focus: id => focus(id), convos, thread: () => thread, own })
function ask() { const t = $('#say').value.trim(); if (S.focus !== 'chat' && t && !t.startsWith('/')) return oneOff(t); send(t) }
// a one-off task: a hidden chat that is gone when it finishes; its answer shows above the box
function oneOff(t) { remember(t); t += fileNote(); const id = 'quick-' + crypto.randomUUID(); S.items.set(id, []) /* so its question reaches the home screen */; engine({ t: 'chat.send', id, text: t, cwd: S.where || S.home, mode: S.mode, effort: S.prefs?.effort, pics: S.pics.length ? S.pics : undefined, quick: true }); S.pics = []; S.files = []; showPics(); refresh() }
const done = el('div', { id: 'quickout', role: 'status', hidden: true }); $('#bar').insertBefore(done, $('#ask'))
on('quick.done', m => { clearTimeout(done.t); done.classList.toggle('bad', !!m.bad); done.replaceChildren(el('button', { type: 'button', class: 'x', title: 'Close', 'aria-label': 'Close', onclick: () => { done.hidden = true } }, '×'), el('small', {}, m.ask), el('div', { class: 'md' }, md(m.text))); done.hidden = false; const out = () => { done.t = setTimeout(() => { if (!done.matches(':hover')) done.hidden = true; else out() }, Math.min(60e3, 12e3 + m.text.length * 40)) }; out(); refresh() })
// anew: a conversation of its own, whatever the box is set to
function send(t, anew) { if (!t) return; remember(t); if (!anew && plus.local(t)) return; t += fileNote(); const to = anew ? null : barTo(), id = to?.id ?? crypto.randomUUID(), away = to && S.chat !== id; if (!to) S.items.set(id, []); S.chat = id; if (!to && (!anew || !S.to)) setTo(id, true); engine({ t: 'chat.send', id, text: t, cwd: S.where || S.home, mode: S.mode, effort: S.prefs?.effort, pics: S.pics.length ? S.pics : undefined, ...(!to && tabModel() ? { model: tabModel() } : {}) }); S.pics = []; S.files = []; showPics(); if (away) view(to); focus('chat') }
async function enter() { if (S.files.some(f => f.ready)) await Promise.all(S.files.map(f => f.ready)); if (S.barwin) return barEnter(); const h = hints[hi]; const c = barTo(); if (c?.see && c.busy && !c.open && (h?.go ?? ask) === ask && $('#say').value.trim()) return toast('Claude is still working on that in the Claude app. Reply there, or here once it finishes. Your words are kept.'); if (!$('#say').value.trim() && (S.pics.length || S.files.length)) $('#say').value = 'Look at this.'; if (!$('#say').value.trim()) { if (c?.busy && !c.see) engine({ t: 'chat.stop', id: c.id }); return } (h?.go ?? ask)(); pane?.sent(); $('#say').value = ''; hints = []; showHints(); bar() }
// the whole-desktop edition: Enter on the bar's window is done by the desktop's page, which knows what is on screen; it gets the words, the
// suggestion picked (by its name, as both pages list the same ones), the pictures and the files, and the box here empties as it always does
function barEnter() { const h = hints.length ? hints[hi] : null; S.desk('enter', $('#say').value, h ? { t: h.t, s: h.s } : null, S.pics, S.files.map(f => ({ name: f.name, size: f.size, path: f.path || '', text: f.text || '' }))); pane?.sent(); $('#say').value = ''; hints = []; S.pics = []; S.files = []; showPics(); showHints(); bar() }
async function deskEnter(text, h, pics, files) { $('#say').value = typeof text === 'string' ? text : ''; suggest(); if (h) { const i = hints.findIndex(x => x.t === h.t && x.s === h.s); if (i >= 0) hi = i } else { hints = []; hi = 0 } S.pics = Array.isArray(pics) ? pics.slice(0, 6) : []; S.files = Array.isArray(files) ? files.slice(0, 12) : []; showPics(); const talk = (hints[hi]?.go ?? ask) === ask; await enter(); if (talk && !$('#say').value) S.front?.() /* a message to a chat (not an app or folder to open): the desktop comes into view to show the answer (barwin.js) */ }
// Pictures: paste one or drop it anywhere. Made small enough to send, and shown above the bar first.
const tray = el('div', { id: 'pics', hidden: true }); $('#bar').insertBefore(tray, $('#ask'))
// a photo button beside the box: pick pictures from your PC (pasting and dropping them in still work too)
{ const pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/bmp', multiple: true, hidden: true, onchange: e => { if (e.target.files?.length) addPics(e.target.files); e.target.value = ''; $('#say').focus() } }); $('#ask').append(pick); /* no Photo button on the bar: paste or drop pictures into the box instead */ void 0 }
function showPics() { tray.hidden = !S.pics.length && !S.files.length; tray.replaceChildren(...S.pics.map((p, i) => el('button', { type: 'button', title: 'Leave this picture out', onclick: () => { S.pics.splice(i, 1); showPics() } }, el('img', { src: p.thumb, alt: 'Picture to send' }), el('span', {}, '×'))), ...S.files.map((f, i) => el('button', { type: 'button', class: 'file', title: f.path || ('Leave ' + f.name + ' out'), onclick: () => { S.files.splice(i, 1); showPics() } }, el('b', {}, f.name), el('small', {}, f.path ? 'Ready' : f.ready ? 'Reading' : size(f.size || 0)), el('span', {}, '×')))) }
async function addPics(files) { for (const f of [...files].filter(f => /^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type)).slice(0, 6 - S.pics.length)) try { const b = await createImageBitmap(f), at = (max, q, type) => { const k = Math.min(1, max / Math.max(b.width, b.height)), v = document.createElement('canvas'); v.width = Math.max(1, b.width * k); v.height = Math.max(1, b.height * k); const g = v.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, v.width, v.height) } g.drawImage(b, 0, 0, v.width, v.height); return v.toDataURL(type, q) }; let d = at(1800, 1, 'image/png'); if (d.length > 2e6) d = at(1800, .88, 'image/jpeg'); S.pics.push({ type: d.slice(5, d.indexOf(';')), data: d.slice(d.indexOf(',') + 1), thumb: at(220, .7, 'image/jpeg') }); b.close() } catch { toast('That picture could not be read.') } showPics() }
// Files dropped or pasted into the chat. Pictures stay pictures. Anything else is kept above the box and goes with the next message,
// by its place on this PC when the window can see it, otherwise as its text. The window answers {t:'drop.paths'} after a restart.
const dropWait = new Map(), PIC = /^image\/(png|jpeg|webp|gif|bmp)$/, TEXT = /\.(txt|md|markdown|csv|tsv|json|xml|yml|yaml|js|mjs|cjs|ts|tsx|jsx|css|html|htm|py|rb|go|rs|java|c|h|cpp|hpp|cs|sh|ps1|bat|cmd|toml|ini|log|svg)$/i
on('drop.paths', m => { const f = dropWait.get(m.id); if (f) { dropWait.delete(m.id); f(m) } })
on('shell.re', m => { const f = dropWait.get(m.id); if (f) { dropWait.delete(m.id); f(m) } })
on('bar.relay', m => { if (S.barwin && m.fn === 'attach' && Array.isArray(m.args?.[0])) { for (const f of m.args[0]) if (S.files.length < 12) S.files.push({ name: f.name, size: f.size || 0, path: f.path || '', text: f.text || '' }); showPics() } })
function fileNote() { if (!S.files.length) return ''; const paths = S.files.filter(f => f.path).map(f => f.path), rest = S.files.filter(f => !f.path); let out = paths.length ? '\n\nFiles that go with this: ' + paths.join(' , ') : ''; for (const f of rest) out += f.text ? '\n\nFile ' + f.name + ':\n' + f.text : '\n\nFile that goes with this: ' + f.name + (f.size ? ' (' + size(f.size) + ')' : '') + '.'; return out }
function askDrop(id, send, ms = 900) { return new Promise(ok => { dropWait.set(id, ok); setTimeout(() => { if (dropWait.delete(id)) ok(null) }, ms); try { send() } catch { if (dropWait.delete(id)) ok(null) } }) }
async function pathsFromHost(files) { const wv = (() => { let w = window; try { while (w !== w.top) w = w.parent } catch {} return w.chrome?.webview })(); if (!wv?.postMessageWithAdditionalObjects || !files.length) return null; const id = 'drop-' + crypto.randomUUID().slice(0, 8), m = await askDrop(id, () => wv.postMessageWithAdditionalObjects('H' + JSON.stringify({ t: 'drop.paths', id }), files)); return Array.isArray(m?.paths) ? m.paths.filter(p => typeof p === 'string' && p) : null }
async function findPath(file) { if (!file?.name) return ''; const id = 'drop-' + crypto.randomUUID().slice(0, 8), m = await askDrop(id, () => host({ t: 'shell.do', id, do: 'files.search', q: file.name, max: 40, all: true }), 2500); const items = m?.ok ? m.data?.items ?? [] : []; const same = items.filter(x => x?.name === file.name && x.path && (x.dir ? !file.size : x.size === file.size)); if (same.length === 1) return same[0].path; if (same.length > 1 && file.lastModified) { same.sort((a, b) => Math.abs((a.at || 0) - file.lastModified) - Math.abs((b.at || 0) - file.lastModified)); if (Math.abs((same[0].at || 0) - file.lastModified) < 120000) return same[0].path } return '' }
async function placeFile(file, rec) { const got = await pathsFromHost([file]); if (got?.[0]) rec.path = got[0]; if (!rec.path && typeof file.path === 'string' && /^[a-z]:[\\/]/i.test(file.path)) rec.path = file.path; if (!rec.path) rec.path = await findPath(file); if (!rec.path && file.size > 0 && file.size < 4e5 && (TEXT.test(file.name) || /^text\//.test(file.type) || /json|xml|javascript|csv/.test(file.type))) try { const t = await file.text(); if (!t.includes('\0')) rec.text = t.length > 12e4 ? t.slice(0, 12e4) + '\n…' : t } catch {} rec.ready = null; showPics() }
async function addFiles(files) { const all = [...files], pics = all.filter(f => PIC.test(f.type)), rest = all.filter(f => !PIC.test(f.type)); if (pics.length) await addPics(pics); if (!rest.length) { if (pics.length || !all.length) $('#say').focus(); return } const room = 12 - S.files.length; if (room <= 0) return toast('At most 12 files can go with a message.'); const take = rest.slice(0, room); if (rest.length > room) toast('Only the first 12 files stay with the message.'); const made = []; for (const file of take) { const rec = { name: file.name || 'file', size: file.size || 0, path: '', text: '', ready: null }; rec.ready = placeFile(file, rec); S.files.push(rec); made.push(rec) } showPics(); if (S.nobar) { await Promise.all(made.map(f => f.ready)); host({ t: 'bar.relay', to: 'bar', fn: 'attach', args: [made.map(f => ({ name: f.name, size: f.size || 0, path: f.path || '', text: f.text || '' }))] }); S.files = S.files.filter(f => !made.includes(f)); showPics() } $('#say').focus() }
function attachKnown(list) { const take = (Array.isArray(list) ? list : []).filter(f => f?.path && /^[a-z]:[\\/]/i.test(f.path)); if (!take.length) return; const room = 12 - S.files.length; if (room <= 0) return toast('At most 12 files can go with a message.'); for (const f of take.slice(0, room)) { if (S.files.some(x => x.path && x.path.toLowerCase() === f.path.toLowerCase())) continue; S.files.push({ name: f.name || f.path.split(/[\\/]/).pop(), size: f.size || 0, path: f.path, text: '', ready: null }) } if (take.length > room) toast('Only the first 12 files stay with the message.'); showPics(); if (S.nobar) { host({ t: 'bar.relay', to: 'bar', fn: 'attach', args: [S.files.map(f => ({ name: f.name, size: f.size || 0, path: f.path || '', text: f.text || '' }))] }); S.files = []; showPics() } $('#say').focus() }
window.__attachFiles = attachKnown
addEventListener('paste', e => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); addFiles(f) } }); addEventListener('dragover', e => { const t = e.dataTransfer?.types; if (t?.includes('Files') || t?.includes('application/x-workstation-file')) e.preventDefault() }); addEventListener('drop', e => { if (e.target?.closest?.('#fileswin')) return; const packed = e.dataTransfer?.getData('application/x-workstation-file'); if (packed) { e.preventDefault(); try { attachKnown(JSON.parse(packed)) } catch {} return } const f = e.dataTransfer?.files; if (!f?.length) return; e.preventDefault(); addFiles(f) })
$('#in').onclick = () => engine({ t: 'signin' }); $('#ask').onsubmit = e => { e.preventDefault(); enter() }; $('#say').oninput = suggest
const TIFFANY = { key: 'tiffany', id: null, name: 'Tiffany', tag: 'One-off tasks', at: 0, fav: false, state: '' }, homeBox = () => S.focus !== 'chat'
const pickTo = r => { if (r.key === TIFFANY.key) return $('#say').focus(); setTo(r.id); view(barTo() ?? { id: r.id, see: r.id.startsWith('see-'), session: r.key, cwd: r.cwd, name: r.name }); focus('chat'); $('#say').focus() }, pickFolder = () => { S.chat = null; setTo(null); S.folderFor = null; host({ t: 'folder' }) }
const talkTo = picker({ button: $('#where'), box: $('#bar'), rows: () => homeBox() ? [TIFFANY, ...talks()] : talks(), now: () => barTo() ?? (homeBox() ? TIFFANY : null), pick: r => S.barwin && r.key !== TIFFANY.key ? S.desk('pick', r) : pickTo(r), fresh: () => S.barwin ? S.desk('fresh') : fresh(), folder: () => S.barwin ? S.desk('folder') : pickFolder(), mark: p => S.barwin ? S.desk('mark', p) : mark(p), done: () => $('#say').focus() }) /* on the bar's window, what opens a chat is done by the desktop's page (barwin.js) */
$('#say').onkeydown = e => { const say = $('#say'); if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.isComposing) { e.preventDefault(); $('#ask').requestSubmit(); return } if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) { if (complete()) e.preventDefault(); return } if (e.key === 'ArrowRight' && ghost.childNodes.length && say.selectionStart === say.value.length) { e.preventDefault(); complete(); return } if (e.key === 'ArrowUp' && !say.value && !e.shiftKey && takeLast()) { e.preventDefault(); return } if (!hints.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hints.length) % hints.length; showHints() } }
addEventListener('keydown', e => { if (e.key === 'Escape') { if (hints.length) { hints = []; showHints() } } else if (e.ctrlKey && e.key === 's' && S.focus === 'files') { e.preventDefault(); saveFile() } else if (e.ctrlKey && e.key === 's' && S.focus === 'brain') { e.preventDefault(); savePage() } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName)) $('#say').focus() })
addEventListener('resize', arrange); addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea,.thread')) e.preventDefault() })

// ---- news from the engine
// a newer version of the screen: styles change in place; anything else loads a fresh copy of the page in this same window
on('restyle', () => { for (const l of document.querySelectorAll('link[rel=stylesheet]')) l.href = l.href.replace(/\?.*$/, '') + '?v=' + Date.now() })
on('reload', () => softReload())
{ let back = null; try { back = sessionStorage.back; delete sessionStorage.back } catch {} if (back) { const t0 = Date.now(), again = () => { if (S.chats.has(back)) openChat(back); else if (back.startsWith('see-') && Date.now() - t0 > 2500) engine({ t: 'chat.follow', session: back.slice(4) }); else if (Date.now() - t0 < 8000) setTimeout(again, 200) }; setTimeout(again, 300) } }
setTimeout(() => { try { const t = sessionStorage.draft, s = $('#say'); if (t && s && !s.value) { s.value = t; s.oninput?.() } delete sessionStorage.draft } catch {} })
on('update', m => { S.update = m; S.version = m.version }); const down = el('div', { id: 'down', role: 'alert', hidden: true }); document.body.append(down); if (!S.screen) restarter(S) /* on the bar's own window too: Settings opens there in the whole-desktop edition (restart.js) */; if (!S.screen && !S.barwin) { sites(S); docks(S); photo(S) /* studio.photo */; aiWebs(S, { open: id => openChat(id) }) /* AI browsers */ } studio() /* studio: Godot */; const tune = pill(S)
on('engine', m => { down.hidden = !!m.on; if (!m.on) down.textContent = 'The engine behind the desktop stopped' + (m.why ? ': ' + m.why : '') + '. It starts again by itself, and your chats are kept.'; S.up = m.on; if (m.version) S.version = m.version; if (m.can) S.can = m.can; if (m.prefs && keepLocal(m.prefs.screensMap)) return softReload(); /* the parts of this monitor changed: start over with them */ if (m.on && !S.barwin) engine({ t: 'screen.is', i: S.screen, n: S.screens, w: screen.width * devicePixelRatio, h: screen.height * devicePixelRatio }); if (m.prefs) { S.prefs = m.prefs; setTimeout(() => window.__gfx?.apply?.()) /* the saved graphics mode, now that the settings are here */; S.mode = m.prefs.mode ?? S.mode; if (!S.chatTab && TABS.includes(m.prefs.chatTab)) S.chatTab = m.prefs.chatTab; if (S.to === undefined) S.to = m.prefs.to !== undefined ? m.prefs.to : m.prefs.last ? 'see-' + m.prefs.last : null } S.toKey = null; if (!m.on) return refresh(); if (m.hist?.length) { S.hist = { cpu: m.hist.map(h => h[0]).slice(-60), gpu: m.hist.map(h => h[1]).slice(-60) }; m.hist.slice(-46).forEach(h => look.sample(h[0], h[1])) } S.home = m.home; S.pins = m.prefs.pins ?? []; S.desktop = m.desktop; S.skills = m.skills ?? []; S.tcwd ||= m.term; S.chats = new Map(m.chats.map(c => [c.id, c])); if (m.prefs.where) { S.where = m.prefs.where; S.tcwd = S.where; browse(S.where, true) } refresh(); bar() })
on('snap', ({ s }) => { S.snap = current(s); if (S.chat) setTimeout(() => showExtras(S.chat)) /* helpers' progress shows as it happens */; if (own('pc')) engine({ t: 'load', gpu: s.gpu?.pct ?? 0 }); setTimeout(tellShare); S.up = true; for (const [k, v] of [['cpu', s.cpu.pct], ['gpu', s.gpu?.pct ?? 0]]) { S.hist[k].push(v); if (S.hist[k].length > 60) S.hist[k].shift() } look.sample(s.cpu.pct, s.gpu?.pct ?? 0); if (!S.where && projects()[0]) pickWhere(projects()[0].cwd); refresh(); bar() })
const coverNow = on => { S.covered = on; if (!S.screen && !S.barwin && S.screens === 1) engine({ t: 'looking', on: !on }); document.body.classList.toggle('still', on || !!S.prefs?.calm) /* covered rests the scene; uncovered, Less motion still holds (it has its own class too: lessmotion) */; look.covered(on || !!S.lean || !!S.barwin /* the bar's window draws no scene */) /* Lean keeps the film let go */; if (!on) refresh() }
let lastInput = 0 /* a window the host counts as covering can be an invisible overlay (NVIDIA's): input on the page proves it is in sight, so the screen never sticks on Starting up */
on('covered', m => { if (m.on && (Date.now() - lastInput < 3000 || (document.hasFocus() && Date.now() - lastInput < 120e3))) return; coverNow(m.on) })
for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, () => { lastInput = Date.now(); if (S.covered) coverNow(false) }, { passive: true, capture: true })
on('apps', m => { S.apps = m.apps; if (S.prefs?.voice && !S.voice && !S.screen && !S.barwin) voice(true); if (!S.pins.length) S.pins = ['Google Chrome', 'Microsoft Edge', 'Discord', 'Steam', 'Visual Studio Code', 'Spotify', 'Apple Music', 'Claude', 'File Explorer'].map(n => m.apps.find(a => a.name === n)?.path).filter(Boolean); paint('apps', true) })
on('desktop', m => { S.desktop = m.items; paint('apps', true) })
on('icon', m => { S.icons.set(m.path, m.data); if (m.data) document.querySelectorAll('[data-icon]').forEach(n => { if (n.dataset.icon === m.path) n.replaceWith(el('img', { src: m.data, alt: '' })) }); if (hints.some(h => h.a?.path === m.path)) showHints() })
on('files', m => { if (STUDIO.files(m)) return /* the Studio reading its own folder */; S.dir = m; paint('files', true); if (S.focus === 'studio' || own('studio')) paint('studio') }); on('file', m => { S.file = m; paint('files', true) })
on('files.done', m => { if (!m.ok) return toast(m.why || 'That did not work'); if ((m.op === 'delete' || m.op === 'rename') && S.file && S.file.path === S.fileOp) S.file = null; S.fileOp = null; toast(m.op === 'delete' ? 'Moved to the Recycle Bin' : m.op === 'rename' ? 'Renamed' : 'Created'); paint('files', true) })
on('saved', m => { if (!m.ok) return toast(m.why); if (S.file?.path === m.path) { S.file.at = m.at; S.file.dirty = false; paint('files', true) } toast('Saved') })
on('brain.tidy', m => { if (parts.brain && own('brain')) toast(cap(m.line) + '.') })
on('brain', m => { if (!parts.brain) return; if (S.brain && S.brain.dir !== m.dir) { S.page = S.pageWant = null; if (S.focus === 'brain') paint('brain', true) } S.brain = m; if (S.focus === 'brain') { brainSide(); if (!S.page && !S.pageWant && wiki()[0]) openPage(wiki()[0].path) } refresh() })
on('brain.page', m => { if (!parts.brain || S.pageWant && S.pageWant !== m.path) return; S.pageWant = null; const p = S.brain?.pages.find(p => p.path === m.path); S.page = { ...m, name: p?.title ?? base(m.path).replace(/\.md$/i, '') }; paint('brain', true); refresh() })
on('brain.saved', m => { if (!m.ok) return toast(m.why); if (S.page?.path === m.path) { S.page.at = m.at; S.page.dirty = false; paint('brain', true) } toast('Saved') })
on('term', m => { if (m.start != null) { S.trun = true; S.term.push({ cmd: 1, text: m.start, cwd: m.cwd }) } if (m.out != null) S.term.push({ text: m.out, err: m.err }); if (m.end != null) { S.trun = false; S.tcwd = m.cwd } if (S.term.length > 1500) S.term.splice(0, 300); if (!on.t) on.t = setTimeout(() => { on.t = 0; paint('term', true); if (S.focus === 'term') nodes.term.querySelector('input')?.focus() }, 60) })
on('chat.all', m => { S.chats.set(m.chat.id, m.chat); S.items.set(m.chat.id, m.items); S.live.set(m.chat.id, m.live); if (S.chat === m.chat.id && S.focus === 'chat') paint('chat', true) })
// its process in the Claude app is gone; news from just before may still list it
const gone = new Set(), current = s => { if (s?.sessions) s.sessions = s.sessions.filter(x => !gone.has(x.pid)); return s }; on('chat.taken', m => { gone.add(m.pid); current(S.snap) })
on('chat.show', m => { if (own('chat')) openChat(m.id) }); on('chat.gone', m => { S.chats.delete(m.id); S.items.delete(m.id); if (S.chat === m.id) S.chat = null; if (S.to === m.id) setTo(null, true); paint('chat', true) })
on('tok', () => { if (S.covered) return; const c = S.chats.get(S.chat); if (c && shown(c.id)) showExtras(c.id); look?.update(status()) })
on('asks', m => { S.asks = m.list; refresh(); bar() }); on('can', m => { S.can = m.can }); on('chat.meta', ({ chat: c }) => { const was = S.chats.get(c.id); S.chats.set(c.id, c); if (S.chat === c.id && S.focus === 'chat' && (!was || !thread)) paint('chat', true); else { relive(c.id); showExtras(c.id); ctl.sync(c) } refresh(); bar() })
const srSay = el('div', { class: 'sr', 'aria-live': 'polite' }); document.body.append(srSay)
let beatAt = 0; on('beat', m => { beatAt = performance.now(); look?.music?.(m); tune.beat(m) }) /* a beat can arrive while the look is being swapped */
// the same beats over a local stream, for while the engine has not yet reloaded with the music helper; the engine's own beats win when both arrive
{ let es = null; const tryEs = () => { if (es) return; try { es = new EventSource('http://127.0.0.1:47921/beat'); es.onmessage = e => { if (performance.now() - beatAt > 3000) try { const m = JSON.parse(e.data); look.music?.(m); tune.beat(m) } catch {} }; es.onerror = () => { es.close(); es = null; setTimeout(tryEs, 15000) } } catch {} }; if (!S.screen) tryEs() }
on('chat.item', m => { if (m.item.k !== 'user') look.pulse(); if ((m.item.k === 'text' || m.item.k === 'ask') && shown(m.id) && m.i >= (S.items.get(m.id)?.length ?? 0)) srSay.textContent = String(m.item.text ?? m.item.q ?? '').slice(0, 300); const l = S.items.get(m.id); if (!l) return; const c = S.chats.get(m.id), fresh = m.i >= l.length; l[m.i] = m.item; if (!shown(m.id) || !c) return; const n = near(), node = item(m.item, c), old = thread.children[m.i]; if (fresh || !old || old.classList.contains('livebox')) thread.insertBefore(node, thread.querySelector('.livebox')); else { if (old.open) node.open = true; old.replaceWith(node) } if (m.item.k === 'tool') { restack(m.id); showExtras(m.id) } if (m.item.k === 'user') newest(); followDown(m.item.k === 'user'); plus.drawSoon(); if (m.item.k === 'tool' && m.item.file) showExtras(m.id) })
on('chat.live', m => { const had = S.live.get(m.id), b = shown(m.id) && thread.querySelector('.livebox'), n = b && near(); S.live.set(m.id, m.text); if (b && had && m.text && b.firstChild?.className === 'md') b.firstChild.replaceWith(md(m.text)); else return relive(m.id); followDown() }); on('limit', m => { S.limits[m.info.rateLimitType] = m.info })
// ---- voice: off until you turn it on. The listening itself happens in the desktop program, on this PC.
const PLACES = { projects: 'chat', conversations: 'chat', 'my computer': 'pc', files: 'files', studio: 'studio', schedule: 'runs', tokens: 'use', apps: 'apps', 'start something': 'skills' }, SHAPES = ['Cube', 'Reactor', 'Sphere', 'Crystal', 'Helix', 'Ring']
const mic = el('button', { id: 'mic', type: 'button', 'aria-pressed': 'false', title: 'Say "Tiffany, open Chrome", "Tiffany, volume down", "Tiffany, ask Claude to..."', onclick: () => voice(!S.voice) }, 'Voice off'), heard = el('div', { id: 'heard', role: 'status' }); $('#in').before(mic); document.body.append(heard); if (!S.screen) $('#in').before(el('button', { id: 'play', type: 'button', onclick: () => gaming() }, 'Game mode'), el('button', { id: 'chat2', type: 'button', 'aria-pressed': 'false', title: 'Your Discord app', onclick: () => host({ t: 'discord', on: true }) }, 'Discord'), el('button', { id: 'web', type: 'button', 'aria-pressed': 'false', title: 'The desktop\'s own browser, with Tiffany in it', onclick: () => host({ t: 'browser' }) }, 'Browser'))
const gaming = () => { if (S.barwin) return S.desk('gaming'); try { localStorage.work = location.pathname.split('/')[1] } catch {} if (!look.games?.(true)) host({ t: 'look', name: 'games' }) }; window.__gaming = gaming /* the setup shows game mode */
// Discord is your own Discord app: its key brings the app's window forward, or starts it (Discord.cs). Not on this PC: the page that asked offers its download page.
on('discord.missing', m => { sure({ title: 'Discord isn’t installed', text: 'The Discord app isn’t on this PC yet. Get it from Discord’s website, then press Discord again.', ok: 'Get Discord', no: 'Not now' }).then(y => { if (y) host({ t: 'browser', on: true, url: m.url || 'https://discord.com/download' }) }) })
// The desktop's own browser (Browser.cs, browser.js) sits beside it the same way.
on('browser', m => { const b = $('#web'); if (!b) return; b.setAttribute('aria-pressed', !!m.on); b.dataset.n = m.n ?? 0; b.replaceChildren('Browser', m.n ? el('b', { class: 'count tabs' }, m.n > 99 ? '99+' : m.n) : '') }); host({ t: 'browser', tell: true }) /* lit while it is open; the count is its tabs with a page */
const voice = on => { if (on) { mic.textContent = 'Starting…'; engine({ t: 'ear.on', on, places: Object.keys(PLACES), shapes: SHAPES }) } host({ t: 'voice', on, mic: S.prefs?.mic || undefined /* the microphone chosen in the setup, by name */ }) }; window.__voice = voice
on('voice', m => { S.voice = m.on; mic.setAttribute('aria-pressed', m.on); mic.textContent = m.on ? 'Starting…' : 'Voice off'; if (m.on) engine({ t: 'ear.on', on: true, places: Object.keys(PLACES), shapes: SHAPES }); else { engine({ t: 'ear.on', on: false }); heard.replaceChildren() } engine({ t: 'prefs', prefs: { voice: m.on } }) })
on('ears', () => { if (S.voice) { mic.textContent = 'Listening'; toast('Listening. Say “Tiffany, …”') } })
// what you are saying, as you say it, and under it each thing the moment it is done
const said1 = el('div', { class: 'line' }), dids = el('div', { class: 'dids' }); let fade = 0
const showHeard = ms => { if (!said1.parentNode) heard.append(said1, dids); clearTimeout(fade); fade = setTimeout(() => { heard.replaceChildren(); said1.textContent = ''; dids.replaceChildren() }, ms) }
on('level', m => { look.level?.(m.v); pane?.level(m.v) }); on('woke', () => { dids.replaceChildren(); showHeard(5000); look.pulse?.() })
on('heard', m => { said1.textContent = m.text.length > 150 ? '…' + m.text.slice(-150) : m.text; showHeard(m.end ? 2600 : 5000) })
on('did', m => { if (!m.text) return; dids.append(el('span', {}, m.text)); while (dids.children.length > 5) dids.firstChild.remove(); showHeard(3200); look.pulse?.() })
const speak = text => { aloud(text, { onLevel: v => look?.level?.(v * 100) }); said1.textContent = text; showHeard(4500) }; on('speak', m => { if (S.screen) return; if (S.barwin) { said1.textContent = m.text; return showHeard(4500) } /* her words show on the bar's window; the desktop's page says them */ speak(m.text) }); on('hush', () => { hushVoice(); host({ t: 'hush' }) })
voiceState(m => { if (S.prefs) S.prefs = { ...S.prefs, voiceEngine: m.engine, voiceTier: m.tier ?? undefined, voiceName: m.name, voiceSpeed: m.speed, voiceWindows: m.windowsVoice ?? undefined } }) /* what she sounds like, as the engine has it (Settings, Her voice); only once the settings are here, as something may wait for them */
on('voicedo', ({ kind, text }) => {
  if (S.screen || S.barwin) return // the first screen answers, and passes on what belongs elsewhere
  if (kind === 'off') return voice(false); if (kind === 'ask') { S.chat = null; focus('chat'); return send(text, true) }
  if (text.startsWith('discord')) return host({ t: 'discord', on: !text.endsWith('off') })
  if (text.startsWith('browser')) return host({ t: 'browser', on: !text.endsWith('off') })
  if (window.__stage?.playing) { if (text === 'games') return host({ t: 'watch' }); if (!['time', 'status', 'health'].includes(text)) { __stage.leave(); if (text === 'work' || text === 'home') return } }
  if (text === 'games') return gaming(); if (text === 'work') return; if (text === 'home') return focus('core'); if (text === 'workshop' || text === 'jarvis') return host({ t: 'look', name: 'jarvis' }); if (text.startsWith('show ')) return focus(PLACES[text.slice(5)]); if (text.startsWith('shape ')) return look.reshape?.(text.slice(6))
  if (text === 'time') return speak('It is ' + clock(Date.now())); const s = status(), p = S.snap; if (text === 'status') return speak(s.title + '. ' + (s.sub ?? ''))
  if (text === 'health' && p) speak(`Processor ${p.cpu.pct} percent${p.gpu ? `, graphics ${p.gpu.pct} percent${p.gpu.edge != null ? ' at ' + Math.round(p.gpu.edge) + ' degrees' : ''}` : ''}, memory ${Math.round(p.mem.used / p.mem.total * 100)} percent.`)
})
on('share', m => { S.share = m })
on('folder', m => { if (typeof S.folderFor === 'function') { const f = S.folderFor; S.folderFor = null; return f(m.path) } /* a folder asked for by Settings (the spare-time list) */ if (S.folderFor === 'brain') { S.folderFor = null; return engine({ t: 'brain.dir', dir: m.path }) } pickWhere(m.path); toast(`Working in ${base(m.path)}`) }); on('autostart', m => { S.auto = m.on }); on('toast', m => { if (!S.nobar) toast(m.text) }) /* with the bar on its own window, its page shows its own copy */

// The look owns the space: where things sit, what the background does, and what the overview shows.
const make = (await import(new URL('look.js', location.href))).default
look = make({ pace: beat, own, S, C, parts, nodes, el, act, status, focus, pickWhere, follow, openChat, openPage, projects, convos, studio: STUDIO, elsewhere, mine, nameFor, host, engine, shareBox, shareRows, skillGrid, ago, clock, base, big, svg, $ }); window.__look = look
spareList({ S, el, row, engine, on, open: id => openChat(id), changed: () => refresh(), show: () => { focus('chat'); setTimeout(() => document.getElementById('spare-group')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150) } }) /* before the first paint: Conversations has a Spare time group */
for (const id in parts) paint(id, true); arrange(); edge({ S, el, out: () => focus('core') }); dropdowns(el); viewing({ S, el, engine, on }); videoStudio({ el, engine, on, toast: t => toast(t) }) /* studio: video */; motionStudio({ el, engine, on, toast: t => toast(t), S }) /* studio: Motion */; webStudio({ el, engine, on, toast: t => toast(t), S }) /* studio: web */; const minds = team({ S, el, $, on, engine, pace: beat, look: () => look, changed: () => { bar(); if (!S.covered) { paint('core'); look.update(status()) } } }); set = settings({ S, el, $, host, engine, status, voice, parts }); on('voice', set.draw); on('autostart', set.draw); on('looks', m => { S.looks = m.list; set.draw() }); if (!S.screen) { pane = glass($('#ask'), { beat, asleep: () => S.covered || !!S.lean || !!S.nobar /* the bar is drawn on its own window */ /* Lean: the glass rests too */, tone: () => { const n = performance.now(); if (n - mood.at > 90) mood = { at: n, k: S.force?.tone ?? tone() }; return mood.k } }); { const cs = getComputedStyle($('#say')); ghost.style.font = cs.font } on('flow', m => pane.word(3)) } setInterval(() => { if (!S.covered) paint('core') }, 5000); setInterval(() => { if (!S.covered) document.querySelectorAll('#brain.busy,.tool.run,#brain.blink').forEach(n => n.classList.toggle('blink')) }, 700); /* a CSS animation here would redraw the whole screen at the monitor's full rate */ hear(); host({ t: 'ready' }); hotReady(); window.__softReload = softReload; $('#say').focus()
bar3d({ S }) /* the 3D bar (bar3d.js): after settings and team, so every button it moves exists */
launcher({ S, engine, toast, files: p => window.__files ? window.__files.open(p || 'home') : browse(p || S.home) /* Files' own window (fileswin.js) in this edition */, pinned: () => paint('apps', true), tiffany: t => { window.__askOpen?.(true, { hand: true }); const s = $('#say'); s.value = t; s.focus(); s.dispatchEvent(new Event('input')) } }) /* launcher.js: shows only in the whole-desktop edition */
trayCorner({ S, bar: window.__bar3d, browse: p => window.__files ? window.__files.open(p) : browse(p), focus: id => focus(id) }) /* quick.js: only once the whole-desktop edition says so ({t:'shell'}) */
island({ S }) /* optional island, Discord pill, drag pills onto the app pill */
widgets({ S }) /* free widgets shop */
notes({ S }) /* notes.js: after quick.js, whose clock key and calendar it shows its count and list in */
filesWin({ S }) /* Files (fileswin.js): opens only in the whole-desktop edition, when a folder is opened or with Win+E */
/* the whole-desktop edition: the bar's own window and the desktop's page keep in step (barwin.js); a setting changed on one reaches the other */
barwin({ S, toast, run: { ask: on => { S.askHand = !!on; askSync(); S.mirror?.() } /* Tiffany's key, typing or Escape on the bar's window */, enter: deskEnter, pick: pickTo, fresh, folder: pickFolder, mark, gaming, browse: p => window.__files ? window.__files.open(p || 'home') : browse(p || S.home) },
  state: () => ({ ask: askWant(), focus: S.focus, chat: S.chat ?? null, chatSet: S.chat !== undefined, chatTab: chatTab(), toPin: S.toPin ?? null, to: S.to ?? null, where: S.where ?? null }),
  apply: st => { if (typeof st.ask === 'boolean') { S.askDesk = st.ask; window.__askOpen?.(st.ask) } if (typeof st.focus === 'string') S.focus = st.focus; S.chat = st.chatSet ? st.chat : undefined; if (TABS.includes(st.chatTab)) S.chatTab = st.chatTab; S.toPin = st.toPin ?? undefined; if ('to' in st) S.to = st.to; if (st.where) S.where = st.where; bar() } })
on('shell', () => askSync()) /* the edition is known now (barwin.js marks the desktop's page nobar first): the typing bar takes its place */
on('prefs.sync', m => { const p = m.prefs ?? {}; S.prefs = { ...S.prefs, ...p }; if ('pins' in p) { S.pins = p.pins ?? []; paint('apps', true) } if ('mode' in p) S.mode = p.mode; if ('to' in p) S.to = p.to; if ('where' in p && p.where && p.where !== S.where) { S.where = p.where; if (!S.trun) S.tcwd = p.where } if (p.openSettings && S.barwin) S.showSettings?.(); window.__gfx?.apply?.(); set?.comfort?.(); set?.draw?.(); bar(); if ('barHidden' in p) arrange() /* the bar hidden or back: the open part takes the room it leaves (cinema.js) */ })
addEventListener('barroom', () => { if (!S.barwin) arrange() }) /* this page's own bar (bar3d.js slide) hid or came back */
tools({ S, engine, toast, browse: p => window.__files ? window.__files.open(p) : browse(p) }) /* tools.js: only once the whole-desktop edition says so ({t:'shell'}) */
typing({ S, engine, toast }) /* typing.js: only once the whole-desktop edition says so ({t:'shell'}) */
/* the first-run setup: a block scene (setup.js) where Tiffany shows each feature and setting in turn (script.json beside it in looks/setup). It opens by itself on the main screen for a new person, until prefs.setupDone, and again from Settings, System. If the scene is not there yet, nothing happens */
{ let tour = null, asked = false; const after = []
  const done = () => { S.prefs = { ...S.prefs, setupDone: true }; engine({ t: 'prefs', prefs: { setupDone: true } }); for (const f of after.splice(0)) setTimeout(f, 300) } /* finished or skipped; what was left to open opens now */
  /* a choice: { pref, value } is saved as Settings saves it (voice switches the mic itself); { action: { to, t, ...rest, then } } sends a message (to engine by default, or host, look, settings or app), after the setup closes if then. Buying is never switched on here */
  const apply = (s, c) => { if (!c) return; const x = c.action; if (x) { const { to = 'engine', then, ...m } = x, go = () => to === 'host' ? host(m) : to === 'look' ? m.t === 'games' && window.__look?.games?.(true) : to === 'settings' ? S.showSettings?.(m.t) : to === 'app' ? m.t === 'brain.folder' && pickBrain() : engine(m); if (then) after.push(go); else go(); return } const k = s?.pref; if (!k || !('value' in c) || k === 'buying') return; if (k === 'voice') { if (!!S.voice !== !!c.value) voice(!!c.value); return } if (k === 'mode') S.mode = c.value; set.keep({ [k]: c.value }); if (['links', 'search', 'blocker'].includes(k)) prefsToHost(host, S.prefs) }
  S.setup = async () => { try { tour ??= (await import('./setup.js')).setup?.({ S, el, engine, on, done, apply, host }) ?? null; tour?.open?.() } catch (e) { console.warn('setup: ' + (e?.message ?? e)) } }
  const first = () => { if (asked || S.screen || S.barwin || !S.prefs || S.prefs.setupDone === true) return; asked = true; S.setup() }
  on('engine', m => { if (m.prefs) first() }); first() }
