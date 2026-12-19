// All sound is synthesised with WebAudio: no samples to download.
let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;

export function unlock() {
    if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.9;
        const comp = ctx.createDynamicsCompressor();
        master.connect(comp).connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.9;
}

const rnd = (a, b) => a + Math.random() * (b - a);

// a short burst of filtered noise
function noise(t, dur, { type = 'bandpass', freq = 3000, q = 1, gain = 0.3, attack = 0.002, sweepTo = null } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, rnd(0, 1.5));
    src.stop(t + dur + 0.02);
}

function tone(t, dur, freq, { type = 'sine', gain = 0.2, endFreq = null } = {}) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
}

/** Riffle shuffle: two half-decks flutter together, then a bridge and a tap on the table. */
export function shuffle(ms = 2000) {
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.05;
    const total = ms / 1000;
    // cut
    noise(t0, 0.12, { freq: 1800, q: 0.8, gain: 0.22 });
    // riffle: accelerating run of card flicks
    const riffleEnd = total * 0.55;
    let t = 0.2;
    while (t < riffleEnd) {
        const p = t / riffleEnd;
        noise(t0 + t, 0.035, { freq: rnd(3200, 6500), q: rnd(1.5, 3), gain: 0.16 + p * 0.12, attack: 0.001 });
        t += rnd(0.012, 0.03) * (1.5 - p * 0.6);
    }
    // push the halves together
    noise(t0 + riffleEnd + 0.02, 0.18, { freq: 900, q: 0.6, gain: 0.2, sweepTo: 400 });
    // second, quicker riffle
    t = riffleEnd + 0.25;
    const end2 = total * 0.88;
    while (t < end2) {
        noise(t0 + t, 0.03, { freq: rnd(3500, 7000), q: rnd(1.5, 3), gain: rnd(0.12, 0.26), attack: 0.001 });
        t += rnd(0.01, 0.022);
    }
    // squaring the deck on the felt
    noise(t0 + total * 0.92, 0.07, { freq: 500, q: 0.7, gain: 0.35 });
    noise(t0 + total * 0.96, 0.05, { freq: 700, q: 0.7, gain: 0.25 });
}

export function deal() {
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(t, 0.11, { type: 'highpass', freq: 2500, sweepTo: 7000, gain: 0.2, attack: 0.01 });
    noise(t + 0.09, 0.04, { freq: 700, q: 0.8, gain: 0.18, attack: 0.001 });
}

export function flip() {
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(t, 0.07, { type: 'highpass', freq: 3500, gain: 0.14, attack: 0.008 });
    noise(t + 0.06, 0.03, { freq: 900, q: 0.8, gain: 0.1, attack: 0.001 });
}

/** A single chip landing on other chips: ceramic clack. */
function clack(t, strength = 1) {
    const base = rnd(1900, 2700);
    tone(t, 0.07, base, { type: 'triangle', gain: 0.11 * strength, endFreq: base * 0.8 });
    tone(t, 0.045, base * 1.9, { type: 'sine', gain: 0.05 * strength });
    noise(t, 0.03, { freq: rnd(3500, 5500), q: 1.5, gain: 0.2 * strength, attack: 0.0007 });
    noise(t, 0.05, { freq: 800, q: 1, gain: 0.1 * strength, attack: 0.001 });
}

/** n chips tumbling and stacking */
export function chips(n = 3) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    n = Math.max(1, Math.min(n, 14));
    let t = 0;
    for (let i = 0; i < n; i++) {
        clack(t0 + t, rnd(0.7, 1.1));
        t += rnd(0.04, 0.09);
    }
    // a slide as the pile settles
    if (n > 3) noise(t0 + t, 0.12, { freq: 2200, q: 0.8, gain: 0.08 });
}

/** the pot sliding to the winner: a longer, cascading rattle */
export function chipsCascade(n = 8) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    n = Math.max(3, Math.min(n, 20));
    let t = 0;
    for (let i = 0; i < n; i++) {
        clack(t0 + t, rnd(0.5, 1.0));
        t += rnd(0.03, 0.07);
    }
}

export function check() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(t, 0.09, 150, { gain: 0.35, endFreq: 70 });
    noise(t, 0.05, { freq: 600, q: 0.7, gain: 0.25, attack: 0.001 });
    tone(t + 0.13, 0.09, 140, { gain: 0.3, endFreq: 65 });
    noise(t + 0.13, 0.05, { freq: 600, q: 0.7, gain: 0.22, attack: 0.001 });
}

export function fold() {
    if (!ctx) return;
    const t = ctx.currentTime;
    noise(t, 0.28, { type: 'bandpass', freq: 1500, q: 0.7, sweepTo: 4200, gain: 0.18, attack: 0.03 });
}

export function turn() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(t, 0.7, 880, { gain: 0.12 });
    tone(t, 0.5, 1760, { gain: 0.04 });
    tone(t + 0.12, 0.9, 1318.5, { gain: 0.1 });
}

export function win() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(t + i * 0.1, 0.6, f, { type: 'triangle', gain: 0.1 });
        tone(t + i * 0.1, 0.4, f * 2, { gain: 0.03 });
    });
}
