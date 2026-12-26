// How each kind of AI does a piece of work. All of them end up as the same few events: words, steps, and questions for you.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
const cut = (s, n) => s.length > n ? s.slice(0, n) + `\n… (${s.length - n} more characters)` : s
const T = (name, description, properties, required = Object.keys(properties)) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } }), str = description => ({ type: 'string', description })
const TOOLS = [
  T('list_files', 'List a folder.', { path: str('Folder, relative to the working folder. Use "." for the working folder itself.') }),
  T('read_file', 'Read a text file.', { path: str('File path'), from_line: { type: 'integer', description: 'First line to read, 1 by default' } }, ['path']),
  T('find_text', 'Find which files contain some text.', { text: str('Exact text to look for'), path: str('Folder to search in, "." by default') }, ['text']),
  T('write_file', 'Create a file or replace all of it.', { path: str('File path'), text: str('The complete new contents') }),
  T('edit_file', 'Replace one exact piece of a file.', { path: str('File path'), old_text: str('Exact text now in the file; must occur once'), new_text: str('What to put there') }),
  T('run_command', 'Run a PowerShell command in the working folder.', { command: str('The command') }),
]
const SKIP = /^(node_modules|\.git|__pycache__|\$RECYCLE\.BIN|System Volume Information)$/i
export const helperTool = list => T('ask_helper', 'Hand a piece of work to another AI and get its answer back. Helpers see only what you write here and the working folder, so give all they need. Ask several at once when the pieces are independent.\n' + list.map(h => `- ${h.id}: ${h.about}`).join('\n'), { helper: { type: 'string', enum: list.map(h => h.id) }, task: str('The complete task') })

// ---- local models and other services: this file is their hands
export async function runOpen({ m, key, system, messages, cwd, mode, signal, ask, step, words, helpers = [], help, desk, notes, clean, kill }) {
  const root = fs.realpathSync(cwd), room = Math.max(6000, Math.min(200000, (m.ctx || (m.maker === 'local' ? 8192 : 64000)) * 2)), small = Math.min(16000, room / 3 | 0)
  // the true place of a path, even through links or for a file that does not exist yet
  const real = p => { let a = path.resolve(root, String(p ?? '.')), rest = []; while (!fs.existsSync(a)) { const up = path.dirname(a); if (up === a) break; rest.unshift(path.basename(a)); a = up } return path.join(fs.realpathSync(a), ...rest) }, inside = p => { const r = path.relative(root, p); return r === '' || !r.startsWith('..') && !path.isAbsolute(r) }
  const may = async (tool, input, free) => { if (free) return; if (!await ask(tool, input)) throw Error('The user said no to this.') }
  const DO = {
    async list_files(a) { const p = real(a.path); await may('Read', { file_path: p }, inside(p)); return fs.readdirSync(p, { withFileTypes: true }).filter(f => !SKIP.test(f.name)).slice(0, 300).map(f => f.name + (f.isDirectory() ? '/' : '')).join('\n') || '(empty)' },
    async read_file(a) { const p = real(a.path); await may('Read', { file_path: p }, inside(p)); if (fs.statSync(p).size > 5e6) throw Error('That file is too large to read.'); const b = fs.readFileSync(p); if (b.includes(0)) throw Error('That is not a text file.'); return cut(b.toString('utf8').split(/\r?\n/).slice(Math.max(0, (a.from_line | 0) - 1)).join('\n'), small) },
    async find_text(a) { const p = real(a.path); await may('Read', { file_path: p }, inside(p)); const out = [], end = Date.now() + 8000, q = [p]; while (q.length && out.length < 80 && Date.now() < end) { const d = q.shift(); let l; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch { continue } for (const f of l) { const x = path.join(d, f.name); if (SKIP.test(f.name) || f.isSymbolicLink()) continue; if (f.isDirectory()) q.push(x); else try { if (fs.statSync(x).size > 1e6) continue; const t = fs.readFileSync(x, 'utf8'); if (t.includes('\0') || !t.includes(a.text)) continue; t.split('\n').forEach((s, i) => { if (s.includes(a.text) && out.length < 80) out.push(`${path.relative(root, x)}:${i + 1}: ${s.trim().slice(0, 160)}`) }) } catch {} } } return out.join('\n') || 'Not found.' },
    async write_file(a) { const p = real(a.path); if (mode === 'plan') throw Error('Only planning is allowed in this conversation. Describe the change instead.'); await may('Write', { file_path: p, content: String(a.text) }, mode === 'acceptEdits' && inside(p)); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, String(a.text)); return 'Saved.' },
    async edit_file(a) { const p = real(a.path); if (mode === 'plan') throw Error('Only planning is allowed in this conversation. Describe the change instead.'); const t = fs.readFileSync(p, 'utf8'), n = a.old_text ? t.split(a.old_text).length - 1 : 0; if (n !== 1) throw Error(n ? `old_text occurs ${n} times; include more around it.` : 'old_text is not in the file. Read it again.'); await may('Edit', { file_path: p, old_string: a.old_text, new_string: a.new_text }, mode === 'acceptEdits' && inside(p)); if (fs.readFileSync(p, 'utf8') !== t) throw Error('The file changed meanwhile. Read it again.'); fs.writeFileSync(p, t.replace(a.old_text, () => a.new_text)); return 'Saved.' },
    async run_command(a) { if (mode === 'plan') throw Error('Only planning is allowed in this conversation.'); await may('PowerShell', { command: String(a.command) }); return new Promise(ok => { const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'\n${a.command}`, 'utf16le').toString('base64')], { cwd, env: clean({ NO_COLOR: '1' }), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; const add = d => { if (o.length < 2e5) o += d }; p.stdout.on('data', add); p.stderr.on('data', add); const end = () => kill(p), t = setTimeout(() => { o += '\n(stopped after 2 minutes)'; end() }, 120000); signal.addEventListener('abort', end, { once: true }); p.on('error', e => { o += e.message }); p.on('close', c => { clearTimeout(t); signal.removeEventListener('abort', end); ok(cut(o.trim(), small) + `\n(exit code ${c})`) }) }) },
  }
  const NAMES = { list_files: 'Glob', read_file: 'Read', find_text: 'Grep', write_file: 'Write', edit_file: 'Edit', run_command: 'PowerShell' }
  let tools = [...(desk?.tools ?? []), ...TOOLS, ...(helpers.length ? [helperTool(helpers)] : [])], log = [...messages], out = '', tight = 1
  const fit = () => { let n = room * tight - system.length, i = log.length; while (i > 0) { n -= JSON.stringify(log[i - 1]).length; if (n < 0 && i < log.length) break; i-- } while (i < log.length - 1 && log[i].role === 'tool') i++; return [{ role: 'system', content: system }, ...log.slice(i)] }
  for (let turn = 0; turn < 40; turn++) {
    for (const x of notes?.() ?? []) log.push({ role: 'user', content: x })
    let r; try { r = await fetch(m.url + '/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: JSON.stringify({ model: m.model, stream: true, messages: fit(), ...(desk && m.maker === 'local' ? { reasoning_effort: 'low' } : {}), ...(tools.length ? { tools } : {}) }) }) } catch (e) { if (signal.aborted) throw e; throw Error(`${m.name} did not answer. ${m.maker === 'local' ? 'Check that it is still running.' : 'Check the address and your connection.'}`) }
    if (!r.ok) { let w = await r.text(); try { const j = JSON.parse(w); w = j.error?.message ?? j.error ?? j.message ?? w } catch {} w = String(w).slice(0, 400); if (tight > .3 && /context|too long|maximum.*tokens/i.test(w)) { tight /= 2; continue } if (tools.length && r.status === 400 && /tool|function/i.test(w)) { tools = []; continue } throw Error(r.status === 401 || r.status === 403 ? `${m.name} refused the key.` : r.status === 429 ? `${m.name} says you have reached its limit. ${w}` : `${m.name}: ${w}`) }
    let text = '', calls = [], buf = '', bad = null; const dec = new TextDecoder()
    for await (const part of r.body) { buf += dec.decode(part, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!s.startsWith('data:')) continue; const d = s.slice(5).trim(); if (d === '[DONE]') continue; let j; try { j = JSON.parse(d) } catch { continue } if (j.error) { bad = j.error.message ?? String(j.error); continue } const x = j.choices?.[0]?.delta; if (!x) continue; if (x.content) { text += x.content; words(text, false) } for (const c of x.tool_calls ?? []) { const k = calls[c.index ?? 0] ??= { id: '', name: '', args: '' }; if (c.id) k.id = c.id; if (c.function?.name) k.name = c.function.name; if (c.function?.arguments) k.args += c.function.arguments } } }
    if (bad) { if (tight > .3 && /context|too long/i.test(bad)) { tight /= 2; continue } throw Error(`${m.name}: ${bad}`) }
    text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (text) { out = text; words(text, true) } calls = calls.filter(c => c?.name); if (!calls.length) { const late = notes?.() ?? []; if (!late.length) return out; log.push({ role: 'assistant', content: text }, ...late.map(content => ({ role: 'user', content }))); continue }
    calls.forEach((c, i) => { c.id ||= `call_${turn}_${i}` }); log.push({ role: 'assistant', content: text || null, tool_calls: calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) })
    const doOne = async c => { let a, done; try { a = JSON.parse(c.args || '{}') } catch { return 'Those arguments were not valid JSON.' } if (c.name === 'ask_helper') return help(a.helper, String(a.task ?? '')); if (desk?.tools.some(t => t.function.name === c.name)) return (await desk.run(c.name, a)).text; if (!DO[c.name]) return 'There is no such tool.'; done = step(NAMES[c.name], { file_path: a.path, command: a.command, pattern: a.text && c.name === 'find_text' ? a.text : undefined }); try { const o = await DO[c.name](a); done(true, o); return o } catch (e) { const w = e.code === 'ENOENT' ? 'There is no such file or folder.' : e.message; done(false, w); return 'Error: ' + w } }
    // helpers may work side by side; everything that touches files goes in order
    const res = new Map(); const team = calls.filter(c => c.name === 'ask_helper').map(async c => res.set(c, await doOne(c))); for (const c of calls) if (c.name !== 'ask_helper') { if (signal.aborted) break; res.set(c, await doOne(c)) } await Promise.all(team); if (signal.aborted) throw Error('stopped')
    for (const c of calls) log.push({ role: 'tool', tool_call_id: c.id, content: cut(String(res.get(c) ?? ''), small) })
  }
  return out || 'It took too many steps and was stopped.'
}

// ---- Codex: its own program does the work, inside its own sandbox
export function runCodex({ codex, prompt, cwd, mode, session, bridge, signal, step, words, clean, kill, track }) {
  const q = JSON.stringify, args = [...codex.pre, 'exec', '--json', '--skip-git-repo-check', '-C', cwd, '-s', mode === 'acceptEdits' ? 'workspace-write' : 'read-only']
  if (bridge) args.push('-c', `mcp_servers.team.command=${q(bridge[0])}`, '-c', `mcp_servers.team.args=${q(bridge.slice(1))}`, '-c', 'mcp_servers.team.tool_timeout_sec=900', '-c', 'mcp_servers.team.default_tools_approval_mode="approve"')
  if (session) args.push('resume', session); args.push('-')
  return new Promise((ok, no) => {
    const p = track(spawn(codex.exe, args, { cwd, env: clean(), windowsHide: true })); let last = '', id = session, err = '', bad = null; const open = new Map(), end = () => kill(p); signal.addEventListener('abort', end, { once: true })
    p.stdin.on('error', () => {}); p.stdin.end(prompt); p.stderr.on('data', d => { err = (err + d).slice(-1500) })
    readline.createInterface({ input: p.stdout }).on('line', s => { let e; try { e = JSON.parse(s) } catch { return } const i = e.item
      if (e.type === 'thread.started') id = e.thread_id; if (e.type === 'turn.failed' || e.type === 'error') bad = e.error?.message ?? e.message ?? 'Codex could not finish that.'
      if (!i || i.type === 'mcp_tool_call' && i.server === 'team') return
      const what = i.type === 'command_execution' ? ['Bash', { command: i.command }] : i.type === 'file_change' ? ['Edit', { file_path: (i.changes ?? []).map(c => c.path).join(', ') }] : i.type === 'web_search' ? ['WebSearch', { query: i.query }] : i.type === 'mcp_tool_call' ? [i.tool ?? 'Tool', {}] : null
      if (what && !open.has(i.id)) open.set(i.id, step(...what)); if (e.type !== 'item.completed') return
      if (what) { open.get(i.id)(!/fail|declin/.test(i.status ?? '') && !(i.exit_code > 0), i.aggregated_output ?? ''); open.set(i.id, () => {}) } if (i.type === 'agent_message' && i.text) { last = i.text; words(last, true) } })
    p.on('error', e => no(Error('Codex could not start: ' + e.message))); p.on('close', code => { signal.removeEventListener('abort', end); for (const f of open.values()) f(true, ''); if (signal.aborted) no(Error('stopped')); else if (bad || code && !last) no(Error(bad || err.trim().split('\n').pop() || 'Codex stopped before it finished.')); else ok({ text: last, id }) })
  })
}

// ---- Claude as a helper: one task, one answer
export function runClaude({ start, prompt, signal, ask, step, words, kill }) {
  return new Promise((ok, no) => {
    const p = start(); let last = '', err = '', done = false; const open = new Map(), end = () => kill(p), tell = o => p.stdin.write(JSON.stringify(o) + '\n'); signal.addEventListener('abort', end, { once: true }); p.stdin.on('error', () => {}); p.stderr.on('data', d => { err = (err + d).slice(-1000) })
    tell({ type: 'user', message: { role: 'user', content: prompt }, parent_tool_use_id: null, session_id: '' })
    readline.createInterface({ input: p.stdout }).on('line', async s => { let e; try { e = JSON.parse(s) } catch { return } if (e.parent_tool_use_id) return
      if (e.type === 'control_request' && e.request?.subtype === 'can_use_tool') { const yes = await ask(e.request.tool_name, e.request.input); return tell({ type: 'control_response', response: { subtype: 'success', request_id: e.request_id, response: yes ? { behavior: 'allow', updatedInput: e.request.input } : { behavior: 'deny', message: 'The user said no to this.' } } }) }
      if (e.type === 'assistant') for (const b of e.message?.content ?? []) { if (b.type === 'text' && b.text.trim()) { last = b.text; words(last, true) } if (b.type === 'tool_use') open.set(b.id, step(b.name, b.input)) }
      if (e.type === 'user' && Array.isArray(e.message?.content)) for (const b of e.message.content) if (b.type === 'tool_result') open.get(b.tool_use_id)?.(!b.is_error, '')
      if (e.type === 'result') { done = true; p.stdin.end(); e.is_error ? no(Error(/logged in|\/login/i.test(e.result ?? '') ? 'Claude needs you to sign in.' : e.result || 'Claude could not finish that.')) : ok(e.result || last) } })
    p.on('error', e => no(Error('Claude Code could not start: ' + e.message))); p.on('close', () => { signal.removeEventListener('abort', end); if (!done) no(Error(signal.aborted ? 'stopped' : err.trim() || 'Claude stopped before it finished.')) })
  })
}
