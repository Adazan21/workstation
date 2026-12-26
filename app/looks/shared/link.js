// Shared plumbing: messages to the window and the engine, small DOM helpers, safe Markdown.
const wv = (window.parent !== window ? window.parent : window).chrome?.webview // game mode lies inside another look and speaks through it
export const engine = o => wv?.postMessage('E' + JSON.stringify(o))
export const host = o => wv?.postMessage('H' + JSON.stringify(o))
const ears = {}
export const on = (t, fn) => { (ears[t] ??= []).push(fn) }
export const emit = m => ears[m.t]?.forEach(f => f(m))
wv?.addEventListener('message', e => emit(e.data))
export const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const k in props) { const v = props[k]; if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k.toLowerCase()] = v; else if (k === 'style') n.style.cssText = v; else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v) }
  n.append(...kids.flat(9).filter(k => k != null && k !== false)); return n
}
export const svg = (w, h, inner) => { const d = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${inner}</svg>`, 'image/svg+xml'); return document.importNode(d.documentElement, true) }
export const ago = t => { const m = Math.max(0, (Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? Math.round(m) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd' }
export const gb = b => (b / 2 ** 30 >= 100 ? Math.round(b / 2 ** 30) : (b / 2 ** 30).toFixed(1)) + ' GB'
export const big = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n ?? 0)
export const size = b => b < 1024 ? b + ' B' : b < 2 ** 20 ? Math.round(b / 1024) + ' KB' : b < 2 ** 30 ? (b / 2 ** 20).toFixed(1) + ' MB' : gb(b)
export const base = p => p?.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p || ''
export const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
export const when = t => { const d = new Date(t), n = new Date(), day = d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === new Date(+n + 864e5).toDateString() ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); return `${day}, ${clock(t)}` }
// Markdown becomes elements, never HTML text, so nothing Claude or a file says can run here.
const inline = s => { const out = []; let m; const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s<>)]+)|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])/; while ((m = re.exec(s))) { out.push(s.slice(0, m.index)); out.push(m[1] ? el('code', {}, m[1]) : m[2] ? el('b', {}, inline(m[2])) : m[3] ? el('a', { href: m[4] }, m[3]) : m[5] ? el('a', { href: m[5] }, m[5]) : el('em', {}, m[6])); s = s.slice(m.index + m[0].length) } out.push(s); return out }
export const md = text => {
  const box = el('div', { class: 'md' }), L = text.replace(/\r/g, '').split('\n'); let i = 0
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
  while (i < L.length) { const l = L[i]; let m
    if (!l.trim()) { i++; continue }
    if ((m = /^\s*(```+|~~~+)/.exec(l))) { const code = []; i++; while (i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i++]); i++; box.append(el('pre', {}, el('code', {}, code.join('\n')))); continue }
    if ((m = /^#{1,6}\s+(.*)/.exec(l))) { box.append(el('h4', {}, inline(m[1]))); i++; continue }
    if (/^\s*([-*_]\s*){3,}$/.test(l)) { i++; continue }
    if (l.includes('|') && /^[\s|:-]+$/.test(L[i + 1] ?? '') && L[i + 1].includes('-')) { const t = el('table', {}, el('tr', {}, cells(l).map(c => el('th', {}, inline(c))))); i += 2; while (i < L.length && L[i].includes('|')) t.append(el('tr', {}, cells(L[i++]).map(c => el('td', {}, inline(c))))); box.append(t); continue }
    if (/^\s*([-*+]|\d+[.)])\s/.test(l)) { const list = el(/^\s*\d/.test(l) ? 'ol' : 'ul'); while (i < L.length && (/^\s*([-*+]|\d+[.)])\s/.test(L[i]) || /^\s{2,}\S/.test(L[i]))) { const t = L[i++], b = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(t); if (b) list.append(el('li', { style: b[1].length ? `margin-left:${Math.min(3, b[1].length / 2) * 14}px` : null }, inline(b[3]))); else list.lastChild?.append(' ', ...inline(t.trim())) } box.append(list); continue }
    if (/^\s*>/.test(l)) { const q = []; while (i < L.length && /^\s*>/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, '')); box.append(el('blockquote', {}, inline(q.join(' ')))); continue }
    const p = [l]; i++; while (i < L.length && L[i].trim() && !/^\s*(```|~~~|#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(L[i])) p.push(L[i++]); box.append(el('p', {}, inline(p.join('\n').replace(/\n/g, ' '))))
  } return box
}
