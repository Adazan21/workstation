// The task manager in This PC: every running program, grouped by app, with what it uses. Rows are kept and updated in place, never rebuilt each reading.
// It asks the engine for readings only while the PC view is open and in sight (procs.on, again every 5 s), and stops them the moment it is not (procs.off).
import { sure } from './dialog.js'
export function taskman({ S, el, engine, on, own, toast }) {
  const icons = new Map(), rows = new Map(), open = new Set(), heads = new Map(); let data = null, sort = 'smart', down = true, q = '', wanted = false, beat = 0
  const mb = b => b >= 2 ** 30 ? (b / 2 ** 30).toFixed(1) + ' GB' : (b / 2 ** 20).toFixed(1) + ' MB', rate = b => ((b ?? 0) / 2 ** 20).toFixed(1) + ' MB/s', pc = v => (v ?? 0).toFixed(1) + '%'
  const list = el('div', { class: 'tml' }), find = el('input', { class: 'find tmfind', placeholder: 'Find a program', 'aria-label': 'Find a program', oninput: e => { q = e.target.value.trim().toLowerCase(); draw() } })
  const COLS = [['smart', 'Smart'], ['name', 'Name'], ['cpu', 'CPU'], ['mem', 'Memory'], ['gpu', 'GPU'], ['io', 'I/O']]
  const bar = el('div', { class: 'tmsort', role: 'toolbar', 'aria-label': 'Sort by' }, COLS.map(([k, t]) => el('button', { type: 'button', 'data-k': k, title: k === 'io' ? 'Reads and writes each second, files and pipes' : null, onclick: () => { if (sort === k && k !== 'smart') down = !down; else { sort = k; down = k !== 'name' } mark(); draw() } }, t)))
  const head = el('div', { class: 'tmr tmh' }, el('span', {}, 'Name'), ...['CPU', 'Memory', 'GPU', 'I/O'].map(t => el('span', { class: 'n', title: t === 'I/O' ? 'Reads and writes each second, files and pipes' : null }, t)), el('span', {}))
  const count = el('small', { class: 'muted tmcount' }), root = el('div', { class: 'tm' }, el('div', { class: 'tmtop' }, find, bar, count), head, list)
  const mark = () => { for (const b of bar.children) { const on = b.dataset.k === sort; b.classList.toggle('on', on); b.textContent = COLS.find(c => c[0] === b.dataset.k)[1] + (on && sort !== 'smart' && sort !== 'name' ? (down ? ' ↓' : ' ↑') : on && sort === 'name' ? (down ? ' ↑' : ' ↓') : '') } }; mark()
  const set = (n, v) => { if (n.textContent !== v) n.textContent = v }, heat = (n, h) => { const v = Math.max(0, Math.min(1, h)).toFixed(2); if (n.dataset.h !== v) { n.dataset.h = v; n.style.setProperty('--h', v) } }
  function ending(name, key, pid, guard, part) {
    if (guard) return toast(guard)
    sure({ title: `End ${name}?`, text: 'Anything unsaved in it is lost.' + (part ? ' The desktop\u2019s own ones keep running.' : ''), ok: 'End task', danger: true }).then(y => { if (!y) return; engine(pid ? { t: 'procs.end', pid, name } : { t: 'procs.end', key }); const r = rows.get(pid ? 'p' + pid : key); r?.el.classList.add('ending') })
  }
  const endBtn = () => el('button', { type: 'button', class: 'tmend' }, 'End')
  function groupRow(g) {
    const ic = el('span', { class: 'tmic' }), nm = el('b', {}), why = el('i', { class: 'why', hidden: true }), sub = el('small', {}), c = [0, 1, 2, 3].map(() => el('span', { class: 'n num' })), end = endBtn()
    const n = el('div', { class: 'tmr tmg', role: 'button', tabindex: 0, onclick: e => { if (e.target.closest('.tmend')) return; open.has(r.k) ? open.delete(r.k) : open.add(r.k); n.setAttribute('aria-expanded', open.has(r.k)); draw() }, onkeydown: e => { if (e.key === 'Enter') n.click() } }, el('span', { class: 'tmname' }, ic, nm, sub, why), ...c, end)
    const r = { el: n, ic, nm, why, sub, c, end, k: g.k, icon: '' }; end.onclick = e => { e.stopPropagation(); ending(r.g.name, r.g.k, 0, r.g.guard, r.g.part) }; return r
  }
  function procRow(p) {
    const nm = el('b', {}), c = [0, 1, 2, 3].map(() => el('span', { class: 'n num' })), end = endBtn(), n = el('div', { class: 'tmr tmp' }, el('span', { class: 'tmname' }, nm), ...c, end)
    const r = { el: n, nm, c, end }; end.onclick = e => { e.stopPropagation(); ending(r.name, null, r.p[0], r.p[6], 0) }; return r
  }
  function fill(r, g) { r.g = g
    const src = g.exe && icons.get(g.exe); if (r.icon !== (src || g.name[0])) { r.icon = src || g.name[0]; r.ic.replaceChildren(src ? el('img', { src, alt: '' }) : el('span', { class: 'ph' }, (g.name[0] || '?').toUpperCase())) }
    set(r.nm, g.name); set(r.sub, g.n > 1 ? String(g.n) : ''); r.why.hidden = !g.why; if (g.why) { set(r.why, g.why); r.why.className = 'why' + (g.hung ? ' bad' : /spik|climb/i.test(g.why) ? ' hot' : '') }
    const t = data.cores || 1, v = [pc(g.cpu), mb(g.mem), pc(g.gpu), rate(g.io)], h = [g.cpu / 40, g.mem / 4e9, g.gpu / 60, g.io / 5e7]; r.c.forEach((n, i) => { set(n, v[i]); heat(n, h[i]) })
    r.el.classList.toggle('hung', !!g.hung); r.el.setAttribute('aria-expanded', open.has(g.k)); r.end.setAttribute('aria-disabled', g.guard ? 'true' : 'false'); r.end.title = g.guard || `End ${g.name}`
  }
  function fillP(r, p, g) { r.p = p; r.name = g.name; set(r.nm, (p[7] || g.name) + '  ·  ' + p[0]); const v = [pc(p[2]), mb(p[3]), pc(p[4]), rate(p[5])], h = [p[2] / 40, p[3] / 4e9, p[4] / 60, p[5] / 5e7]; r.c.forEach((n, i) => { set(n, v[i]); heat(n, h[i]) }); r.end.setAttribute('aria-disabled', p[6] ? 'true' : 'false'); r.end.title = p[6] || 'End this process' }
  const hd = (k, t) => { let n = heads.get(k); if (!n) heads.set(k, n = el('h3', { class: 'tmsec' }, t)); return n }
  function draw() {
    if (!data) { if (!list.firstChild) list.append(el('p', { class: 'muted tmwait' }, 'Reading what is running…')); return }
    const gs = data.groups.filter(g => !q || g.name.toLowerCase().includes(q) || (g.exe ?? '').toLowerCase().includes(q) || g.ps.some(p => String(p[0]) === q))
    const key = { name: g => g.name.toLowerCase(), cpu: g => g.cpu, mem: g => g.mem, gpu: g => g.gpu, io: g => g.io }[sort]
    if (sort === 'smart') gs.sort((a, b) => a.rank - b.rank); else gs.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? 1 : x > y ? -1 : 0) * (down ? 1 : -1) || a.rank - b.rank })
    const want = [], seen = new Set(); let lastSec = null
    for (const g of gs) {
      if (sort === 'smart') { const sec = g.why ? 'look' : 'rest'; if (sec !== lastSec) { if (sec === 'look' || lastSec) want.push(hd(sec, sec === 'look' ? 'Probably looking for' : 'Everything else')); lastSec = sec } }
      let r = rows.get(g.k); if (!r) rows.set(g.k, r = groupRow(g)); fill(r, g); want.push(r.el); seen.add(g.k)
      if (open.has(g.k)) for (const p of g.ps) { const k = 'p' + p[0]; let pr = rows.get(k); if (!pr) rows.set(k, pr = procRow(p)); fillP(pr, p, g); want.push(pr.el); seen.add(k) }
    }
    for (const [k, r] of rows) if (!seen.has(k)) { r.el.remove(); rows.delete(k) }
    list.querySelector('.tmwait')?.remove(); for (const h of heads.values()) if (!want.includes(h)) h.remove()
    let at = list.firstChild; for (const n of want) { if (n !== at) list.insertBefore(n, at); else at = at.nextSibling }
    while (at) { const nx = at.nextSibling; at.remove(); at = nx }
    set(count, `${data.groups.length} apps, ${data.groups.reduce((a, g) => a + g.n, 0)} processes`)
  }
  on('procs', m => { data = m; S.procs = m; if (root.isConnected) draw() })
  on('procs.icons', m => { for (const k in m.icons ?? {}) icons.set(k, m.icons[k]); if (root.isConnected && data) draw() })
  on('procs.ended', m => { if (m.text) toast(m.text) })
  // readings only while the view is open and in sight
  function sync() { const w = own('pc') && S.focus === 'pc' && !S.covered && !document.hidden; if (w !== wanted) { wanted = w; engine({ t: w ? 'procs.on' : 'procs.off' }); clearInterval(beat); if (w) beat = setInterval(() => engine({ t: 'procs.on' }), 5000) } }
  on('covered', () => setTimeout(sync)); document.addEventListener('visibilitychange', sync)
  return { root: () => { draw(); return root }, sync, top: () => S.procs && Date.now() - S.procs.at < 6e4 ? [...S.procs.groups].sort((a, b) => b.cpu - a.cpu).slice(0, 3) : null }
}
