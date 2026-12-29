// The desktop's side of ask-desktop.mjs: holds each question from a Claude Code chat until a button is pressed here, or it is answered elsewhere.
import net from 'node:net'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { grants, denial, canKeep, ruleText, PLAN_MODES } from './controls.mjs'
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(b); return a.length === b.length && crypto.timingSafeEqual(a, b) }
export function approvals({ data, wanted, added, gone }) {
  const dir = path.join(data, 'doors'), file = path.join(dir, process.pid + '.json'), pipe = '\\\\.\\pipe\\workstation-ask-' + crypto.randomUUID(), token = crypto.randomUUID() + crypto.randomUUID(), held = new Map()
  const server = net.createServer({ allowHalfOpen: true }, s => {
    let b = '', rid = null; s.setEncoding('utf8'); s.on('error', () => {}); s.on('end', () => s.end())
    s.on('data', d => { if (rid) return; b += d; if (b.length > 8e6) return s.destroy(); if (!b.endsWith('\n')) return
      let q; try { q = JSON.parse(b) } catch { return s.destroy() } if (!same(q.token, token)) return s.destroy()
      const a = q.ask; b = ''; if (!wanted() || typeof a?.session_id !== 'string' || typeof a.tool_name !== 'string') return s.end('{"skip":true}')
      const sug = Array.isArray(a.permission_suggestions) ? a.permission_suggestions : []; rid = crypto.randomUUID()
      const h = { s, session: a.session_id, item: { k: 'ask', rid, tool: a.tool_name, input: a.tool_input ?? {}, more: !!sug.length, sug, hook: true, born: Date.now() } }; held.set(rid, h); added(h) })
    s.on('close', () => { const h = held.get(rid); if (h) { held.delete(rid); h.item.done = 'expired'; gone(h) } }) // answered in the Claude app, or no longer needed
  })
  server.on('error', e => console.error('approvals', e.message)); fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) if (!alive(parseInt(f))) fs.rmSync(path.join(dir, f), { force: true })
  server.listen(pipe, () => fs.writeFileSync(file, JSON.stringify({ pipe, token })))
  return {
    of: session => [...held.values()].filter(h => h.session === session).map(h => h.item), list: () => [...held.values()].map(h => ({ session: h.session, tool: h.item.tool })),
    drop() { for (const h of [...held.values()]) h.s.end('{"skip":true}') }, close() { try { fs.rmSync(file, { force: true }) } catch {} },
    // Only what was asked can be allowed: nothing coming from the page may change it, except the answers to a question.
    // a plan's way to go, no with your reason and always allow work here too (controls.mjs)
    answer({ rid, ok, always, input, note, keep, plan }) { const h = held.get(rid); if (!h) return false; held.delete(rid); const i = h.item; i.done = ok ? 'yes' : 'no'; if (input?.answers) i.picked = input.answers
      const said = String(note ?? '').trim(), p = ok ? grants(i, { always, keep, plan }) : null; if (!ok && said) i.note = said.slice(0, 500); if (p && i.tool === 'ExitPlanMode' && PLAN_MODES.includes(plan)) i.chose = plan; else if (p && keep && canKeep(i.sug)) i.kept = ruleText(i.sug)
      const decision = !ok ? { behavior: 'deny', message: said || i.tool === 'ExitPlanMode' ? denial(i, said) : 'The user said no to this, on their desktop.' } : { behavior: 'allow', ...(i.tool === 'AskUserQuestion' || i.tool === 'ExitPlanMode' ? { updatedInput: { ...i.input, ...(input?.answers ? { answers: input.answers } : {}) } } : {}), ...(p?.length ? { updatedPermissions: p } : {}) }
      h.s.end(JSON.stringify({ answer: { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } } })); gone(h); return true }
  }
}
