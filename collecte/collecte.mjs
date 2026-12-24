/* Récupère les ranked du groupe chez Riot et les range, chiffrées, dans le fichier lu par le site.
   Usage : node collecte/collecte.mjs site/donnees.json
   Variables : RIOT_KEY, JOUEURS (une ligne par joueur : Prénom = Riot ID#TAG), CODE_ACCES, ANCIEN_CODE (seulement pour changer de code)
   Les journaux de GitHub peuvent être publics : ne jamais y écrire un nom, un Riot ID ou un identifiant de partie. */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import coffre from '../site/coffre.js';

const QUEUES = { solo: 420, flex: 440 };
const LEAGUES = { RANKED_SOLO_5x5: 'solo', RANKED_FLEX_SR: 'flex' };
const HOUR = 36e5;

export class FatalError extends Error {}

export function parsePlayers(text) {
    const out = [];
    (text || '').split(/\r?\n|;/).forEach((line, i) => {
        if (!line.trim()) return;
        const m = line.match(/^\s*(.+?)\s*=\s*(.+?)\s*#\s*(\S+)\s*$/);
        if (!m) throw new FatalError(`JOUEURS, ligne ${i + 1} : il faut « Prénom = Riot ID#TAG »`);
        const id = m[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'joueur-' + (i + 1);
        if (out.some(p => p.id === id)) throw new FatalError(`JOUEURS, ligne ${i + 1} : prénom déjà utilisé`);
        out.push({ id, name: m[1], riotId: `${m[2]}#${m[3]}` });
    });
    if (!out.length) throw new FatalError('JOUEURS est vide');
    return out;
}

// Clé personnelle : 20 appels par seconde et 100 par 2 minutes. On garde une petite marge.
export function riotClient({ key, fetch, sleep, clock }) {
    const calls = [], LIMITS = [[18, 1000], [95, 120000]];
    async function slot() {
        for (;;) {
            const now = clock();
            while (calls.length && calls[0] <= now - 120000) calls.shift();
            const wait = Math.max(0, ...LIMITS.map(([n, ms]) => calls.length >= n ? calls[calls.length - n] + ms - now : 0));
            if (!wait) { calls.push(now); return; }
            await sleep(wait);
        }
    }
    return async function get(host, path) {
        for (let attempt = 1; ; attempt++) {
            await slot();
            let r = null;
            try { r = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': key }, signal: AbortSignal.timeout(20000) }); } catch {}
            if (r?.ok) return r.json();
            if (r && (r.status === 401 || r.status === 403)) throw new FatalError('Clé Riot refusée : elle est expirée ou mal copiée dans RIOT_KEY');
            if (r && r.status < 500 && r.status !== 429) { const e = new Error('Riot ' + r.status); e.status = r.status; throw e; }
            if (attempt >= 5) { const e = new Error('Riot ne répond pas'); e.status = r?.status || 0; throw e; }
            await sleep(r?.status === 429 ? (Number(r.headers.get('retry-after')) || 10) * 1000 + 500 : 2000 * attempt);
        }
    };
}

export function toGame(match, members) {   // members : puuid -> id
    const info = match.info, kills = {};
    const q = Object.keys(QUEUES).find(k => QUEUES[k] === info.queueId);
    if (!q) return null;
    for (const p of info.participants) kills[p.teamId] = (kills[p.teamId] || 0) + p.kills;
    return {
        id: match.metadata.matchId, t: info.gameStartTimestamp || info.gameCreation, dur: info.gameDuration, q,
        remake: info.participants.some(p => p.gameEndedInEarlySurrender),
        ps: info.participants.filter(p => members.has(p.puuid)).map(p => ({
            p: members.get(p.puuid), team: p.teamId, win: p.win, champ: p.championName === 'FiddleSticks' ? 'Fiddlesticks' : p.championName, role: p.teamPosition || '',
            k: p.kills, d: p.deaths, a: p.assists, cs: p.totalMinionsKilled + p.neutralMinionsKilled, dmg: p.totalDamageDealtToChampions, vis: p.visionScore, tk: kills[p.teamId]
        }))
    };
}

export async function collect({ key, players, state, config, fetch = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), clock = Date.now, log = console.log, budget = 20 * 6e4 }) {
    const get = riotClient({ key, fetch, sleep, clock }), began = clock(), start = Date.parse(config.season.start);
    const old = state || {}, same = old.season?.start === start, sync = {}, warnings = [];
    const empty = p => ({ riotId: p.riotId, puuid: null, done: {} });
    const account = async p => {
        const [name, tag] = p.riotId.split('#');
        return (await get(config.region, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`)).puuid;
    };
    if (began < start) {
        // avant la saison : on contrôle seulement la clé et les comptes, pour corriger les erreurs à temps
        let found = 0;
        for (const [i, p] of players.entries()) {
            const s = old.sync?.[p.id];
            sync[p.id] = s?.riotId === p.riotId ? { ...s, done: {} } : empty(p);
            try { sync[p.id].puuid ||= await account(p); await get(config.platform, `/lol/league/v4/entries/by-puuid/${sync[p.id].puuid}`); found++; } catch (e) {
                if (e instanceof FatalError) throw e;
                sync[p.id].puuid = null;   // redemandé au prochain passage
                warnings.push(`${p.name} : ${e.status === 404 ? 'Riot ID introuvable' : 'compte non vérifié au dernier passage'}`);
                log(`Joueur ${i + 1} : ${e.message}`);
            }
        }
        log(`La saison n'a pas commencé. Clé acceptée, ${found} comptes trouvés sur ${players.length}`);
        return { season: { name: config.season.name, start }, updatedAt: clock(), players, games: [], ranks: [], sync, warnings };
    }

    // Un joueur retiré de la liste disparaît des données. Si son Riot ID change, on garde tout quand c'est le même compte.
    const kept = new Set();
    for (const p of players) {
        const s = old.sync?.[p.id];
        if (!s) { sync[p.id] = empty(p); continue; }
        sync[p.id] = { ...s, done: same ? s.done : {} };
        if (s.riotId !== p.riotId) {
            try {
                const puuid = await account(p);
                if (puuid !== s.puuid) { sync[p.id] = { ...empty(p), puuid }; continue; }
                sync[p.id].riotId = p.riotId;
            } catch (e) {
                if (e instanceof FatalError) throw e;
                warnings.push(`${p.name} : nouveau Riot ID introuvable, l'ancien compte reste suivi`);
            }
        }
        kept.add(p.id);
    }
    const games = new Map((old.games || []).map(g => ({ ...g, ps: g.ps.filter(x => kept.has(x.p)) })).filter(g => g.ps.length && g.t >= start).map(g => [g.id, g]));
    const ranks = (old.ranks || []).filter(r => kept.has(r.p) && r.t >= start);

    // Riot chiffre les identifiants pour chaque clé : après un changement de clé, l'ancien est refusé (400)
    const asPlayer = async (p, call) => {
        const s = sync[p.id], cached = !!s.puuid;
        if (!cached) s.puuid = await account(p);
        try { return await call(s.puuid); } catch (e) { if (e.status !== 400 || !cached) throw e; s.puuid = await account(p); return call(s.puuid); }
    };

    // 1. listes de parties de chacun
    const todo = new Set(), failed = new Set(), lists = [];
    for (const [i, p] of players.entries()) {
        try {
            for (const q in QUEUES) {
                // on relit la dernière journée : Riot publie parfois une partie en retard
                const from = Math.max(start, (sync[p.id].done[q] || 0) - 24 * HOUR), found = [];
                for (let at = 0; ; at += 100) {
                    const page = await asPlayer(p, u => get(config.region, `/lol/match/v5/matches/by-puuid/${u}/ids?startTime=${Math.floor(from / 1000)}&queue=${QUEUES[q]}&start=${at}&count=100`));
                    found.push(...page);
                    if (page.length < 100) break;
                }
                lists.push({ p: p.id, q, ids: found });
                for (const id of found) if (!games.get(id)?.ps.some(x => x.p === p.id)) todo.add(id);
            }
        } catch (e) {
            if (e instanceof FatalError) throw e;
            failed.add(p.id);
            warnings.push(e.status === 404 && !sync[p.id].puuid ? `${p.name} : Riot ID introuvable` : `${p.name} : parties non récupérées au dernier passage`);
            log(`Joueur ${i + 1} : ${e.message}`);
        }
    }

    // 2. détail des parties nouvelles, une seule fois même si plusieurs amis y étaient
    const members = new Map(players.filter(p => sync[p.id].puuid).map(p => [sync[p.id].puuid, p.id])), missing = new Set();
    let added = 0;
    for (const id of [...todo].reverse()) {
        if (clock() - began > budget) { missing.add(id); continue; }
        try {
            const g = toGame(await get(config.region, `/lol/match/v5/matches/${encodeURIComponent(id)}`), members);
            if (g && g.t >= start && g.ps.length) { games.set(id, g); added++; }
        } catch (e) {
            if (e instanceof FatalError) throw e;
            if (e.status !== 404) missing.add(id);   // 404 : partie supprimée chez Riot, inutile d'insister
        }
    }
    // la date de reprise n'avance que si toutes les parties de la liste sont là
    for (const l of lists) if (!l.ids.some(id => missing.has(id))) sync[l.p].done[l.q] = began;

    // 3. rangs du moment, notés seulement quand ils changent
    for (const [i, p] of players.entries()) {
        if (failed.has(p.id)) continue;
        try {
            for (const e of await asPlayer(p, u => get(config.platform, `/lol/league/v4/entries/by-puuid/${u}`))) {
                const q = LEAGUES[e.queueType];
                // sans partie cette saison, Riot peut encore donner le rang de la saison d'avant
                if (!q || ![...games.values()].some(g => g.q === q && !g.remake && g.ps.some(x => x.p === p.id))) continue;
                const r = { p: p.id, q, t: clock(), tier: e.tier, div: e.rank, lp: e.leaguePoints, n: (e.wins || 0) + (e.losses || 0) }, last = ranks.filter(x => x.p === p.id && x.q === q).pop();
                if (!last || last.tier !== r.tier || last.div !== r.div || last.lp !== r.lp || last.n !== r.n) ranks.push(r);
            }
        } catch (e) {
            if (e instanceof FatalError) throw e;
            warnings.push(`${p.name} : rang non récupéré au dernier passage`);
            log(`Joueur ${i + 1} : rang, ${e.message}`);
        }
    }
    log(`${players.length} joueurs, ${added} parties ajoutées, ${games.size} au total, ${missing.size} à reprendre au prochain passage`);
    return { season: { name: config.season.name, start }, updatedAt: clock(), players, games: [...games.values()].sort((a, b) => a.t - b.t), ranks, sync, warnings };
}

export async function run(file, env, options = {}) {
    for (const k of ['RIOT_KEY', 'JOUEURS', 'CODE_ACCES']) if (!env[k]?.trim()) throw new FatalError(`${k} manque dans les secrets`);
    // Le fichier chiffré est téléchargeable par tous : un code court se devinerait par essais successifs
    if (env.CODE_ACCES.trim().length < 14) throw new FatalError('CODE_ACCES : 14 caractères au minimum');
    const config = options.config || JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
    let text = null, state = null;
    try { text = await readFile(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (text !== null) {
        const box = JSON.parse(text);
        state = await coffre.open(box, env.CODE_ACCES) || (env.ANCIEN_CODE?.trim() ? await coffre.open(box, env.ANCIEN_CODE) : null);
        if (!state) throw new FatalError('CODE_ACCES n\'ouvre pas les données existantes. Pour changer de code, mets l\'ancien dans ANCIEN_CODE');
    }
    const data = await collect({ key: env.RIOT_KEY.trim(), players: parsePlayers(env.JOUEURS), state, ...options, config });
    await writeFile(file, JSON.stringify(await coffre.seal(data, env.CODE_ACCES)));
    return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    run(process.argv[2] || 'site/donnees.json', process.env).catch(e => {
        console.error(e instanceof FatalError ? 'ARRÊT : ' + e.message : 'ARRÊT : erreur inattendue (' + e.name + ')');
        process.exitCode = 1;
    });
}
