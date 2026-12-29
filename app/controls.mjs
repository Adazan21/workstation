// Chat controls: the permission mode as Claude Code itself reports it, the answers on a card (a plan's ways to go, no with a reason, always allow),
// the model one chat uses, and the Windows notes for a chat that is done or needs you.
// What Claude Code does, as checked against version 2.1.353 with stream-json:
//   system/init and system/status carry permissionMode, the mode now in effect; status comes each time it changes (a plan approved, set_permission_mode, the phone).
//   set_permission_mode answers { mode } (the mode now in effect, which can differ from the one asked for), set_model answers { model } (the full name) and holds from the next turn.
//   ExitPlanMode's can_use_tool is answered with an allow whose updatedPermissions hold { type: 'setMode', mode, destination: 'session' }; an allow naming no mode goes back to
//   the mode from before the plan, or to default. auto_mode_offered: true says auto mode can be entered from there. A deny's message reaches Claude, which then revises.
//   permission_suggestions offer addRules (to localSettings), addDirectories and setMode (to session); an addRules sent back with destination localSettings is saved for this project.
export const LABEL = { default: 'Go, ask before changes', acceptEdits: 'Go, accept edits', auto: 'Go, fully auto' }, PLAN_MODES = Object.keys(LABEL)
const DOES = { default: 'Claude asks before changes.', acceptEdits: 'Claude edits files freely.', auto: 'Claude just does it and asks if risky.', plan: 'Claude only plans.' }
const NAME = { default: 'Asking first', acceptEdits: 'Accepting edits', auto: 'Fully auto', plan: 'Plans only' }

// the mode Claude Code says is in effect now. It is kept on the chat (and so saved), so the header and the next start of its process agree with Claude.
// l.want is a mode the person just chose; when Claude Code ends up in another one (fully auto is not open to everyone), a note says so.
export function heardMode(c, l, e, modes) {
  const m = e?.type === 'system' && (e.subtype === 'init' || e.subtype === 'status') ? e.permissionMode : null; if (typeof m !== 'string' || !modes.includes(m)) return null
  const want = e.subtype === 'status' ? l.want : null; l.want = null /* a choice is answered by the next word on the mode, never later */; if (c.mode === m && !(want && want !== m)) return null
  c.mode = m; return { note: want && want !== m ? `${NAME[want] ?? want} is not available in this chat. ${DOES[m]}` : null }
}

// "Always allow": the rules Claude Code offered, saved where Claude Code itself saves them: this folder's own private settings (localSettings, .claude/settings.local.json, kept out of git), so they hold for every chat in this project and nowhere else.
// A project's own settings file would land in the project (and its git), and Claude Code ignores it in a folder it was never trusted in. Folders it offered stay for
// this conversation only, and a change of mode is left out: always allowing one thing never changes how the whole chat works.
export const forever = sug => (Array.isArray(sug) ? sug : []).filter(s => s && typeof s === 'object' && s.type !== 'setMode').map(s => ({ ...s, destination: s.type === 'addRules' || s.type === 'replaceRules' ? 'localSettings' : 'session' }))
export const canKeep = sug => Array.isArray(sug) && sug.some(s => s?.type === 'addRules' && s.behavior === 'allow' && s.rules?.length)
export const ruleText = sug => (Array.isArray(sug) ? sug : []).filter(s => s?.type === 'addRules').flatMap(s => s.rules ?? []).map(r => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName).join(', ')

// a no: your reason goes to Claude word for word; on a plan it means keep planning, with your notes
export function denial(i, note) {
  note = String(note ?? '').trim().slice(0, 2000)
  if (i.tool === 'ExitPlanMode') return note ? 'Keep planning, do not start yet. The person wants these changes to the plan: ' + note : 'Keep planning, do not start yet. Ask the person what they would like changed.'
  return note ? 'The person said no to this. Their reason: ' + note : 'The user said no to this.'
}
// a yes: a plan's way to go becomes the chat's mode; "for this conversation" and "always" add what Claude Code offered
export function grants(i, { always, keep, plan }) {
  if (i.tool === 'ExitPlanMode' && PLAN_MODES.includes(plan)) return [{ type: 'setMode', mode: plan, destination: 'session' }]
  if (keep && canKeep(i.sug)) return forever(i.sug)
  return always && i.sug?.length ? i.sug.map(s => ({ ...s, destination: 'session' })) : null
}
// what goes back on Claude Code's own question; what was chosen stays on the card
export function reply(i, { ok, always, keep, input, note, plan }) {
  const said = String(note ?? '').trim().slice(0, 500)
  if (!ok) { if (said) i.note = said; return { behavior: 'deny', message: denial(i, note) } }
  const p = grants(i, { always, keep, plan }); if (i.tool === 'ExitPlanMode' && PLAN_MODES.includes(plan)) i.chose = plan; else if (keep && canKeep(i.sug)) i.kept = ruleText(i.sug)
  return { behavior: 'allow', updatedInput: input ?? i.input, ...(p?.length ? { updatedPermissions: p } : {}) }
}

// the model one chat uses: a Claude model from your team, picked in its header. Your lead stays the one new chats start with.
export const modelFor = (c, team) => { const m = c?.chosen ? team.get(c.chosen) : null; return m?.kind === 'claude' ? m : null }
export const effortsOf = (can, m) => Array.isArray(can?.models?.[m?.model]) ? can.models[m.model] : null

// Windows notes: the engine says when a chat is done or needs you; the desktop program shows it only while you are not looking at the desktop (src/Notify.cs).
// At most one per chat per run: after a note, the next waits until you act in that chat (send, answer). Stopping it yourself never brings one.
// Chats from the Claude app, Tiffany's spoken ones and spare-time tasks bring none. prefs.notify: false switches them off.
export function nudger({ say, prefs, chat }) {
  const was = new Map(), run = new Map(), told = new Map()
  const words = s => String(s ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_#`>|]/g, '').replace(/\s+/g, ' ').trim()
  return {
    tap(o) {
      if (o?.t !== 'chat.meta' || !o.chat?.id) return; const m = o.chat, p = was.get(m.id); was.set(m.id, { busy: !!m.busy, needs: !!m.needs })
      if (m.busy && !p?.busy) run.set(m.id, (run.get(m.id) ?? 0) + 1); if (!p || m.see) return
      const c = chat(m.id); if (!c || c.voice || c.spare || c.see || prefs()?.notify === false) return
      const last = c.items?.at(-1), stuck = !m.busy && (last?.k === 'err' || last?.k === 'signin'), kind = m.needs && !p.needs ? 'needs' : p.busy && !m.busy && !m.needs ? stuck ? 'stuck' : 'done' : null
      const r = run.get(m.id) ?? 0; if (!kind || told.has(m.id) && told.get(m.id) === r) return; told.set(m.id, r)
      const text = kind === 'needs' ? 'Waiting for your answer. Click to open it.' : kind === 'stuck' ? 'It stopped with a problem. Click to see it.' : words(m.last).slice(0, 180) || 'Click to open it.'
      say({ t: 'notify', id: m.id, kind, title: String(m.title || 'A chat').slice(0, 80), text })
    },
    // you did something in that chat: the next note for it may come. Stop means you are there and want it to end: none for that run.
    acted(id, stopped) { if (typeof id !== 'string') return; if (stopped) told.set(id, run.get(id) ?? 0); else told.delete(id) },
  }
}
