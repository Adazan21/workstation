// Studio: the four creative apps Tiffany works in live, in one section of their own. Each card opens its app the same way the bar does,
// says what Tiffany can do there, and brings back what was open lately with one press. Nothing here runs on a timer: it is drawn when
// the section is painted, and the few messages it listens to only mark it as changed.
import { engine, on, el, ago, base } from './link.js'
import { PROMPTS } from './studio/ai.js' /* each studio's own Tiffany: what she is often asked there */

/* what each studio opens, by file type */
const KIND = {
  photo: /\.(png|jpe?g|jfif|gif|webp|bmp|avif|heic|psd|psb|tiff?|svg|xcf|tga|dds|cr2|cr3|nef|arw|dng)$/i,
  video: /\.(mp4|m4v|mov|mkv|webm|avi|wmv)$/i,
  motion: /\.motion\.json$/i, /* Motion keeps its scenes itself; its card shows the one open */
  blender: /\.blend\d*$/i,
  godot: /(^|[\\/])project\.godot$/i,
  web: /(?!)/, /* sites live in the studio's own folder: they come from the Web studio itself */
}
/* line icons, drawn like the rest of the desktop: no fill, one weight */
const ICON = {
  photo: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><circle cx="9" cy="10" r="1.7"/><path d="M3.6 17.6l5.2-5 3.6 3.4 2.6-2.4 5.4 4.9"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2.6"/><path d="M3 9.2h2.6M3 14.8h2.6M18.4 9.2H21M18.4 14.8H21"/><path d="M10.3 9.4v5.2l4.4-2.6z"/>',
  motion: '<path d="M4 17.5c3.2-.2 4.6-2.6 6-5.6s3-5.6 6.8-5.9"/><circle cx="18.6" cy="6" r="1.6"/><path d="M4 20.2h16" stroke-dasharray="1.4 2.6"/><rect x="3" y="16" width="3" height="3" rx=".6" transform="rotate(45 4.5 17.5)"/>',
  blender: '<path d="M12 3.2l7.8 4.4v8.8L12 20.8l-7.8-4.4V7.6z"/><path d="M12 12l7.8-4.4M12 12L4.2 7.6M12 12v8.8"/>',
  web: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M3 8.6h18"/><circle cx="5.6" cy="6.55" r=".45"/><circle cx="7.4" cy="6.55" r=".45"/><path d="M9.4 12.2l-2.2 2.3 2.2 2.3M14.6 12.2l2.2 2.3-2.2 2.3M12.9 11.4l-1.8 6.2"/>',
  godot: '<path d="M7.4 7.6h9.2a4.2 4.2 0 0 1 4.1 3.6l.7 4.9a2.3 2.3 0 0 1-4 1.9l-1.9-2.1H8.5L6.6 18a2.3 2.3 0 0 1-4-1.9l.7-4.9a4.2 4.2 0 0 1 4.1-3.6z"/><path d="M8.2 10.4v3.2M6.6 12h3.2"/><circle cx="15.6" cy="11.1" r=".55"/><circle cx="17.4" cy="12.9" r=".55"/>',
}
const ico = (k, cls = 'stico') => { const d = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`, 'image/svg+xml'), n = document.importNode(d.documentElement, true); n.setAttribute('class', cls); n.setAttribute('aria-hidden', 'true'); return n }
const join = (a, b) => a.replace(/[\\/]+$/, '') + '\\' + b
const up = p => p.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '')
const KEY = 'studioRecent'

export const STUDIOS = [
  { k: 'photo', name: 'Photo', app: 'Photopea', hue: '#ff7a9c', does: 'Tiffany edits pictures with you in Photopea: cut-outs, colour, text and layers, live on the canvas.' },
  { k: 'video', name: 'Video', app: 'Video editor', hue: '#a98bff', does: 'Tiffany cuts, trims, titles and scores your clips on the timeline while you watch, then exports the film.' },
  { k: 'motion', name: 'Motion', app: 'Motion graphics', hue: '#4cc9ff', does: 'Tiffany animates titles, lower thirds, counters and intros on a live stage while you watch, then exports them or sends them to Video.' },
  { k: 'web', name: 'Web', app: 'Web studio', hue: '#3fe0c5', does: 'Tiffany builds websites in front of you, section by section with the code beside it, then saves a folder you can put online.' },
  { k: 'blender', name: '3D', app: 'Blender', hue: '#ffa04d', does: 'Tiffany builds, lights and renders scenes in Blender as you watch, and saves them as .blend files.' },
  { k: 'godot', name: 'Games', app: 'Workstation Engine', hue: '#5fa8ff', does: 'Tiffany makes a game you can play in Workstation Engine, our own build of Godot: the scenes, the scripts and a test run.' },
]

/// o: { S, el, row, act, toast, changed() } from app.js. Returns the part (title, note, small, full...) plus what the names on screen say (tell).
export function studioPart(o) {
  const { S, act, toast, changed } = o
  const st = { blender: { on: false, busy: '' }, godot: { on: false, busy: '' }, photo: { busy: '' }, video: { busy: '', p: null }, motion: { busy: '', p: null }, root: null, games: [], asked: 0 }
  const want = new Set()
  const later = () => setTimeout(() => changed?.(), 0)
  on('studio.app', m => { if (m.app === 'blender') { st.blender.on = !!m.on; later() } })
  on('studio.busy', m => { const k = /blender/i.test(m.app ?? '') ? 'blender' : /godot/i.test(m.app ?? '') ? 'godot' : null; if (!k) return; st[k].busy = m.on ? (m.text || 'Tiffany is working…') : ''; later() })
  on('studio.video.ai', m => { st.video.busy = m.on ? (m.text || 'Tiffany is editing…') : ''; later() })
  on('studio.motion.ai', m => { st.motion.busy = m.on ? (m.text || 'Tiffany is animating…') : ''; later() }) /* studio: Motion */
  on('studio.motion.state', m => { const was = st.motion.p?.name; st.motion.p = m.p; if (was !== m.p?.name) later() })
  on('dock', () => later())
  for (const t of ['studio.web.state', 'studio.web.ai', 'studio.web.played']) on(t, () => later()) /* studio: web */
  on('studio.video.state', m => { st.video.p = m.p; const f = m.p?.file; if (!st.root && f) { st.root = up(up(f)); list(st.root) } later() })

  /* the studio folder (data\studio) is read the way Files reads a folder; only folders that are really there are asked for, so nothing complains */
  const list = p => { const k = p.toLowerCase(); if (want.has(k)) return; want.add(k); engine({ t: 'files.list', path: p }) }
  const files = m => {
    const k = String(m.path ?? '').toLowerCase(); if (!want.has(k) || S.dirWant?.toLowerCase?.() === k) return false; want.delete(k)
    if (st.root && k === st.root.toLowerCase()) { if (m.rows.some(f => f.dir && f.name.toLowerCase() === 'games')) list(join(st.root, 'games')); return true }
    if (st.root && k === join(st.root, 'games').toLowerCase()) { st.games = m.rows.filter(f => f.dir).sort((a, b) => b.at - a.at).slice(0, 6).map(f => ({ k: 'godot', name: f.name, path: join(m.path, f.name), at: f.at, where: 'Your games' })); later() }
    return true
  }
  /* asked when the section opens (at most once a minute): the edit open in Video, and from its file where the studio folder is */
  const wake = () => { if (S.screen || S.barwin || Date.now() - st.asked < 6e4) return; st.asked = Date.now(); engine({ t: 'studio.video.hello' }); if (st.root) list(st.root) }

  // ---- what was opened in each, newest first: kept on this PC, plus pictures, videos, scenes and games in the folder open in Files
  const kept = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter(x => x && STUDIOS.some(s => s.k === x.k) && typeof x.path === 'string') : [] } catch { return [] } }
  const used = (k, path, name) => { if (!path) return; try { const l = [{ k, path, name: name || base(path), at: Date.now() }, ...kept().filter(x => !(x.k === k && x.path.toLowerCase() === path.toLowerCase()))].slice(0, 30); localStorage.setItem(KEY, JSON.stringify(l)) } catch {} later() }
  const recent = k => {
    const dir = S.dir?.rows && S.dir.path ? S.dir.rows.filter(f => !f.dir && KIND[k].test(f.name)).map(f => ({ k, name: f.name, path: join(S.dir.path, f.name), at: f.at, where: base(S.dir.path) })) : []
    if (k === 'godot' && S.dir?.rows?.some(f => !f.dir && f.name.toLowerCase() === 'project.godot')) dir.push({ k, name: base(S.dir.path), path: S.dir.path, at: S.dir.rows.find(f => f.name.toLowerCase() === 'project.godot').at, where: 'In Files' })
    const all = [...kept().filter(x => x.k === k).map(x => ({ ...x, where: x.where ?? base(up(x.path)) })), ...(k === 'godot' ? st.games : []), ...(k === 'web' ? window.__studio?.web?.recent?.() ?? [] : []), ...dir.filter(x => k !== 'godot' || x.where === 'In Files')]
    return all.filter((x, i) => all.findIndex(y => y.path.toLowerCase() === x.path.toLowerCase()) === i).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4)
  }

  // ---- open: exactly what the bar does; with a file, what Files does
  const open = (k, f) => {
    if (f?.path) used(k, f.path, f.name)
    if (k === 'photo') { if (f?.path) { const a = (S.fileActs ?? []).find(a => a.t === 'Edit in Photo'); return a ? a.go({ path: f.path, name: f.name ?? base(f.path) }) : toast('Photo opens on the main screen') } const s = (S.studios ?? []).find(x => x.t === 'Photo'); return s ? s.go() : toast('Photo opens on the main screen') }
    if (k === 'video') { const v = window.__studio?.video; return v ? v.open(f?.path) : toast('Video opens on the main screen') }
    if (k === 'motion') { const v = window.__studio?.motion; return v ? v.open() : toast('Motion opens on the main screen') }
    if (k === 'web') { const w = window.__studio?.web; return w ? w.open(f?.path) : toast('Web opens on the main screen') }
    if (k === 'blender') return engine(f?.path ? { t: 'blender.open', path: f.path } : { t: 'blender.open' })
    if (k === 'godot') return engine(f?.path ? { t: 'godot.open', path: f.path } : { t: 'godot.open' })
  }
  /* Ask Tiffany: the studio opens with her panel ready to type in; Blender and Godot open with their own conversation in the chat view */
  const ask = k => { const w = window.__studio?.[k]; if (w?.ask) return w.ask(); if (k === 'photo' || k === 'video' || k === 'motion') return open(k); open(k); engine({ t: 'studio.open-chat', app: k }) }

  // ---- what each is doing now
  const dockIs = n => !!S.dock?.on && String(S.dock.name ?? '').toLowerCase() === n
  const now = k => {
    if (k === 'photo') { const p = S.photo; return { open: !!p?.on, busy: '', what: p?.on ? (p.name && p.name !== 'Photo' ? p.name : 'Open') : '' } }
    if (k === 'video') { const open = !!window.__studio?.video?.open_, p = st.video.p, n = p?.clips?.length ?? 0; return { open, busy: st.video.busy, what: open ? (p?.name ?? 'Open') : '', edit: p ? `${p.name}${n ? ` · ${n} clip${n === 1 ? '' : 's'}` : ''}` : '' } }
    if (k === 'motion') { const open = !!window.__studio?.motion?.open_, p = st.motion.p, n = p?.layers?.length ?? 0; return { open, busy: st.motion.busy, what: open ? (p?.name ?? 'Open') : '', edit: p && n ? `${p.name} · ${n} layer${n === 1 ? '' : 's'}` : '' } }
    if (k === 'web') return window.__studio?.web?.now?.() ?? { open: false, busy: '', what: '' }
    if (k === 'blender') { const open = st.blender.on || dockIs('blender'); return { open, busy: st.blender.busy, what: open ? 'Open' : '' } }
    const open = st.godot.on || dockIs('godot'); return { open, busy: st.godot.busy, what: open ? 'Open' : '' }
  }
  const opened = () => STUDIOS.filter(s => now(s.k).open)
  const busyOne = () => STUDIOS.find(s => now(s.k).busy)
  const say = l => l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' and ' + l.at(-1)
  const head = () => { const l = opened(); return l.length ? (l.length > 2 ? l.length + ' open' : say(l.map(s => s.k === 'blender' ? 'Blender' : s.k === 'godot' ? 'Workstation Engine' : s.name)) + ' open') : STUDIOS.length + ' apps' }

  // ---- the full section: four big cards
  const fileRow = f => el('button', { class: 'stfile', type: 'button', title: f.path, onclick: e => { e.stopPropagation(); open(f.k, f) } }, el('b', {}, f.name), el('small', {}, [f.where, f.at ? ago(f.at) + (ago(f.at) === 'now' ? '' : ' ago') : ''].filter(Boolean).join(' · ')))
  const card = s => {
    const n = now(s.k), r = recent(s.k), state = n.busy ? n.busy : n.open ? (n.what && n.what !== 'Open' ? 'Open: ' + n.what : 'Open now') : ''
    return el('section', { class: 'stc' + (n.open ? ' on' : '') + (n.busy ? ' busy' : ''), 'data-app': s.k, style: `--hue:${s.hue}`, 'aria-label': s.name + ' studio' },
      el('div', { class: 'sthead' }, el('span', { class: 'stmark' }, ico(s.k)), el('div', { class: 'stname' }, el('h4', {}, s.name), el('small', {}, s.app)), state ? el('span', { class: 'ststate' }, state) : null),
      el('p', { class: 'stdo' }, s.does),
      el('button', { class: 'stask', type: 'button', title: 'Open ' + s.name + ' with Tiffany ready to help', onclick: e => { e.stopPropagation(); ask(s.k) } }, el('i'), el('b', {}, 'Ask Tiffany'), el('span', {}, '“' + (PROMPTS[s.k]?.[0] ?? 'Make something') + '”')),
      el('div', { class: 'strec' }, el('h5', {}, s.k === 'video' ? 'Your edit' : s.k === 'motion' ? 'Your scene' : s.k === 'godot' ? 'Your games' : s.k === 'web' ? 'Your sites' : 'Recent'),
        s.k === 'video' && n.edit ? el('button', { class: 'stfile', type: 'button', onclick: e => { e.stopPropagation(); open('video') } }, el('b', {}, st.video.p.name), el('small', {}, n.edit.replace(st.video.p.name, '').replace(/^ · /, '') || 'Carry on')) : null,
        s.k === 'motion' && n.edit ? el('button', { class: 'stfile', type: 'button', onclick: e => { e.stopPropagation(); open('motion') } }, el('b', {}, st.motion.p.name), el('small', {}, n.edit.replace(st.motion.p.name, '').replace(/^ · /, '') || 'Carry on')) : null,
        r.length ? r.map(fileRow) : (s.k === 'video' || s.k === 'motion') && n.edit ? null : s.k === 'motion' ? el('p', { class: 'stnone' }, 'Start from a template, or ask Tiffany for an animation.') : el('p', { class: 'stnone' }, s.k === 'photo' ? 'Pictures you open here or from Files show up here.' : s.k === 'video' ? 'Open the editor and bring in some clips.' : s.k === 'blender' ? 'Scenes you open here or from Files show up here.' : s.k === 'web' ? 'Sites Tiffany builds with you show up here.' : 'Games Tiffany makes for you show up here.')),
      el('div', { class: 'btns' }, act(n.open ? 'Show ' + s.name : 'Open ' + s.name, () => open(s.k), 'main')))
  }
  const part = {
    side: 'L', title: 'Studio', need: () => 560, weight: () => .9 + (opened().length ? .3 : 0) + (busyOne() ? .3 : 0),
    note: () => { const b = busyOne(); return b ? 'Tiffany is working in ' + (b.k === 'blender' ? 'Blender' : b.k === 'godot' ? 'Workstation Engine' : b.name) : head() },
    small: () => el('div', { class: 'scroll' }, STUDIOS.map(s => { const n = now(s.k), r = recent(s.k)[0]; return o.row(n.busy ? 'g' : n.open ? 'b' : '', s.name, n.busy ? 'working' : n.open ? 'open' : r ? ago(r.at) : '', n.busy || (n.open ? n.what : r ? r.name : s.app), () => open(s.k)) })),
    full: () => { wake(); return el('div', { class: 'scroll' }, el('div', { class: 'studios' }, STUDIOS.map(card)), el('p', { class: 'muted sthint' }, 'You can also type Photo, Video, Motion, Web, Blender or Engine in the bar, or ask Tiffany to make something in one.')) },
  }
  /* the name on the home screen: a headline, what it means, and a row for each studio */
  const tell = row => { const b = busyOne(); return [head(), b ? now(b.k).busy : 'Photo, video, motion, web, 3D and games', STUDIOS.map(s => { const n = now(s.k), r = recent(s.k)[0]; return row(s.name, n.busy ? 'working' : n.open ? 'open' : r ? r.name : s.app, () => open(s.k)) })] }
  const key = () => JSON.stringify([STUDIOS.map(s => now(s.k)), STUDIOS.map(s => recent(s.k).map(f => f.path + ago(f.at))), st.video.p?.name, st.motion.p?.name])
  return { part, tell, key, open, ask, used, files, now, wake, STUDIOS }
}
