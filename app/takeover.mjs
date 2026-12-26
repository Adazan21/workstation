// Takes a conversation over from the Claude app, so that what you type on the desktop is typed by you and not passed on by a messenger.
// Only a chat that the app itself hosts, that is idle at this moment, and only its own process. The conversation lives in its file and carries on from there.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const SESSIONS = path.join(os.homedir(), '.claude', 'sessions'), alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

/// why this chat cannot be taken now, or null
export const keeps = row => !row?.host || !row.pid ? 'elsewhere' : row.status !== 'idle' ? 'busy' : null

/// ends the app's process for it. True once it is gone
export function release(row, { dir = SESSIONS, exe = 'claude.exe' } = {}) {
  let now; try { now = JSON.parse(fs.readFileSync(path.join(dir, row.pid + '.json'), 'utf8')) } catch { return false }
  // what the list said may be seconds old: ask the file again, and make sure the number still belongs to Claude
  if (now.pid !== row.pid || now.sessionId !== row.key || now.hostSessionId !== row.host || (now.status ?? 'idle') !== 'idle') return false
  try { if (!execFileSync('tasklist', ['/FI', 'PID eq ' + row.pid, '/NH', '/FO', 'CSV'], { windowsHide: true, encoding: 'utf8', timeout: 4000 }).toLowerCase().startsWith(`"${exe}"`)) return false; execFileSync('taskkill', ['/PID', String(row.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }) } catch {}
  for (const end = Date.now() + 2000; Date.now() < end && alive(row.pid);) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
  return !alive(row.pid)
}

/// what Claude was allowed to do there, so nothing changes with the move
export const modeIn = tail => [...tail.matchAll(/"permissionMode":"(\w+)"/g)].at(-1)?.[1] ?? null
