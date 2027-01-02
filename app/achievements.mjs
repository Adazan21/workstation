// The achievements of each game, from what the launchers already keep on this PC: Steam's stats files and the pages it has shown, and the Xbox app's cache of your own list. Read only: nothing is asked online, nothing is written, and other people's lists are never read.
import fs from 'node:fs'
import path from 'node:path'
import { bin, same } from './games.mjs'

const read = f => { try { return fs.readFileSync(f) } catch { return null } }, sign = f => { try { const s = fs.statSync(f); return s.mtimeMs + ':' + s.size } catch { return '' } }, names = d => { try { return new Set(fs.readdirSync(d)) } catch { return new Set() } }
const breathe = () => new Promise(r => setImmediate(r)) /* a library has hundreds of these files: the engine does its other work in between */
const words = x => typeof x === 'string' ? x : x?.english || Object.entries(x ?? {}).find(([k, v]) => k !== 'token' && v)?.[1] || ''
const PICS = 'https://shared.steamstatic.com/community_assets/images/apps/' /* Steam's public pictures */
const stats = (steam, app, who) => ({ all: path.join(steam, `appcache/stats/UserGameStatsSchema_${app}.bin`), mine: path.join(steam, `appcache/stats/UserGameStats_${who}_${app}.bin`), page: path.join(steam, `userdata/${who}/config/librarycache/${app}.json`) })
/// The totals and the last unlock of a list. total and got can be given: a page of Steam's names only some of them.
const sum = (list, o = {}) => { const last = Math.max(0, ...list.map(a => a.at ?? 0)), score = list.reduce((s, a) => s + (a.score ?? 0), 0); return { got: list.filter(a => a.got).length, total: list.length, ...last ? { last } : {}, ...score ? { score: list.reduce((s, a) => s + (a.got ? a.score ?? 0 : 0), 0), scores: score } : {}, ...o, list } }

/// What Steam's page of a game showed last time: some of its achievements, how many there are, and how many players have each.
function page(file, app) {
  let m; try { m = new Map(JSON.parse(read(file)?.toString('utf8') ?? '[]')) } catch { return null } const d = m.get('achievements')?.data, rate = new Map(), list = new Map(); try { for (const [, l] of JSON.parse(m.get('achievementmap')?.data ?? '[]')) for (const [id, a] of l) if (a.flAchieved > 0) rate.set(id, a.flAchieved) } catch {}
  for (const a of [d?.vecHighlight, d?.vecAchievedHidden, d?.vecUnachieved].flatMap(l => Array.isArray(l) ? l : [])) { if (a.flAchieved > 0) rate.set(a.strID, a.flAchieved); list.set(a.strID, { name: a.strName || a.strID, about: a.strDescription || '', ...a.strImage ? { pic: PICS + app + '/' + a.strImage.split('/').pop() } : {}, got: !!a.bAchieved, ...a.bAchieved && a.rtUnlocked ? { at: a.rtUnlocked * 1000 } : {}, ...a.bHidden && !a.bAchieved ? { secret: true } : {}, ...a.flAchieved > 0 ? { rate: a.flAchieved } : {}, ...!a.bAchieved && a.flMaxProgress > 1 && a.flCurrentProgress > 0 ? { now: a.flCurrentProgress, of: a.flMaxProgress } : {} }) }
  return { rate, list: [...list.values()], total: d?.nTotal || 0, got: d?.nAchieved || 0 }
}
/// One Steam game as one account: { got, total, last, list }, or null when it has none that this PC knows of. part: Steam has not stored the whole list here.
export function steamList(steam, app, who) {
  const f = stats(steam, app, who), all = read(f.all), own = read(f.mine), p = page(f.page, app)
  if (all && (own || !p?.got)) try {
    const defs = Object.values(bin(all, 0, all.length))[0]?.stats ?? {}, mine = own ? bin(own, 0, own.length).cache ?? {} : {}, list = [], byName = new Map(Object.entries(defs).map(([id, s]) => [s.name, [id, s]])), f32 = Buffer.alloc(4)
    /* a number a game counts, such as enemies beaten. Steam stores fractions as their raw bits */
    const count = name => { const [id, s] = byName.get(name) ?? []; if (!s) return 0; const v = mine[id]?.data; if (v == null) return +s.default || 0; if (!/^(FLOAT|AVGRATE|2|3)$/.test(String(s.type))) return v; f32.writeInt32LE(v | 0); return f32.readFloatLE() }
    for (const [id, s] of Object.entries(defs)) for (const [b, a] of Object.entries(s.bits ?? {})) {
      const got = (mine[id]?.data >>> +b & 1) === 1, at = mine[id]?.achievementtimes?.[b], icon = got ? a.display?.icon : a.display?.icon_gray || a.display?.icon, of = +a.progress?.max_val || 0, now = !got && of > 1 ? count(a.progress.value?.operand1) : 0, rate = p?.rate.get(a.name)
      list.push({ name: words(a.display?.name) || a.name, about: words(a.display?.desc), ...icon ? { pic: PICS + app + '/' + icon } : {}, got, ...got && at ? { at: at * 1000 } : {}, ...!got && +a.display?.hidden ? { secret: true } : {}, ...rate ? { rate } : {}, ...now > 0 ? { now: Math.min(now, of), of } : {} })
    }
    return list.length ? sum(list) : null
  } catch { /* a newer format: the page still tells some */ }
  return p?.total ? sum(p.list, { got: p.got, total: p.total, ...p.list.length < p.total ? { part: true } : {} }) : null
}

/// Your own achievements from the Xbox app's cache: title number -> { name, got, total, … }. folder: the app's data folder. Only the person signed in to the app, never the friends it also keeps.
export async function xboxLists(folder) {
  const out = new Map(), dir = path.join(folder, 'LocalCache/AppConfig'), me = [...names(dir)].map(f => /^cache_XboxPcApp_(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).sort((a, b) => fs.statSync(path.join(dir, `cache_XboxPcApp_${b}.json`)).mtimeMs - fs.statSync(path.join(dir, `cache_XboxPcApp_${a}.json`)).mtimeMs)[0]; if (!me) return out
  const file = path.join(folder, 'LocalState/AsyncCache.db'), pattern = 'achievements_' + me + '_*'
  const query = 'select key, value from AsyncCache where key glob ?'
  let rows
  const sql = await import('node:sqlite').catch(() => null)
  if (sql) {
    const db = new sql.DatabaseSync(file, { readOnly: true })
    try { rows = db.prepare(query).all(pattern) } finally { db.close() }
  } else {
    // Node 20 on the shell edition. Use the Windows Python launcher if installed.
    const py = path.join(process.env.SystemRoot || 'C:\\Windows', 'py.exe')
    if (process.platform !== 'win32' || !fs.existsSync(py) || !fs.existsSync(file)) return out
    const { execFile } = await import('node:child_process')
    const { promisify } = await import('node:util')
    const script = `import json, pathlib, sqlite3, sys
db = sqlite3.connect(pathlib.Path(sys.argv[1]).resolve().as_uri() + '?mode=ro', uri=True)
with db:
    print(json.dumps([dict(key=k, value=v.decode() if isinstance(v, bytes) else v) for k,v in db.execute(sys.argv[2], (sys.argv[3],))]))`
    const { stdout } = await promisify(execFile)(py, ['-3', '-I', '-c', script, file, query, pattern],
      { windowsHide: true, timeout: 8000, maxBuffer: 32 * 1024 * 1024 })
    rows = JSON.parse(stdout)
  }
  for (const r of rows) try {
    const l = JSON.parse(r.value); if (!Array.isArray(l) || !l.length) continue
    out.set(r.key.split('_')[2], { name: l[0].title?.name ?? '', ...sum(l.map(a => { const got = !!a.isUnlocked, at = Date.parse(a.timeUnlocked ?? ''), one = a.requirements?.length === 1 ? a.requirements[0] : null, pct = Math.floor(a.percentComplete ?? 0)
      return { name: a.name ?? '', about: (got ? a.description?.unlocked : a.description?.locked) || a.description?.unlocked || '', ...a.imageUrl ? { pic: a.imageUrl + '&w=128&h=128&format=png' } : {}, got, ...got && at > 0 ? { at } : {}, ...a.isSecret && !got ? { secret: true } : {}, ...a.rarity?.currentPercentage > 0 ? { rate: a.rarity.currentPercentage } : {}, ...a.gamerscore ? { score: a.gamerscore } : {}, ...got || !(pct > 0) ? {} : one?.target > 1 ? { now: one.current, of: one.target } : { now: pct, of: 100 } } })) })
  } catch { /* one game that does not read; the rest still do */ }
  return out
}
/// The number Xbox knows an installed game by, from its own MicrosoftGame.config.
const titleOf = dir => { for (const d of ['', 'Content']) { const m = /<TitleId>\s*([0-9a-f]+)\s*</i.exec(read(path.join(dir, d, 'MicrosoftGame.config'))?.toString('utf8') ?? ''); if (m) return String(parseInt(m[1], 16)) } return null }

/// xbox: the Xbox app's data folder (none: Steam's only)
export function achievements({ xbox = null } = {}) {
  const kept = new Map(), titles = new Map(); let X = { sign: '', by: new Map(), named: new Map() }
  async function live() { const s = xbox && sign(path.join(xbox, 'LocalState/AsyncCache.db')); if (!s || s === X.sign) return X; try { const by = await xboxLists(xbox); X = { sign: s, by, named: new Map([...by.values()].map(v => [same(v.name), v])) } } catch { /* the app is writing it, or keeps it another way now: what was read before stays */ } return X }
  const onXbox = g => { for (const v of g.via ?? [g]) if (v.from === 'Xbox' && v.dir) { if (!titles.has(v.dir)) titles.set(v.dir, titleOf(v.dir)); const t = X.by.get(titles.get(v.dir)); if (t) return t } return X.named.get(same(g.name)) ?? null }
  const steamOf = g => (g.via ?? [g]).find(v => v.from === 'Steam')
  /* whoever is signed in to Steam, and Xbox, come before the other accounts; then the one with the most */
  const order = (l, now) => l.sort((a, b) => (a.who != null && a.who !== now) - (b.who != null && b.who !== now) || b.got - a.got || b.total - a.total)
  return {
    /// How far you are in every game: game id -> [{ from, who, got, total, last }], the one to show first in front
    async counts({ steam, games, accounts = [], now }) {
      await live(); const out = {}, S = steam ? names(path.join(steam, 'appcache/stats')) : new Set(), pages = new Map(accounts.map(a => [a.id, steam ? names(path.join(steam, `userdata/${a.id}/config/librarycache`)) : new Set()])); let n = 0
      for (const g of games) { const l = [], v = steam && steamOf(g)
        for (const who of v ? pages.keys() : []) { if (!S.has(`UserGameStats_${who}_${v.app}.bin`) && !pages.get(who).has(v.app + '.json')) continue; const f = stats(steam, v.app, who), key = who + '/' + v.app, s = [f.all, f.mine, f.page].map(sign).join(); let k = kept.get(key); if (k?.s !== s) { const r = steamList(steam, v.app, who); if (r) delete r.list; kept.set(key, k = { s, r }); if (++n % 6 === 0) await breathe() } if (k.r) l.push({ from: 'Steam', who, ...k.r }) }
        const x = onXbox(g); if (x) { const { list: _, name: _n, ...r } = x; l.push({ from: 'Xbox', ...r }) } if (l.length) out[g.id] = order(l, now) }
      return out
    },
    /// Every achievement of one game, for each place that has it
    async of(g, { steam, accounts = [], now }) { await live(); const v = steam && steamOf(g), x = onXbox(g); return order([...v ? accounts.flatMap(a => { const r = steamList(steam, v.app, a.id); return r ? [{ from: 'Steam', who: a.id, ...r }] : [] }) : [], ...x ? [{ from: 'Xbox', ...x }] : []], now) },
  }
}
