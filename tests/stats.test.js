const test = require('node:test'), eq = require('node:assert').deepStrictEqual, ok = require('node:assert').ok;
const S = require('../site/stats.js'), simulate = require('../site/demo.js');

const P = (p, win, o = {}) => ({ p, team: 100, win, champ: 'Ahri', role: 'MIDDLE', k: 2, d: 1, a: 3, cs: 100, dmg: 1000, vis: 10, tk: 10, ...o });
let t = 0;
const G = (ps, o = {}) => ({ id: 'g' + ++t, t, dur: 1200, q: 'solo', remake: false, ps, ...o });

test('échelle de rang continue', () => {
    eq(S.rankValue({ tier: 'IRON', div: 'IV', lp: 0 }), 0);
    eq(S.rankValue({ tier: 'BRONZE', div: 'IV', lp: 0 }) - S.rankValue({ tier: 'IRON', div: 'I', lp: 99 }), 1);
    eq(S.rankValue({ tier: 'MASTER', div: 'I', lp: 120 }), 2920);
    ok(S.rankValue({ tier: 'CHALLENGER', div: 'I', lp: 900 }) > S.rankValue({ tier: 'MASTER', div: 'I', lp: 300 }));
    eq(S.rankLabel({ tier: 'GOLD', div: 'II', lp: 5 }), 'Or II');
    eq(S.rankLabel({ tier: 'MASTER', div: 'I', lp: 5 }), 'Maître');
    eq(S.rankLabel(null), 'Non classé');
});
test('remakes, file et date filtrés', () => {
    const d = { games: [G([P('a', true)], { remake: true, t: 60 }), G([P('a', true)], { q: 'flex', t: 50 }), G([P('a', true)], { t: 10 })] };
    eq(S.filterGames(d).length, 2);
    eq(S.filterGames(d, { q: 'flex' }).length, 1);
    eq(S.filterGames(d, { since: 20 }).length, 1);
});
test('duo : même équipe seulement, une fois par partie', () => {
    const d = S.duos([G([P('b', true), P('a', true)]), G([P('a', false), P('b', false)]), G([P('a', true), P('b', false, { team: 200 })])]);
    eq(d, [{ a: 'a', b: 'b', n: 2, w: 1, l: 1, wr: .5 }]);
});
test('un adversaire du groupe ne compte pas comme partenaire', () => {
    const p = S.player([G([P('a', true), P('b', false, { team: 200 })]), G([P('a', false), P('b', false)])], 'a');
    eq([p.alone.n, p.alone.w, p.together.n, p.together.w], [1, 1, 1, 0]);
});
test('séries', () => {
    const r = l => l.map(w => ({ me: { win: w } }));
    eq([S.streak(r([true, true, false])), S.streak(r([false, true])), S.streak([])], [2, -1, 0]);
    eq(S.longest(r([true, false, false, false, true]), false), 3);
});
test('meilleur et pire champion : 5 parties minimum', () => {
    const g = [];
    const add = (c, w, l) => { for (let i = 0; i < w + l; i++) g.push(G([P('a', i < w, { champ: c })])); };
    add('Zed', 1, 0); add('Ahri', 6, 2); add('Yasuo', 1, 5);
    const p = S.player(g, 'a');
    eq([p.best.key, p.worst.key], ['Ahri', 'Yasuo']);
    const seul = S.player(g.filter(x => x.ps[0].champ === 'Ahri'), 'a');
    eq([seul.best.key, seul.worst], ['Ahri', null]);
    eq(S.player([], 'a').best, null);
});
test('aucune mort : pas de division par zéro', () => eq(S.player([G([P('a', true, { d: 0 })])], 'a').kda, 5));
test('historique de rang : repart du dernier relevé avant la période', () => {
    const r = (t, lp) => ({ p: 'a', q: 'solo', t, tier: 'IRON', div: 'IV', lp });
    eq(S.rankHistory({ ranks: [r(1, 10), r(5, 20), r(9, 30)] }, 'a', 'solo', 7).map(x => [x.t, x.v]), [[7, 20], [9, 30]]);
});
// LP de chaque partie : MIN = une minute, partie i finie à la minute 60 × i
const M = 6e4, one = (i, win, o = {}) => ({ id: 'P' + i, t: (60 * i - 20) * M, dur: 1200, q: 'solo', remake: false, ps: [P('a', win)], ...o });
const at = (min, n, lp) => ({ p: 'a', q: 'solo', t: min * M, tier: 'GOLD', div: 'IV', lp, n });
const lps = (games, ranks) => [...S.timeline({ games, ranks }, 'a', 'solo').lp].map(([id, x]) => [id, x.lp, x.n]);
test('LP par partie : un relevé après chaque partie', () => {
    const g = [one(1, true), one(2, true), one(3, false), one(4, false)], r = [at(70, 1, 20), at(130, 2, 42), at(190, 3, 25), at(250, 4, 25)];
    eq(lps(g, r), [['P2', 22, 1], ['P3', -17, 1], ['P4', 0, 1]]);
    eq(S.rankHistory({ games: g, ranks: r }, 'a', 'solo').map(x => [x.t / M, x.i]), [[60, 1], [120, 2], [180, 3], [240, 4]]);
});
test('LP par partie : plusieurs parties entre deux relevés, l\'écart est groupé', () => {
    eq(lps([1, 2, 3, 4].map(i => one(i, i !== 3)), [at(70, 1, 20), at(250, 4, 45)]), [['P4', 25, 3]]);
});
test('LP par partie : compteur de Riot en retard d\'une partie, puis à jour', () => {
    const g = [1, 2, 3, 4, 5].map(i => one(i, true));
    eq(lps(g, [at(70, 1, 10), at(121, 1, 10), at(150, 2, 30), at(190, 3, 50), at(250, 4, 70), at(310, 5, 90)]).map(x => x[1]), [20, 20, 20, 20]);
});
test('LP par partie : rien d\'inventé quand une partie manque, qu\'un remake s\'en mêle ou que le signe est impossible', () => {
    eq(lps([one(1, true), one(3, true)], [at(70, 1, 10), at(130, 2, 30), at(190, 3, 50)]).filter(x => x[0] !== 'P3'), []);
    eq(lps([one(1, true), one(2, false, { remake: true }), one(3, true)], [at(70, 1, 10), at(190, 2, 31)]), [['P3', 21, 1]]);
    eq(lps([one(1, true), one(2, true)], [at(70, 1, 50), at(130, 2, 40)]), []);
    eq(lps([one(1, true), one(2, true)], [at(70, 1, 50), at(130, 1, 45)]), [], 'LP perdus sans jouer');
});
test('simulation avec les vrais prénoms : même tirage identique, autre tirage différent', () => {
    const players = ['A', 'B', 'C', 'D'].map(n => ({ id: n.toLowerCase(), name: n, riotId: n + '#1' })), start = Date.parse('2027-01-06T23:00:00Z');
    const x = simulate({ players, seed: 1, start }), y = simulate({ players, seed: 1, start });
    eq(x, y); ok(JSON.stringify(simulate({ players, seed: 2, start }).games) !== JSON.stringify(x.games));
    eq(x.players, players); ok(x.demo && x.games.every(g => g.t >= start));
});
for (let seed = 0; seed < 12; seed++) test('simulation cohérente, tirage ' + seed, () => {
    const demo = seed ? simulate({ seed, players: Array.from({ length: seed === 11 ? 9 : 4 }, (_, i) => ({ id: 'p' + i, name: 'P' + i })) }) : simulate();
    const g = S.filterGames(demo);
    ok(g.length > 60, String(g.length));
    for (const p of demo.players) {
        const s = S.player(g, p.id);
        eq(s.w + s.l, s.n); eq(s.alone.n + s.together.n, s.n);
        eq(s.champs.reduce((x, c) => x + c.n, 0), s.n);
        ok(s.n && s.kp <= 1);
        eq(demo.ranks.filter(r => r.p === p.id).length, s.n);
        // personne ne joue deux parties en même temps
        const l = demo.games.filter(x => x.ps.some(y => y.p === p.id)).sort((a, b) => a.t - b.t);
        ok(l.every((x, i) => !i || x.t >= l[i - 1].t + l[i - 1].dur * 1000), p.id);
    }
    ok(demo.games.every(x => x.ps.reduce((s, y) => s + y.k, 0) <= x.ps[0].tk));
    // les LP partie par partie redonnent exactement la montée totale
    for (const p of demo.players) for (const q of ['solo', 'flex']) {
        const c = S.climb(demo, p.id, q); if (!c.first) continue;
        eq([...c.lp.values()].reduce((x, y) => x + y.lp, 0), c.gain); eq([...c.lp.values()].filter(x => x.n === 1).length, c.games.length - 1);
    }
    ok(demo.ranks.every(r => r.lp >= 0 && r.div && r.tier));
    eq(S.records([], demo.players).kills, null);
});
