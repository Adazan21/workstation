import { pace } from './pace.js'
import { settings } from './settings.js'
import { team } from './team.js'
import { usage } from './use.js'
import { more } from './more.js'
import { glass } from './glass.js'
import { picker, star } from './picker.js'
import { edge } from './edge.js'
import { dropdowns } from './dropdown.js'
import { homeOf, isUsual, local, keepLocal } from './screens.js'
import { engine, host, on, el, svg, ago, gb, big, size, base, clock, when, md } from './link.js'
const $ = q => document.querySelector(q), C = { blue: '#5b9bff', green: '#35d399', amber: '#f5b44a', red: '#ff6464', quiet: '#5a6680' }
const S = { focus: 'core', snap: null, up: false, chats: new Map(), items: new Map(), live: new Map(), chat: undefined, apps: [], desktop: [], skills: [], pins: [], icons: new Map(), where: null, home: '', mode: 'default', dir: null, file: null, term: [], tcwd: '', trun: false, auto: false, covered: false, limits: {}, can: { commands: [], efforts: [] }, pics: [], hist: { cpu: [], gpu: [] }, hover: null, find: '' }
// ---- if the screen breaks, it says so and starts over by itself; at most 3 times in 5 minutes, so it never loops
{ let errs = []; const over = el('div', { id: 'oops', hidden: true }, el('b', {}, 'Something went wrong'), el('span', {}, 'Restarting the screen. Your chats keep going.'))
  const restart = () => { if (!over.hidden) return; let n = []; try { n = JSON.parse(sessionStorage.restarts || '[]').filter(t => Date.now() - t < 3e5) } catch {} over.hidden = false
    if (n.length >= 3) { over.lastChild.textContent = 'It keeps happening. Your chats are safe.'; over.append(el('button', { class: 'btn main', onclick: () => { sessionStorage.restarts = '[]'; location.reload() } }, 'Try again')); return }
    sessionStorage.restarts = JSON.stringify([...n, Date.now()]); try { const s = document.getElementById('say'); if (s?.value) sessionStorage.draft = s.value; if (S.focus === 'chat' && S.chat) sessionStorage.back = S.chat } catch {} setTimeout(() => location.reload(), 1800) }
  addEventListener('error', () => { errs = [...errs.filter(t => Date.now() - t < 1e4), Date.now()]; if (errs.length > 15) restart() })
  setInterval(() => { const r = window.__ran; if (r && !document.hidden && performance.now() - r < 2000 && r - (window.__drew ?? window.__ranFirst) > 6000) restart() }, 3000) // frames run but nothing is drawn: the screen went dark
  document.body.append(over) }
window.__ws = S; window.__go = id => focus(id); const beat = pace(S)
// With several monitors each part lives on exactly one of them: the first has your work, the others the PC, the schedule and the apps, unless you chose otherwise (Settings > System > Screens).
const at = new URLSearchParams(location.search); S.screen = +at.get('s') || 0; S.screens = +at.get('n') || 1
const MAP = local(); S.custom = S.screens > 1 && !isUsual(S.screens, MAP) /* a spread of your own: the look packs the names to fit */
const BRAINY = location.pathname.split('/')[1] === 'jarvis' // the Brain screen exists in the Jarvis look
const own = id => id === 'core' || (id !== 'brain' || BRAINY) && homeOf(id, S.screens, MAP) === S.screen; if (S.screen) document.body.classList.add('side')
const toast = t => { const b = $('#toast'); b.textContent = t; b.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { b.hidden = true }, 6000) }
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
const mine = () => [...S.chats.values()].filter(c => !c.see && !(c.joined && S.snap?.sessions?.some(s => s.key === c.session && s.host))).sort((a, b) => b.needs - a.needs || b.at - a.at)

// ---- what matters now
const leadName = () => S.team?.models.find(m => m.id === S.team.lead)?.name ?? 'Claude', leadOf = c => S.team?.models.find(m => m.id === c?.lead)?.name ?? 'Claude', away = () => { const m = S.team?.models.find(m => m.id === S.team.lead); return m ? !m.ready && m.kind === 'claude' : S.snap?.signedIn === false }
function status() {
  const need = mine().filter(c => c.needs), busy = mine().filter(c => c.busy), wait = elsewhere().filter(x => x.status === 'waiting'), work = elsewhere().filter(x => x.status === 'busy')
  if (need.length) return { k: 'waiting', color: C.amber, title: need.length > 1 ? `${need.length} answers are needed` : `${leadOf(need[0])} needs your answer`, sub: need[0].title, go: () => openChat(need[0].id) }
  if (wait.length) return { k: 'waiting', color: C.amber, title: wait.length > 1 ? `${wait.length} answers are needed` : asked(wait[0].key) ? `Claude ${wants(asked(wait[0].key).tool)}` : 'A session needs you', sub: wait[0].name, open: wait[0], go: () => follow(wait[0]) }
  const lone = S.asks?.[0]; if (lone) return { k: 'waiting', color: C.amber, title: `Claude ${wants(lone.tool)}`, sub: 'Open it to answer', go: () => engine({ t: 'chat.follow', session: lone.session, name: 'Claude Code' }) } // a chat too new to be in the list
  const n = busy.length + work.length, first = busy[0] ?? work[0]
  if (n) return { k: 'busy', color: C.green, title: n > 1 ? `${busy.length ? 'Your AIs are' : 'Claude is'} working on ${n} things` : `${busy[0] ? leadOf(busy[0]) : 'Claude'} is working`, sub: first.title ?? first.name, go: () => busy[0] ? openChat(busy[0].id) : follow(first) }
  if (!S.up || !S.snap) return { k: 'idle', color: C.quiet, title: 'Starting up', sub: 'Reading your projects and PC' }
  return { k: 'idle', color: C.blue, title: away() ? 'Sign in to start' : 'Ready when you are', sub: away() ? 'Everything here works; chatting needs your Claude account, or another AI in the lead' : 'Type below, or pick a project' }
}

const keepNames = p => { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }); paint('projects', true); refresh(); bar() }
// ---- parts: each has a small form, a full form, and a weight that grows with how much it matters
const spark = (a, w = 150, h = 30, fill = true) => { const n = 60, v = a.slice(-n), x = i => (w * (n - v.length + i)) / (n - 1), y = q => h - 2 - (q / 100) * (h - 5); if (v.length < 2) return svg(w, h, ''); const d = v.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(''); return svg(w, h, `${fill ? `<path d="${d}L${w},${h}L${x(0)},${h}Z" fill="${C.blue}" opacity=".14"/>` : ''}<path d="${d}" fill="none" stroke="${C.blue}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`) }
const meter = p => el('div', { class: 'meter' }, el('div', { style: `width:${Math.min(100, p)}%;background:${p >= 94 ? C.red : p >= 88 ? C.amber : C.blue}` }))
const tight = (dot, a, b, sub, fn, cls) => row(dot, a, b, sub, fn, cls)
const START = [['What changed here', 'Look at this folder and tell me what changed most recently and what looks unfinished.'], ['Find problems', 'Look through this project for bugs or risks. List the most important first. Do not change anything yet.'], ['Plan my next step', 'Read this project and suggest the three most useful next steps, with the reason for each.'], ['Tidy up', 'Suggest what could be cleaned up in this folder. Ask before changing or deleting anything.']]
const startSkill = (text) => { S.chat = null; if (S.focus !== 'chat') focus('chat'); send(text, true) }
const chip = (t, sub, fn) => el('button', { class: 'chip', title: sub, onclick: e => { e.stopPropagation(); fn() } }, el('b', {}, t), sub && el('span', {}, sub))
const skillGrid = n => el('div', { class: 'chips' }, START.map(([t, p]) => chip(t, 'In ' + nameFor(S.where), () => startSkill(p))), S.skills.slice(0, n).map(k => chip(k.name.replace(/[-_]/g, ' '), k.about, () => startSkill('/' + k.name))))
const uses = usage({ S, act, engine, projects, follow: p => follow(p), openChat: id => openChat(id), scroll })
const parts = {
  skills: { side: 'L', title: 'Start something', weight: () => 1, need: () => 46 + Math.ceil((START.length + Math.min(4, S.skills.length)) / 2) * 76, note: () => S.skills.length ? `${S.skills.length} of your skills` : '', small: () => scroll(skillGrid(4)), full: () => scroll(skillGrid(99)) },
  projects: { side: 'L', need: () => 46 + projects().length * 58, title: 'Projects', weight: () => 1.15, note: () => S.snap && projects().some(p => p.busy) ? `${projects().filter(p => p.busy).length} working` : '',
    small: () => scroll(projects().map(p => tight(p.busy ? 'g' : p.live ? 'b' : '', p.name, ago(p.last), '', () => follow(p)))),
    full: () => scroll(el('div', { class: 'cards twelve' }, projects().map(p => el('div', { class: 'cardx go' + (S.chat === 'see-' + p.key ? ' on' : ''), onclick: () => follow(p) }, el('h4', { title: p.name }, p.name), star(isFav(p.key), () => mark(p), p.name),
      el('p', { class: p.waiting ? 'wait' : p.busy ? 'work' : '' }, p.waiting ? 'Waiting for your answer' : p.busy ? 'Working now' : `Last used ${ago(p.last)}${ago(p.last) === 'now' ? '' : ' ago'}`),
      el('div', { class: 'btns' }, act('Open', () => follow(p), 'main'), act('Files', () => { pickWhere(p.cwd); browse(p.cwd) }), act('Rename', () => { const n = prompt('A name for this project', p.name); if (n !== null) keepNames({ names: { ...S.prefs?.names, [p.key]: n.trim().slice(0, 60) || undefined } }) }), act('Hide', () => { keepNames({ hidden: [...S.prefs?.hidden ?? [], p.key] }); toast('Hidden from this list. The conversation itself is still in Claude.') }))))), S.prefs?.hidden?.length ? el('div', { class: 'btns', style: 'margin-top:14px' }, act(`Show ${S.prefs.hidden.length} hidden`, () => keepNames({ hidden: [] }))) : null) },
  chat: { side: 'L', grow: 1, need: () => 76 + (Math.min(6, S.chats.size) + elsewhere().length) * 58, title: 'Conversations', weight: () => 1.35 + (mine().some(c => c.needs) ? .6 : mine().some(c => c.busy) ? .25 : 0), alert: () => mine().some(c => c.needs), note: () => { const n = mine().filter(c => c.busy).length + elsewhere().filter(s => s.status === 'busy').length; return n ? `${n} working` : '' },
    small: () => scroll(chatRows(false)), full: () => el('div', { class: 'split' }, el('div', {}, scroll(el('div', { style: 'margin-bottom:8px' }, el('button', { class: 'btn', style: 'width:100%;text-align:center', onclick: () => fresh() }, 'New conversation'), plus.box), chatRows(true))), talk()) },
  files: { side: 'L', need: () => 60 + Math.min(8, S.dir?.rows.length ?? 1) * 38, title: 'Files', weight: () => .85, note: () => S.dir ? nameFor(S.dir.path) : '',
    small: () => S.dir ? scroll(S.dir.rows.slice(0, 12).map(f => fileRow(f))) : empty('Pick a project to see its files'),
    full: () => S.dir ? el('div', { class: 'split' }, el('div', {}, scroll(S.dir.up && row('', '‹  ' + nameFor(S.dir.up), '', null, () => browse(S.dir.up)), S.dir.rows.map(f => fileRow(f)))), viewer()) : empty('No folder open', act('Open my user folder', () => browse(S.home))) },
  pc: { side: 'R', need: () => 300, title: 'This PC', weight: () => 1.45, note: () => S.snap?.top?.[0] && S.snap.top[0].pct > 20 ? `${S.snap.top[0].name} leads the GPU` : '', small: pcSmall, full: pcFull },
  use: { side: 'R', need: () => 260, title: 'Tokens', weight: () => .8, note: () => S.tok?.rate ? `${big(S.tok.rate)} a minute` : '', small: () => scroll(uses.tight().map(uses.limitRow)), full: () => uses.whole() },
  runs: { side: 'R', need: () => 60 + Math.max(1, S.snap?.jobs.length ?? 0) * 58, title: 'Coming up', weight: () => .8 + Math.min(.4, (S.snap?.jobs.length ?? 0) * .12), note: () => S.snap?.subagentsRunning ? `${S.snap.subagentsRunning} ${S.snap.subagentsRunning > 1 ? 'helpers' : 'helper'} working` : '',
    small: () => scroll(S.snap?.jobs.length ? S.snap.jobs.map(j => row('b', j.name, j.at ? clock(j.at) : 'Repeats', 'In ' + j.project)) : el('p', { class: 'muted' }, 'Nothing scheduled.')), full: runsFull },
  apps: { side: 'R', grow: .6, need: () => 60 + Math.ceil(tileApps().length / 4) * 84, title: 'Desktop and apps', weight: () => 1, note: () => '', small: () => scroll(el('div', { class: 'icons' }, tileApps().map(a => icon(a)))), full: appsFull },
  term: { side: 'R', need: () => 70 + Math.min(9, S.term.length || 1) * 21, title: 'Terminal', weight: () => S.trun ? 1.1 : .62, note: () => S.trun ? 'Running' : nameFor(S.tcwd), small: () => el('div', { class: 'term' }, el('div', { class: 'out' }, S.term.length ? S.term.slice(-9).map(line) : el('span', { class: 'muted' }, 'Run commands without leaving the desktop.'))), full: termFull },
  brain: { side: 'L', need: () => 60 + Math.min(6, wiki().length || 1) * 38, title: 'Brain', weight: () => .8, note: () => S.brain?.raw ? `${S.brain.raw} new ${S.brain.raw === 1 ? 'note' : 'notes'}` : '', small: () => wiki().length ? scroll(wiki().slice(0, 8).map(pageRow)) : empty('Nothing remembered yet'), full: brainFull },
  core: { title: 'Overview', weight: () => 1, need: () => 210, note: () => '', small: () => look.small(), full: () => look.full() },
}
if (!BRAINY) delete parts.brain
const tileApps = () => { const l = [...S.desktop, ...S.pins.map(p => S.apps.find(a => a.path === p)).filter(Boolean)]; return l.filter((a, i) => l.findIndex(b => b.name === a.name) === i) }
const isOpen = c => !!S.snap?.sessions?.some(s => s.key === c.session)
const rowOf = c => S.snap?.sessions?.find(s => s.key === c?.session)
const realOf = c => c?.copy && c.from ? S.snap?.sessions?.find(s => s.key === c.from) : null
function chatRows(all) {
  if (all && S.seek) return plus.found()
  const show = c => row(c.needs ? 'a' : c.busy ? 'g' : '', c.title, ago(c.at), c.needs ? 'Waiting for your answer' : (realOf(c) ? 'Old copy. ' : c.copy ? 'Desktop copy. ' : '') + (c.busy ? 'Working now' : c.last.replace(/[*`#]+/g, '')), () => openChat(c.id), c.id === S.chat ? 'on' : '')
  // a copy whose real chat is open sits last and says so, so nobody writes into it by mistake
  const old = mine().filter(realOf), own = mine().filter(c => !realOf(c)).slice(0, all ? 60 : 6).map(show)
  const other = elsewhere().map(s => row(s.status === 'busy' ? 'g' : s.status === 'waiting' ? 'a' : '', s.name, ago(s.since), s.status === 'busy' ? 'Working now' : s.status === 'waiting' ? 'Waiting for your answer' : 'Open', () => s.kind === 'session' ? follow(s) : toast('That is a background agent.'), S.chat === 'see-' + s.key ? 'on' : ''))
  return [all ? plus.waiting() : null, other.length ? [el('h3', {}, 'Open in Claude'), other] : null, own.length ? [el('h3', {}, 'On this desktop'), own] : null, all && old.length ? [el('h3', {}, 'Old copies'), old.map(show)] : null, !own.length && !other.length ? el('p', { class: 'muted' }, 'Ask something below to start one.') : null]
}
// ---- PC
const share = (a, b) => b ? 100 * a / b : 0
function pcSmall() {
  const s = S.snap; if (!s) return empty('Reading sensors'); const g = s.gpu, G = (name, sub, mid, v) => el('div', { class: 'gauge' }, el('b', {}, name, el('small', {}, sub)), mid, el('span', { class: 'num' }, v))
  return scroll(g && G('GPU', `${g.edge ?? '–'}°, peak ${g.hot ?? '–'}°`, spark(S.hist.gpu), `${g.pct ?? '–'}%`), G('CPU', s.cpu.coreTemp ? `${s.cpu.coreTemp}°` : `I/O die ${s.cpu.socTemp ?? '–'}°`, spark(S.hist.cpu), `${s.cpu.pct}%`), G('Memory', `${gb(s.mem.total - s.mem.used)} free`, meter(share(s.mem.used, s.mem.total)), `${Math.round(share(s.mem.used, s.mem.total))}%`), g && G('Video memory', `${gb(g.vramUsed)} used`, meter(share(g.vramUsed, g.vramTotal)), `${Math.round(share(g.vramUsed, g.vramTotal))}%`))
}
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
  const s = S.snap; if (!s) return empty('Reading sensors'); const g = s.gpu, ch = (n, v, side, a) => el('div', { class: 'chart' }, el('div', { class: 'muted' }, n), el('div', { class: 'num' }, v), el('div', { class: 'side' }, side.map(x => el('div', {}, x))), a, el('div', { class: 'time' }, el('span', {}, '2 minutes ago'), el('span', {}, 'now')))
  return scroll(el('h3', {}, 'Share between projects'), shareBox(true), el('div', { class: 'charts', style: 'margin-top:18px' }, g && ch(g.name, `${g.pct ?? '–'}%`, [`${g.edge ?? '–'}° now`, `${g.hot ?? '–'}° hottest point`, g.watts ? `${g.watts} W` : ''], spark(S.hist.gpu, 600, 240)), ch(s.cpu.name, `${s.cpu.pct}%`, [s.cpu.coreTemp ? `${s.cpu.coreTemp}° cores` : 'Core temperature needs a sensor app', `${s.cpu.socTemp ?? '–'}° I/O die`], spark(S.hist.cpu, 600, 240))),
    el('h3', {}, 'Each CPU thread'), el('div', { class: 'cores' }, s.cpu.cores.map(c => el('div', {}, el('div', { style: `height:${Math.max(2, c)}%` })))),
    el('div', { class: 'charts', style: 'margin-top:18px' }, el('div', {}, el('h3', {}, 'Using the GPU'), s.top.length ? s.top.slice(0, 5).map(t => el('div', { class: 'gauge' }, el('b', {}, t.name), el('div', { class: 'meter' }, el('div', { style: `width:${Math.min(100, t.pct)}%` })), el('span', { class: 'num' }, Math.min(100, t.pct) + '%'))) : el('p', { class: 'muted' }, 'Nothing is leaning on it.')),
      el('div', {}, el('h3', {}, 'Memory and drives'), el('div', { class: 'gauge' }, el('b', {}, 'Memory'), meter(share(s.mem.used, s.mem.total)), el('small', {}, `${gb(s.mem.total - s.mem.used)} free`)), g && el('div', { class: 'gauge' }, el('b', {}, 'Video memory'), meter(share(g.vramUsed, g.vramTotal)), el('small', {}, `${gb(g.vramTotal - g.vramUsed)} free`)), s.disks.map(d => el('div', { class: 'gauge' }, el('b', {}, 'Drive ' + d.name), meter(share(d.used, d.total)), el('small', {}, `${gb(d.total - d.used)} free`))))))
}
function runsFull() {
  const s = S.snap; if (!s) return empty('Loading');
  return scroll(el('div', { class: 'charts' }, el('div', {}, el('h3', {}, 'Scheduled'), s.jobs.length ? s.jobs.map(j => row('b', j.name, j.at ? when(j.at) : 'Repeats', 'In ' + j.project)) : el('p', { class: 'muted' }, 'Nothing scheduled.'), el('h3', {}, 'Helpers in the last day'), s.subagents.length ? s.subagents.map(a => row(a.running ? 'g' : '', a.name, ago(a.at), a.type)) : el('p', { class: 'muted' }, 'None.')),
    el('div', {}, el('h3', {}, 'Workflow runs'), s.workflows.length ? s.workflows.map(w => row(w.status === 'running' ? 'g' : '', w.name, ago(w.at), `${w.status}, ${w.agents} agents, ${big(w.tokens)} tokens`)) : el('p', { class: 'muted' }, 'None yet.'))))
}
// ---- files
function browse(p, stay) { S.dirWant = p; engine({ t: 'files.list', path: p }); if (!stay) focus('files') }
const fileRow = f => row(f.dir ? 'b' : '', f.name, f.dir ? '' : size(f.size), null, () => { const p = S.dir.path.replace(/\\$/, '') + '\\' + f.name; if (f.dir) browse(p); else if (leave()) { engine({ t: 'files.read', path: p }); focus('files') } }, S.file?.path?.endsWith('\\' + f.name) && S.focus === 'files' ? 'on' : '')
const leave = () => !S.file?.dirty || confirm('Discard the changes you have not saved?')
function viewer() {
  const f = S.file; if (!f) return empty('Choose a file to read or edit it here'); const p = f.path
  const top = el('div', { class: 'top' }, el('b', {}, f.name + (f.dirty ? ' (not saved)' : '')), f.kind === 'text' && act('Ask Claude about it', () => { pickWhere(S.dir.path); $('#say').value = `Look at ${f.path}: `; $('#say').focus() }), act('Open in its app', () => host({ t: 'open', path: p })), f.kind === 'text' && act('Save', saveFile, 'main'))
  return el('div', { class: 'view' }, top, f.kind === 'text' ? el('textarea', { value: f.text, spellcheck: false, 'aria-label': f.name, oninput: e => { f.text = e.target.value; if (!f.dirty) { f.dirty = true; top.firstChild.textContent = f.name + ' (not saved)' } } }) : f.kind === 'image' ? el('div', { class: 'pic' }, el('img', { src: f.data, alt: f.name })) : empty('This file opens in its own app', act('Open it', () => host({ t: 'open', path: p }))))
}
const saveFile = () => { const f = S.file; if (f?.kind === 'text' && f.dirty) engine({ t: 'files.write', path: f.path, text: f.text, at: f.at }) }
// ---- brain: the notes all your chats share. Pages on the left, the open one on the right to read or change.
const wiki = () => (S.brain?.pages ?? []).filter(p => p.kind === 'wiki'), since = t => ago(t) === 'now' ? 'just now' : ago(t) + ' ago'
const leavePage = () => !S.page?.dirty || confirm('Discard the changes you have not saved?')
const openPage = p => { if (!leavePage()) return; if (S.page) S.page.dirty = false; S.pageWant = p; engine({ t: 'brain.read', path: p }); if (S.focus !== 'brain') focus('brain') }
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
const line = l => el('div', { class: l.cmd ? 'cmd' : l.err ? 'er' : '' }, l.cmd ? `${base(l.cwd)}> ${l.text}` : l.text || ' ')
function termFull() {
  const out = el('div', { class: 'out' }, S.term.map(line)); setTimeout(() => { out.scrollTop = 1e9 })
  return el('div', { class: 'term' }, out, el('form', { onsubmit: e => { e.preventDefault(); const i = e.target.elements[0]; if (S.trun) return engine({ t: 'term.stop' }); if (i.value.trim()) { sh(i.value); i.value = '' } } }, el('span', { class: 'cmd', style: 'margin:0' }, base(S.tcwd) + '>'), el('input', { 'aria-label': 'Command', placeholder: S.trun ? 'Running…' : 'Type a PowerShell command', onkeydown: e => { if (e.key === 'ArrowUp') { const h = S.term.filter(l => l.cmd); S.hi = Math.min(h.length, (S.hi ?? 0) + 1); e.target.value = h.at(-S.hi)?.text ?? '' } } }), el('button', { class: 'btn' }, S.trun ? 'Stop' : 'Run')))
}
const sh = text => { if (text.trim() === 'cls' || text.trim() === 'clear') { S.term = []; return paint('term', true) } S.hi = 0; engine({ t: 'term.run', text, cwd: S.tcwd }) }
// ---- conversation
const follow = p => { S.chat = 'see-' + p.key; S.prefs = { ...S.prefs, last: p.key }; engine({ t: 'prefs', prefs: { last: p.key } }); engine({ t: 'chat.follow', session: p.key, cwd: p.cwd, name: p.name }) }
// ---- the chat box is set to one conversation and stays with it, whatever you open or look at. Only you change that: in its menu, with
// "Talk here" above a conversation, or by starting a new one.
function barTo() {
  if (!S.to) return null; const had = S.chats.get(S.to), key = S.to.startsWith('see-') ? S.to.slice(4) : had?.session, open = key && S.snap?.sessions?.find(s => s.key === key && s.kind === 'session'), made = key && [...S.chats.values()].find(c => !c.see && c.session === key && !c.fork)
  // the same conversation goes by another id once it is opened or closed in the Claude app
  const id = made && !(made.joined && open?.host) ? made.id : S.to.startsWith('see-') || had?.joined && open?.host ? 'see-' + key : S.to, c = S.chats.get(id), see = id.startsWith('see-'), p = key && (S.snap?.projects.find(p => p.key === key) ?? favs().find(f => f.key === key))
  const busy = see ? open?.status === 'busy' : !!c?.busy, waits = !!c?.needs || see && open?.status === 'waiting' || !!asked(key), l = S.items.get(id)
  return { id, key: key ?? id, session: key, c, see, open: !!open, busy, waits, cwd: c?.cwd ?? open?.cwd ?? p?.cwd, name: S.prefs?.names?.[key] ?? open?.name ?? p?.name ?? c?.title ?? 'New conversation', state: waits ? 'wait' : busy ? 'work' : '', bad: l?.at(-1)?.k === 'err' }
}
function setTo(id) { S.to = id; S.prefs = { ...S.prefs, to: id }; engine({ t: 'prefs', prefs: { to: id } }); bar() }
// the engine keeps up with it also while something else is on screen
function tellTo(t) { const s = t?.see ? t.session : null, k = s ?? '-'; if (!S.up || S.screen || k === S.toKey) return; S.toKey = k; engine(s ? { t: 'chat.bar', session: s, cwd: t.cwd ?? S.home, name: t.name } : { t: 'chat.bar' }) }
const view = t => { if (t.see) { S.chat = t.id; follow({ key: t.session, cwd: t.cwd ?? S.home, name: t.name }) } else openChat(t.id) }
const fresh = () => { S.chat = null; setTo(null); S.focus === 'chat' ? paint('chat', true) : 0; $('#say').focus() }
const mark = p => { const on = isFav(p.key); S.prefs = { ...S.prefs, favs: on ? favs().filter(f => f.key !== p.key) : [...favs(), { key: p.key, name: p.name, cwd: p.cwd }] }; engine({ t: 'prefs', prefs: { favs: S.prefs.favs } }); paint('projects', true); refresh(); bar() }
// everything the box can be set to: your projects, and conversations that exist only on this desktop
function talks() {
  const made = mine().filter(c => !realOf(c)), P = projects().map(p => { const c = made.find(c => c.session === p.key), s = elsewhere().find(s => s.key === p.key); return { key: p.key, id: c?.id ?? 'see-' + p.key, name: p.name, cwd: p.cwd, at: p.last, fav: isFav(p.key), state: c?.needs || s?.status === 'waiting' || asked(p.key) ? 'wait' : c?.busy || s?.status === 'busy' || p.busy ? 'work' : '' } })
  return [...P, ...made.filter(c => !P.some(p => p.key === c.session)).map(c => ({ key: c.session ?? c.id, id: c.id, name: S.prefs?.names?.[c.session] ?? c.title, cwd: c.cwd, at: c.at, fav: isFav(c.session ?? c.id), state: c.needs ? 'wait' : c.busy ? 'work' : '' }))].sort((a, b) => b.at - a.at)
}
// above a conversation the box is not set to: one press sets it
const here = el('button', { class: 'btn here', type: 'button', hidden: true, onclick: () => { setTo(S.chat); $('#say').focus() } }, 'Talk here')
const inApp = c => S.snap?.sessions?.find(s => s.key === c.session)?.host, goApp = c => host({ t: 'open', path: 'claude://claude.ai/epitaxy/' + inApp(c) })
function openChat(id) { S.chat = id; if (!S.items.has(id)) engine({ t: 'chat.open', id }); const c = S.chats.get(id); if (c) pickWhere(c.cwd); focus('chat') }
let thread = null, extras = null; const folded = new Set()
// Under the title: what Claude plans to do and how far it is, and how full its memory of this conversation is
const THINK = { '': 'Usual thinking', low: 'Quick', medium: 'Medium thinking', high: 'Thinks hard', xhigh: 'Thinks harder', max: 'Thinks hardest' }
const effortSel = (v, fn) => el('select', { class: 'effort', 'aria-label': 'How hard Claude thinks', onchange: e => fn(e.target.value) }, ['', ...S.can.efforts].map(k => el('option', { value: k, selected: k === (v ?? '') }, THINK[k] ?? k)))
function showExtras(id) {
  const c = S.chats.get(id); if (!extras || S.chat !== id || !c) return; const t = c.todo ?? [], n = t.filter(x => x.s === 'done').length, on = t.find(x => x.s === 'on'), pct = c.use ? Math.min(100, Math.round(c.use.n / c.use.of * 100)) : 0, k = JSON.stringify([id, t, pct, !!c.busy, uses.lifeOf(c)?.n, c.use?.n, plus.sum(c)]); if (extras.k === k) return; const was = extras.querySelector('details.todo'); if (was && !was.open) folded.add(id); else if (was) folded.delete(id); const open = !folded.has(id); extras.k = k
  extras.replaceChildren(...[uses.strip(c, c.see ? null : () => plus.context(c)), ...plus.under(c), t.length && (n < t.length || c.busy) ? el('details', { class: 'plan todo', open: open || undefined }, el('summary', {}, el('b', {}, on?.t ?? (n === t.length ? 'Finishing up' : t.find(x => x.s === 'todo')?.t)), el('span', { class: 'muted' }, `${n} of ${t.length}`), el('i', { class: 'bar' }, el('i', { style: `width:${n / t.length * 100}%` }))), el('ol', {}, t.map(x => el('li', { class: x.s + (x.s === 'on' && c.busy ? ' going' : '') }, x.t)))) : null,
    pct >= 50 && !c.see ? el('div', { class: 'memory' }, el('span', { class: 'muted' }, `Memory of this conversation: ${pct}% full`), !c.busy && act('Sum up to make room', () => engine({ t: 'chat.send', id, text: '/compact' }))) : null].filter(Boolean))
}
// ---- a question Claude asked that you have not answered stays pinned at the top of the chat, and shows on the home screen
const qDone = () => { try { return JSON.parse(localStorage.qdone || '[]') } catch { return [] } }
function question(c) { if (!c || c.busy || c.needs) return null; const it = S.items.get(c.id); if (!it) return null; const i = it.findLastIndex(x => x.k === 'text' || x.k === 'user'); if (i < 0 || it[i].k !== 'text' || qDone().includes(c.id + ':' + i)) return null
  const t = String(it[i].text).replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]/g, '').slice(-700), all = t.match(/[^.!?\n]*\?/g); const q = all?.at(-1)?.trim(); return q && q.length > 6 ? { q, key: c.id + ':' + i } : null }
window.__q = question
let pinEl = null
function pin() { if (!pinEl?.isConnected) return; const c = S.chats.get(S.chat), x = question(c); if ((x?.key ?? '') === pinEl.dataset.k) return; pinEl.dataset.k = x?.key ?? ''; pinEl.hidden = !x; if (!x) return pinEl.replaceChildren()
  pinEl.replaceChildren(el('span', { class: 'pin' }, '?'), el('div', { class: 'pq' }, el('small', {}, 'Claude asked you'), el('b', {}, x.q)), act('Answer', () => $('#say').focus(), 'main'), el('button', { class: 'x', type: 'button', title: 'Not needed', onclick: () => { localStorage.qdone = JSON.stringify([...qDone(), x.key].slice(-200)); pin(); refresh() } }, '×')) }
setInterval(pin, 800)
function talk() {
  const c = S.chats.get(S.chat); if (!c && barTo()) { thread = null; const t = barTo(); return empty('Your chat box is set to ' + t.name, act('Show it', () => view(t), 'main'), act('Start a new conversation', () => fresh())) } if (!c) { thread = null; const w = S.where; return empty(w ? `A new conversation in ${nameFor(w)}` : 'A new conversation', el('div', {}, 'Type below. ' + leadName() + ' can read and change files in that folder, and asks before anything risky.'), away() && act('Sign in to Claude', () => engine({ t: 'signin' }), 'main'), el('div', { class: 'btns' }, (() => { const b = act('Compare models', () => plus.compareMenu(b)); return b })(), (() => { const b = act('Send later', () => plus.laterMenu(b)); return b })())) }
  thread = el('div', { class: 'thread', 'data-chat': c.id }); watchScroll(thread); stick = true; fillThread(); const own = !(c.see && isOpen(c))
  setTimeout(() => { showExtras(c.id); pin() }); pinEl = el('div', { class: 'pinq', hidden: true }); return el('div', { class: 'talk' }, el('div', { class: 'top' }, el('b', {}, c.title), el('span', { class: 'muted' }, c.see ? isOpen(c) ? 'Open in the Claude app. Sending from here moves it here' + (rowOf(c)?.jobs ? ', with its scheduled jobs.' : '.') : 'Closed in the Claude app. Reply to carry it on here.' : realOf(c) ? 'Old copy, separate from the real chat.' : c.copy ? 'Desktop copy. The Claude app does not see replies made here.' : ''), realOf(c) && act('Go to the real chat', () => follow(realOf(c)), 'main'), c.see && rowOf(c)?.host && S.prefs?.takeover === false && act('Take over', () => engine({ t: 'chat.take', id: c.id, effort: S.prefs?.effort })), here,   !(c.see && isOpen(c)) && modeSel(c.see ? S.mode : c.mode, m => { setMode(m); if (!c.see) engine({ t: 'chat.mode', id: c.id, mode: m }) }), own && S.can.efforts.length > 0 && effortSel(c.see ? S.prefs?.effort : c.effort, v => { S.prefs = { ...S.prefs, effort: v }; engine({ t: 'prefs', prefs: { effort: v } }); if (!c.see) engine({ t: 'chat.effort', id: c.id, effort: v }) }), plus.menu(c)), pinEl, extras = el('div', { class: 'extras' }), plus.wrap(thread))
}
const setMode = m => { S.mode = m; S.prefs = { ...S.prefs, mode: m }; engine({ t: 'prefs', prefs: { mode: m } }) } // your last choice is used for the next conversation too
const modeSel = (v, fn) => el('select', { 'aria-label': 'What Claude may do', onchange: e => fn(e.target.value) }, [['default', 'Asks before changes'], ['auto', 'Just does it, asks if risky'], ['acceptEdits', 'Edits files freely'], ['plan', 'Plans only']].map(([k, t]) => el('option', { value: k, selected: k === v }, t)))
const VERB = { Step: '', Browser: 'Used the browser', CronCreate: 'Scheduled', SendUserFile: 'Sent you a file', Bash: 'Ran', PowerShell: 'Ran', Read: 'Read', Edit: 'Edited', Write: 'Wrote', Grep: 'Searched', Glob: 'Looked for', WebSearch: 'Searched the web', WebFetch: 'Read page', Agent: 'Sent a helper', Helper: 'Handed to', Task: 'Sent a helper' }
function item(i, c) {
  if (i.k === 'user') return el('div', { class: 'you' }, i.pics?.length ? el('div', { class: 'pics' }, i.pics.map(p => el('img', { src: p, alt: 'Picture you sent' }))) : null, i.text, i.way && el('small', { class: 'way' }, i.way), plus.tools(i, c))
  if (i.k === 'text') { const l = S.items.get(c.id) ?? [], p = l.slice(0, l.indexOf(i)).reverse().find(x => x.k === 'text' && x.by); return i.by && i.by !== (p?.by ?? 'Claude Opus') ? el('div', {}, el('div', { class: 'said' }, i.by), md(i.text)) : md(i.text) }
  if (i.k === 'aside' || i.k === 'duel') return plus.item(i, c)
  if (i.k === 'note') return el('div', { class: 'muted summed' }, i.text)
  if (i.k === 'tool' && i.diff) { const a = i.plus ?? i.diff.filter(x => x[0] === '+').length, d = i.minus ?? i.diff.filter(x => x[0] === '-').length, f = i.file ?? ''; return el('details', { class: 'tool edit ' + i.state }, el('summary', {}, el('b', {}, VERB[i.name] ?? 'Edited'), ' ', f.split(/[\\/]/).at(-1), a > 0 && el('span', { class: 'add' }, ' +' + a), d > 0 && el('span', { class: 'del' }, ' −' + d)), diffBox(i.diff), i.state === 'bad' && i.out ? el('pre', {}, i.out) : null, /^[a-z]:[\\/]/i.test(f) ? act('Open in Files', () => { if (leave()) { engine({ t: 'files.read', path: f }); focus('files') } }) : null) }
  if (i.k === 'tool' && i.name === 'Agent') return el('details', { class: 'tool helper ' + i.state }, el('summary', {}, el('b', {}, 'Helper'), ' ', i.sum, el('span', { class: 'brief' }, i.brief ? ' · ' + i.brief : i.state === 'run' ? ' · working' : '')), el('div', { class: 'hand' }, i.ask ? [el('h5', {}, 'What it was asked'), md(i.ask)] : null, i.report ? [el('h5', {}, 'What it found'), md(i.report)] : i.out ? el('pre', {}, i.out) : null))
  if (i.k === 'tool') return el('details', { class: 'tool ' + i.state }, el('summary', {}, el('b', {}, (i.by ? i.by + ': ' : '') + (VERB[i.name] ?? i.name)), ' ', i.sum), i.out ? el('pre', {}, i.out) : null)
  if (i.k === 'err') { const [head, tip] = plainErr(i.text), u = (S.items.get(c.id) ?? []).findLast(x => x.k === 'user')
    return el('div', { class: 'oops' }, el('b', {}, head), tip ? el('span', {}, tip) : null, el('details', {}, el('summary', {}, 'Details'), el('pre', {}, i.text)), u && !c.busy && !c.see ? act('Try again', () => engine({ t: 'chat.send', id: c.id, text: u.text }), 'main') : null) }
  if (i.k === 'signin') return el('div', { class: 'askcard' }, el('h4', {}, 'Claude needs you to sign in'), el('div', {}, 'A window opens and walks you through it. Then ask again.'), el('div', { class: 'btns' }, act('Sign in', () => engine({ t: 'signin' }), 'main')))
  if (i.k === 'ask') return askCard(i, c)
}
const diffBox = d => el('pre', { class: 'diff' }, d.map(x => el('span', { class: x[0] === '+' ? 'add' : 'del' }, x + '\n')))
const DOES = { Read: 'read something outside this folder', Bash: 'run a command', PowerShell: 'run a command', Write: 'write a file', Edit: 'edit a file', ExitPlanMode: 'start on this plan', WebFetch: 'read a web page', Desktop: 'do this on your PC' }
const wants = tool => tool === 'AskUserQuestion' ? 'has a question for you' : 'wants to ' + (DOES[tool] ?? 'use ' + tool.replace(/^mcp__/, '').replace(/__/g, ': '))
function askCard(i, c) {
  const send = (ok, x = {}) => Date.now() - (i.born ?? 0) > 700 && engine({ t: 'chat.answer', id: c.id, rid: i.rid, ok, ...x }), q = i.tool === 'AskUserQuestion' && i.input?.questions
  if (i.done) return el('div', { class: 'askcard done' }, i.picked ? Object.entries(i.picked).map(([a, b]) => el('div', {}, `${a} ${b}`)) : `${i.done === 'yes' ? 'You allowed' : i.done === 'no' ? 'You said no to' : 'No longer waiting on'} ${i.tool}`)
  if (q) { const pick = {}; const go = act('Send answer', () => { if (q.every(x => pick[x.question]?.length)) send(true, { input: { ...i.input, answers: Object.fromEntries(q.map(x => [x.question, pick[x.question].join(', ')])) } }); else toast('Pick an answer for each question first.') }, 'main'); return el('div', { class: 'askcard' }, q.map(x => [el('h4', {}, x.question), el('div', { class: 'btns', style: 'margin-bottom:12px' }, x.options.map(o => el('button', { class: 'btn', title: o.description ?? '', onclick: e => { const has = pick[x.question] ?? []; pick[x.question] = x.multiSelect ? (has.includes(o.label) ? has.filter(l => l !== o.label) : [...has, o.label]) : [o.label]; for (const b of e.target.parentNode.children) b.style.borderColor = pick[x.question].includes(b.textContent) ? C.clay ?? '#d97757' : '' } }, o.label)))]), go) }
  const inp = i.input ?? {}, edits = (i.tool === 'Write' || i.tool === 'Edit') && (inp.new_string != null || inp.content != null) // a tool this page does not know shows everything it was given
  const what = i.tool === 'Desktop' ? inp.what : i.tool === 'Bash' || i.tool === 'PowerShell' ? inp.command : i.tool === 'WebFetch' ? inp.url : null
  return el('div', { class: 'askcard' }, el('h4', {}, `${i.who ?? leadOf(c)} ${wants(i.tool)}`), what && inp.description && el('div', { class: 'muted' }, inp.description), inp.dangerouslyDisableSandbox && el('div', { class: 'muted' }, 'It would run without the usual protection around commands.'), edits ? [el('div', { class: 'muted' }, inp.file_path), diffBox([...(inp.old_string ? inp.old_string.split('\n').map(x => '-' + x) : []), ...(inp.new_string ?? inp.content).split('\n').map(x => '+' + x)])] : i.tool === 'ExitPlanMode' && inp.plan ? md(inp.plan) : el('pre', {}, what ?? JSON.stringify(inp, null, 2)), el('div', { class: 'btns' }, act('Allow', () => send(true), 'main'), i.more && act('Allow for this conversation', () => send(true, { always: true })), act('No', () => send(false))))
}
function fillThread() { const c = S.chats.get(S.chat), it = S.items.get(S.chat); if (!thread || !c) return; thread.replaceChildren(...(it ?? []).map(i => item(i, c)), liveBox(c)); newest(); setTimeout(() => { if (thread) thread.scrollTop = 1e9; plus.jump(); plus.drawSoon() }) }
const liveBox = c => { const t = S.live.get(c.id); return el('div', { class: 'livebox' }, c.see && c.waits && !c.needs ? el('div', { class: 'askcard' }, el('h4', {}, 'Claude is waiting for your answer'), el('div', {}, 'It asked for a permission or a choice. This one can only be answered in the Claude app or on your phone.'), inApp(c) && el('div', { class: 'btns' }, act('Open it there', () => goApp(c), 'main'))) : t ? md(t) : '', c.busy && !c.needs && !(c.see && c.waits) ? uses.working(c) : '') }
// what was said last stands out; what came before steps back
const newest = () => { const l = thread?.querySelectorAll(':scope>.you') ?? []; l.forEach((n, i) => n.classList.toggle('last', i === l.length - 1)); thread?.classList.toggle('turns', l.length > 0) }
const near = () => thread && thread.scrollHeight - thread.scrollTop - thread.clientHeight < 140
// the chat follows new messages smoothly while you are at the bottom; scroll up and it stays put; sending takes you back down
let stick = true, grab = false
const followDown = force => { if (!thread) return; if (force) stick = true; if (stick) thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' }) }
const watchScroll = t => { t.addEventListener('wheel', e => { if (e.deltaY < 0) stick = false }, { passive: true }); t.addEventListener('pointerdown', () => { grab = true }); addEventListener('pointerup', () => { grab = false }); t.addEventListener('keydown', e => { if (/^(PageUp|Home|ArrowUp)$/.test(e.key) && e.target === t) stick = false }); t.addEventListener('scroll', () => { if (near()) stick = true; else if (grab) stick = false }, { passive: true }) }
const shown = id => thread?.isConnected && S.focus === 'chat' && S.chat === id
function relive(id) { if (!shown(id)) return; const b = thread.querySelector('.livebox'); b?.replaceWith(liveBox(S.chats.get(id))); followDown() }

// ---- the living layout: what you touch takes the centre, everything else makes room
let look = null, set = null
const arrange = () => { document.body.classList.toggle('chatting', S.focus === 'chat'); look?.arrange() }
const nodes = {}
for (const id in parts) { const n = nodes[id] = el('section', { class: 'panel', 'data-id': id, 'aria-label': parts[id].title }, el('header'), el('div', { class: 'body' })); n.onclick = e => { if (S.focus === 'core' && !e.target.closest('button,input,select,a')) focus(id) }; n.onpointerenter = () => { clearTimeout(n.h); n.h = setTimeout(() => { S.hover = id; arrange() }, 260) }; n.onpointerleave = () => { clearTimeout(n.h); if (S.hover === id) { S.hover = null; n.h = setTimeout(arrange, 200) } }; $('#desk').append(n) }
on('show', m => { if (own(m.part)) focus(m.part) }); on('screens', m => { S.monitors = m.list; set?.draw() })
function focus(id) {
  if (!own(id)) { if (id === 'chat' && S.chat) engine({ t: 'chat.go', id: S.chat }); /* the monitor that has the chats opens the same one */ return host({ t: 'show', part: id }) }
  if (S.focus === id) id === 'chat' && paint('chat', true); else { const old = S.focus; if (old === 'files' && !leave() || old === 'brain' && !leavePage()) return; if (old === 'files' && S.file) S.file.dirty = false; if (old === 'brain' && S.page?.dirty) S.page = null; S.focus = id; paint(old, true); paint(id, true); arrange() }
  if (id === 'chat' && S.chat === undefined && barTo()) view(barTo()); else if (id === 'chat' && S.chat === undefined) { const now = elsewhere().filter(x => x.kind === 'session').sort((a, b) => (b.key === S.prefs?.last) - (a.key === S.prefs?.last) || (b.status === 'busy') - (a.status === 'busy') || b.since - a.since)[0]; if (now) follow(now) }
  if (id === 'files' && !S.dir && (S.where || S.home)) browse(S.where || S.home, true)
  if (id === 'brain') { engine({ t: 'brain.list' }); if (!S.page && !S.pageWant && wiki()[0]) openPage(wiki()[0].path) }
  if (id === 'term') setTimeout(() => nodes.term.querySelector('input')?.focus(), 80); else if (id === 'chat' || id === 'core') $('#say').focus()
  bar()
}
const seen = {}
// what went wrong, in plain words, and what to do about it
function plainErr(t = '') { t = String(t)
  if (/overload|529|capacity/i.test(t)) return ['Claude is very busy right now.', 'Wait a minute, then try again.']
  if (/usage limit|rate.?limit|429|limit reached/i.test(t)) return ['You have reached a usage limit.', 'It resets on its own; the line above the ask bar shows when.']
  if (/ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|network|fetch failed|getaddrinfo|socket hang up/i.test(t)) return ['No connection to Claude.', 'Check your internet, then try again.']
  if (/prompt is too long|context.*(length|window)|too many tokens/i.test(t)) return ['This chat has grown too long.', 'Type /compact to shrink it, or start a new conversation.']
  if (/permission|denied|EACCES|EPERM/i.test(t)) return ['Windows did not allow that.', 'The file or folder may be in use or protected.']
  if (/ENOENT|not found|no such file/i.test(t)) return ['Something it needed is missing.', 'A file, folder or program may have moved.']
  return ['Claude could not finish that.', 'Try again, or say it another way.'] }
// a short help note, only on the screens that need explaining
const HELP = { use: 'Tokens are the pieces of text Claude reads and writes. The bars are your plan\'s limits: the session one resets every few hours, the weekly ones each week. The mark on each bar is where you would be if you used it evenly.', runs: 'Things set to happen later: scheduled jobs in your chats, and messages you chose to send later. The clock shows the day; lit posts are hours with something due.' }
function paint(id, force) {
  if (!own(id)) return
  if (S.sliding && id === 'pc') return
  const n = nodes[id], p = parts[id], full = S.focus === id, key = force ? {} : keyOf(id, full); if (!force && seen[id] === key) return; seen[id] = force ? keyOf(id, full) : key
  n.classList.toggle('focus', full); n.classList.toggle('alert', !!p.alert?.()); const old = n.querySelector('.scroll'), top = old?.scrollTop
  const h = n.firstChild, body = n.lastChild; if (id === 'core') h.hidden = true, h.style.display = 'none'; else h.replaceChildren(el('h2', {}, full ? p.title : el('button', { onclick: () => focus(id) }, p.title)), el('span', { class: 'note' }, p.note()), ...(full && HELP[id] ? [el('button', { class: 'help', type: 'button', 'aria-label': 'What is this?', 'aria-expanded': 'false', onclick: e => { const b = e.currentTarget, t = b.parentNode.nextSibling?.querySelector?.('.helptext'), n = t ?? el('div', { class: 'helptext' }, HELP[id]); if (t) t.remove(); else b.parentNode.parentNode.querySelector('.body').prepend(n); b.setAttribute('aria-expanded', String(!t)) } }, '?')] : []), ...(full && id !== 'chat' ? [el('button', { class: 'back', onclick: () => focus('core') }, 'Back')] : []))
  body.replaceChildren(full ? p.full() : p.small()); if (force) { body.style.animation = 'none'; body.offsetWidth; body.style.animation = '' } else { body.style.animation = 'none'; const s = n.querySelector('.scroll'); if (s && top) s.scrollTop = top }
}
const min = () => Math.floor(Date.now() / 60000)
function keyOf(id, full) { const s = S.snap; return JSON.stringify([full, parts[id].note(), id === 'pc' ? s?.t : id === 'core' ? [status().title, status().sub, min(), s?.signedIn] : id === 'projects' ? [s?.projects.map(p => [p.name, p.busy, p.live, p.waiting, p.git, ago(p.last)]), S.chat] : id === 'chat' ? [mine().map(c => [c.id, c.title, c.busy, c.needs, ago(c.at), c.last]), elsewhere().map(x => [x.key, x.name, x.status, ago(x.since)]), S.chat, s?.signedIn, S.later?.length, S.seek?.rows.length, S.seek?.on] : id === 'runs' ? [s?.jobs, s?.subagents, s?.workflows, min()] : id === 'apps' ? [S.pins, S.desktop, S.apps.length] : id === 'skills' ? [S.skills.length, S.where] : id === 'term' ? [S.term.length, S.trun, S.tcwd] : id === 'brain' ? [S.brain?.on, S.brain?.raw, S.brain?.tidied, S.brain?.going, S.brain?.dir, S.brain?.pages.map(p => [p.path, p.title, ago(p.at)]), S.page?.path] : [S.dir?.path, S.dir?.rows.length, S.file?.path]]) }
function refresh() { if (S.covered || !look) return; for (const id in parts) { if (S.focus === id && ['files', 'apps', 'term', 'brain'].includes(id)) continue; if (id === 'chat' && S.focus === 'chat') { chatSide(); continue } paint(id) } look.update(status()); arrange() }
// The open conversation is never rebuilt under your cursor; only the list beside it is.
function chatSide() { const k = keyOf('chat', true); if (seen.chat === k) return; seen.chat = k; const s = nodes.chat.querySelector('.split .scroll'); if (s) { const t = s.scrollTop; s.replaceChildren(s.firstChild, ...chatRows(true).flat(3).filter(Boolean)); s.scrollTop = t } nodes.chat.querySelector('.note').textContent = parts.chat.note() }

// ---- command bar: Claude by default; apps, folders and commands appear as you type
let hints = [], hi = 0, pane = null, mood = { at: 0, k: 'ready' }
function pickWhere(cwd) { S.where = cwd; if (!S.trun) S.tcwd = cwd; engine({ t: 'prefs', prefs: { where: cwd } }); if (S.dir?.path !== cwd) browse(cwd, true); bar() }
function bar() {
  const t = barTo(), c = t?.c; tellTo(t); talkTo.tell(); here.hidden = !S.chat || t?.id === S.chat; here.title = t ? 'The chat box is set to ' + t.name + '. Press to talk to this one instead' : 'Set the chat box to this conversation'
  const b = $('#send'), stop = t?.busy && !t.see && !$('#say').value.trim(), go = aim(); b.textContent = stop ? 'Stop' : go === 'run' ? 'Run' : go === 'open' ? 'Open' : 'Ask'; b.classList.toggle('stop', !!stop); $('#ask').classList.toggle('typing', !!$('#say').value.trim()); $('#in').hidden = !away()
  $('#say').placeholder = !t ? `Ask ${leadName()}, or type an app, folder or > command` : S.focus === 'chat' && S.chat && t.id !== S.chat ? 'Reply to ' + t.name : t.see && t.open ? t.busy ? 'Claude is working. It reads this at its next step' : 'Reply to Claude' : t.see ? t.busy ? 'Claude is working. You can reply when it finishes' : 'Reply to carry on here' : realOf(c) ? 'Writes to this old copy, not the real chat' : 'Reply to ' + leadName()
}
// Where your words will go if you press Enter now, and otherwise what the conversation in front of you is doing: the colour of the chat box
const aim = () => { const q = $('#say').value.trim(), h = hints[hi]; return !q ? null : q.startsWith('>') ? 'run' : h?.a || h?.i === '◆' || h?.i === '›' && h.s === 'Bring to the centre' ? 'open' : 'ask' }
const tone = () => { const a = aim(); if (a) return a; const t = barTo(); if (t) return t.state || (t.bad ? 'bad' : 'ready'); const k = S.focus === 'chat' ? '' : status().k; return k === 'waiting' ? 'wait' : k === 'busy' || k === 'working' ? 'work' : k === 'alert' ? 'bad' : 'ready' }
function suggest() {
  const q = $('#say').value.trim(), l = q.toLowerCase(); hints = []; hi = 0
  const at = plus.mention(), to = barTo(), now = S.focus === 'chat' && to?.c; if (at) hints = at
  else if (q.startsWith('>')) hints = [{ t: q.slice(1).trim() || 'Type a command', s: 'Run in ' + base(S.tcwd), i: '>', go: () => { focus('term'); sh(q.slice(1).trim()) } }]
  else if (/^\/[\w:-]*$/.test(q)) { const all = [...new Map([...S.skills.map(k => [k.name, { name: k.name, about: k.about, hint: '' }]), ...S.can.commands.map(k => [k.name, k]), ...plus.list().map(k => [k.name, k])]).values()], f = q.slice(1).toLowerCase(), fill = k => { const say = $('#say'); say.value = '/' + k.name + ' '; say.focus(); setTimeout(() => { say.value = '/' + k.name + ' '; suggest() }) }
    hints = all.filter(k => k.name.toLowerCase().includes(f)).sort((a, b) => b.name.toLowerCase().startsWith(f) - a.name.toLowerCase().startsWith(f) || a.name.length - b.name.length).slice(0, 7).map(k => ({ t: '/' + k.name, s: k.about, i: '/', go: () => k.hint && q.slice(1) !== k.name ? fill(k) : send('/' + k.name) })) }
  else if (q && now?.busy && !now.see && leadOf(now).startsWith('Claude') && !q.startsWith('/')) hints = [{ t: q, s: 'Send to Claude while it works', i: '✳', go: ask }, { t: q, s: 'Ask on the side. Claude keeps working', i: '›', go: () => plus.ask(q) }]
  else if (q && q.length < 28 && !(S.focus === 'chat' && to)) {
    const score = n => { n = n.toLowerCase(); return n.startsWith(l) ? 0 : n.split(/[\s_-]+/).some(w => w.startsWith(l)) ? 1 : 9 }
    const m = [...S.desktop.map(a => ({ t: a.name, s: a.dir ? 'Folder' : 'On your desktop', a, go: () => a.dir ? browse(a.path) : host({ t: 'open', path: a.path }) })), ...projects().map(p => ({ t: p.name, s: 'Project', i: '◆', go: () => follow(p) })), ...S.apps.map(a => ({ t: a.name, s: 'App', a, go: () => host({ t: 'open', path: a.path }) })), ...Object.entries(parts).map(([id, p]) => ({ t: p.title, s: 'Bring to the centre', i: '›', go: () => focus(id) }))].map(x => [score(x.t), x]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].t.length - b[1].t.length).slice(0, 5).map(x => x[1])
    if (m.length) hints = [{ t: q, s: to ? 'Send to ' + to.name : 'Ask ' + leadName(), i: '✳', go: ask }, ...m]
    // One short word that starts an app's name almost always means the app. In the middle of a conversation only its whole name does (Tab fills it in).
    if (m.length && (to ? m[0].t.toLowerCase() === l : !q.includes(' ') && q.length > 2 && score(m[0].t) === 0)) hi = 1
  }
  showHints(); bar(); pane?.key()
}
// ---- Tab completes what you are typing: an app, project or skill name, a command, or something you asked before. The grey rest shows first.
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
function showGhost() { const say = $('#say'), g = document.activeElement === say ? guess() : ''; if (!g || say.scrollWidth > say.clientWidth) return ghost.replaceChildren(); ghost.replaceChildren(el('i', {}, say.value), g.slice(say.value.length), el('kbd', {}, 'Tab')) }
// fills in the guess, or the highlighted suggestion; with text in the box, Tab never leaves it
function complete() { const say = $('#say'), pick = hints.length ? hints[hints[hi]?.go === ask ? 1 : hi] : null, g = guess() || (pick && pick.go !== ask ? pick.full ?? pick.t : ''); if (g && g !== say.value) { say.value = g; say.setSelectionRange(g.length, g.length); suggest() } return !!say.value.trim() }
function showHints() { const h = $('#hints'); h.hidden = !hints.length; h.replaceChildren(...hints.map((x, i) => { let pic = el('span', { class: 'ph' }, x.i ?? x.t[0]); if (x.a) { const g = S.icons.get(x.a.path); if (g) pic = el('img', { src: g, alt: '' }); else if (g === undefined) { S.icons.set(x.a.path, null); host({ t: 'icon', path: x.a.path }) } } return el('button', { class: 'hint' + (i === hi ? ' on' : ''), role: 'option', onclick: () => { hi = i; enter() } }, pic, el('b', {}, x.t), el('small', {}, x.s)) })); showGhost() }
const plus = more({ aimed: () => barTo()?.c ?? null, talkHere: id => { if (barTo()?.id !== id) setTo(id) }, bring: () => { const t = barTo(); if (t && (S.chat !== t.id || S.focus !== 'chat')) { view(t); focus('chat') } }, S, $, act, host, toast, row, uses, focus: id => focus(id), follow, openChat, leave, shown, thread: () => thread, near, extras: id => showExtras(id), repaint: () => paint('chat', true), side: () => { seen.chat = null; if (S.focus === 'chat') chatSide() }, leadName, nameFor, suggest: () => suggest() })
function ask() { send($('#say').value.trim()) }
// anew: a conversation of its own, whatever the box is set to
function send(t, anew) { if (!t) return; remember(t); if (!anew && plus.local(t)) return; const to = anew ? null : barTo(), id = to?.id ?? crypto.randomUUID(), away = to && S.chat !== id; if (!to) S.items.set(id, []); S.chat = id; if (!to && (!anew || !S.to)) setTo(id); engine({ t: 'chat.send', id, text: t, cwd: S.where || S.home, mode: S.mode, effort: S.prefs?.effort, pics: S.pics.length ? S.pics : undefined }); S.pics = []; showPics(); if (away) view(to); focus('chat') }
function enter() { const h = hints[hi]; const c = barTo(); if (c?.see && c.busy && !c.open && (h?.go ?? ask) === ask && $('#say').value.trim()) return toast('Claude is still working on that in the Claude app. Reply there, or here once it finishes. Your words are kept.'); if (!$('#say').value.trim() && S.pics.length) $('#say').value = 'Look at this.'; if (!$('#say').value.trim()) { if (c?.busy && !c.see) engine({ t: 'chat.stop', id: c.id }); return } (h?.go ?? ask)(); pane?.sent(); $('#say').value = ''; hints = []; showHints(); bar() }
// Pictures: paste one or drop it anywhere. Made small enough to send, and shown above the bar first.
const tray = el('div', { id: 'pics', hidden: true }); $('#bar').insertBefore(tray, $('#ask'))
function showPics() { tray.hidden = !S.pics.length; tray.replaceChildren(...S.pics.map((p, i) => el('button', { type: 'button', title: 'Leave this picture out', onclick: () => { S.pics.splice(i, 1); showPics() } }, el('img', { src: p.thumb, alt: 'Picture to send' }), el('span', {}, '×')))) }
async function addPics(files) { for (const f of [...files].filter(f => /^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type)).slice(0, 6 - S.pics.length)) try { const b = await createImageBitmap(f), at = (max, q, type) => { const k = Math.min(1, max / Math.max(b.width, b.height)), v = document.createElement('canvas'); v.width = Math.max(1, b.width * k); v.height = Math.max(1, b.height * k); const g = v.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, v.width, v.height) } g.drawImage(b, 0, 0, v.width, v.height); return v.toDataURL(type, q) }; let d = at(1800, 1, 'image/png'); if (d.length > 2e6) d = at(1800, .88, 'image/jpeg'); S.pics.push({ type: d.slice(5, d.indexOf(';')), data: d.slice(d.indexOf(',') + 1), thumb: at(220, .7, 'image/jpeg') }); b.close() } catch { toast('That picture could not be read.') } showPics() }
addEventListener('paste', e => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); addPics(f); $('#say').focus() } }); addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }); addEventListener('drop', e => { const f = e.dataTransfer?.files; if (!f?.length) return; e.preventDefault(); if ([...f].some(x => x.type.startsWith('image/'))) addPics(f); else toast('Only pictures can be dropped here. For other files, say where they are.') })
$('#in').onclick = () => engine({ t: 'signin' }); $('#ask').onsubmit = e => { e.preventDefault(); enter() }; $('#say').oninput = suggest
const talkTo = picker({ button: $('#where'), box: $('#bar'), rows: talks, now: barTo, pick: r => { setTo(r.id); view(barTo()); $('#say').focus() }, fresh, folder: () => { S.chat = null; setTo(null); S.folderFor = null; host({ t: 'folder' }) }, mark, done: () => $('#say').focus() })
$('#say').onkeydown = e => { const say = $('#say'); if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) { if (complete()) e.preventDefault(); return } if (e.key === 'ArrowRight' && ghost.childNodes.length && say.selectionStart === say.value.length) { e.preventDefault(); complete(); return } if (!hints.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hints.length) % hints.length; showHints() } }
addEventListener('keydown', e => { if (e.key === 'Escape') { if (hints.length) { hints = []; showHints() } } else if (e.ctrlKey && e.key === 's' && S.focus === 'files') { e.preventDefault(); saveFile() } else if (e.ctrlKey && e.key === 's' && S.focus === 'brain') { e.preventDefault(); savePage() } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName)) $('#say').focus() })
addEventListener('resize', arrange); addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea,.thread')) e.preventDefault() })

// ---- news from the engine
// a newer version of the screen: styles change in place; anything else reloads, keeping what you were typing
on('restyle', () => { for (const l of document.querySelectorAll('link[rel=stylesheet]')) l.href = l.href.replace(/\?.*$/, '') + '?v=' + Date.now() })
on('reload', () => { try { const s = $('#say'); if (s?.value) sessionStorage.draft = s.value; if (S.focus === 'chat' && S.chat) sessionStorage.back = S.chat } catch {} location.reload() })
{ let back = null; try { back = sessionStorage.back; delete sessionStorage.back } catch {} if (back) { const t0 = Date.now(), again = () => { if (S.chats.has(back)) openChat(back); else if (back.startsWith('see-') && Date.now() - t0 > 2500) engine({ t: 'chat.follow', session: back.slice(4) }); else if (Date.now() - t0 < 8000) setTimeout(again, 200) }; setTimeout(again, 300) } }
setTimeout(() => { try { const t = sessionStorage.draft, s = $('#say'); if (t && s && !s.value) { s.value = t; s.oninput?.() } delete sessionStorage.draft } catch {} })
on('update', m => { S.update = m; S.version = m.version }); on('engine', m => { S.up = m.on; if (m.version) S.version = m.version; if (m.can) S.can = m.can; if (m.prefs && keepLocal(m.prefs.screensMap)) return location.reload(); /* the parts of this monitor changed: start over with them */ if (m.on) engine({ t: 'screen.is', i: S.screen, n: S.screens, w: screen.width * devicePixelRatio, h: screen.height * devicePixelRatio }); if (m.prefs) { S.prefs = m.prefs; S.mode = m.prefs.mode ?? S.mode; if (S.to === undefined) S.to = m.prefs.to !== undefined ? m.prefs.to : m.prefs.last ? 'see-' + m.prefs.last : null } S.toKey = null; if (!m.on) return refresh(); if (m.hist?.length) { S.hist = { cpu: m.hist.map(h => h[0]).slice(-60), gpu: m.hist.map(h => h[1]).slice(-60) }; m.hist.slice(-46).forEach(h => look.sample(h[0], h[1])) } S.home = m.home; S.pins = m.prefs.pins ?? []; S.desktop = m.desktop; S.skills = m.skills ?? []; S.tcwd ||= m.term; S.chats = new Map(m.chats.map(c => [c.id, c])); if (m.prefs.where) { S.where = m.prefs.where; S.tcwd = S.where; browse(S.where, true) } refresh(); bar() })
on('snap', ({ s }) => { S.snap = current(s); if (own('pc')) engine({ t: 'load', gpu: s.gpu?.pct ?? 0 }); setTimeout(tellShare); S.up = true; for (const [k, v] of [['cpu', s.cpu.pct], ['gpu', s.gpu?.pct ?? 0]]) { S.hist[k].push(v); if (S.hist[k].length > 60) S.hist[k].shift() } look.sample(s.cpu.pct, s.gpu?.pct ?? 0); if (!S.where && projects()[0]) pickWhere(projects()[0].cwd); refresh(); bar() })
on('covered', m => { S.covered = m.on; if (!S.screen && S.screens === 1) engine({ t: 'looking', on: !m.on }); document.body.classList.toggle('still', m.on); look.covered(m.on); if (!m.on) refresh() })
on('apps', m => { S.apps = m.apps; if (S.prefs?.voice && !S.voice && !S.screen) voice(true); if (!S.pins.length) S.pins = ['Google Chrome', 'Microsoft Edge', 'Discord', 'Steam', 'Visual Studio Code', 'Spotify', 'Claude', 'File Explorer'].map(n => m.apps.find(a => a.name === n)?.path).filter(Boolean); paint('apps', true) })
on('desktop', m => { S.desktop = m.items; paint('apps', true) })
on('icon', m => { S.icons.set(m.path, m.data); if (m.data) document.querySelectorAll('[data-icon]').forEach(n => { if (n.dataset.icon === m.path) n.replaceWith(el('img', { src: m.data, alt: '' })) }); if (hints.some(h => h.a?.path === m.path)) showHints() })
on('files', m => { S.dir = m; paint('files', true) }); on('file', m => { S.file = m; paint('files', true) })
on('saved', m => { if (!m.ok) return toast(m.why); if (S.file?.path === m.path) { S.file.at = m.at; S.file.dirty = false; paint('files', true) } toast('Saved') })
on('brain.tidy', m => { if (parts.brain && own('brain')) toast(cap(m.line) + '.') })
on('brain', m => { if (!parts.brain) return; if (S.brain && S.brain.dir !== m.dir) { S.page = S.pageWant = null; if (S.focus === 'brain') paint('brain', true) } S.brain = m; if (S.focus === 'brain') { brainSide(); if (!S.page && !S.pageWant && wiki()[0]) openPage(wiki()[0].path) } refresh() })
on('brain.page', m => { if (!parts.brain || S.pageWant && S.pageWant !== m.path) return; S.pageWant = null; const p = S.brain?.pages.find(p => p.path === m.path); S.page = { ...m, name: p?.title ?? base(m.path).replace(/\.md$/i, '') }; paint('brain', true); refresh() })
on('brain.saved', m => { if (!m.ok) return toast(m.why); if (S.page?.path === m.path) { S.page.at = m.at; S.page.dirty = false; paint('brain', true) } toast('Saved') })
on('term', m => { if (m.start != null) { S.trun = true; S.term.push({ cmd: 1, text: m.start, cwd: m.cwd }) } if (m.out != null) S.term.push({ text: m.out, err: m.err }); if (m.end != null) { S.trun = false; S.tcwd = m.cwd } if (S.term.length > 1500) S.term.splice(0, 300); if (!on.t) on.t = setTimeout(() => { on.t = 0; paint('term', true); if (S.focus === 'term') nodes.term.querySelector('input')?.focus() }, 60) })
on('chat.all', m => { S.chats.set(m.chat.id, m.chat); S.items.set(m.chat.id, m.items); S.live.set(m.chat.id, m.live); if (S.chat === m.chat.id && S.focus === 'chat') paint('chat', true) })
// its process in the Claude app is gone; news from just before may still list it
const gone = new Set(), current = s => { if (s?.sessions) s.sessions = s.sessions.filter(x => !gone.has(x.pid)); return s }; on('chat.taken', m => { gone.add(m.pid); current(S.snap) })
on('chat.show', m => { if (own('chat')) openChat(m.id) }); on('chat.gone', m => { S.chats.delete(m.id); S.items.delete(m.id); if (S.chat === m.id) S.chat = null; if (S.to === m.id) setTo(null); paint('chat', true) })
on('tok', () => { if (S.covered) return; const c = S.chats.get(S.chat); if (c && shown(c.id)) showExtras(c.id); look?.update(status()) })
on('asks', m => { S.asks = m.list; refresh(); bar() }); on('can', m => { S.can = m.can }); on('chat.meta', ({ chat: c }) => { const was = S.chats.get(c.id); S.chats.set(c.id, c); if (S.chat === c.id && S.focus === 'chat' && (!was || !thread)) paint('chat', true); else { relive(c.id); showExtras(c.id) } refresh(); bar() })
on('chat.item', m => { if (m.item.k !== 'user') look.pulse(); const l = S.items.get(m.id); if (!l) return; const c = S.chats.get(m.id), fresh = m.i >= l.length; l[m.i] = m.item; if (!shown(m.id) || !c) return; const n = near(), node = item(m.item, c), old = thread.children[m.i]; if (fresh || !old || old.classList.contains('livebox')) thread.insertBefore(node, thread.querySelector('.livebox')); else { if (old.open) node.open = true; old.replaceWith(node) } if (m.item.k === 'user') newest(); followDown(m.item.k === 'user'); plus.drawSoon(); if (m.item.k === 'tool' && m.item.file) showExtras(m.id) })
on('chat.live', m => { const had = S.live.get(m.id), b = shown(m.id) && thread.querySelector('.livebox'), n = b && near(); S.live.set(m.id, m.text); if (b && had && m.text && b.firstChild?.className === 'md') b.firstChild.replaceWith(md(m.text)); else return relive(m.id); followDown() }); on('limit', m => { S.limits[m.info.rateLimitType] = m.info })
// ---- voice: off until you turn it on. The listening itself happens in the desktop program, on this PC.
const PLACES = { projects: 'projects', conversations: 'chat', 'my computer': 'pc', files: 'files', terminal: 'term', schedule: 'runs', tokens: 'use', apps: 'apps', 'start something': 'skills' }, SHAPES = ['Cube', 'Reactor', 'Sphere', 'Crystal', 'Helix', 'Ring']
const mic = el('button', { id: 'mic', type: 'button', 'aria-pressed': 'false', title: 'Say "Jarvis, open Chrome", "Jarvis, volume down", "Jarvis, ask Claude to..."', onclick: () => voice(!S.voice) }, 'Voice off'), heard = el('div', { id: 'heard', role: 'status' }); $('#in').before(mic); document.body.append(heard); if (!S.screen) $('#in').before(el('button', { id: 'play', type: 'button', onclick: () => gaming() }, 'Game mode'), el('button', { id: 'chat2', type: 'button', 'aria-pressed': 'false', onclick: () => host({ t: 'discord' }) }, 'Discord'))
const gaming = () => { try { localStorage.work = location.pathname.split('/')[1] } catch {} if (!look.games?.(true)) host({ t: 'look', name: 'games' }) }
// Discord sits beside the desktop. The number is how many mentions wait there.
on('discord', m => { const b = $('#chat2'); if (!b) return; b.setAttribute('aria-pressed', m.on); b.replaceChildren('Discord', m.count ? el('b', { class: 'count' }, m.count) : '') }); host({ t: 'discord', tell: true })
const voice = on => { if (on) { mic.textContent = 'Starting…'; engine({ t: 'ear.on', on, places: Object.keys(PLACES), shapes: SHAPES }) } host({ t: 'voice', on }) }
on('voice', m => { S.voice = m.on; mic.setAttribute('aria-pressed', m.on); mic.textContent = m.on ? 'Starting…' : 'Voice off'; if (m.on) engine({ t: 'ear.on', on: true, places: Object.keys(PLACES), shapes: SHAPES }); else { engine({ t: 'ear.on', on: false }); heard.replaceChildren() } engine({ t: 'prefs', prefs: { voice: m.on } }) })
on('ears', () => { if (S.voice) { mic.textContent = 'Listening'; toast('Listening. Say “Jarvis, …”') } })
// what you are saying, as you say it, and under it each thing the moment it is done
const said1 = el('div', { class: 'line' }), dids = el('div', { class: 'dids' }); let fade = 0
const showHeard = ms => { if (!said1.parentNode) heard.append(said1, dids); clearTimeout(fade); fade = setTimeout(() => { heard.replaceChildren(); said1.textContent = ''; dids.replaceChildren() }, ms) }
on('level', m => { look.level?.(m.v); pane?.level(m.v) }); on('woke', () => { dids.replaceChildren(); showHeard(5000); look.pulse?.() })
on('heard', m => { said1.textContent = m.text.length > 150 ? '…' + m.text.slice(-150) : m.text; showHeard(m.end ? 2600 : 5000) })
on('did', m => { if (!m.text) return; dids.append(el('span', {}, m.text)); while (dids.children.length > 5) dids.firstChild.remove(); showHeard(3200); look.pulse?.() })
const speak = text => { host({ t: 'speak', text }); said1.textContent = text; showHeard(4500) }; on('speak', m => { if (!S.screen) speak(m.text) }); on('hush', () => host({ t: 'hush' }))
on('voicedo', ({ kind, text }) => {
  if (S.screen) return // the first screen answers, and passes on what belongs elsewhere
  if (kind === 'off') return voice(false); if (kind === 'ask') { S.chat = null; focus('chat'); return send(text, true) }
  if (text.startsWith('discord')) return host({ t: 'discord', on: !text.endsWith('off') })
  if (window.__stage?.playing) { if (text === 'games') return host({ t: 'watch' }); if (!['time', 'status', 'health'].includes(text)) { __stage.leave(); if (text === 'work' || text === 'home') return } }
  if (text === 'games') return gaming(); if (text === 'work') return; if (text === 'home') return focus('core'); if (text === 'workshop' || text === 'jarvis') return host({ t: 'look', name: 'jarvis' }); if (text.startsWith('show ')) return focus(PLACES[text.slice(5)]); if (text.startsWith('shape ')) return look.reshape?.(text.slice(6))
  if (text === 'time') return speak('It is ' + clock(Date.now())); const s = status(), p = S.snap; if (text === 'status') return speak(s.title + '. ' + (s.sub ?? ''))
  if (text === 'health' && p) speak(`Processor ${p.cpu.pct} percent${p.gpu ? `, graphics ${p.gpu.pct} percent${p.gpu.edge != null ? ' at ' + Math.round(p.gpu.edge) + ' degrees' : ''}` : ''}, memory ${Math.round(p.mem.used / p.mem.total * 100)} percent.`)
})
on('share', m => { S.share = m })
on('folder', m => { if (S.folderFor === 'brain') { S.folderFor = null; return engine({ t: 'brain.dir', dir: m.path }) } pickWhere(m.path); toast(`Working in ${base(m.path)}`) }); on('autostart', m => { S.auto = m.on }); on('toast', m => toast(m.text))

// The look owns the space: where things sit, what the background does, and what the overview shows.
const make = (await import(new URL('look.js', location.href))).default
look = make({ pace: beat, own, S, C, parts, nodes, el, act, status, focus, pickWhere, follow, openChat, openPage, projects, elsewhere, mine, nameFor, host, engine, shareBox, shareRows, skillGrid, ago, clock, base, big, svg, $ }); window.__look = look
for (const id in parts) paint(id, true); arrange(); edge({ S, el, out: () => focus('core') }); dropdowns(el); const minds = team({ S, el, $, on, engine, pace: beat, look: () => look, changed: () => { bar(); if (!S.covered) { paint('core'); look.update(status()) } } }); set = settings({ S, el, $, host, engine, status, voice, parts }); on('voice', set.draw); on('autostart', set.draw); on('looks', m => { S.looks = m.list; set.draw() }); if (!S.screen) { pane = glass($('#ask'), { beat, asleep: () => S.covered, tone: () => { const n = performance.now(); if (n - mood.at > 90) mood = { at: n, k: S.force?.tone ?? tone() }; return mood.k } }); { const cs = getComputedStyle($('#say')); ghost.style.font = cs.font } on('flow', m => pane.word(3)) } setInterval(() => { if (!S.covered) paint('core') }, 5000); setInterval(() => { if (!S.covered) document.querySelectorAll('#brain.busy,.tool.run,#brain.blink').forEach(n => n.classList.toggle('blink')) }, 700); /* a CSS animation here would redraw the whole screen at the monitor's full rate */ host({ t: 'ready' }); $('#say').focus()
