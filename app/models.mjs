// Which AIs this PC can use: Claude, Codex, Grok, local models in LM Studio or Ollama, and any service that speaks the common OpenAI format.
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
export const slug = s => String(s).toLowerCase().replace(/^.*\//, '').replace(/[-_.]?gguf$/, '').replace(/[-_](bf16|fp16|f16|i?q\d[a-z0-9_]*)(?=[-_]|$)/g, '').replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '')
export const nice = s => String(s).replace(/^.*\//, '').replace(/^.*?_(?=.*\d)/, '').replace(/[-_ ]?(gguf|GGUF)$/, '').replace(/[-_](abliterated|instruct|it|bf16|fp16|q\d\w*)(?=[-_]|$)/gi, '').replace(/[-_:]+/g, ' ').replace(/^huihui /i, '').replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Gpt|Oss|Glm|\d+b)\b/gi, w => w.toUpperCase()).trim()
const isHome = h => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(h)
const run = (exe, args, o = {}) => new Promise(ok => { const p = execFile(exe, args, { windowsHide: true, timeout: 20000, maxBuffer: 4 << 20, ...o }, (e, out, err) => ok({ ok: !e, out: String(out ?? ''), err: String(err ?? '') })); if (o.input != null) p.stdin.end(o.input) })
const LMS = path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe'), OLLAMA = process.env.WORKSTATION_OLLAMA || 'http://127.0.0.1:11434' /* tests: a stand-in Ollama elsewhere */
// Grok Build: a named stand-in for tests, then the installer's own folder, then PATH. Never through a shell.
export function findGrok(env = process.env, exists = p => fs.existsSync(p), home = os.homedir(), platform = process.platform) {
  const named = env.WORKSTATION_GROK /* tests: a stand-in, or none to hide the real one */
  if (named === '0' || named === 'none') return null
  if (named) { if (/\.[cm]?js$/i.test(named) && exists(named)) return { exe: process.execPath, pre: [named] }; if (exists(named)) return { exe: named, pre: [] }; return null }
  const local = path.join(home, '.grok', 'bin', platform === 'win32' ? 'grok.exe' : 'grok'); if (exists(local)) return { exe: local, pre: [] }
  for (const d of (env.PATH || '').split(path.delimiter)) { if (!d || !path.isAbsolute(d)) continue; for (const name of platform === 'win32' ? ['grok.exe', 'grok.cmd'] : ['grok']) { const p = path.join(d, name); if (exists(p)) return { exe: p, pre: [] } } }
  return null
}
export function grokSignedIn(r) {
  if (!r) return false; const t = String(r.out ?? '') + '\n' + String(r.err ?? '')
  if (/not logged in/i.test(t)) return false
  try { const j = JSON.parse(String(r.out ?? '').trim()); if (j.isAuthenticated === false || j.status === 'unauthenticated') return false; if (j.isAuthenticated === true || j.status === 'authenticated') return true } catch {}
  return !!r.ok && /logged in/i.test(t)
}
// Keys are locked with your Windows account before they touch the disk; they are never sent to the screen again.
const PS = s => ['-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8;$k=[Console]::In.ReadToEnd().Trim();' + s]
const lock = key => run('powershell.exe', PS('ConvertFrom-SecureString (ConvertTo-SecureString $k -AsPlainText -Force)'), { input: key }).then(r => { if (!r.ok || !r.out.trim()) throw Error('Windows could not lock that key away, so it was not saved.'); return r.out.trim() })
const unlock = box => run('powershell.exe', PS('[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR((ConvertTo-SecureString $k)))'), { input: box }).then(r => r.ok ? r.out.trim() : '')

export function registry({ room, load, store, clean, claudeReady, hasClaude }) {
  const saved = { lead: 'claude-opus', rest: ['claude-fable'], added: [], ...load('models.json', {}) }, keys = new Map(), checked = new Map(); let list = [], codex = null, grok = null
  const save = () => store('models.json', saved)
  const json = async (url, ms = 1500, headers) => { const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Error(r.status + ''); return r.json() }
  const key = async m => { if (!m.key) return ''; if (!keys.has(m.id)) keys.set(m.id, await unlock(m.key)); return keys.get(m.id) }

  function findCodex() { // run its own program directly, never through a shell
    const js = path.join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js'); if (fs.existsSync(js)) return { exe: process.execPath, pre: [js] }
    for (const d of (process.env.PATH || '').split(path.delimiter)) { const p = d && path.isAbsolute(d) && path.join(d, 'codex.exe'); if (p && fs.existsSync(p)) return { exe: p, pre: [] } } return null
  }
  // model files on disk, so they can be shown (unlit) while LM Studio is closed
  function onDisk() {
    let root = path.join(os.homedir(), '.lmstudio', 'models'); try { root = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.lmstudio', 'settings.json'), 'utf8')).downloadsFolder || root } catch {}
    const out = []; try { for (const pub of fs.readdirSync(root)) try { for (const repo of fs.readdirSync(path.join(root, pub))) if (fs.readdirSync(path.join(root, pub, repo)).some(f => /\.gguf$/i.test(f) && !/mmproj/i.test(f))) out.push(repo) } catch {} } catch {} return out
  }
  async function look() {
    const claude = claudeReady(), out = [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku'], ['fable', 'Fable']].map(([model, n]) => ({ id: 'claude-' + model, name: 'Claude ' + n, kind: 'claude', maker: 'claude', model, ready: claude, fix: claude ? '' : hasClaude() ? 'signin' : 'install', why: claude ? '' : hasClaude() ? 'Sign in to use it' : 'Claude Code is not installed' }))
    /* Codex, Grok, LM Studio and Ollama are asked side by side, so the list is there as soon as the slowest one answers */
    const cx = findCodex(), gx = findGrok(), [st, gs, lm, ol] = await Promise.all([cx && run(cx.exe, [...cx.pre, 'login', 'status'], { env: clean() }), gx && run(gx.exe, [...gx.pre, 'whoami', '--format', 'json'], { env: clean(), timeout: 15000 }), json('http://127.0.0.1:1234/api/v0/models').catch(() => json('http://127.0.0.1:1234/v1/models')).catch(() => null), json(OLLAMA + '/api/tags').catch(() => null)]); codex = cx; grok = gx
    out.push({ id: 'codex', name: 'Codex', kind: 'codex', maker: 'codex', ready: !!st?.ok, fix: st?.ok ? '' : codex ? 'login' : 'install', why: st?.ok ? '' : codex ? 'Sign in to use it' : 'Codex is not installed' })
    const gok = grokSignedIn(gs); out.push({ id: 'grok', name: 'Grok 4.7', kind: 'grok', maker: 'grok', model: 'grok-4.7', ready: gok, fix: gok ? '' : grok ? 'login' : 'install', why: gok ? '' : grok ? 'Sign in to use it' : 'Grok Build is not installed' })
    if (lm?.data) for (const m of lm.data) { if (m.type && !/^(llm|vlm)$/.test(m.type) || /embed/i.test(m.id)) continue; out.push({ id: 'lm-' + slug(m.id), name: nice(m.id), kind: 'openai', maker: 'local', url: 'http://127.0.0.1:1234/v1', model: m.id, ready: true, lms: true, loaded: m.state === 'loaded', ctx: m.loaded_context_length }) }
    else if (fs.existsSync(LMS)) for (const r of onDisk()) out.push({ id: 'lm-' + slug(r), name: nice(r), kind: 'openai', maker: 'local', ready: false, fix: 'start', why: 'LM Studio is off' })
    for (const m of ol?.models ?? []) out.push({ id: 'ol-' + slug(m.name), name: nice(m.name), kind: 'openai', maker: 'local', url: OLLAMA + '/v1', model: m.name, ready: true })
    await Promise.all(saved.added.map(async m => { const c = checked.get(m.id); let ok = c?.ok, why = c?.why ?? ''; if (!c || Date.now() - c.at > (c.ok ? 3e5 : 2e4)) { try { const k = await key(m); await json(m.url + '/models', 5000, k ? { authorization: 'Bearer ' + k } : {}); ok = true; why = '' } catch (e) { ok = e.message === '404'; why = ok ? '' : /^40[13]$/.test(e.message) ? 'The key was refused' : 'No answer from ' + new URL(m.url).host } checked.set(m.id, { ok, why, at: Date.now() }) } out.push({ ...m, kind: 'openai', maker: 'other', ready: ok, why, fix: ok ? '' : 'check', added: true }) }))
    const seen = new Set(); list = out.filter(m => !seen.has(m.id) && seen.add(m.id)); return list
  }
  const get = id => list.find(m => m.id === id); let first = null /* the first look at this PC's AIs; a message sent before it ends waits for it */
  return {
    look: () => { const p = look(); first ??= p; return p }, first: () => first ??= look(), get, key, all: () => list, codex: () => codex, grok: () => grok, lead: () => get(saved.lead) ?? list[0],
    helpers: lead => list.filter(m => m.ready && m.id !== lead?.id && !saved.rest.includes(m.id)),
    view: () => ({ t: 'team', lead: saved.lead, lms: fs.existsSync(LMS), models: list.map(({ key, ctx, ...m }) => ({ ...m, rest: saved.rest.includes(m.id), hasKey: !!key })) }),
    setLead(id) { if (!get(id)) return; saved.lead = id; saved.rest = saved.rest.filter(x => x !== id); save() },
    setRest(id, on) { saved.rest = saved.rest.filter(x => x !== id); if (on) saved.rest.push(id); save() },
    async add({ name, url, model, key: k }) {
      let u; try { u = new URL(String(url).trim()) } catch { throw Error('That address does not look right. It usually ends in /v1.') }
      if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw Error('That address does not look right.'); if (k && u.protocol === 'http:' && !isHome(u.hostname)) throw Error('A key would travel unprotected to that address. Use one that starts with https.')
      if (!String(model ?? '').trim()) throw Error('Fill in which model to use.'); const m = { id: 'own-' + slug(model) + '-' + Date.now().toString(36), name: String(name || nice(model)).slice(0, 40), url: u.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, ''), model: String(model).trim() }
      if (k) { m.key = await lock(String(k).trim()); keys.set(m.id, String(k).trim()) } saved.added.push(m); save(); return m.id
    },
    remove(id) { saved.added = saved.added.filter(m => m.id !== id); keys.delete(id); if (saved.lead === id) saved.lead = 'claude-opus'; save() },
    start: () => run(LMS, ['server', 'start', '--port', '1234'], { timeout: 60000 }),
    // loaded with room to work in, and let go again after a quarter of an hour without use
    // The largest size that fits in free video memory; failing that, one that leaves Windows and your other programs 2 GB to breathe.
    async warm(m) {
      if (!m.lms || m.loaded) return; const free = room(), G = 2 ** 30; let pick = null, need = 0
      for (const ctx of [16384, 8192, 4096]) { const e = await run(LMS, ['load', m.model, '--estimate-only', '--context-length', String(ctx), '-y']); need = +(/Total Memory:\s*([\d.]+)/.exec(e.out + e.err)?.[1] ?? 0); if (!need || !free || need * G < free.gpu) { pick = ctx; break } }
      if (!pick) { if (need * G > free.gpu + free.ram - 2 * G) throw Error(`${m.name} needs ${need.toFixed(1)} GB of memory and this PC has too little free right now. Close something large, or pick a smaller model.`); pick = 4096 }
      const r = await run(LMS, ['load', m.model, '--context-length', String(pick), '--ttl', '900', '-y'], { timeout: 280000 }); if (!r.ok) throw Error(m.name + ' could not be loaded. ' + (r.err || r.out).trim().split('\n').pop().slice(0, 200)); m.loaded = true; m.ctx = pick
    },
  }
}
