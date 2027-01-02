// How much of your Claude plan is used, as Claude Code itself reports it, and when it would run out at this pace.
// Asking sends no message to Claude and uses no tokens; it does start the Claude program for a few seconds, so it is done rarely.
const MIN = 60e3
export function limits({ spawn, load, store, say, now = Date.now }) {
  const kept = load('limits.json', null), box = { list: kept?.list ?? [], at: kept?.at ?? 0, plan: kept?.plan ?? '', hist: (kept?.hist ?? []).filter(h => h[0] > now() - 6 * 36e5) }; let busy = false, tried = 0
  const tell = () => { if (box.list.length) say({ t: 'limits', at: box.at, plan: box.plan, list: box.list.map(x => ({ ...x, ...ahead(x) })) }) }
  // Five hours: the pace of the last 45 minutes, carried forward. A week: the average since it began, because one busy hour says little about days.
  function ahead(x) {
    if (x.resets <= now()) return { pct: 0, over: true }; const run = (speed, full = now() + (100 - x.pct) / speed) => ({ pace: Math.round(speed * 36e5 * 10) / 10, full: full < x.resets ? Math.round(full) : null })
    if (x.span > 864e5) { const gone = now() - (x.resets - x.span); return gone < 12 * 36e5 ? {} : x.pct > 0 ? run(x.pct / gone) : { pace: 0 } }
    const h = box.hist.filter(p => p[1] === x.key && p[3] === x.resets && p[0] > now() - 45 * MIN), a = h[0], b = h.at(-1); if (!a || b[0] - a[0] < 8 * MIN) return {}
    const speed = (b[2] - a[2]) / (b[0] - a[0]); return speed <= 0 ? { pace: 0 } : run(speed)
  }
  function put(rows, plan) {
    for (const x of rows) { if (!Number.isFinite(x.pct) || !x.resets) continue; const old = box.list.find(o => o.key === x.key), last = box.hist.findLast(h => h[1] === x.key); if (old) { if (x.rough && old.resets === x.resets && Math.abs(old.pct - x.pct) < 1) continue; Object.assign(old, x) } else box.list.push({ name: x.key, ...x }); if (!last || last[2] !== x.pct || last[3] !== x.resets || now() - last[0] > 4 * MIN) box.hist.push([now(), x.key, x.pct, x.resets]) }
    if (box.hist.length > 600) box.hist.splice(0, box.hist.length - 600); if (plan) box.plan = plan; box.at = now(); store('limits.json', box); tell()
  }
  const when = v => typeof v === 'number' ? v * 1000 : Date.parse(v)
  return {
    tell, view: () => box,
    // Comes along with every answer Claude gives here, rounded to whole percents.
    heard(i) { const w = i.unifiedWindows ?? {}; put(['five_hour', 'seven_day'].filter(k => w[k]).map(k => ({ key: k, pct: Math.round(w[k].utilization * 1000) / 10, resets: when(w[k].resetsAt), rough: true, ...(k === 'five_hour' ? { name: 'Five hours', span: 5 * 36e5 } : { name: 'This week', span: 7 * 864e5 }) }))) },
    // Asked for directly, at most every four minutes unless you press the button.
    ask(force) {
      if (busy || now() - tried < (force ? 20e3 : 4 * MIN)) return; busy = true; tried = now(); const p = spawn(); let b = '', got = false; const t = setTimeout(() => p.kill(), 40e3)
      p.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { let e; try { e = JSON.parse(b.slice(0, i)) } catch {} b = b.slice(i + 1); if (e?.type !== 'control_response') continue; got = true; const r = e.response?.response, L = r?.rate_limits
        const rows = L?.limits?.length ? L.limits.map(x => ({ key: x.kind === 'session' ? 'five_hour' : x.kind === 'weekly_all' ? 'seven_day' : 'week_' + (x.scope_key ?? x.scope?.model?.display_name ?? x.kind), name: x.kind === 'session' ? 'Five hours' : x.kind === 'weekly_all' ? 'This week' : `${x.scope?.model?.display_name ?? 'Other'} this week`, pct: x.percent_precise ?? x.percent, resets: when(x.resets_at), span: x.group === 'session' ? 5 * 36e5 : 7 * 864e5 })) : []
        if (rows.length) { box.list = box.list.filter(o => rows.some(x => x.key === o.key)); put(rows, r.subscription_type) } p.stdin.end() } })
      const end = () => { clearTimeout(t); busy = false }; p.stdin.on('error', () => {}); p.stderr?.resume(); p.on('error', end); p.on('close', end)
      p.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage' } }) + '\n')
    },
  }
}
// Words as they arrive, counted before the final figure is in. The guess of letters per token corrects itself after every message.
export function flowing(say) {
  const on = new Map(); let ratio = 2.9, due = null, seen = {}
  const send = () => { due = null; const l = {}; let n = 0; for (const [c, f] of on) { if (f.end && (seen[f.id] >= f.n || Date.now() - f.end > 15e3)) { on.delete(c); continue } const ask = seen[f.id] != null ? 0 : (f.ask ?? 0), x = ask + Math.max(0, Math.round(f.n) - (seen[f.id] ?? 0)); n += x; l[c] = { x, now: f.end ? 0 : Math.round(f.n), ask: f.ask, on: !f.end } } say({ t: 'flow', n, by: l }); if (on.size) due = setTimeout(send, [...on.values()].some(f => !f.end) ? 160 : 1200) }
  const go = () => { due ??= setTimeout(send, 90) }
  return {
    seen(s) { seen = s; if (on.size) go() },
    event(chat, e) {
      if (e.type === 'message_start') { const u = e.message?.usage ?? {}; on.set(chat, { id: e.message?.id, n: 1, chars: 0, ask: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) }); return go() }
      const f = on.get(chat); if (!f) return
      if (e.type === 'content_block_delta') { const d = e.delta ?? {}, k = (d.text ?? d.thinking ?? d.partial_json ?? '').length; if (k) { f.chars += k; f.n = Math.max(f.n, f.chars / ratio); go() } }
      else if (e.type === 'message_delta' && e.usage?.output_tokens) { const real = e.usage.output_tokens, hid = e.usage.output_tokens_details?.thinking_tokens ?? 0; if (real > 60 && !hid) ratio = ratio * .7 + Math.min(6, Math.max(2, f.chars / real)) * .3; f.n = real; f.end = Date.now(); go() }
      else if (e.type === 'message_stop') f.end ??= Date.now()
    },
    think(chat, n) { const f = on.get(chat); if (f && !f.end && n > f.n) { f.n = n; go() } }, // Claude Code's own estimate while it thinks
    stop(chat) { const f = on.get(chat); if (f) { f.end ??= Date.now(); go() } },
  }
}
