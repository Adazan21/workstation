// Shared plumbing: messages to the window and the engine, small DOM helpers, safe Markdown.
import { tokens, langOf, NAMES } from './code.js'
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
// A copy chip: frosted, glows mint for a moment once the text is on the clipboard. get() gives the text at the moment you press it.
const NS = 'http://www.w3.org/2000/svg'
export const ico = (...d) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); for (const x of d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', x); s.append(p) } return s }
const COPY = ['M6 5.5h6.5a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z', 'M3 10.5V3.5a1 1 0 0 1 1-1h6.5'], DONE = ['M3.5 8.5l3 3 6-7']
export const copyText = async t => { try { await navigator.clipboard.writeText(t); return true } catch { const was = document.activeElement, a = el('textarea', { value: t, style: 'position:fixed;left:-9999px;opacity:0' }); document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy') } catch {} a.remove(); was?.focus?.({ preventScroll: true }); return ok } }
export const copier = (get, label = 'Copy') => { const b = el('button', { class: 'fchip copy', type: 'button', title: label, 'aria-label': label, onclick: async e => { e.stopPropagation(); const ok = await copyText(get()); clearTimeout(b.t); b.classList.toggle('done', ok); b.replaceChildren(ico(...(ok ? DONE : COPY)), el('span', {}, ok ? 'Copied' : 'Could not copy')); b.t = setTimeout(() => { b.classList.remove('done'); b.replaceChildren(ico(...COPY), el('span', {}, 'Copy')) }, 1600) } }, ico(...COPY), el('span', {}, 'Copy')); return b }
// a code block: its language small at the top, a copy chip, and quiet colours for the languages code.js knows
const block = (t, info) => { const l = langOf(info); return el('div', { class: 'mcode' }, el('div', { class: 'mchead' }, el('span', { class: 'mlang' }, l ? NAMES[l] : info.slice(0, 24)), copier(() => t, 'Copy code')), el('pre', {}, el('code', {}, l ? tokens(t, l).map(([k, x]) => k ? el('span', { class: 'h' + k }, x) : x) : t))) }
// pictures: from the web only where this page's rules (its CSP) let them load, otherwise a link; from this PC only picture files, read by the engine
const rules = () => rules.l ??= (s => (/(?:^|;)\s*img-src([^;]*)/i.exec(s) ?? /(?:^|;)\s*default-src([^;]*)/i.exec(s))?.[1].trim().split(/\s+/) ?? null)(document.querySelector('meta[http-equiv="Content-Security-Policy" i]')?.content ?? '')
export const loads = u => { let x; try { x = new URL(u, location.href) } catch { return false } const l = rules(); if (!l) return /^https?:$/.test(x.protocol) || x.protocol === 'data:'
  return l.some(s => { s = s.toLowerCase(); if (s === "'self'") return x.origin === location.origin; if (/^[a-z][\w+.-]*:$/.test(s)) return x.protocol === s; const m = /^(?:([a-z][\w+.-]*):\/\/)?(\*\.)?([^:/]+)(?::(\d+|\*))?/.exec(s); if (!m || s.startsWith("'")) return false
    return (!m[1] || x.protocol === m[1] + ':') && (m[2] ? x.hostname.endsWith('.' + m[3]) : x.hostname === m[3]) && (m[4] === '*' || (m[4] ?? '') === x.port) }) }
const pics = new Map(), PIC = /\.(png|jpe?g|gif|webp|bmp)$/i
const local = (p, alt) => el('code', { class: 'path', title: 'Show it', 'data-path': p }, alt || base(p))
const pic = (alt, src) => { const p = /^file:\/\/\/?/i.test(src) ? decodeURI(src.replace(/^file:\/\/\/?/i, '')).replace(/\//g, '\\') : src
  if (/^[a-z]:[\\/]/i.test(p)) { if (!PIC.test(p)) return local(p, alt); const d = pics.get(p); if (d === false) return local(p, alt); if (d === undefined) { pics.set(p, null); engine({ t: 'md.pic', path: p }) } return el('code', { class: 'path mpic', title: alt || base(p), 'data-path': p }, el('img', { class: 'mdpic', alt, 'data-pic': p, src: d || null })) }
  return /^(https?:|data:image\/)/i.test(src) && loads(src) ? el('img', { class: 'mdpic', src, alt, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: e => e.target.replaceWith(el('a', { href: src }, alt || src)) }) : /^https?:/i.test(src) ? el('a', { href: src }, alt || src) : alt }
on('md.pic', m => { pics.set(m.path, m.data || false); if (pics.size > 40) pics.delete(pics.keys().next().value); for (const i of document.querySelectorAll('img[data-pic]')) if (i.dataset.pic === m.path) { if (m.data) i.src = m.data; else i.parentNode.replaceWith(local(m.path, i.alt)) } })
const inline = s => { const out = []; let m; const re = /`([^`]+)`|!\[([^\]\n]*)\]\(\s*<?([^)\n>]+?)>?(?:\s+"[^"\n]*")?\s*\)|\*\*([^*]+)\*\*|~~([^~\n]+)~~|\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s<>)]+)|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])/; while ((m = re.exec(s))) { out.push(s.slice(0, m.index)); out.push(m[1] ? /^[A-Za-z]:\\[^\n]+\.[A-Za-z0-9]{1,6}$/.test(m[1].trim()) ? el('code', { class: 'path', title: 'Show it', 'data-path': m[1].trim() }, m[1]) : /^https?:\/\/[^\s<>]+$/.test(m[1].trim()) ? el('a', { href: m[1].trim() }, el('code', {}, m[1])) : el('code', {}, m[1]) : m[3] ? pic(m[2], m[3].trim()) : m[4] ? el('b', {}, inline(m[4])) : m[5] ? el('s', {}, inline(m[5])) : m[6] ? el('a', { href: m[7] }, m[6]) : m[8] ? el('a', { href: m[8] }, m[8]) : el('em', {}, m[9])); s = s.slice(m.index + m[0].length) } out.push(s); return out }
// a line on its own stays a line; headings keep their level (small); "- [ ] x" is a task with a tick box
const item = (b, pad) => { const t = /^\[([ xX])\]\s+(.*)/.exec(b), on = t && t[1] !== ' '; return t ? el('li', { class: 'mtask' + (on ? ' done' : ''), style: pad }, el('i', { class: 'mtick' + (on ? ' on' : ''), role: 'img', 'aria-label': on ? 'Done' : 'To do' }), el('span', {}, inline(t[2]))) : el('li', { style: pad }, inline(b)) }
export const md = text => {
  const box = el('div', { class: 'md' }), L = text.replace(/\r/g, '').split('\n'); let i = 0
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
  while (i < L.length) { const l = L[i]; let m
    if (!l.trim()) { i++; continue }
    if ((m = /^\s*(```+|~~~+)\s*([^\s`]*)/.exec(l))) { const code = []; i++; while (i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i++]); i++; box.append(block(code.join('\n'), m[2])); continue }
    if ((m = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(l))) { box.append(el('h' + Math.min(4, m[1].length), {}, inline(m[2]))); i++; continue }
    if (/^\s*([-*_]\s*){3,}$/.test(l)) { i++; continue }
    if (l.includes('|') && /^[\s|:-]+$/.test(L[i + 1] ?? '') && L[i + 1].includes('-')) { const t = el('table', {}, el('tr', {}, cells(l).map(c => el('th', {}, inline(c))))); i += 2; while (i < L.length && L[i].includes('|')) t.append(el('tr', {}, cells(L[i++]).map(c => el('td', {}, inline(c))))); box.append(t); continue }
    if (/^\s*([-*+]|\d+[.)])\s/.test(l)) { const list = el(/^\s*\d/.test(l) ? 'ol' : 'ul'); while (i < L.length && (/^\s*([-*+]|\d+[.)])\s/.test(L[i]) || /^\s{2,}\S/.test(L[i]))) { const t = L[i++], b = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(t); if (b) { const li = item(b[3], b[1].length ? `margin-left:${Math.min(3, b[1].length / 2) * 14}px` : null); if (li.className) list.className = 'mtasks'; list.append(li) } else list.lastChild?.append(' ', ...inline(t.trim())) } box.append(list); continue }
    if (/^\s*>/.test(l)) { const q = []; while (i < L.length && /^\s*>/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, '')); box.append(el('blockquote', {}, inline(q.join('\n')))); continue }
    const p = [l]; i++; while (i < L.length && L[i].trim() && !/^\s*(```|~~~|#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(L[i])) p.push(L[i++]); box.append(el('p', {}, inline(p.join('\n'))))
  } return box
}
