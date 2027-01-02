# Makes the stand-in Xbox app caches for tests/games-test.mjs: made-up games, a made-up PC Game Pass and a made-up player. Run with: py -3 -I make-mock.py
# app: 4 KB pages, UTF-8, the pass active. ended: 1 KB pages, UTF-16, the pass over. Rows long enough to run onto overflow pages, and enough of them for interior pages.
import json, os, sqlite3, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ME, FRIEND = '2535400000000001', '2535400000000002'; NOW = 1798000000000; FAR = 4102444800000
def art(n): return [{'uri': f'https://store-images.s-microsoft.com/image/apps.{n}.poster', 'width': 720, 'height': 1080, 'purpose': 'POSTER'}, {'uri': f'https://store-images.s-microsoft.com/image/apps.{n}.hero', 'width': 1920, 'height': 1080, 'purpose': 'SUPERHEROART'}, {'uri': f'https://store-images.s-microsoft.com/image/apps.{n}.logo', 'width': 300, 'height': 300, 'purpose': 'LOGO'}, {'uri': 'https://evil.example/x.png', 'purpose': 'POSTER'}]
def product(sid, title, pfn, tid, kind='GAME', pc=True, long=3000):
    return {'type': 2, 'data': {'productKind': kind, 'shortDescription': ('A made-up game for the checks. ' * 200)[:long], 'alternateIds': [{'idType': 'XBOXTITLEID', 'id': tid}, {'idType': 'PACKAGEFAMILYNAME', 'id': pfn}], 'title': title, 'availablePlatforms': ['PC'] if pc else ['XboxSeriesX'], 'artwork': art(sid), 'StoreId': sid}, 'lastFetchedMS': NOW, 'cacheTimeInMS': 86400000}
GAMES = [('9NAAAAAAAAA1', 'Lamp Quest', 'Maker.LampQuest_abc', '1001'), ('9NAAAAAAAAA2', 'Sky Garden', 'Maker.SkyGarden_abc', '1002'), ('9NAAAAAAAAA3', 'Rain Town', 'Maker.RainTown_abc', '1003'), ('9NAAAAAAAAA4', 'Old Pass Game', 'Maker.OldPass_abc', '1004'), ('9NAAAAAAAAA5', 'Addon Pack', 'Maker.Addon_abc', '1005'), ('9NAAAAAAAAA6', 'Console Only', 'Maker.Console_abc', '1006'), ('9NAAAAAAAAA7', 'Forest Kart', 'Maker.ForestKart_abc', '1007'), ('9NAAAAAAAAA8', 'Cave Folk', 'Maker.CaveFolk_abc', '1008'), ('9NAAAAAAAAA9', 'No Store Id Game', 'Maker.NoStoreId_abc', '1009')]
def make(folder, page, enc, active):
    d = os.path.join(HERE, folder); os.makedirs(os.path.join(d, 'LocalState'), exist_ok=True); os.makedirs(os.path.join(d, 'LocalCache', 'AppConfig'), exist_ok=True)
    for x in (ME,): open(os.path.join(d, 'LocalCache', 'AppConfig', f'cache_XboxPcApp_{x}.json'), 'w').write('{}')
    f = os.path.join(d, 'LocalState', 'AsyncCache.db')
    if os.path.exists(f): os.remove(f)
    db = sqlite3.connect(f); db.execute(f'pragma page_size={page}'); db.execute(f"pragma encoding='{enc}'")
    db.execute('CREATE TABLE AsyncCache(scope TEXT NOT NULL, scopeVersion INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(scope, scopeVersion, key))')
    put = lambda s, k, v: db.execute('insert into AsyncCache values (?,?,?,?)', (s, 1, k, v if isinstance(v, str) else json.dumps(v)))
    for i in range(160): put('product_summary', f'9ZFILL{i:06d}', product(f'9ZFILL{i:06d}', f'Filler {i}', f'Filler.Game{i}_x', str(5000 + i), long=1200))
    for sid, title, pfn, tid in GAMES: put('product_summary', sid, product(sid, title, pfn, tid, kind='DURABLE' if 'Addon' in title else 'GAME', pc='Console' not in title))
    for sid, title, pfn, tid in GAMES: put('product_altid_pfn', pfn, {'type': 2, 'data': sid}); put('product_altid_titleid', tid, {'type': 2, 'data': sid})
    gp = lambda **k: {'rootAncestors': k.get('roots', []), 'descendants': [], 'subscriptions': {'GPPC': {'included': True, 'entranceDate': 1, **({'exitDate': k['exit']} if 'exit' in k else {})}}}
    info = {f'9ZFILL{i:06d}': {'rootAncestors': [], 'descendants': [], 'subscriptions': {'GPCONSOLE': {'included': True}}} for i in range(160)}
    info.update({'9NAAAAAAAAA3': gp(), '9NAAAAAAAAA4': gp(exit=1000), '9NAAAAAAAAA5': gp(roots=['9NAAAAAAAAA3']), '9NAAAAAAAAA6': gp(), '9NAAAAAAAAA7': gp(), '9NAAAAAAAAA1': gp(), '9NOSUMMARY01': gp()})
    put('game_subscriptions_info', '', {'products': {'type': 2, 'data': info, 'lastFetchedMS': NOW, 'cacheTimeInMS': 300000}, 'etag': 'x'})
    put('user_subscriptions', 'subscriptions', {'0003000000000001': {'CFQ7TTC0KHS0': {'productId': 'CFQ7TTC0KHS0', 'isActive': active, 'endDate': FAR if active else 1000}}})
    put('user_subscriptions', 'lastFetchedMS', str(NOW))
    put('achievements', f'userStats_{ME}_1001', [{'name': 'MinutesPlayed', 'xuid': ME, 'value': '321'}]); put('achievements', f'userStats_{FRIEND}_1002', [{'name': 'MinutesPlayed', 'xuid': FRIEND, 'value': '9999'}])
    put('achievements', f'titleInfo_{ME}_1001', {'name': 'Lamp Quest', 'titleId': '1001'})
    db.commit(); db.execute('vacuum'); db.close()
    c = sqlite3.connect(f); print(folder, 'pages', c.execute('pragma page_count').fetchone()[0], 'x', c.execute('pragma page_size').fetchone()[0], c.execute('pragma encoding').fetchone()[0], 'rows', c.execute('select count(*) from AsyncCache').fetchone()[0], 'bytes', c.execute('select sum(length(cast(value as blob))) from AsyncCache').fetchone()[0]); c.close()
make('app', 4096, 'UTF-8', True); make('ended', 1024, 'UTF-16le', False)
