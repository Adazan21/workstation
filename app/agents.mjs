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
export async function runOpen({ m, key, system, messages, cwd, mode, signal, ask, step, words, helpers = [], help, desk, notes, clean, kill, used }) {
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
  let tools = [...(desk?.tools ?? []), ...TOOLS, ...(helpers.length ? [helperTool(helpers)] : [])], log = [...messages], out = '', tight = 1, counts = !!used /* ask for the token count at the end of each answer, unless the service refuses that */
  const fit = () => { let n = room * tight - system.length, i = log.length; while (i > 0) { n -= JSON.stringify(log[i - 1]).length; if (n < 0 && i < log.length) break; i-- } while (i < log.length - 1 && log[i].role === 'tool') i++; return [{ role: 'system', content: system }, ...log.slice(i)] }
  for (let turn = 0; turn < 40; turn++) {
    for (const x of notes?.() ?? []) log.push({ role: 'user', content: x })
    let r; try { r = await fetch(m.url + '/chat/completions', { method: 'POST', signal, headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: JSON.stringify({ model: m.model, stream: true, ...(counts ? { stream_options: { include_usage: true } } : {}), messages: fit(), ...(desk && m.maker === 'local' ? { reasoning_effort: 'low' } : {}), ...(tools.length ? { tools } : {}) }) }) } catch (e) { if (signal.aborted) throw e; throw Error(`${m.name} did not answer. ${m.maker === 'local' ? 'Check that it is still running.' : 'Check the address and your connection.'}`) }
    if (!r.ok) { let w = await r.text(); try { const j = JSON.parse(w); w = j.error?.message ?? j.error ?? j.message ?? w } catch {} w = String(w).slice(0, 400); if (tight > .3 && /context|too long|maximum.*tokens/i.test(w)) { tight /= 2; continue } if (tools.length && r.status === 400 && /tool|function/i.test(w)) { tools = []; continue } if (counts && r.status === 400 && /stream_options|include_usage/i.test(w)) { counts = false; continue } throw Error(r.status === 401 || r.status === 403 ? `${m.name} refused the key.` : r.status === 429 ? `${m.name} says you have reached its limit. ${w}` : `${m.name}: ${w}`) }
    let text = '', calls = [], buf = '', bad = null, usage = null; const dec = new TextDecoder()
    for await (const part of r.body) { buf += dec.decode(part, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!s.startsWith('data:')) continue; const d = s.slice(5).trim(); if (d === '[DONE]') continue; let j; try { j = JSON.parse(d) } catch { continue } if (j.error) { bad = j.error.message ?? String(j.error); continue } if (j.usage) usage = j.usage; const x = j.choices?.[0]?.delta; if (!x) continue; if (x.content) { text += x.content; words(text, false) } for (const c of x.tool_calls ?? []) { const k = calls[c.index ?? 0] ??= { id: '', name: '', args: '' }; if (c.id) k.id = c.id; if (c.function?.name) k.name = c.function.name; if (c.function?.arguments) k.args += c.function.arguments } } }
    if (usage) used?.(usage)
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

// ---- Codex through its app server (codex app-server): the chat's permission menu holds, and what Codex wants to do comes to you as a yes or no.
// Plan: it reads only. Go, ask before changes: it reads, and every command or edit waits for you. Go, accept edits: it works in the project
// folder and asks for anything beyond it. Go, fully auto: full access, no questions. An older Codex without the app server runs as before (runCodexExec).
const SAFE = { plan: ['read-only', 'never'], default: ['read-only', 'on-request'], acceptEdits: ['workspace-write', 'on-request'], auto: ['danger-full-access', 'never'] }
export function runCodex(o) {
  return runCodexApp(o).catch(e => { if (e.old) return runCodexExec(o); throw e })
}
function runCodexApp({ codex, model, prompt, recoveryPrompt, cwd, mode, session, bridge, signal, ask, step, words, clean, kill, track, began }) {
  const q = JSON.stringify, [sandbox, approvalPolicy] = SAFE[mode] ?? SAFE.default
  const cfg = ['-c', 'approval_policy=' + q(approvalPolicy), ...process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []] /* Windows: the sandbox must be named, or every write fails */
  if (bridge) cfg.push('-c', `mcp_servers.team.command=${q(bridge[0])}`, '-c', `mcp_servers.team.args=${q(bridge.slice(1))}`, '-c', 'mcp_servers.team.tool_timeout_sec=900', '-c', 'mcp_servers.team.default_tools_approval_mode="approve"')
  return new Promise((ok, no) => {
    const p = track(spawn(codex.exe, [...codex.pre, 'app-server', ...cfg, '--listen', 'stdio://'], { cwd, env: clean(), windowsHide: true }))
    let n = 0, id = session, turn = null, last = '', err = '', started = false, over = false; const wait = new Map(), open = new Map(), items = new Map()
    const send = (method, params) => new Promise((res, rej) => { const i = ++n; wait.set(i, { res, rej }); p.stdin.write(q({ jsonrpc: '2.0', id: i, method, params }) + '\n') })
    const reply = (i, result) => p.stdin.write(q({ jsonrpc: '2.0', id: i, result }) + '\n'), refuse = i => p.stdin.write(q({ jsonrpc: '2.0', id: i, error: { code: -32601, message: 'Workstation does not support this request' } }) + '\n')
    const finish = (e, r) => { if (over) return; over = true; clearTimeout(slow); signal.removeEventListener('abort', end); for (const f of open.values()) f(true, ''); kill(p); e ? no(e) : ok(r) }
    const end = () => { if (turn && id) send('turn/interrupt', { threadId: id, turnId: turn }).catch(() => {}); setTimeout(() => finish(Error('stopped')), 1500) }
    signal.addEventListener('abort', end, { once: true })
    const slow = setTimeout(() => { if (!started) { const e = Error('Codex has no app server'); e.old = true; finish(e) } }, 20000) /* an older Codex: run it the old way */
    p.stdin.on('error', () => {}); p.stderr.on('data', d => { err = (err + d).slice(-1500) })
    const what = i => i.type === 'commandExecution' ? ['Bash', { command: i.command }] : i.type === 'fileChange' ? ['Edit', { file_path: (i.changes ?? []).map(c => c.path).join(', ') }] : i.type === 'webSearch' ? ['WebSearch', { query: i.query }] : i.type === 'mcpToolCall' && i.server !== 'team' ? [i.tool ?? 'Tool', {}] : null
    /* a question from Codex: the same card Claude's questions use. Yes for this chat: Codex is told it may for the rest of the session */
    async function asked(m) {
      const pr = m.params ?? {}, it = items.get(pr.itemId) ?? {}
      if (m.method === 'item/commandExecution/requestApproval') { const yes = await ask('Bash', { command: pr.command ?? it.command ?? '', ...(pr.reason ? { why: pr.reason } : {}) }); return reply(m.id, { decision: yes ? 'accept' : 'decline' }) }
      if (m.method === 'item/fileChange/requestApproval') { const yes = await ask('Edit', { file_path: (it.changes ?? []).map(c => c.path).join(', ') || pr.grantRoot || cwd, ...(pr.reason ? { why: pr.reason } : {}) }); return reply(m.id, { decision: yes ? 'accept' : 'decline' }) }
      if (m.method === 'item/permissions/requestApproval') { const yes = await ask('Permissions', { what: pr.reason ?? 'more access than this mode gives', ...pr.permissions }); return reply(m.id, { permissions: yes ? { ...(pr.permissions?.network ? { network: pr.permissions.network } : {}), ...(pr.permissions?.fileSystem ? { fileSystem: pr.permissions.fileSystem } : {}) } : {}, scope: 'turn' }) }
      refuse(m.id)
    }
    readline.createInterface({ input: p.stdout }).on('line', s => { let m; try { m = JSON.parse(s) } catch { return }
      if (m.id != null && !m.method) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.rej(Error(m.error.message ?? 'Codex said no')) : w.res(m.result); return }
      if (m.id != null && m.method) { asked(m).catch(() => refuse(m.id)); return }
      const pr = m.params ?? {}, i = pr.item
      if (m.method === 'item/started' && i) { items.set(i.id, i); const w = what(i); if (w && !open.has(i.id)) open.set(i.id, step(...w)) }
      else if (m.method === 'item/agentMessage/delta') { const t = (items.get(pr.itemId)?.live ?? '') + (pr.delta ?? ''); if (items.has(pr.itemId)) items.get(pr.itemId).live = t; words(t) }
      else if (m.method === 'item/completed' && i) { items.set(i.id, i); const f = open.get(i.id); if (f) { f(!/fail|declin/i.test(i.status ?? '') && !(i.exitCode > 0), i.aggregatedOutput ?? ''); open.set(i.id, () => {}) } if (i.type === 'agentMessage' && i.text) { last = i.text; words(last, true) } }
      else if (m.method === 'turn/completed') { const t = pr.turn ?? {}; if (signal.aborted || /interrupt/i.test(t.status ?? '')) finish(Error('stopped')); else if (/fail/i.test(t.status ?? '') || t.error) finish(Error(t.error?.message ?? 'Codex could not finish that.')); else finish(null, { text: last, id }) }
      else if (m.method === 'error' && pr.willRetry !== true && pr.error?.message) err = pr.error.message })
    p.on('error', e => finish(Error('Codex could not start: ' + e.message))); p.on('close', () => finish(Error(signal.aborted ? 'stopped' : err.trim().split('\n').pop() || 'Codex stopped before it finished.')))
    ;(async () => {
      try { await send('initialize', { clientInfo: { name: 'workstation', title: 'Workstation', version: '1' }, capabilities: null }) } catch (e) { const x = Error('Codex has no app server'); x.old = true; return finish(x) }
      started = true; p.stdin.write(q({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n')
      const how = { cwd, sandbox, approvalPolicy, model }
      let t = null; if (session) t = await send('thread/resume', { threadId: session, ...how }).catch(() => null) /* a thread Codex no longer has: a new one */
      if (!t) { t = await send('thread/start', how); if (session && recoveryPrompt) prompt = recoveryPrompt }
      id = t.thread.id
      if (id) began?.(id)
      const r = await send('turn/start', { threadId: id, model, input: [{ type: 'text', text: prompt, text_elements: [] }] }); turn = r?.turn?.id ?? null
    })().catch(e => finish(Error('Codex: ' + e.message)))
  })
}

// ---- Codex, the old way (codex exec): it cannot ask, so the sandbox alone is the permission
function runCodexExec({ codex, model, prompt, cwd, mode, session, bridge, signal, step, words, clean, kill, track }) {
  const q = JSON.stringify, sandbox = mode === 'plan' ? 'read-only' : mode === 'auto' ? 'danger-full-access' : 'workspace-write'
  /* exec has no way to ask you, so it never asks (approval_policy=never) and the sandbox is the permission: Plan reads only; Ask and Accept edits change files in the
     project folder and nowhere else; Bypass has full access. On Windows the sandbox must be named, or every write (even a read) fails as an unanswered approval */
  const args = [...codex.pre, 'exec', '--json', '--skip-git-repo-check', '-C', cwd, '-s', sandbox, '-c', 'approval_policy="never"', ...process.platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []]
  if (bridge) args.push('-c', `mcp_servers.team.command=${q(bridge[0])}`, '-c', `mcp_servers.team.args=${q(bridge.slice(1))}`, '-c', 'mcp_servers.team.tool_timeout_sec=900', '-c', 'mcp_servers.team.default_tools_approval_mode="approve"')
  if (model) args.push('--model', model)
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

// ---- Grok Build through ACP (grok agent stdio): the chat's permission menu holds, and what Grok wants to do comes to you as a yes or no.
// Plan: plan mode. Go, ask before changes: default, every edit or command waits for you. Go, accept edits: edits in the working folder go through.
// Go, fully auto: always-approve, no questions. Headless grok -p cannot ask, so ACP is the path that keeps the permission menu.
const GROK_PERM = {
  plan: { args: ['--permission-mode', 'plan'], modeId: 'plan', yolo: false, edits: false },
  default: { args: ['--permission-mode', 'default'], modeId: 'default', yolo: false, edits: false },
  acceptEdits: { args: ['--permission-mode', 'acceptEdits'], modeId: 'default', yolo: false, edits: true },
  auto: { args: ['--always-approve'], modeId: 'default', yolo: true, edits: false },
}
export const grokPermission = mode => GROK_PERM[mode] ?? GROK_PERM.default
export const grokLaunch = (mode, model) => [...grokPermission(mode).args, 'agent', '--no-leader', '--model', model || 'grok-4.7', 'stdio']
const grokMeta = u => u?._meta?.['x.ai/tool'] ?? {}
const GROK_BARE = /^(read_file|grep|write|search_replace|glob|list_dir|todo_write|run_terminal_command|search_tool|read|edit|bash)$/i
export function grokTool(u = {}) {
  const meta = grokMeta(u), rawIn = u.rawInput && typeof u.rawInput === 'object' ? u.rawInput : {}, input = { ...rawIn, ...(meta.input ?? {}) }
  const file = input.file_path ?? input.path ?? input.target_file ?? input.targetFile ?? input.filePath ?? input.file ?? input.target_directory ?? input.targetDirectory ?? u.locations?.[0]?.path, command = input.command ?? input.cmd
  const pattern = input.pattern ?? input.query ?? input.regex ?? input.glob_pattern ?? input.glob
  const kind = String(meta.kind ?? u.kind ?? ''), raw = String(meta.name ?? u.title ?? '')
  const name = /todo|plan/.test(kind) || /todo|update.?plan/.test(raw) ? 'Plan' : /write|edit/.test(kind) || /write|edit|search.?replace/.test(raw) ? 'Edit' : /read/.test(kind) || /read/.test(raw) ? 'Read' : /grep/.test(kind) || /grep/.test(raw) || /search/.test(raw) && !/search.?replace|search.?tool/.test(raw) ? 'Search' : /list|glob/.test(kind) || /glob|list/.test(raw) ? 'Glob' : /bash|shell|command|execute/.test(kind) || /bash|shell|command/.test(raw) ? 'Bash' : (meta.label || u.title || meta.name || 'Step')
  const titled = u.title && !GROK_BARE.test(u.title) ? u.title : ''
  return [name, { ...(file ? { file_path: file } : {}), ...(command ? { command } : {}), ...(pattern ? { pattern } : {}), ...(input.todos ? { todos: input.todos } : {}), ...(titled ? { description: titled } : {}) }]
}
export const grokAsk = params => grokTool(params?.toolCall ?? params ?? {})
export function grokAllow(mode, tool, input, cwd) {
  if (mode === 'auto' || tool === 'Plan') return true
  if (mode === 'plan' && /^(Edit|Write|Bash|PowerShell)$/.test(tool)) return false
  if (mode === 'acceptEdits' && /^(Edit|Write)$/.test(tool)) {
    const f = input?.file_path; if (!f || !cwd) return false
    const root = path.resolve(cwd), p = path.resolve(root, f), rel = path.relative(root, p)
    return rel === '' || !rel.startsWith('..') && !path.isAbsolute(rel)
  }
  return null
}
export function grokChunk(update) { return update?.sessionUpdate === 'agent_message_chunk' ? String(update.content?.text ?? '') : '' }
export function grokOption(options, yes) {
  const list = options ?? []
  if (yes) return list.find(o => o.kind === 'allow_once') ?? list.find(o => /^allow/.test(o.kind ?? o.optionId ?? '')) ?? list[0]
  return list.find(o => o.kind === 'reject_once') ?? list.find(o => /^reject/.test(o.kind ?? o.optionId ?? '')) ?? null
}
export function runGrok({ grok, model, prompt, recoveryPrompt, cwd, mode, session, bridge, signal, ask, step, words, clean, kill, track, began }) {
  if (!grok?.exe) return Promise.reject(Error('Grok Build is not installed'))
  const q = JSON.stringify, perm = grokPermission(mode), mcp = bridge ? [{ name: 'team', command: bridge[0], args: bridge.slice(1), env: [] }] : []
  return new Promise((ok, no) => {
    const p = track(spawn(grok.exe, [...grok.pre, ...grokLaunch(mode, model)], { cwd, env: clean(), windowsHide: true }))
    let n = 0, id = session, last = '', live = '', err = '', over = false, replay = false, started = false; const wait = new Map(), open = new Map()
    const send = (method, params) => new Promise((res, rej) => { const i = ++n; wait.set(i, { res, rej }); p.stdin.write(q({ jsonrpc: '2.0', id: i, method, params }) + '\n') })
    const note = (method, params) => p.stdin.write(q({ jsonrpc: '2.0', method, params }) + '\n')
    const reply = (i, result) => p.stdin.write(q({ jsonrpc: '2.0', id: i, result }) + '\n'), refuse = i => p.stdin.write(q({ jsonrpc: '2.0', id: i, error: { code: -32601, message: 'Workstation does not support this request' } }) + '\n')
    const finish = (e, r) => { if (over) return; over = true; clearTimeout(slow); signal.removeEventListener('abort', end); for (const f of open.values()) f(true, ''); kill(p); e ? no(e) : ok(r) }
    const end = () => { if (id) note('session/cancel', { sessionId: id }); setTimeout(() => finish(Error('stopped')), 1500) }
    signal.addEventListener('abort', end, { once: true })
    const slow = setTimeout(() => { if (!started && !over) finish(Error('Grok did not start')) }, 25000)
    p.stdin.on('error', () => {}); p.stderr.on('data', d => { err = (err + d).slice(-1500) })
    async function asked(m) {
      if (m.method !== 'session/request_permission') return refuse(m.id)
      const [tool, input] = grokAsk(m.params), auto = grokAllow(mode, tool, input, cwd)
      const yes = auto === true ? true : auto === false ? false : await ask(tool, input)
      const opt = grokOption(m.params?.options, yes)
      return reply(m.id, opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } })
    }
    const take = u => {
      if (!u || replay) return
      if (u.sessionUpdate === 'agent_message_chunk') { live += grokChunk(u); words(live) }
      else if (u.sessionUpdate === 'tool_call' && u.toolCallId && !open.has(u.toolCallId)) { if (live.trim()) { last = live; words(last, true); live = '' } open.set(u.toolCallId, step(...grokTool(u))) }
      else if (u.sessionUpdate === 'tool_call_update' && u.toolCallId) {
        if (!open.has(u.toolCallId) && u.status !== 'completed' && u.status !== 'failed') open.set(u.toolCallId, step(...grokTool(u)))
        if (/complete|fail|cancel/.test(u.status ?? '')) { const f = open.get(u.toolCallId); if (f) { const out = typeof u.rawOutput === 'string' ? u.rawOutput : u.rawOutput ? JSON.stringify(u.rawOutput) : (u.content ?? []).map(c => c.content?.text ?? c.newText ?? '').join(''); f(!/fail|cancel/.test(u.status ?? ''), out); open.set(u.toolCallId, () => {}) } }
      }
    }
    readline.createInterface({ input: p.stdout }).on('line', s => { let m; try { m = JSON.parse(s) } catch { return }
      if (m.id != null && !m.method) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.rej(Error(m.error.data ? m.error.message + ': ' + m.error.data : m.error.message ?? 'Grok said no')) : w.res(m.result); return }
      if (m.id != null && m.method) { asked(m).catch(() => refuse(m.id)); return }
      if (m.method === 'session/update') take(m.params?.update)
      else if (m.method === 'x.ai/session/update') take(m.params?.update)
    })
    p.on('error', e => finish(Error('Grok could not start: ' + e.message))); p.on('close', () => finish(Error(signal.aborted ? 'stopped' : err.trim().split('\n').pop() || 'Grok stopped before it finished.')))
    ;(async () => {
      await send('initialize', { protocolVersion: 1, clientInfo: { name: 'workstation', title: 'Workstation', version: '1' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }); started = true
      try { await send('authenticate', { methodId: 'cached_token' }) } catch {}
      const how = { cwd, mcpServers: mcp, _meta: { yoloMode: perm.yolo } }
      let t = null
      if (session) { replay = true; t = await send('session/resume', { sessionId: session, ...how }).catch(() => null); replay = false; if (t) id = session }
      if (!t) { t = await send('session/new', how); if (session && recoveryPrompt) prompt = recoveryPrompt; id = t.sessionId }
      if (id) began?.(id)
      if (perm.modeId === 'plan') await send('session/set_mode', { sessionId: id, modeId: 'plan' }).catch(() => {})
      else await send('session/set_mode', { sessionId: id, modeId: 'default' }).catch(() => {})
      if (model) await send('session/set_config_option', { sessionId: id, configId: 'model', value: { value: model } }).catch(() => {})
      const r = await send('session/prompt', { sessionId: id, prompt: [{ type: 'text', text: prompt }] })
      if (live.trim()) { last = live; words(last, true) }
      if (signal.aborted || /cancel/i.test(r?.stopReason ?? '')) finish(Error('stopped'))
      else if (/refus|error/i.test(r?.stopReason ?? '')) finish(Error('Grok could not finish that.'))
      else finish(null, { text: last, id })
    })().catch(e => finish(Error(/logged in|sign in|auth/i.test(e.message) ? 'Grok needs you to sign in.' : 'Grok: ' + e.message)))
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
