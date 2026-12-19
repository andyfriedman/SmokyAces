// Procedural canvas textures: everything on the table is drawn here.
export function mulberry32(a) {
    return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

export function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
}

export function toTexture(scene, canvas, { wrap = false, name = 'tex' } = {}) {
    const tex = new BABYLON.DynamicTexture(name, canvas, scene, true);
    tex.hasAlpha = false;
    if (wrap) { tex.wrapU = tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; }
    tex.anisotropicFilteringLevel = 8;
    tex.update(true);
    return tex;
}

function speckle(ctx, w, h, rnd, count, colors, maxLen = 3) {
    for (let i = 0; i < count; i++) {
        ctx.fillStyle = colors[(rnd() * colors.length) | 0];
        const x = rnd() * w, y = rnd() * h;
        ctx.fillRect(x, y, 0.6 + rnd() * maxLen, 0.6 + rnd() * maxLen * 0.5);
    }
}

// ---------------------------------------------------------------- felt (avocado green, a little threadbare)
export function feltCanvas() {
    const w = 1024, h = 1024, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(7);
    ctx.fillStyle = '#3d5a2a';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rnd, 90000, ['#4a6b33', '#34501f', '#567a3a', '#2f4a1d', '#5d7f3c'], 2);
    // worn patches where hands rest
    for (let i = 0; i < 14; i++) {
        const x = rnd() * w, y = rnd() * h, r = 50 + rnd() * 110;
        const gg = ctx.createRadialGradient(x, y, 2, x, y, r);
        gg.addColorStop(0, 'rgba(130,150,80,.18)');
        gg.addColorStop(1, 'rgba(130,150,80,0)');
        ctx.fillStyle = gg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return c;
}

// the printed layout on the felt (separate decal, drawn on an ellipse-sized canvas)
export function feltDecalCanvas() {
    const w = 2048, h = 1240, c = makeCanvas(w, h), ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.translate(0, h); ctx.scale(1, -1);   // the disc's V axis runs the other way
    ctx.strokeStyle = 'rgba(232,176,53,.75)';
    ctx.lineWidth = 7;
    // inner racetrack line
    ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.475, h * 0.465, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.46, h * 0.445, 0, 0, Math.PI * 2); ctx.stroke();
    // groovy 70s arcs in orange
    ctx.strokeStyle = 'rgba(217,102,31,.5)';
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.22, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.255, 0, Math.PI * 2); ctx.stroke();
    // lettering
    ctx.fillStyle = 'rgba(232,176,53,.8)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 118px "Cooper Black","Bookman Old Style","URW Bookman",Georgia,serif';
    ctx.save(); ctx.translate(w / 2, h * 0.5); ctx.fillText('SMOKY ACES', 0, -10); ctx.restore();
    ctx.font = 'bold 40px "Trebuchet MS",Verdana,sans-serif';
    ctx.fillStyle = 'rgba(244,230,191,.55)';
    ctx.fillText('TEXAS HOLD ’EM  •  EST. 1974', w / 2, h * 0.5 + 70);
    return c;
}

// ---------------------------------------------------------------- wood (walnut veneer) for rail, legs, panelling
export function woodCanvas(base = [92, 52, 26], seed = 3) {
    const w = 512, h = 512, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(seed);
    ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
        const y = rnd() * h, amp = rnd() * 6, f = 0.004 + rnd() * 0.01, ph = rnd() * 6;
        const dark = rnd() < 0.55;
        ctx.strokeStyle = dark ? `rgba(30,14,5,${0.1 + rnd() * 0.25})` : `rgba(160,100,50,${0.05 + rnd() * 0.15})`;
        ctx.lineWidth = 0.5 + rnd() * 2.2;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
            const yy = y + Math.sin(x * f * 6 + ph) * amp + Math.sin(x * f * 17 + ph * 2) * amp * 0.25;
            x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
        }
        ctx.stroke();
    }
    // a couple of knots
    for (let i = 0; i < 2; i++) {
        const x = rnd() * w, y = rnd() * h;
        for (let r = 4; r < 26; r += 4) {
            ctx.strokeStyle = `rgba(25,10,3,${0.35 - r * 0.01})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.ellipse(x, y, r * 1.9, r * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
        }
    }
    return c;
}

// ---------------------------------------------------------------- orange vinyl padding for the rail
export function vinylCanvas() {
    const w = 256, h = 256, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(11);
    ctx.fillStyle = '#9b3d13';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.1)' : 'rgba(255,170,90,.08)';
        const x = rnd() * w, y = rnd() * h;
        ctx.beginPath(); ctx.arc(x, y, 0.8 + rnd() * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    return c;
}

// ---------------------------------------------------------------- carpet: concentric 70s rings
export function carpetCanvas() {
    const w = 1024, h = 1024, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(5);
    ctx.fillStyle = '#5a2c12';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#8a3a10', '#c9781f', '#e3a72f', '#6b2a0e', '#7b6a1d', '#a8470f'];
    for (let ring = 12; ring > 0; ring--) {
        ctx.fillStyle = cols[ring % cols.length];
        ctx.beginPath(); ctx.arc(w / 2, h / 2, ring * 42, 0, Math.PI * 2); ctx.fill();
    }
    // corner motifs
    for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]]) {
        for (let ring = 6; ring > 0; ring--) {
            ctx.fillStyle = cols[(ring + 2) % cols.length];
            ctx.beginPath(); ctx.arc(cx, cy, ring * 46, 0, Math.PI * 2); ctx.fill();
        }
    }
    speckle(ctx, w, h, rnd, 60000, ['rgba(0,0,0,.12)', 'rgba(255,200,120,.08)', 'rgba(0,0,0,.08)'], 2);
    return c;
}

// ---------------------------------------------------------------- wallpaper: panels + stripe
export function wallCanvas() {
    const w = 512, h = 512, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(21);
    ctx.fillStyle = '#7a3b17';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
        ctx.fillStyle = (x / 64) % 2 ? '#8e4a1c' : '#6a3013';
        ctx.fillRect(x, 0, 32, h);
        ctx.fillStyle = '#c98a2a';
        ctx.fillRect(x + 30, 0, 3, h);
    }
    // fleur / flower-power medallions
    for (let y = 32; y < h; y += 128) {
        for (let x = 32; x < w; x += 128) {
            ctx.fillStyle = 'rgba(227,167,47,.35)';
            for (let p = 0; p < 6; p++) {
                ctx.beginPath(); ctx.ellipse(x + Math.cos(p * 1.047) * 10, y + Math.sin(p * 1.047) * 10, 9, 5, p * 1.047, 0, Math.PI * 2); ctx.fill();
            }
            ctx.fillStyle = 'rgba(244,230,191,.5)';
            ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        }
    }
    speckle(ctx, w, h, rnd, 20000, ['rgba(0,0,0,.1)', 'rgba(255,220,160,.05)'], 2);
    return c;
}

// ---------------------------------------------------------------- glow sprite
export function glowCanvas(color = '255,200,90') {
    const c = makeCanvas(128, 128), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, `rgba(${color},1)`);
    g.addColorStop(0.35, `rgba(${color},.45)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return c;
}

// ---------------------------------------------------------------- dealer button
export function buttonCanvas() {
    const c = makeCanvas(256, 256), ctx = c.getContext('2d');
    ctx.fillStyle = '#f4e6bf'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#b8321f'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(128, 128, 110, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(128, 128, 96, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#2a170a'; ctx.font = 'bold 120px "Cooper Black",Georgia,serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('D', 128, 138);
    return c;
}

// ---------------------------------------------------------------- chips
export const DENOMS = [
    { value: 500, color: '#6b2d86', stripe: '#f4e6bf' },
    { value: 100, color: '#1c1c1c', stripe: '#e8b035' },
    { value: 25, color: '#2f7d3b', stripe: '#f4e6bf' },
    { value: 10, color: '#2457a6', stripe: '#f4e6bf' },
    { value: 5, color: '#b8321f', stripe: '#f4e6bf' },
    { value: 1, color: '#e9e2cf', stripe: '#8a7a55' },
];

/** atlas: left half = top/bottom cap design, right half = side stripes */
export function chipCanvas(d) {
    const c = makeCanvas(512, 512), ctx = c.getContext('2d');
    // caps occupy the top-left square (0,0)-(256,256)... V is flipped in canvas, so keep to the upper half
    ctx.fillStyle = d.color; ctx.fillRect(0, 0, 512, 512);
    // cap design
    const cx = 128, cy = 128;
    ctx.fillStyle = d.color; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = d.stripe; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(cx, cy, 112, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5; ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(cx, cy, 90, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = d.stripe;
    ctx.beginPath(); ctx.arc(cx, cy, 58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.color;
    ctx.font = `bold ${d.value >= 100 ? 52 : 64}px "Trebuchet MS",Verdana,sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(d.value), cx, cy + 3);
    // edge spots
    ctx.fillStyle = d.stripe;
    for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        ctx.fillRect(cx + Math.cos(a) * 112 - 12, cy + Math.sin(a) * 112 - 12, 24, 24);
    }
    // side strip (right half): alternating blocks
    ctx.fillStyle = d.color; ctx.fillRect(256, 0, 256, 512);
    ctx.fillStyle = d.stripe;
    for (let i = 0; i < 12; i++) ctx.fillRect(256 + i * 21.3, 0, 10.6, 512);
    return c;
}

// ---------------------------------------------------------------- wall art: wild-west prints
function sunset(ctx, w, h, rnd) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#6e2a14'); g.addColorStop(0.35, '#c4511c'); g.addColorStop(0.65, '#f0a233'); g.addColorStop(1, '#f7d27a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fbe6a0';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.62, w * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,190,.35)';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.62, w * 0.27, 0, Math.PI * 2); ctx.fill();
}

function mesas(ctx, w, h) {
    ctx.fillStyle = '#5a2612';
    ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.lineTo(0, h * 0.66); ctx.lineTo(w * 0.12, h * 0.66); ctx.lineTo(w * 0.16, h * 0.72);
    ctx.lineTo(w * 0.28, h * 0.72); ctx.lineTo(w * 0.32, h * 0.62); ctx.lineTo(w * 0.46, h * 0.62); ctx.lineTo(w * 0.5, h * 0.78);
    ctx.lineTo(w * 0.7, h * 0.78); ctx.lineTo(w * 0.74, h * 0.68); ctx.lineTo(w * 0.9, h * 0.68); ctx.lineTo(w, h * 0.74); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a140a';
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
}

function paperWear(ctx, w, h, rnd) {
    for (let i = 0; i < 2500; i++) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(60,30,10,.06)' : 'rgba(255,240,200,.06)';
        ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // cream mat border
    ctx.strokeStyle = '#efe2bd'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, w - 14, h - 14);
}

/** A cowboy in profile under a big hat, against a desert sunset. */
export function cowboyArt() {
    const w = 256, h = 288, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(31);
    sunset(ctx, w, h, rnd); mesas(ctx, w, h);
    const dark = '#2a140a';
    // shoulders and vest
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(40, h); ctx.quadraticCurveTo(50, 205, 105, 195); ctx.lineTo(160, 195); ctx.quadraticCurveTo(215, 205, 226, h); ctx.closePath(); ctx.fill();
    // neck and face
    ctx.fillStyle = '#c98a55';
    ctx.beginPath(); ctx.moveTo(112, 170); ctx.lineTo(112, 200); ctx.lineTo(150, 200); ctx.lineTo(150, 170); ctx.fill();
    ctx.beginPath(); ctx.ellipse(131, 150, 30, 38, 0, 0, Math.PI * 2); ctx.fill();
    // bandana
    ctx.fillStyle = '#b8321f';
    ctx.beginPath(); ctx.moveTo(100, 192); ctx.lineTo(162, 192); ctx.lineTo(131, 232); ctx.closePath(); ctx.fill();
    // moustache and eyes
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.ellipse(131, 166, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(116, 142, 10, 3); ctx.fillRect(137, 142, 10, 3);
    // hat: brim, crown, band
    ctx.beginPath(); ctx.ellipse(131, 118, 92, 17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(86, 114); ctx.quadraticCurveTo(90, 52, 131, 56); ctx.quadraticCurveTo(172, 52, 176, 114); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c4511c'; ctx.fillRect(87, 98, 88, 9);
    // sheriff star
    ctx.fillStyle = '#e3a72f';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 6 : 14, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(80 + Math.cos(a) * r, 235 + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    paperWear(ctx, w, h, rnd);
    return c;
}

/** A horse silhouette standing in front of a saguaro and a desert sunset. */
export function horseArt() {
    const w = 256, h = 288, c = makeCanvas(w, h), ctx = c.getContext('2d'), rnd = mulberry32(47);
    sunset(ctx, w, h, rnd); mesas(ctx, w, h);
    const dark = '#2a140a';
    ctx.fillStyle = dark; ctx.strokeStyle = dark; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // saguaro
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(42, 246); ctx.lineTo(42, 140); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(42, 200); ctx.lineTo(24, 200); ctx.lineTo(24, 168); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(42, 180); ctx.lineTo(62, 180); ctx.lineTo(62, 152); ctx.stroke();
    // horse body
    ctx.beginPath(); ctx.ellipse(140, 190, 58, 27, -0.05, 0, Math.PI * 2); ctx.fill();
    // chest and neck
    ctx.beginPath(); ctx.moveTo(176, 175); ctx.quadraticCurveTo(200, 160, 204, 120); ctx.lineTo(222, 112); ctx.lineTo(226, 128);
    ctx.quadraticCurveTo(212, 150, 196, 206); ctx.closePath(); ctx.fill();
    // head
    ctx.beginPath(); ctx.moveTo(208, 112); ctx.lineTo(238, 128); ctx.quadraticCurveTo(250, 142, 242, 150); ctx.lineTo(224, 142); ctx.lineTo(206, 124); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(206, 112); ctx.lineTo(204, 98); ctx.lineTo(214, 108); ctx.fill();
    // mane
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(204, 112); ctx.quadraticCurveTo(190, 130, 184, 160); ctx.stroke();
    // tail
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(84, 180); ctx.quadraticCurveTo(58, 190, 62, 236); ctx.stroke();
    // legs
    ctx.lineWidth = 9;
    for (const [x0, x1] of [[176, 180], [160, 156], [112, 108], [96, 90]]) { ctx.beginPath(); ctx.moveTo(x0, 208); ctx.lineTo(x1, 252); ctx.stroke(); }
    // ground
    ctx.fillStyle = dark; ctx.fillRect(0, h * 0.86, w, h * 0.14);
    paperWear(ctx, w, h, rnd);
    return c;
}
