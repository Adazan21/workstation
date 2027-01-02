// Lets Claude, Codex or Grok, when leading, call the other AIs. Speaks MCP on its own input and output, and passes each request to the desktop's
// engine through a private named pipe. The file named on the command line holds the pipe's name and a secret for this one conversation.
import net from 'node:net'
import fs from 'node:fs'
import readline from 'node:readline'
const { pipe, token } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
const ask = q => new Promise((ok, no) => { const s = net.connect(pipe); let b = ''; s.setEncoding('utf8'); s.on('connect', () => s.write(JSON.stringify({ token, ...q }) + '\n')); s.on('data', d => { b += d }); s.on('end', () => { try { ok(JSON.parse(b)) } catch { no(Error('The desktop did not answer.')) } }); s.on('error', no) })
readline.createInterface({ input: process.stdin }).on('line', async l => {
  let m; try { m = JSON.parse(l) } catch { return } if (m.id === undefined) return
  try {
    if (m.method === 'initialize') return out({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'team', version: '1.0.0' } } })
    if (m.method === 'ping') return out({ id: m.id, result: {} })
    if (m.method === 'tools/list') { const l = (await ask({ list: true })).tools ?? []; return out({ id: m.id, result: { tools: l.map(({ function: f }) => ({ name: f.name, description: f.description, inputSchema: f.parameters })) } }) }
    if (m.method === 'tools/call') { const r = await ask({ ...m.params.arguments, call: m.params.name }); return out({ id: m.id, result: { content: [{ type: 'text', text: String(r.text ?? '') }, ...(r.image ? [{ type: 'image', data: r.image.data ?? r.image, mimeType: r.image.type ?? 'image/png' }] : []) /* studio: a tool may answer with a picture */], isError: !!r.bad } }) }
    out({ id: m.id, error: { code: -32601, message: 'Unknown method' } })
  } catch (e) { out({ id: m.id, error: { code: -32603, message: e.message } }) }
}).on('close', () => process.exit(0))
