/* Le feu : un seul canevas WebGL, déplacé d'un foyer à l'autre (scène du classement, écran du code, bas de page).
   ArcFeu.mount(element, { columns, width }) : columns = [{ x, h }] en pixels depuis le coin bas gauche, relu à chaque image.
   Rend false si WebGL manque ; la page garde alors son décor simple. */
(function (root) {
    'use strict';
    const MAX = 20;
    const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    const FRAG = `precision highp float;
uniform vec2 R; uniform float T, W, D; uniform int N; uniform vec2 C[${MAX}];
float hash(vec2 p){ p = mod(p, 289.); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p){ return noise(p) * .55 + noise(p * 2.1 + 7.3) * .29 + noise(p * 4.3 + 2.9) * .16; }
void main(){
    vec2 p = gl_FragCoord.xy / D, S = R / D;
    // mur de briques, usé et couvert de suie
    float row = floor(p.y / 31.);
    vec2 b = vec2((p.x + mod(row, 2.) * 47.) / 94., p.y / 31.), id = floor(b), f = fract(b), e = min(f, 1. - f) * vec2(94., 31.);
    float edge = min(e.x, e.y) + (noise(p * .16) - .5) * 2.6, face = smoothstep(1.2, 3.6, edge);
    float grain = .62 + .7 * fbm(p * .085 + id * 3.1), lip = 1. + .55 * (1. - smoothstep(2., 8., f.y * 31.)) * face;
    vec3 wall = mix(vec3(.035, .026, .022), mix(vec3(.25, .115, .075), vec3(.2, .13, .1), hash(id + 4.)) * (.65 + .6 * hash(id)) * grain * lip, face);
    // lumière et flammes de chaque foyer
    float light = .06 + .3 * exp(-p.y / 80.) * (.85 + .3 * noise(vec2(p.x * .01, T * 2.2))), fire = 0.;
    for(int i = 0; i < ${MAX}; i++){
        if(i >= N) break;
        float k = float(i), h = max(C[i].y, 26.), dx = p.x - C[i].x, v = p.y / h;
        float d = length(vec2(dx, max(0., p.y - h))), beat = .82 + .36 * noise(vec2(T * 3.1, k * 9.7));
        light += (.62 * exp(-d / 62.) + .13 * exp(-d / 190.)) * beat;
        if(v < 1.2 && abs(dx) < W * 1.3){
            float sway = (noise(vec2(p.y * .011 - T * 1.25, k * 7.1)) - .5) * W * .55 * smoothstep(0., .6, v);
            float turb = fbm(vec2((dx + sway) * .034 + k * 13., p.y * .0155 - T * 1.75));
            float a = 1. - abs(dx + sway) / (W * (.56 - .3 * v)) + (turb - .5) * 1.75 - smoothstep(.72, 1.18, v) * 1.35;
            fire = max(fire, smoothstep(.02, 1.05, a) * (1. - .28 * v));
        }
    }
    vec3 col = wall * light * vec3(2.4, 1.6, 1.08);
    col *= .55 + .45 * smoothstep(0., 170., min(p.x, S.x - p.x));
    vec3 flame = vec3(min(1., fire * 2.1), fire * fire * 1.02 + fire * .1, pow(fire, 3.6) * .62);
    col = mix(col, flame, smoothstep(0., .42, fire));
    // bûches croisées sous chaque flamme, écorce noire rongée par la braise
    if(p.y < 90.) for(int i = 0; i < ${MAX}; i++){
        if(i >= N) break;
        for(int j = 0; j < 3; j++){
            float z = float(j), k = float(i) * 3. + z, tilt = (z == 1. ? -1. : 1.) * (.1 + .16 * hash(vec2(k, 2.))) * (z == 2. ? .25 : 1.);
            vec2 q = p - vec2(C[i].x + (hash(vec2(k, 5.)) - .5) * W * .3, z == 2. ? 40. : 20. + z * 5.);
            q = vec2(q.x * cos(tilt) + q.y * sin(tilt), q.y * cos(tilt) - q.x * sin(tilt));
            float len = W * (z == 2. ? .5 : .72), r = 10.5 + 3. * hash(vec2(k, 9.)), over = max(0., abs(q.x) - len);
            float d = length(vec2(over * 1.6, q.y)) + (noise(q * vec2(.07, .3) + k) - .5) * 3.;
            if(d > r + 1.) continue;
            float bark = noise(q * vec2(.05, .55) + k * 7.), vein = 1. - smoothstep(0., .13, abs(noise(q * vec2(.1, .26) + k * 3.) - .5));
            float heat = (.35 + .65 * noise(vec2(q.x * .04 + k, T * .7))) * (1. - smoothstep(0., len * 1.1, abs(q.x)));
            vec3 log = vec3(.1, .052, .034) * (.45 + bark) * (.55 + .8 * smoothstep(-r, r, -q.y)) + vec3(1., .3, .035) * vein * heat * 1.05;
            col = mix(col, log, smoothstep(r + 1., r - 1., d));
        }
    }
    // cendre et charbons au sol
    float bed = 11. + 7. * noise(vec2(p.x * .05, 3.)) + 3. * noise(vec2(p.x * .21, 8.));
    if(p.y < bed + 1.5){
        float lump = noise(p * vec2(.16, .22)), hot = smoothstep(.56, .8, noise(p * vec2(.12, .2) + 21.)) * (.35 + .65 * noise(vec2(p.x * .03, T * .6)));
        float near = 0.; for(int i = 0; i < ${MAX}; i++){ if(i >= N) break; near += exp(-abs(p.x - C[i].x) / (W * .9)); }
        vec3 ash = vec3(.075, .058, .05) * (.4 + 1.1 * lump) * (1. + min(1., near)) + vec3(1., .3, .04) * hot * min(1., near) * 1.1;
        col = mix(col, ash, 1. - smoothstep(bed - 1.5, bed + 1.5, p.y));
    }
    // étincelles qui montent
    for(int k = 0; k < 3; k++){
        float z = float(k), sp = 34. + 22. * z; vec2 q = vec2(p.x + sin(p.y * .017 + T * .9 + z * 2.) * 13., p.y - T * sp) / 84. + z * 5.3, c = floor(q);
        float r = hash(c + z * 31.); if(r < .7) continue;
        vec2 o = .2 + .6 * vec2(hash(c + 2.), hash(c + 8.)); float dd = length(fract(q) - o) * 84.;
        col += vec3(1., .5, .13) * exp(-dd * dd / (1. + 1.6 * r)) * (.45 + .55 * noise(vec2(T * 7., r * 90.))) * (1. - smoothstep(.45, 1., p.y / S.y));
    }
    gl_FragColor = vec4(col, 1.);
}`;
    let gl = null, canvas = null, u = null, host = null, cfg = null, seen = true, raf = 0, last = 0, tried = false, watch = null;
    const calm = root.matchMedia('(prefers-reduced-motion:reduce)');
    let held = false; try { held = localStorage.getItem('arcLol_feu') === 'fige'; } catch {}
    const still = () => calm.matches || held;

    function start() {
        tried = true;
        canvas = document.createElement('canvas'); canvas.className = 'fire'; canvas.setAttribute('aria-hidden', 'true');
        gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
        if (!gl) return;
        const prog = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return; }
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        u = Object.fromEntries(['R', 'T', 'W', 'D', 'N', 'C'].map(k => [k, gl.getUniformLocation(prog, k)]));
        // carte graphique reprise par le système : on repart de zéro au prochain affichage
        canvas.addEventListener('webglcontextlost', () => {
            const el = host, o = cfg;
            el?.classList.remove('lit'); canvas.remove(); stop(); watch.disconnect(); gl = null; host = null; tried = false;
            setTimeout(() => { if (!host && el?.isConnected) mount(el, o); }, 300);
        });
        watch = new IntersectionObserver(l => { seen = l[l.length - 1].isIntersecting; seen ? wake() : stop(); });
    }
    function draw(now) {
        if (!gl || !host || !host.isConnected) return;
        const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
        // une définition d'un pixel par point suffit au feu ; moins sur les très grands écrans
        const d = Math.min(1, Math.sqrt(1.3e6 / (w * h))), cw = Math.round(w * d), ch = Math.round(h * d);
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; gl.viewport(0, 0, cw, ch); }
        const cols = cfg.columns(w, h).slice(0, MAX), flat = new Float32Array(MAX * 2);
        cols.forEach((c, i) => { flat[i * 2] = c.x; flat[i * 2 + 1] = c.h; });
        gl.uniform2f(u.R, cw, ch); gl.uniform1f(u.D, d); gl.uniform1f(u.T, still() ? 12 : now / 1000 % 3600); gl.uniform1f(u.W, cfg.width(w));
        gl.uniform1i(u.N, cols.length); gl.uniform2fv(u.C, flat);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - last < 30) return;   // une trentaine d'images par seconde
        last = now; draw(now);
    }
    function wake() { if (!gl || !host || !seen || document.hidden) return; if (still()) { draw(0); return; } if (!raf) raf = requestAnimationFrame(loop); }
    function mount(el, options) {
        if (!tried) start();
        if (!gl) return false;
        if (host && host !== el) { host.classList.remove('lit'); watch.unobserve(host); }
        cfg = options;
        if (host !== el) { host = el; el.prepend(canvas); el.classList.add('lit'); seen = true; watch.observe(el); }
        draw(performance.now()); wake();
        return true;
    }
    // feu de cheminée : des flammes au milieu, plus basses vers les bords.
    // tall : hauteur en part du foyer (jusqu'à 1) ou en pixels ; wide : largeur maximale de la rangée de bûches
    function hearth(el, tall = .62, wide = 760) {
        return mount(el, {
            width: w => Math.min(150, w / 5),
            columns: (w, h) => { const span = Math.min(w * .8, wide), n = Math.max(7, Math.round(span / 105)); return Array.from({ length: n }, (_, i) => { const k = (i - (n - 1) / 2) / (n / 2); return { x: w / 2 + k * span / 2, h: (tall > 1 ? tall : h * tall) * (1 - .62 * k * k) * (.86 + .14 * Math.sin(i * 2.4)) }; }); }
        });
    }
    document.addEventListener('visibilitychange', () => document.hidden ? stop() : wake());
    root.addEventListener('resize', () => { if (host) draw(performance.now()); });
    calm.addEventListener('change', () => { stop(); wake(); });
    // figer : choix gardé sur l'appareil
    function hold(v) { held = v; try { v ? localStorage.setItem('arcLol_feu', 'fige') : localStorage.removeItem('arcLol_feu'); } catch {} stop(); wake(); }
    root.ArcFeu = { mount, hearth, hold, get held() { return held; }, redraw: () => { if (still()) draw(0); } };
})(window);
