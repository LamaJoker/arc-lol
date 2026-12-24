/* Calcul des statistiques du groupe. Aucune dépendance : utilisé par la page et par les tests Node.
   Format des données :
   { season:{name,start}, updatedAt, demo, players:[{id,name,riotId}],
     ranks:[{p,q,t,tier,div,lp,n}],              relevés de rang, q = 'solo' | 'flex', n = victoires + défaites de la saison à ce moment
     games:[{id,t,dur,q,remake,ps:[{p,team,win,champ,role,k,d,a,cs,dmg,vis,tk}]}] }   ps = seulement les membres du groupe */
(function (root) {
    'use strict';
    const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
    const TIER_FR = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Émeraude', 'Diamant', 'Maître', 'Grand Maître', 'Challenger'];
    const DIVS = ['IV', 'III', 'II', 'I'];
    const APEX = 7 * 400;
    const MIN = 5;   // parties minimum pour parler de « meilleur » ou de « pire »

    // Position sur une échelle continue : 100 par division ; au-delà de Diamant, seuls les LP comptent
    function rankValue(r) {
        const t = TIERS.indexOf(r.tier);
        return t >= 7 ? APEX + r.lp : t * 400 + DIVS.indexOf(r.div) * 100 + r.lp;
    }
    function rankLabel(r) {
        if (!r) return 'Non classé';
        const t = TIERS.indexOf(r.tier);
        return TIER_FR[t] + (t >= 7 ? '' : ' ' + r.div);
    }
    const ratio = (w, n) => n ? w / n : null;

    function filterGames(data, { q = 'all', since = 0 } = {}) {
        return data.games.filter(g => !g.remake && g.t >= since && (q === 'all' || g.q === q)).sort((a, b) => b.t - a.t);
    }
    const mates = (g, me) => g.ps.filter(x => x.p !== me.p && x.team === me.team);
    function rows(games, p) {
        const out = [];
        for (const g of games) { const me = g.ps.find(x => x.p === p); if (me) out.push({ g, me, mates: mates(g, me) }); }
        return out;
    }
    function sum(list) {
        const s = { n: 0, w: 0, k: 0, d: 0, a: 0, cs: 0, dmg: 0, vis: 0, tk: 0, dur: 0 };
        for (const { g, me } of list) {
            s.n++; s.w += me.win ? 1 : 0; s.dur += g.dur;
            for (const f of ['k', 'd', 'a', 'cs', 'dmg', 'vis', 'tk']) s[f] += me[f];
        }
        const min = s.dur / 60;
        return {
            ...s, l: s.n - s.w, wr: ratio(s.w, s.n), kda: s.n ? (s.k + s.a) / Math.max(1, s.d) : null,
            csMin: min ? s.cs / min : null, dmgMin: min ? s.dmg / min : null, visMin: min ? s.vis / min : null,
            kp: s.tk ? (s.k + s.a) / s.tk : null, deaths: ratio(s.d, s.n)
        };
    }
    // Série en cours : +3 = trois victoires d'affilée, -2 = deux défaites
    function streak(list) {
        if (!list.length) return 0;
        const first = list[0].me.win; let n = 0;
        while (n < list.length && list[n].me.win === first) n++;
        return first ? n : -n;
    }
    function longest(list, win) {
        let best = 0, cur = 0;
        for (const { me } of list) { cur = me.win === win ? cur + 1 : 0; if (cur > best) best = cur; }
        return best;
    }
    function group(list, key) {
        const m = new Map();
        for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
        return [...m].map(([k, l]) => ({ key: k, ...sum(l) }));
    }
    // À winrate égal, celui qui a le plus de parties passe devant (et 5/5 ne bat pas forcément 18/22)
    const score = x => (x.w + 2) / (x.n + 4);
    function bestWorst(items, min = MIN) {
        const ok = items.filter(x => x.n >= min).sort((a, b) => score(b) - score(a) || b.n - a.n);
        return { best: ok[0] || null, worst: ok.length > 1 ? ok[ok.length - 1] : null };
    }
    function champions(games, p) {
        return group(rows(games, p), x => x.me.champ).sort((a, b) => b.n - a.n || b.w - a.w);
    }
    function player(games, p) {
        const list = rows(games, p), champs = champions(games, p);
        return {
            p, ...sum(list), list, champs, ...bestWorst(champs), streak: streak(list), form: list.slice(0, 5).map(x => x.me.win),
            alone: sum(list.filter(x => !x.mates.length)), together: sum(list.filter(x => x.mates.length)),
            roles: group(list, x => x.me.role).sort((a, b) => b.n - a.n)
        };
    }
    function duos(games) {
        const m = new Map();
        for (const g of games) for (let i = 0; i < g.ps.length; i++) for (let j = i + 1; j < g.ps.length; j++) {
            const [x, y] = [g.ps[i], g.ps[j]].sort((a, b) => a.p < b.p ? -1 : 1);
            if (x.team !== y.team) continue;
            const k = x.p + '|' + y.p;
            if (!m.has(k)) m.set(k, { a: x.p, b: y.p, n: 0, w: 0 });
            const d = m.get(k); d.n++; d.w += x.win ? 1 : 0;
        }
        return [...m.values()].map(d => ({ ...d, l: d.n - d.w, wr: d.w / d.n })).sort((x, y) => score(y) - score(x) || y.n - x.n);
    }
    /* Relie les relevés de rang aux parties. Riot ne donne pas les LP d'une partie, mais chaque relevé porte le nombre
       de parties jouées : s'il n'y en a qu'une entre deux relevés, l'écart de LP est le sien.
       Rend { snaps, lp }. snaps : relevés datés de la fin de la partie qui les explique, i = nombre de parties jouées ;
       lp : partie -> { lp, n }, n = nombre de parties que couvre l'écart (il est noté sur la dernière). */
    function timeline(data, p, q) {
        const snaps = data.ranks.filter(r => r.p === p && r.q === q).sort((a, b) => a.t - b.t).map(r => ({ ...r, seen: r.t, v: rankValue(r) }));
        const games = (data.games || []).filter(g => g.q === q && !g.remake).map(g => ({ g, me: g.ps.find(x => x.p === p), end: g.t + g.dur * 1000 })).filter(x => x.me).sort((a, b) => a.end - b.end);
        const lp = new Map(), votes = new Map();
        // décalage entre le compteur de Riot et nos parties : le plus fréquent, car un relevé isolé peut avoir une partie de retard
        for (const s of snaps) if (s.n != null) { const o = games.filter(x => x.end <= s.t).length - s.n; votes.set(o, (votes.get(o) || 0) + 1); }
        const off = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
        let prev = null;
        for (const s of snaps) {
            if (s.n == null) { prev = null; continue; }
            const at = s.n + off, part = prev && s.n > prev.n ? games.slice(Math.max(0, prev.n + off), Math.max(0, at)) : [];
            // les parties doivent tomber entre les deux relevés, à cinq minutes près (Riot met un moment à compter) ; sinon il en manque une et on n'attribue rien
            const sure = part.length && part.length === s.n - prev.n && part.every(x => x.end <= s.seen + 3e5 && x.end >= prev.seen - 3e5);
            if (sure) {
                const d = s.v - prev.v, one = part.length === 1;
                if (!one || (part[0].me.win ? d > 0 : d <= 0)) lp.set(part[part.length - 1].g.id, { lp: d, n: part.length });
            }
            const from = games[at - 1];
            if (from && from.end <= s.seen && (!prev || s.n !== prev.n)) s.t = Math.max(prev ? prev.t : 0, from.end);
            s.i = Math.min(games.length, Math.max(0, at));
            prev = s;
        }
        return { snaps, lp, games };
    }
    function climb(data, p, q, since = 0) {
        const { snaps, lp, games } = timeline(data, p, q), kept = rankHistory(data, p, q, since);
        const one = games.filter(x => x.end >= since && lp.get(x.g.id)?.n === 1).map(x => ({ win: x.me.win, lp: lp.get(x.g.id).lp }));
        const avg = w => { const l = one.filter(x => x.win === w); return l.length >= MIN ? l.reduce((s, x) => s + x.lp, 0) / l.length : null; };
        return { lp, games: games.filter(x => x.end >= since), peak: snaps.reduce((b, s) => !b || s.v > b.v ? s : b, null), gain: kept.length ? kept[kept.length - 1].v - kept[0].v : null, first: kept[0] || null, onWin: avg(true), onLoss: avg(false) };
    }
    function rankHistory(data, p, q, since = 0) {
        const all = timeline(data, p, q).snaps;
        const before = all.filter(r => r.t < since).pop();
        const kept = all.filter(r => r.t >= since);
        return (before ? [{ ...before, t: since }] : []).concat(kept);
    }
    function records(games, players) {
        const all = players.flatMap(p => rows(games, p.id).map(x => ({ ...x, p: p.id })));
        const top = f => all.reduce((b, x) => !b || f(x) > f(b) ? x : b, null);
        const series = win => players.map(p => ({ p: p.id, n: longest(rows(games, p.id), win) })).sort((a, b) => b.n - a.n)[0];
        return {
            kills: top(x => x.me.k), deaths: top(x => x.me.d), assists: top(x => x.me.a), dmg: top(x => x.me.dmg),
            cs: top(x => x.me.cs / x.g.dur), long: top(x => x.g.dur), wins: series(true), losses: series(false)
        };
    }
    const api = { TIERS, TIER_FR, DIVS, MIN, APEX, rankValue, rankLabel, filterGames, rows, sum, streak, longest, champions, player, duos, rankHistory, timeline, climb, records, bestWorst };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.ArcStats = api;
})(typeof window === 'undefined' ? globalThis : window);
