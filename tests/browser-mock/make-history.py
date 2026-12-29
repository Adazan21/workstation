# Makes tests/browser-mock/history.sqlite: a small stand-in for Chrome's History file, with Chrome's own schema for meta, urls and visits,
# for tests/browser-import-test.mjs (which never needs Python). Run it once: python tests/browser-mock/make-history.py
# 1 KB pages so the tables have interior pages, a 5000-character URL so a row spills onto overflow pages, and rows deleted at the end so the
# file has free pages. No VACUUM: the free pages are part of the test. Everything is fixed (no clock, no randomness), so the numbers it prints
# are the ones the test expects.
import os, sqlite3

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'history.sqlite')
T0 = 1796083200  # 2026-12-01 00:00:00 UTC, in seconds
chrome = lambda s: (s + 11644473600) * 1000000  # Chrome time: microseconds since 1601-01-01 UTC
HOSTS = ['www.youtube.com', 'youtube.com', 'github.com', 'www.bbc.co.uk', 'en.wikipedia.org', 'mail.example.com', 'news.ycombinator.com',
         'www.reddit.com', 'docs.python.org', 'developer.mozilla.org', 'maps.example.org', 'shop.example.net', 'music.example.com',
         'weather.example.co.uk', 'forum.example.org']
HEAVY = {'www.youtube.com': 400, 'youtube.com': 380, 'github.com': 300}
LONG = 'https://long.example/search?q='
LONG += 'x' * (5000 - len(LONG))

def row(i):
    host = HOSTS[i % len(HOSTS)]
    url, title = 'https://%s/page/%d' % (host, i), 'Page %d on %s' % (i, host)
    visits, hidden = 1 + (i * 7) % 23 + max(0, HEAVY.get(host, 0) - i), 0
    if i % 50 == 7: url, title = 'chrome://settings/%d' % i, 'Settings'
    elif i % 50 == 17: url, title = 'file:///C:/Users/me/Documents/notes-%d.txt' % i, 'notes-%d.txt' % i
    elif i % 50 == 27: url, title = 'brave://rewards/%d' % i, 'Rewards'
    elif i % 37 == 11: url, hidden = 'https://%s/hidden/%d' % (host, i), 1
    elif i % 45 == 3: visits = 0
    if i == 100: url, title = 'https://cafe.example/menu', 'Café — menu'
    if i == 101: url, title = 'https://emoji.example/', 'Ünïcödé ☕ 😀 test'
    if i == 200: url, title, visits = LONG, 'A very long address', 50
    return (url, title, visits, (i % 5) if i % 3 == 0 else 0, chrome(T0 - i * 3600 - i % 60), hidden)

if os.path.exists(OUT): os.remove(OUT)
db = sqlite3.connect(OUT, isolation_level=None)
db.execute('PRAGMA page_size=1024')
db.executescript('''
CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
CREATE TABLE urls(id INTEGER PRIMARY KEY AUTOINCREMENT,url LONGVARCHAR,title LONGVARCHAR,visit_count INTEGER DEFAULT 0 NOT NULL,typed_count INTEGER DEFAULT 0 NOT NULL,last_visit_time INTEGER NOT NULL,hidden INTEGER DEFAULT 0 NOT NULL);
CREATE INDEX urls_url_index ON urls (url);
CREATE TABLE visits(id INTEGER PRIMARY KEY AUTOINCREMENT,url INTEGER NOT NULL,visit_time INTEGER NOT NULL,from_visit INTEGER,external_referrer_url TEXT,transition INTEGER DEFAULT 0 NOT NULL,segment_id INTEGER,visit_duration INTEGER DEFAULT 0 NOT NULL,incremented_omnibox_typed_score BOOLEAN DEFAULT FALSE NOT NULL,opener_visit INTEGER,originator_cache_guid TEXT,originator_visit_id INTEGER,originator_from_visit INTEGER,originator_opener_visit INTEGER,is_known_to_sync BOOLEAN DEFAULT FALSE NOT NULL,consider_for_ntp_most_visited BOOLEAN DEFAULT FALSE NOT NULL,visited_link_id INTEGER DEFAULT 0 NOT NULL,app_id TEXT);
CREATE INDEX visits_url_index ON visits (url);
''')
db.execute('BEGIN')
db.executemany('INSERT INTO meta VALUES (?, ?)', [('mmap_status', '-1'), ('version', '70'), ('last_compatible_version', '16'), ('early_expiration_threshold', str(chrome(T0 - 90 * 86400)))])
for i in range(400):
    u = db.execute('INSERT INTO urls (url, title, visit_count, typed_count, last_visit_time, hidden) VALUES (?, ?, ?, ?, ?, ?)', row(i)).lastrowid
    for k in range(min(row(i)[2], 2)):
        db.execute('INSERT INTO visits (url, visit_time, transition, visit_duration) VALUES (?, ?, ?, ?)', (u, row(i)[4] - k * 60000000, 0x30000001 if k else 0x30000000, 1000000 * (k + 1)))
db.execute('COMMIT')
db.execute('DELETE FROM visits WHERE url BETWEEN 301 AND 360')
db.execute('DELETE FROM urls WHERE id BETWEEN 301 AND 360')
db.execute('DELETE FROM urls WHERE id % 97 = 0')

q = lambda s: db.execute(s).fetchone()[0]
tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY rowid")]
print('tables', ' '.join(tables))
for t in tables: print(t, q('SELECT count(*) FROM "%s"' % t))
print('web', q("SELECT count(*) FROM urls WHERE (url LIKE 'http://%' OR url LIKE 'https://%') AND hidden = 0 AND visit_count > 0"))
print('cafe', db.execute("SELECT id, last_visit_time FROM urls WHERE url = 'https://cafe.example/menu'").fetchone())
print('long', q("SELECT length(url) FROM urls WHERE url LIKE 'https://long.example/%'"))
print('most', db.execute('SELECT url, visit_count FROM urls WHERE hidden = 0 AND visit_count > 0 ORDER BY visit_count DESC, last_visit_time DESC LIMIT 1').fetchone())
print('pages', q('PRAGMA page_count'), 'free', q('PRAGMA freelist_count'))
db.close()
print('bytes', os.path.getsize(OUT))
