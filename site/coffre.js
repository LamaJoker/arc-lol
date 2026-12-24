/* Chiffrement des données par le code d'accès (gzip, PBKDF2, AES-GCM). Même fichier pour la page et la collecte. */
(function (root) {
    'use strict';
    const ITER = 600000;
    const to64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
    async function key(code, salt) {
        const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.normalize('NFC').trim()), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    async function seal(obj, code) {
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const zip = await pipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(code, salt), zip);
        return { v: 1, salt: to64(salt), iv: to64(iv), data: to64(new Uint8Array(data)) };
    }
    // Renvoie null si le code est faux ; lève une erreur si le fichier est abîmé
    async function open(box, code) {
        if (!box || box.v !== 1 || !box.salt || !box.iv || !box.data) throw new Error('Fichier de données illisible');
        const k = await key(code, from64(box.salt));
        let zip;
        try { zip = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(box.iv) }, k, from64(box.data)); } catch { return null; }
        return JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(zip), new DecompressionStream('gzip'))));
    }
    const api = { seal, open };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.ArcCoffre = api;
})(typeof window === 'undefined' ? globalThis : window);
