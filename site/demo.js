/* Simulation de saison : parties et rangs entièrement inventés. Même numéro de tirage = même simulation.
   Sans liste de joueurs, les joueurs sont inventés aussi. */
(function (root) {
    'use strict';
    const S = typeof module === 'object' && module.exports ? require('./stats.js') : root.ArcStats;
    function simulate({ players, seed = 20270106, start = Date.parse('2027-01-06T17:00:00Z') } = {}) {
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const pick = l => l[Math.floor(rnd() * l.length)];
    const shuffle = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = int(0, i); [l[i], l[j]] = [l[j], l[i]]; } return l; };

    // goal : niveau visé sur l'échelle de rang ; act : envie de jouer ; pool : [champion, écart de winrate]
    const PROFILES = [
        { id: 'moka', name: 'Moka', role: 'MIDDLE', goal: 2150, act: 1, pool: [['Ahri', .09], ['Syndra', .02], ['Viktor', -.04], ['Yasuo', -.17]] },
        { id: 'pixel', name: 'Pixel', role: 'BOTTOM', goal: 1950, act: .95, pool: [['Jinx', .07], ['Kaisa', .03], ['Ezreal', -.13]] },
        { id: 'brume', name: 'Brume', role: 'UTILITY', goal: 1750, act: .85, pool: [['Thresh', .06], ['Nautilus', .08], ['Lulu', -.02], ['Pyke', -.15]] },
        { id: 'sardine', name: 'Sardine', role: 'JUNGLE', goal: 1550, act: .9, pool: [['Vi', .05], ['Viego', -.02], ['Amumu', .1], ['LeeSin', -.18]] },
        { id: 'turbo', name: 'Turbo', role: 'TOP', goal: 1250, act: .7, pool: [['Garen', .08], ['Darius', .02], ['Aatrox', -.12]] },
        { id: 'zephyr', name: 'Zéphyr', role: 'MIDDLE', goal: 1000, act: .55, pool: [['Annie', .06], ['Veigar', .03], ['Zed', -.18]] }
    ];
    // chaque vrai joueur reçoit un profil au hasard ; les profils resservent s'il y a plus de monde que de profils
    const mix = players ? shuffle(PROFILES) : PROFILES;
    const P = (players || PROFILES).map((p, i) => ({ ...mix[i % mix.length], key: mix[i % mix.length].id, id: p.id, name: p.name, riotId: p.riotId || p.name + '#DEMO', goal: mix[i % mix.length].goal + int(-150, 150) }));
    const SYNERGY = { 'brume|pixel': .14, 'moka|sardine': .09, 'sardine|turbo': -.13, 'moka|zephyr': -.1, 'turbo|zephyr': .04 };
    const syn = (a, b) => SYNERGY[[a.key, b.key].sort().join('|')] || 0;
    const days = 24;
    const games = [], ranks = [], cur = {}, played = {};

    function moveRank(p, q, win, t) {
        const k = p.id + q, c = cur[k];
        if (c === undefined) cur[k] = 0;
        else {
            const gap = (p.goal - (q === 'flex' ? 250 : 0) - c) / 22;
            cur[k] = Math.max(0, Math.round(c + (win ? Math.min(85, Math.max(18, 24 + gap)) : -Math.min(28, Math.max(12, 21 - gap / 3)))));
        }
        played[k] = (played[k] || 0) + 1;
        const v = cur[k], ti = Math.min(6, Math.floor(v / 400));
        ranks.push({ p: p.id, q, t, tier: S.TIERS[ti], div: S.DIVS[Math.min(3, Math.floor((v - ti * 400) / 100))], lp: v % 100, n: played[k] });
    }
    function play(team, q, t) {
        const dur = int(1080, 2520), remake = rnd() < .012;
        const picks = team.map(p => ({ p, c: rnd() < .5 ? p.pool[0] : pick(p.pool) }));
        let chance = .505 + picks.reduce((s, x) => s + x.c[1], 0) / picks.length;
        for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) chance += syn(team[i], team[j]) / (team.length - 1);
        const win = rnd() < chance, m = dur / 60, tk = Math.max(3, Math.round(m * (win ? 1.15 : .72) + int(-4, 6)));
        const side = pick([100, 200]);
        let left = tk;   // les éliminations du groupe ne dépassent jamais celles de l'équipe
        games.push({
            id: 'EX_' + (games.length + 1), t, dur: remake ? 200 : dur, q, remake, ps: picks.map(({ p, c }) => {
                const sup = p.role === 'UTILITY', jg = p.role === 'JUNGLE';
                const k = Math.min(left, Math.round(tk * (sup ? .08 : .26) * (.5 + rnd()))), a = Math.min(tk - k, Math.round(tk * (sup ? .52 : .27) * (.7 + rnd() * .6)));
                left -= k;
                return {
                    p: p.id, team: side, win, champ: c[0], role: p.role, k, d: Math.round(m * (win ? .13 : .24) * (.45 + rnd() * 1.1)), a, tk,
                    cs: Math.round(m * (sup ? 1.1 : jg ? 5.6 : 6.6) * (.8 + p.goal / 9000 + rnd() * .25)), dmg: Math.round(m * (sup ? 280 : jg ? 520 : 690) * (.65 + rnd() * .75)), vis: Math.round(m * (sup ? 2.3 : jg ? 1.1 : .7) * (.8 + rnd() * .5))
                };
            })
        });
        if (!remake) for (const p of team) moveRank(p, q, win, t + dur * 1000);
    }
    for (let d = 0; d < days; d++) {
        const on = P.filter(p => rnd() < p.act);
        let t = start + d * 864e5 + int(0, 40) * 6e4;
        // certains soirs, une ou deux Flex à plusieurs, puis des duos ou des parties seul
        if (on.length >= 3 && rnd() < .45) {
            const team = shuffle(on).filter((p, i, l) => l.findIndex(o => o.role === p.role) === i).slice(0, 5);
            for (let i = int(1, 2); i--; t += 48 * 6e4) play(team, 'flex', t);
        }
        const left = shuffle(on);
        while (left.length) {
            const a = left.pop(), friend = left.findIndex(b => b.role !== a.role && rnd() < .35 + syn(a, b) * 2.5);
            const team = friend >= 0 ? [a, left.splice(friend, 1)[0]] : [a];
            let u = t + int(0, 20) * 6e4;
            for (let i = int(1, 4); i--; u += int(43, 55) * 6e4) play(team, 'solo', u);
        }
    }
    return {
        demo: true, season: { name: 'Saison 1 · 2027', start }, updatedAt: Math.max(...games.map(g => g.t + g.dur * 1000)) + 12e5,
        players: P.map(p => ({ id: p.id, name: p.name, riotId: p.riotId })), games, ranks
    };
    }
    if (typeof module === 'object' && module.exports) module.exports = simulate; else root.ArcDemo = simulate;
})(typeof window === 'undefined' ? globalThis : window);
