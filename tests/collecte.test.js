/* La collecte face à un faux Riot : aucune requête réelle, horloge simulée. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const eq = assert.deepStrictEqual, ok = assert.ok;
const coffre = require('../site/coffre.js'), S = require('../site/stats.js');
const load = import('../collecte/collecte.mjs');

const START = Date.parse('2027-01-06T23:00:00Z'), MIN = 6e4, H = 36e5;
const config = { season: { name: 'Test', start: '2027-01-06T23:00:00Z' }, platform: 'euw1', region: 'europe' };
const JOUEURS = 'Zoé = Zoé la vraie#EUW\nMax = Max#1234';

function world() {
    const w = { now: START + 2 * H, calls: [], prefix: 'k1-', accounts: { 'Zoé la vraie#EUW': 'zoe', 'Max#1234': 'max', 'Léo#EUW': 'leo' }, matches: [], ranks: {}, fail: () => null, logs: [] };
    w.add = (id, t, who, o = {}) => w.matches.push({ id, t, q: 420, who, ...o });   // who : { zoe: [équipe, victoire] }
    w.fetch = async (url, { headers }) => {
        const u = new URL(url), p = decodeURIComponent(u.pathname);
        w.calls.push({ t: w.now, p, host: u.hostname }); w.now += 50;
        const res = (status, body, h = {}) => ({ ok: status === 200, status, json: async () => body, headers: { get: k => h[k] ?? null } });
        const f = w.fail(p, w); if (f) return res(...f);
        ok(headers['X-Riot-Token'] === 'cle', 'clé dans l\'en-tête');
        let m;
        if (m = p.match(/by-riot-id\/(.+)\/([^/]+)$/)) { const a = w.accounts[m[1] + '#' + m[2]]; return a ? res(200, { puuid: w.prefix + a }) : res(404); }
        const real = x => x.startsWith(w.prefix) ? x.slice(w.prefix.length) : null;
        if (m = p.match(/by-puuid\/([^/]+)\/ids$/)) {
            const who = real(m[1]); if (!who) return res(400);
            const g = u.searchParams, l = w.matches.filter(x => x.who[who] && x.q == g.get('queue') && x.t >= g.get('startTime') * 1000 && x.t <= w.now).sort((a, b) => b.t - a.t);
            return res(200, l.slice(+g.get('start'), +g.get('start') + +g.get('count')).map(x => x.id));
        }
        if (m = p.match(/entries\/by-puuid\/(.+)$/)) { const who = real(m[1]); return who ? res(200, w.ranks[who] || []) : res(400); }
        if (m = p.match(/matches\/([^/]+)$/)) {
            const x = w.matches.find(x => x.id === m[1]); if (!x) return res(404);
            const one = (puuid, [teamId, win]) => ({ puuid, teamId, win, championName: 'FiddleSticks', teamPosition: 'JUNGLE', kills: 3, deaths: 2, assists: 4, totalMinionsKilled: 20, neutralMinionsKilled: 100, totalDamageDealtToChampions: 9000, visionScore: 15, gameEndedInEarlySurrender: !!x.remake });
            return res(200, { metadata: { matchId: x.id }, info: { queueId: x.q, gameStartTimestamp: x.t, gameDuration: 1500, participants: [...Object.entries(x.who).map(([k, v]) => one(w.prefix + k, v)), one('inconnu-1', [100, true]), one('inconnu-2', [200, false])] } });
        }
        return res(404);
    };
    w.go = async (state, joueurs = JOUEURS, o = {}) => {
        const { collect, parsePlayers } = await load;
        return collect({ key: 'cle', players: parsePlayers(joueurs), state, config, fetch: w.fetch, clock: () => w.now, sleep: async ms => { w.now += ms; }, log: m => w.logs.push(m), ...o });
    };
    return w;
}
const solo = (tier, rank, lp) => [{ queueType: 'RANKED_SOLO_5x5', tier, rank, leaguePoints: lp }];

test('liste des joueurs', async () => {
    const { parsePlayers } = await load;
    eq(parsePlayers('Zoé = Zoé la vraie # EUW\r\n\r\nMax=Max#1234'), [{ id: 'zoe', name: 'Zoé', riotId: 'Zoé la vraie#EUW' }, { id: 'max', name: 'Max', riotId: 'Max#1234' }]);
    assert.throws(() => parsePlayers('Zoé'), /ligne 1/); assert.throws(() => parsePlayers('A=a#1\nA=b#2'), /déjà/); assert.throws(() => parsePlayers(''), /vide/);
});
test('première collecte, puis rien en double', async () => {
    const w = world();
    w.add('A', START + H, { zoe: [100, true], max: [100, true] }); w.add('B', START + 1.5 * H, { zoe: [100, true], max: [200, false] });
    w.add('VIEILLE', START - H, { zoe: [100, true] }); w.add('REMAKE', START + 1.8 * H, { max: [100, false] }, { remake: true });
    w.ranks = { zoe: solo('IRON', 'IV', 40) };
    const a = await w.go(null);
    eq(a.games.map(g => [g.id, g.remake]), [['A', false], ['B', false], ['REMAKE', true]]);
    eq(a.games[0].ps[0], { p: 'zoe', team: 100, win: true, champ: 'Fiddlesticks', role: 'JUNGLE', k: 3, d: 2, a: 4, cs: 120, dmg: 9000, vis: 15, tk: 9 });
    eq(S.duos(S.filterGames(a)), [{ a: 'max', b: 'zoe', n: 1, w: 1, l: 0, wr: 1 }]);
    ok(!JSON.stringify(a).includes('inconnu'), 'les autres joueurs ne sont pas gardés');
    eq(w.calls.filter(c => c.p.endsWith('/matches/A')).length, 1);
    w.now += 30 * MIN; w.calls = [];
    const b = await w.go(a);
    eq(b.games, a.games); eq(b.ranks.length, 1);
    ok(!w.calls.some(c => /matches\/[A-Z]+$|by-riot-id/.test(c.p)), 'ni partie ni compte relus');
    w.ranks.zoe = solo('IRON', 'III', 5); w.now += 30 * MIN;
    eq((await w.go(b)).ranks.map(r => [r.div, r.lp]), [['IV', 40], ['III', 5]]);
});
test('défaite à 0 LP : le rang ne bouge pas mais le nombre de parties est noté', async () => {
    const w = world(), rank = (lp, wins, losses) => [{ ...solo('IRON', 'IV', lp)[0], wins, losses }];
    w.add('A', START + H, { zoe: [100, true] }); w.ranks = { zoe: rank(0, 3, 2) };
    const a = await w.go(null); w.ranks.zoe = rank(0, 3, 3); w.now += 30 * MIN;
    const b = await w.go(a); w.now += 30 * MIN;
    eq((await w.go(b)).ranks.map(r => [r.lp, r.n]), [[0, 5], [0, 6]]);
});
test('rang ignoré tant qu\'aucune partie de la saison n\'est jouée', async () => {
    const w = world(); w.ranks = { zoe: solo('DIAMOND', 'I', 50) };
    eq((await w.go(null)).ranks, []);
});
test('avant la saison : clé et comptes contrôlés, aucune partie ni rang', async () => {
    const w = world(); w.now = START - H; w.add('A', START - 2 * H, { zoe: [100, true] }); w.ranks = { zoe: solo('GOLD', 'I', 1) }; delete w.accounts['Max#1234'];
    const a = await w.go(null); eq([a.games, a.ranks, a.warnings], [[], [], ['Max : Riot ID introuvable']]); ok(!w.calls.some(c => c.p.includes('/match/')));
    w.accounts['Max#1234'] = 'max'; w.prefix = 'k2-'; const b = await w.go(a); eq(b.warnings, ['Zoé : compte non vérifié au dernier passage']); eq((await w.go(b)).warnings, []);
    w.now = START + 2 * H; w.add('B', START + H, { zoe: [100, true] }); eq((await w.go(b)).games.map(g => g.id), ['B']);
    w.now = START - H; w.fail = () => [401]; await assert.rejects(w.go(null), /Clé Riot refusée/);
});
test('panne sur une partie : reprise au passage suivant, même des jours après', async () => {
    const w = world();
    w.add('A', START + H, { zoe: [100, true] }); w.add('B', START + 1.2 * H, { zoe: [100, true] });
    w.fail = p => p.endsWith('/matches/A') ? [503] : null;
    const a = await w.go(null); eq(a.games.map(g => g.id), ['B']);
    w.fail = () => null; w.now += 72 * H;
    eq((await w.go(a)).games.map(g => g.id), ['A', 'B']);
});
test('temps imparti dépassé : le reste arrive ensuite', async () => {
    const w = world(); for (let i = 0; i < 230; i++) w.add('G' + i, START + i * 1000, { zoe: [100, true] });
    const a = await w.go(null, JOUEURS, { budget: 2 * MIN }); ok(a.games.length > 0 && a.games.length < 230, String(a.games.length));
    const b = await w.go(a, JOUEURS, { budget: 60 * MIN }); eq(b.games.length, 230);
});
test('limites de Riot respectées, attente demandée suivie', async () => {
    const w = world(); for (let i = 0; i < 150; i++) w.add('G' + i, START + i * 1000, { zoe: [100, true] });
    let once = true; w.fail = p => p.endsWith('/matches/G3') && once ? (once = false, [429, null, { 'retry-after': '7' }]) : null;
    eq((await w.go(null)).games.length, 150);
    const t = w.calls.map(c => c.t), most = ms => Math.max(...t.map((x, i) => t.filter((y, j) => j >= i && y < x + ms).length));
    ok(most(1000) <= 20 && most(120000) <= 100, most(1000) + ' / ' + most(120000));
    const g3 = w.calls.filter(c => c.p.endsWith('/matches/G3')); ok(g3[1].t - g3[0].t >= 7000);
});
test('clé refusée : arrêt net', async () => {
    const w = world(); w.fail = () => [403]; await assert.rejects(w.go(null), /Clé Riot refusée/); eq(w.calls.length, 1);
});
test('nouvelle clé : identifiants redemandés, historique gardé', async () => {
    const w = world(); w.add('A', START + H, { zoe: [100, true] }); const a = await w.go(null);
    w.prefix = 'k2-'; w.now += H; w.add('B', w.now - MIN, { zoe: [100, true], max: [100, true] });
    const b = await w.go(a); eq(b.games.map(g => g.ps.map(x => x.p)), [['zoe'], ['zoe', 'max']]); eq(b.warnings, []);
});
test('joueur ajouté en cours de route : ses anciennes parties et les duos arrivent', async () => {
    const w = world(); w.add('A', START + H, { zoe: [100, true], leo: [100, true] }); const a = await w.go(null);
    w.now += 48 * H; const b = await w.go(a, JOUEURS + '\nLéo = Léo#EUW');
    eq(b.games[0].ps.map(x => x.p), ['zoe', 'leo']);
    const c = await w.go(b, JOUEURS); ok(!JSON.stringify(c).includes('leo'), 'joueur retiré : effacé');
});
test('changement de Riot ID : même compte gardé, autre compte remis à zéro, faute de frappe sans perte', async () => {
    const w = world(); w.add('A', START + H, { max: [100, true] }); w.ranks = { max: solo('IRON', 'IV', 20) }; const a = await w.go(null);
    w.accounts = { 'Zoé la vraie#EUW': 'zoe', 'Maxou#1234': 'max', 'Autre#1': 'autre' };
    const b = await w.go(a, 'Zoé = Zoé la vraie#EUW\nMax = Maxou#1234'); eq([b.games.length, b.ranks.length, b.sync.max.riotId, b.warnings], [1, 1, 'Maxou#1234', []]);
    const c = await w.go(a, 'Zoé = Zoé la vraie#EUW\nMax = Autre#1'); eq([c.games.length, c.ranks.length], [0, 0]);
    const d = await w.go(a, 'Zoé = Zoé la vraie#EUW\nMax = Maxouu#1234'); eq([d.games.length, d.warnings.length], [1, 1]);
});
test('Riot ID faux : les autres continuent, et les journaux restent anonymes', async () => {
    const w = world(); w.add('A', START + H, { max: [100, true] }); delete w.accounts['Zoé la vraie#EUW'];
    const a = await w.go(null); eq(a.games.length, 1); eq(a.warnings, ['Zoé : Riot ID introuvable']);
    ok(w.logs.length && !/Zoé|Max|k1-/.test(w.logs.join()), w.logs.join());
});
test('fichier chiffré : aller-retour, mauvais code, changement de code', async () => {
    const { run } = await load, w = world(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-')), file = path.join(dir, 'd.json');
    w.add('A', START + H, { zoe: [100, true] });
    const env = { RIOT_KEY: 'cle', JOUEURS, CODE_ACCES: 'un code bien long' }, o = { config, fetch: w.fetch, clock: () => w.now, sleep: async ms => { w.now += ms; }, log() {} };
    try {
        await run(file, env, o); const raw = fs.readFileSync(file, 'utf8');
        eq(Object.keys(JSON.parse(raw)), ['v', 'salt', 'iv', 'data']);
        eq((await coffre.open(JSON.parse(raw), env.CODE_ACCES)).games.length, 1); eq(await coffre.open(JSON.parse(raw), 'faux'), null);
        await assert.rejects(run(file, { ...env, CODE_ACCES: 'un autre code long' }, o), /n'ouvre pas/); eq(fs.readFileSync(file, 'utf8'), raw);
        await run(file, { ...env, CODE_ACCES: 'un autre code long', ANCIEN_CODE: env.CODE_ACCES }, o);
        eq((await coffre.open(JSON.parse(fs.readFileSync(file, 'utf8')), 'un autre code long')).games.length, 1);
        await assert.rejects(run(file, { ...env, CODE_ACCES: 'court' }, o), /14/); await assert.rejects(run(file, { ...env, RIOT_KEY: '' }, o), /RIOT_KEY/);
    } finally { fs.rmSync(dir, { recursive: true }); }
});
