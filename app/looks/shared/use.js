// Tokens: what Claude writes and reads, as it happens. The engine sends true figures from Claude's records ('tok'), the words still being written ('flow'), and how much of the plan is used ('limits').
import { on, el, clock, when } from './link.js'
const full = n => Math.round(n).toLocaleString('en-US'), money = v => v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2)
export const by = t => { const d = new Date(t); return d.toDateString() === new Date().toDateString() || t - Date.now() < 6 * 36e5 ? 'at ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'on ' + d.toLocaleDateString([], { weekday: 'long' }) }
export const short = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : full(n)
const span = s => s < 60 ? Math.floor(s) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0') + ' s' : Math.floor(s / 3600) + ' h ' + String(Math.floor(s / 60 % 60)).padStart(2, '0') + ' min'
export const NAMES = m => m.replace(/^([a-z]+)-(\d+)-(\d+)$/, '$1 $2.$3').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
// A number whose digits roll. Each digit keeps its place, counted from the right, so only what changes moves.
export function odo(n = 0) {
  const box = el('span', { class: 'odo' }), cols = []; let was = ''
  box.set = v => { const t = full(v); if (t === was) return box; was = t; box.setAttribute('aria-label', t); while (cols.length > t.length) cols.pop().remove()
    for (let i = 0; i < t.length; i++) { const c = t[t.length - 1 - i]; let b = cols[i]; const num = c >= '0' && c <= '9'; if (!b || b.num !== num) { const f = num ? el('i', { class: 'd', 'aria-hidden': 'true' }, el('i', {}, '0 1 2 3 4 5 6 7 8 9'.split(' ').map(x => el('u', {}, x)))) : el('i', { 'aria-hidden': 'true' }, c); f.num = num; b ? b.replaceWith(f) : box.prepend(f); cols[i] = b = f } if (num && b.at !== c) { b.at = c; b.firstChild.style.transform = `translateY(${-c * 10}%)` } } return box }
  return box.set(n)
}
export function usage({ S, act, engine, projects, follow, openChat, scroll }) {
  S.tok = null; S.flow = { n: 0, by: {} }; S.plan = null; const live = new Set(), turns = new Map() // chat -> when this answer began and what it had written by then
  const today = () => (S.tok?.today.out ?? 0) + S.flow.n
  const keep = (n, get) => { live.add({ n, get, used: false }); return n } // refreshed while it is on screen, forgotten after
  function tick() { for (const x of live) if (x.n.isConnected) { x.used = true; x.n.set(x.get()) } else if (x.used || (x.age = (x.age ?? 0) + 1) > 40) live.delete(x) }
  on('tok', m => { S.tok = m.s; if (!S.covered) { tick(); draw() } }); on('flow', m => { S.flow = m; if (!S.covered) tick() }); on('limits', m => { S.plan = m; if (!S.covered) draw() })
  // ---- your plan's limits, always in sight: a thin line above the ask bar
  const hud = el('div', { id: 'lims', 'aria-label': 'Plan limits' }); document.getElementById('bar')?.prepend(hud); let hudKey = ''
  const left = t => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : new Date(t).toLocaleDateString([], { weekday: 'short' }) }
  const label = x => x.key === 'five_hour' ? 'Session' : x.key === 'seven_day' ? 'Week' : x.name.replace(/ this week$/i, ' week')
  function drawHud() { const l = (S.plan?.list ?? []).filter(x => x.resets > Date.now() - 6e4), k = JSON.stringify(l.map(x => [x.key, Math.round(x.pct), left(x.resets)])); if (k === hudKey) return; hudKey = k
    hud.replaceChildren(...l.map(x => { const p = Math.min(100, x.pct), c = p >= 80 ? '#ff6464' : p >= 50 ? '#f5b44a' : '#35d399', n = Math.round(p / 10); return el('span', { style: '--c:' + c, title: label(x) + ': ' + Math.round(p) + '% used, resets ' + when(x.resets) }, label(x), el('i', {}, [...Array(10)].map((_, j) => el('u', { class: j < n || (j === 0 && p > 0) ? 'on' : '' }))), el('b', {}, (p < 10 ? Math.round(p * 10) / 10 : Math.round(p)) + '%'), el('small', {}, left(x.resets))) })) }
  on('limits', drawHud); setInterval(drawHud, 30e3)
  // ---- one conversation
  const lifeOf = c => S.tok?.life[c.session], wrote = c => (lifeOf(c)?.out ?? 0) + (S.flow.by[c.id]?.x ?? 0)
  function strip(c, more) { // the quiet line under a conversation's title
    const l = lifeOf(c); if (!l && !S.flow.by[c.id]) return null; const ctx = c.use?.n ?? S.tok?.ctx?.[c.session], pct = c.use ? Math.min(100, Math.round(c.use.n / c.use.of * 100)) : null
    return el('div', { class: 'spent' }, el('span', {}, keep(odo(wrote(c)), () => wrote(c)), ' tokens written'), l && el('span', { title: 'Everything Claude read to answer, mostly this conversation read again from its memory' }, short(l.in + l.kept + l.again) + ' read'), l?.usd > .005 && el('span', { title: 'What this would cost without a Claude plan. You do not pay it.' }, 'worth ' + money(l.usd)), ctx ? el(more ? 'button' : 'span', { class: 'mem', onclick: more, title: more ? 'What fills it, and which add-ons it has' : null }, el('i', { class: 'gauge', style: pct == null ? 'display:none' : `--p:${pct}` }), pct == null ? short(ctx) + ' in memory' : `memory ${pct}% full`) : null)
  }
  const turn = c => { let t = turns.get(c.id); if (!c.busy) { turns.delete(c.id); return null } if (!t) turns.set(c.id, t = { t0: c.see ? S.snap?.sessions?.find(s => s.key === c.session)?.since ?? Date.now() : Date.now(), out: c.see ? wrote(c) - (S.tok?.turn?.[c.session] ?? 0) : wrote(c) }); return t }
  function working(c) { // in place of a spinner: what it is doing, for how long, and how much it has written
    const t = turn(c); if (!t) return ''; const time = el('span', { class: 'num' }), n = keep(odo(0), () => Math.max(0, wrote(c) - t.out)), what = el('b', {}); n.set(Math.max(0, wrote(c) - t.out))
    const step = () => { if (!time.isConnected && step.on) return clearInterval(step.i); step.on ||= time.isConnected; const f = S.flow.by[c.id]; what.textContent = f?.on ? 'Writing' : S.items.get(c.id)?.some(i => i.k === 'tool' && i.state === 'run') ? 'Working' : 'Thinking'; time.textContent = span((Date.now() - t.t0) / 1000) }
    step(); step.i = setInterval(step, 1000); return el('div', { class: 'now' }, el('i', { class: 'beat' }), what, time, el('span', {}, n, ' tokens'))
  }
  // ---- the plan's limits
  const tone = p => p >= 90 ? 'red' : p >= 75 ? 'amber' : 'blue', even = x => Math.min(100, Math.max(0, 100 * (1 - (x.resets - Date.now()) / x.span)))
  const ahead = x => x.over || x.resets < Date.now() ? 'Starting over now' : x.full ? `At this pace it is used up ${by(x.full)}` : x.pct >= 99.5 ? 'Used up' : x.pace > 0 ? 'At this pace it lasts until it resets' : ''
  const limitRow = x => { const e = even(x), f = ahead(x); return el('div', { class: 'lim' }, el('div', { class: 'lh' }, el('b', {}, x.name), el('span', { class: 'num' }, (x.pct < 10 ? Math.round(x.pct * 10) / 10 : Math.round(x.pct)) + '%')), el('div', { class: 'gaug ' + tone(x.pct), title: `The mark shows where you would be if you used it evenly: ${Math.round(e)}%` }, el('i', { style: `width:${Math.min(100, x.pct)}%` }), el('u', { style: `left:${e}%` })), el('small', { class: x.full ? 'warn' : '' }, [f, 'Resets ' + when(x.resets)].filter(Boolean).join('. '))) }
  // ---- the whole page
  const nameOf = k => projects().find(p => p.key === k)?.name ?? S.snap?.sessions?.find(s => s.key === k)?.name ?? [...S.chats.values()].find(c => c.session === k)?.title
  const go = k => { const own = [...S.chats.values()].find(c => !c.see && c.session === k), p = projects().find(p => p.key === k) ?? S.snap?.sessions?.find(s => s.key === k && s.kind === 'session'); return own ? () => openChat(own.id) : p ? () => follow(p) : null }
  const bars = (rows, max) => el('div', { class: 'ub' }, rows.map(r => el(r.go ? 'button' : 'div', { class: 'ur', onclick: r.go ? e => { e.stopPropagation(); r.go() } : null }, el('span', {}, r.name), el('i', {}, el('i', { style: `width:${Math.max(.6, 100 * r.n / max)}%` })), el('b', { class: 'num' }, short(r.n)), el('small', {}, r.usd == null ? '' : money(r.usd)))))
  const tipOf = (box, sel) => { const tip = el('div', { class: 'utip', hidden: true }); box.append(tip); box.onpointermove = e => { const c = e.target.closest?.(sel); if (!c) { tip.hidden = true; return } tip.hidden = false; if (tip.textContent !== c.dataset.t) tip.textContent = c.dataset.t; const r = box.getBoundingClientRect(), x = c.getBoundingClientRect(); tip.style.transform = `translate(${Math.min(r.width - 90, Math.max(90, x.left + x.width / 2 - r.left))}px,${x.top - r.top - 8}px) translate(-50%,-100%)` }; box.onpointerleave = () => { tip.hidden = true }; return box }
  function heat(t) {
    const now = new Date(), col = now.getHours() * 2 + (now.getMinutes() >= 30), max = Math.max(1, ...t.hours.flat()), hr = h => new Date(2020, 0, 1, Math.floor(h / 2), h % 2 * 30).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return tipOf(el('div', { class: 'heat' }, t.hours.map((row, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return [el('span', {}, i === 6 ? 'Today' : d.toLocaleDateString([], { weekday: 'short' })), row.map((v, h) => el('i', { class: i === 6 && h === col ? 'here' : i === 6 && h > col ? 'later' : '', style: v ? `--v:${Math.round(18 + 82 * Math.sqrt(v / max))}%` : '', 'data-t': `${d.toLocaleDateString([], { weekday: 'long' })} ${hr(h)}: ${full(v)} written` }))] }), el('span', {}), [0, 6, 12, 18].map(h => el('small', { style: `grid-column:span 12` }, new Date(2020, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })))), 'i')
  }
  const longOf = t => { const d = t.days.filter(x => Date.now() - Date.parse(x.day) < 36 * 864e5)[0]; return d && Date.now() - Date.parse(d.day) > 14 * 864e5 ? 35 : 14 }
  function month(t) { const long = longOf(t), by = Object.fromEntries(t.days.map(d => [d.day, d])), l = Array.from({ length: long }, (_, i) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - long + 1 + i); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { d, v: by[k]?.out ?? 0, usd: by[k]?.usd ?? 0 } }), max = Math.max(1, ...l.map(x => x.v))
    return tipOf(el('div', { class: 'month' }, l.map((x, i) => el('i', { class: i === long - 1 ? 'on' : '', 'data-t': `${x.d.toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${full(x.v)} written${x.usd ? ', worth ' + money(x.usd) : ''}` }, el('i', { style: `height:${x.v ? Math.max(3, 100 * x.v / max) : 0}%` })))), '.month>i') }
  let page = null
  function whole() {
    const t = S.tok; if (!t) return el('div', { class: 'empty' }, el('div', {}, 'Adding up what Claude has written'))
    const was = t.was.out, more = was > 1000 ? Math.round((t.today.out / was - 1) * 100) : null, read = t.today.in + t.today.kept + t.today.again, models = Object.entries(t.by).sort((a, b) => b[1].out - a[1].out), chats = Object.entries(t.chats).sort((a, b) => b[1].out - a[1].out), known = chats.filter(([k]) => nameOf(k)).slice(0, 7), rest = chats.filter(x => !known.includes(x)), other = rest.reduce((a, [, v]) => ({ out: a.out + v.out, usd: a.usd + v.usd }), { out: 0, usd: 0 })
    const rows = [...known.map(([k, v]) => ({ name: nameOf(k), n: v.out, usd: v.usd, go: go(k) })), ...(other.out ? [{ name: `${rest.length} short or closed ones`, n: other.out, usd: other.usd }] : [])]
    page = scroll(el('div', { class: 'usetop' }, el('div', { class: 'hero' }, keep(odo(today()), today), el('p', {}, 'tokens written today', more == null ? '' : more >= 150 ? `, ${Math.round(more / 10 + 10) / 10} times as many as by this time yesterday` : Math.abs(more) < 3 ? ', about the same as by this time yesterday' : `, ${Math.abs(more)}% ${more > 0 ? 'more' : 'fewer'} than by this time yesterday`),
      el('div', { class: 'facts' }, el('div', {}, el('b', { class: 'num' }, short(t.rate)), 'a minute now'), el('div', {}, el('b', { class: 'num' }, short(read)), 'read'), el('div', {}, el('b', { class: 'num' }, Math.round(100 * t.today.again / Math.max(1, read)) + '%'), 'of that from memory'), el('div', { title: 'Anthropic’s price list for paying by the token, 25 December 2026. Your plan covers it.' }, el('b', { class: 'num' }, money(t.today.usd)), 'worth without a plan'))),
      el('div', { class: 'lims' }, S.plan ? S.plan.list.map(limitRow) : el('p', { class: 'muted' }, 'Your plan’s limits show here after Claude reports them.'), el('div', { class: 'btns' }, act('Check limits now', () => engine({ t: 'limits' })), S.plan && el('small', { class: 'muted' }, 'Checked ' + clock(S.plan.at))))),
      el('h3', {}, 'The last seven days, by half hour'), heat(t), el('div', { class: 'charts' }, el('div', {}, el('h3', {}, 'By conversation today'), bars(rows, Math.max(1, ...rows.map(r => r.n)))), el('div', {}, el('h3', {}, 'By model today'), bars(models.map(([m, v]) => ({ name: NAMES(m), n: v.out, usd: v.usd })), Math.max(1, ...models.map(m => m[1].out))), el('h3', {}, longOf(t) === 35 ? 'The last five weeks' : 'The last two weeks'), month(t))))
    page.classList.add('use'); return page
  }
  let due = 0
  function draw() { if (S.focus !== 'use' || !page?.isConnected || due) return; due = setTimeout(() => { due = 0; if (S.focus !== 'use' || !page.isConnected || page.matches(':hover') && page.querySelector('.utip:not([hidden])')) return; const at = page.scrollTop, old = page; old.replaceWith(whole()); page.scrollTop = at }, 2500) }
  const tight = () => (S.plan?.list ?? []).filter(x => x.key === 'five_hour' || x.pct > 50 || x.full).slice(0, 2)
  return { bars, short, today, strip, working, whole, limitRow, tight, ahead, lifeOf, wrote }
}
