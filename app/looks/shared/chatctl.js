// Chat controls on the screen: the header's mode, model and effort for one chat, and the answers on a card from Claude:
// a plan's three ways to go or more planning with notes, no with a reason, and always allow. The engine side is app/controls.mjs.
import { el, engine, on, md } from './link.js'
const PLAN = [['default', 'Go, ask before changes', 'Claude starts, and asks before each change'], ['acceptEdits', 'Go, accept edits', 'Claude starts, and edits files without asking'], ['auto', 'Go, fully auto', 'Claude starts and just does it. It asks only when something looks risky.']]
const AFTER = { default: 'Claude asks before changes.', acceptEdits: 'Claude edits files freely.', auto: 'Claude goes fully auto.' }
const fam = id => /opus|sonnet|haiku|fable|codex|grok/.exec(id ?? '')?.[0] ?? 'other'
const rules = sug => (sug ?? []).filter(s => s?.type === 'addRules' && s.behavior === 'allow').flatMap(s => s.rules ?? [])
const said = r => r.ruleContent ? (/^(Bash|PowerShell)$/.test(r.toolName) ? r.ruleContent.replace(/ ?\*$/, ' …') : `${r.toolName}(${r.ruleContent})`) : r.toolName

export function chatControls({ S, act, effortSel, modeSel, setMode }) {
  const all = () => S.team?.models ?? [], speakers = () => all().filter(m => m.kind === 'claude' || m.kind === 'codex' || m.kind === 'grok'), get = id => all().find(m => m.id === id), nm = m => m.kind === 'claude' ? m.name.replace(/^Claude /, '') : m.name
  // the AI this chat's next message goes to, as the engine picks it: the one picked for this chat, else your lead. While it works, the one working;
  // a chat open in the Claude app, the Claude it runs on there.
  const claudeOf = x => { const f = /opus|sonnet|haiku|fable/.exec(x ?? '')?.[0]; return f ? 'claude-' + f : null }
  const modelOf = c => c.chosen ?? (c.see ? claudeOf(S.snap?.sessions?.find(s => s.key === c.session)?.model) ?? 'claude-opus' : c.busy && c.now ? c.now : S.team?.lead ?? c.lead ?? 'claude-opus')
  const levels = c => get(modelOf(c))?.kind === 'claude' ? S.can.models?.[get(modelOf(c))?.model] ?? S.can.efforts ?? [] : []
  const want = c => [c.id, !!c.see, c.see ? S.mode : c.mode, modelOf(c), (c.see ? S.prefs?.effort : c.effort) ?? '', levels(c), speakers().map(m => m.id + m.ready).join()]
  let box = null, at = [], id = null, note = null, fade = 0
  // what the header shows, rebuilt only when the chat itself changed (Claude left plan mode, another model, other effort levels); your own moves are already on screen
  function fill(c) { at = want(c); id = c.id; const list = levels(c)
    box.replaceChildren(...[modeSel(c.see ? S.mode : c.mode, /* every AI here keeps to it: Claude, Codex and Grok ask or plan as it says */ m => { setMode(m); at[2] = m; if (!c.see) engine({ t: 'chat.mode', id: c.id, mode: m }) }), pill(c), note, list.length > 0 && effortSel(c.see ? S.prefs?.effort : c.effort, v => { S.prefs = { ...S.prefs, effort: v }; at[4] = v ?? ''; engine({ t: 'prefs', prefs: { effort: v } }); if (!c.see) engine({ t: 'chat.effort', id: c.id, effort: v }) }, list)].filter(Boolean)) }
  // a small glass pill: which AI answers in this chat. New chats keep starting with your lead, or with the model tab you are on.
  function pill(c) { const now = modelOf(c), list = speakers(); if (!list.length) return null; const here = list.some(m => m.id === now)
    return el('select', { class: 'model fam-' + fam(now), 'aria-label': 'Model for this chat', title: 'Which AI answers in this chat. New chats still start with your lead.', onchange: e => { const v = e.target.value; if (v && v !== modelOf(c)) engine({ t: 'chat.model', id: c.id, model: v }) } },
      !here && el('option', { value: '', selected: true }, get(now)?.name ?? 'Another AI'), list.map(m => el('option', { value: m.id, selected: m.id === now, disabled: !m.ready }, nm(m)))) }
  const top = c => { box = el('span', { class: 'ctl' }); note = el('small', { class: 'mnote', 'aria-live': 'polite' }); fill(c); return box }
  const sync = c => { if (box?.isConnected && c && c.id === id && JSON.stringify(want(c)) !== JSON.stringify(at)) fill(c) }
  const again = () => sync(S.chats.get(id))
  on('team', () => setTimeout(again)); on('can', () => setTimeout(again)); on('engine', () => setTimeout(again))
  on('chat.model', m => { if (m.id !== id || !note) return; const n = m.name?.replace(/^Claude /, '') ?? 'It'; note.textContent = m.now ? 'Switched to ' + n : n + ' from your next message'; note.classList.add('on'); clearTimeout(fade); fade = setTimeout(() => note.classList.remove('on'), 4200) })
  on('chat.show', m => { if (m.id) id = m.id })

  // the reason Claude Code gave, small and dim, when it says more than the card already shows
  function why(i) { const inp = i.input ?? {}, t = String(i.why || i.said || '').trim(), f = String(inp.file_path ?? inp.notebook_path ?? '').replace(/\\/g, '/'); if (!t || t === inp.description || f && f.endsWith(t.replace(/\\/g, '/'))) return null; return el('div', { class: 'askwhy' }, t) }
  // Allow · Allow for this conversation · Always allow · No · No, and say why…
  function btns(i, c, send) {
    const reason = el('input', { type: 'text', class: 'reason', maxLength: 500, placeholder: 'Why not, or what should it do instead?', 'aria-label': 'Why not', autocomplete: 'off' })
    const row = el('div', { class: 'btns' }), form = el('form', { class: 'saywhy', hidden: true, onsubmit: e => { e.preventDefault(); e.stopPropagation(); send(false, { note: reason.value.trim() }) } }, reason, el('button', { class: 'btn main', type: 'submit' }, 'Send'), el('button', { class: 'btn', type: 'button', onclick: e => { e.stopPropagation(); swap(false) } }, 'Back'))
    const swap = open => { row.hidden = open; form.hidden = !open; if (open) reason.focus(); else row.querySelector('.btn')?.focus() }; reason.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); swap(false) } }
    const r = rules(i.sug), keep = r.length > 0 && !i.who && act('Always allow', () => send(true, { keep: true }), 'keep'); if (keep) keep.title = 'Never ask again for ' + r.map(said).join(', ') + ', in any folder. Saved in your Claude settings.'
    row.append(...[act('Allow', () => send(true), 'main'), i.more && act('Allow for this conversation', () => send(true, { always: true })), keep, act('No', () => send(false)), !i.who && act('No, and say why…', () => swap(true), 'quiet')].filter(Boolean))
    return [row, form]
  }
  // a plan: three ways to go (asking first is the usual one), or keep planning with notes that go back to Claude
  function plan(i, c, send, who) {
    const inp = i.input ?? {}, notes = el('textarea', { rows: 2, maxLength: 2000, placeholder: 'What should change? You can leave this empty.', 'aria-label': 'Notes for Claude' })
    const go = el('div', { class: 'btns go' }, PLAN.filter(([k]) => k !== 'auto' || i.auto).map(([k, t, tip], n) => { const b = act(t, () => send(true, { plan: k }), n ? '' : 'main'); b.title = tip; return b }), act('Keep planning', () => swap(true), 'quiet'))
    const more = el('form', { class: 'keepplan', hidden: true, onsubmit: e => { e.preventDefault(); e.stopPropagation(); send(false, { note: notes.value.trim() }) } }, notes, el('div', { class: 'btns' }, el('button', { class: 'btn main', type: 'submit' }, 'Send back to Claude'), el('button', { class: 'btn', type: 'button', onclick: e => { e.stopPropagation(); swap(false) } }, 'Back')))
    const swap = open => { go.hidden = open; more.hidden = !open; if (open) notes.focus(); else go.querySelector('.btn')?.focus() }; notes.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); swap(false) } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); more.requestSubmit() } }
    return el('div', { class: 'askcard plancard' }, el('h4', {}, `${who} has a plan`), why(i), inp.plan ? el('div', { class: 'planbody' }, md(inp.plan)) : el('div', { class: 'muted' }, 'It is ready to start.'), go, more)
  }
  // what was answered, said plainly once the card is done
  function done(i) {
    const q = t => '“' + t + '”', t = i.chose ? 'Plan approved. ' + (AFTER[i.chose] ?? '') : i.tool === 'ExitPlanMode' && i.done === 'no' ? 'You asked for more planning' + (i.note ? ': ' + q(i.note) : '.') : i.note && i.done === 'no' ? `You said no to ${i.tool}: ${q(i.note)}` : i.kept ? 'Always allowed: ' + i.kept.split(', ').map(k => k.replace(/^(Bash|PowerShell)\((.*?) ?\*?\)$/, '$2 …')).join(', ') : null
    return t ? el('div', { class: 'askcard done' + (i.chose ? ' went' : '') }, t) : null
  }
  // the card, when it is one of these; otherwise app.js draws it as before
  const card = (i, c, send, who) => i.done ? done(i) : i.tool === 'ExitPlanMode' ? plan(i, c, send, who) : null
  return { top, sync, card, why, btns, modelOf }
}
