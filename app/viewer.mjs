// Shows files from this PC on the screen: a private address on this PC serves only the files that were shown, with a random key in each link.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
export const KINDS = { video: /\.(mp4|m4v|webm|mov|ogv)$/i, audio: /\.(mp3|wav|ogg|oga|m4a|flac|aac|opus)$/i, image: /\.(png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i, pdf: /\.pdf$/i, text: /\.(txt|md|markdown|log|csv|tsv|json|jsonl|ya?ml|toml|ini|cfg|conf|xml|html?|css|s?js|mjs|cjs|ts|tsx|jsx|py|cs|c|h|cpp|hpp|java|go|rs|rb|php|sh|ps1|bat|cmd|sql|lua)$/i }
const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac', opus: 'audio/ogg', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml', pdf: 'application/pdf', jfif: 'image/jpeg', weba: 'audio/webm', mkv: 'video/x-matroska' }
export const kindOf = p => Object.keys(KINDS).find(k => KINDS[k].test(p)) ?? 'other'
/// full Windows paths in a reply that point at real files, newest mention last
export const pathsIn = text => [...new Set([...String(text).matchAll(/(?<![\w/\\])([A-Za-z]:\\(?:[^\\\n\r`'"<>|*?]+\\)*[^\\\n\r`'"<>|*?]+\.[A-Za-z0-9]{1,6})/g)].map(m => m[1].replace(/[).,;:\]]+$/, '')))].filter(p => { try { return fs.statSync(p).isFile() } catch { return false } })
/// o: say(message)
export function viewer(o) {
  const shown = new Map(), pics = new Map(), picKey = new Map(); let port = 0
  const server = http.createServer((q, s) => { const [, key] = /^\/([a-f0-9]{32})\//.exec(q.url) ?? [], p = key && (shown.get(key) ?? pics.get(key)); if (!p || q.method !== 'GET' && q.method !== 'HEAD') return s.writeHead(404).end()
    let st; try { st = fs.statSync(p) } catch { return s.writeHead(404).end() } const ext = path.extname(p).slice(1).toLowerCase(), type = TYPES[ext] ?? (KINDS.text.test(p) ? 'text/plain; charset=utf-8' : 'application/octet-stream'), h = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'Access-Control-Allow-Origin': '*' }
    const r = /bytes=(\d*)-(\d*)/.exec(q.headers.range ?? ''); if (r) { const a = r[1] ? +r[1] : Math.max(0, st.size - +r[2]), b = r[1] && r[2] ? Math.min(+r[2], st.size - 1) : st.size - 1; if (a >= st.size) return s.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end(); s.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 }); return q.method === 'HEAD' ? s.end() : fs.createReadStream(p, { start: a, end: b }).pipe(s) }
    s.writeHead(200, { ...h, 'Content-Length': st.size }); q.method === 'HEAD' ? s.end() : fs.createReadStream(p).pipe(s) })
  server.listen(0, '127.0.0.1', () => { port = server.address().port }); server.on('error', e => console.error('viewer', e.message))
  function show(p, chat) { let st; try { st = fs.statSync(p) } catch { return false } if (!st.isFile()) return false; let key = [...shown].find(([, v]) => v === p)?.[0]; if (!key) { key = crypto.randomBytes(16).toString('hex'); shown.set(key, p); if (shown.size > 200) shown.delete(shown.keys().next().value) }
    o.say({ t: 'view', chat, path: p, name: path.basename(p), kind: kindOf(p), size: st.size, url: `http://127.0.0.1:${port}/${key}/${encodeURIComponent(path.basename(p))}` }); return true }
  /// A picture a screen shows by itself, such as a game's own logo: its private address, opened nowhere. Pictures only; null until the address is up.
  function serve(p) { if (!port || !KINDS.image.test(p)) return null; let key = picKey.get(p); if (!key) { try { if (!fs.statSync(p).isFile()) return null } catch { return null } key = crypto.randomBytes(16).toString('hex'); picKey.set(p, key); pics.set(key, p); if (pics.size > 5000) { const [k, v] = pics.entries().next().value; pics.delete(k); picKey.delete(v) } } return `http://127.0.0.1:${port}/${key}/${encodeURIComponent(path.basename(p))}` }
  /// A picture, song or video for Workstation's own Photos, Music and Videos (ownapps.mjs): its private address, opened nowhere; null if it isn't one.
  const MEDIA = /\.(png|jpe?g|jfif|gif|webp|bmp|ico|avif|svg|mp3|m4a|aac|wav|ogg|oga|opus|flac|weba|mp4|m4v|webm|mov|mkv|ogv)$/i
  function link(p) { if (!port || !MEDIA.test(p)) return null; let key = picKey.get(p); if (!key) { try { if (!fs.statSync(p).isFile()) return null } catch { return null } key = crypto.randomBytes(16).toString('hex'); picKey.set(p, key); pics.set(key, p); if (pics.size > 5000) { const [k, v] = pics.entries().next().value; pics.delete(k); picKey.delete(v) } } return `http://127.0.0.1:${port}/${key}/${encodeURIComponent(path.basename(p))}` }
  return { show, serve, link, close: () => server.close() }
}

/// finds files by name in the person's usual folders, fast: the newest best match first. A budget in milliseconds keeps it quick.
export async function findFile(query, roots, ms = 1500) {
  const words = String(query).toLowerCase().replace(/\.[a-z0-9]{2,5}$/, m => ' ' + m.slice(1)).split(/[^a-z0-9]+/).filter(w => w.length > 1); if (!words.length) return []
  const SKIP = /^(node_modules|\.git|\$recycle\.bin|system volume information|windows|program files|program files \(x86\)|programdata|appdata|\.cache|__pycache__|site-packages|venv|\.venv)$/i
  const t0 = Date.now(), seen = new Set(), found = [], queue = roots.filter(r => { try { return fs.statSync(r).isDirectory() } catch { return false } }).map(r => [r, 0]); let n = 0
  while (queue.length && Date.now() - t0 < ms && n < 120000) { const [dir, depth] = queue.shift(); let d; try { d = await fs.promises.opendir(dir) } catch { continue }
    try { for await (const e of d) { n++; const p = path.join(dir, e.name); if (e.isDirectory()) { if (depth < 6 && !SKIP.test(e.name) && !e.name.startsWith('.') && !seen.has(p.toLowerCase())) { seen.add(p.toLowerCase()); queue.push([p, depth + 1]) } continue }
      const low = e.name.toLowerCase(); if (!words.every(w => low.includes(w))) continue; let st; try { st = fs.statSync(p) } catch { continue } const k = kindOf(p)
      found.push({ path: p, kind: k, size: st.size, at: st.mtimeMs, score: (k === 'other' ? 0 : 2) + (low.startsWith(words[0]) ? 1 : 0) + st.mtimeMs / 1e14 }); if (Date.now() - t0 > ms) break } } catch {} }
  return found.sort((a, b) => b.score - a.score).slice(0, 8)
}
