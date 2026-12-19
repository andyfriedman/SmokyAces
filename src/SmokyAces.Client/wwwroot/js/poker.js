// The Babylon.js poker table. Blazor feeds it server events; every client plays the same events for the same durations.
import * as audio from './audio.js?v=1797640014';
import * as T from './textures.js?v=1797640014';
import { cardFaceCanvas, cardBackCanvas, CARD_W, CARD_H } from './cards.js?v=1797640014';
import { buildScene } from './scene.js?v=1797640014';
import { ChipFactory, Pile, breakdown, CHIP_H } from './chips.js?v=1797640014';
import { TABLE_Y, slots, BOARD, DECK, POT, slotOf } from './layout.js?v=1797640014';

let engine, scene, camera, shadow, factory;
let my = 0;
let speed = 1;
let backMats = [];
const faceMats = new Map();
const stacks = [], bets = [];
let potPile;
let hole = [[], [], [], []];     // per seat: CardObj[]
let board = [];                  // CardObj[]
let puck, puckSeat = -1;
let ring, ringSlot = -1;
let deckMesh;
let tmpMeshes = new Set();
let started = false;

const V3 = (x, y, z) => new BABYLON.Vector3(x, y, z);
const CARD_Y = TABLE_Y + 0.006;
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms / speed)));

/** Time-based tween that still finishes if the tab is hidden and frames stop. */
function tween(ms, fn, easing = ease) {
    ms = Math.max(1, ms / speed);
    return new Promise(resolve => {
        const t0 = performance.now();
        let finished = false, obs, timer;
        const finish = () => {
            if (finished) return;
            finished = true;
            scene.onBeforeRenderObservable.remove(obs);
            clearTimeout(timer);
            fn(1);
            resolve();
        };
        obs = scene.onBeforeRenderObservable.add(() => {
            const t = Math.min(1, (performance.now() - t0) / ms);
            fn(easing(t));
            if (t >= 1) finish();
        });
        timer = setTimeout(finish, ms + 150);
    });
}

// ================================================================== cards
class CardObj {
    constructor(code = -1) {
        this.code = code;
        this.faceUp = false;
        this.root = new BABYLON.TransformNode('card', scene);
        this.front = BABYLON.MeshBuilder.CreateGround('cf', { width: CARD_W, height: CARD_H }, scene);
        this.front.parent = this.root; this.front.position.y = 0.003;
        this.back = BABYLON.MeshBuilder.CreateGround('cb', { width: CARD_W, height: CARD_H }, scene);
        this.back.parent = this.root; this.back.position.y = -0.003; this.back.rotation.x = Math.PI;
        this.back.material = backMats[(Math.random() * backMats.length) | 0];
        this.front.material = code >= 0 ? faceMat(code) : this.back.material;
        for (const m of [this.front, this.back]) { m.receiveShadows = true; m.isPickable = false; shadow.addShadowCaster(m); }
        // faceUp: root.rotation.z = 0; face down: PI
        this.root.rotation.z = Math.PI;
    }
    setCode(code) {
        this.code = code;
        this.front.material = faceMat(code);
    }
    get position() { return this.root.position; }
    get rotation() { return this.root.rotation; }
    dispose() {
        shadow.removeShadowCaster(this.front); shadow.removeShadowCaster(this.back);
        this.front.dispose(); this.back.dispose(); this.root.dispose();
    }
}

function faceMat(code) {
    let m = faceMats.get(code);
    if (!m) {
        m = cardMaterial(T.toTexture(scene, cardFaceCanvas(code), { name: 'card' + code }));
        faceMats.set(code, m);
    }
    return m;
}

function cardMaterial(tex) {
    tex.hasAlpha = true;
    const m = new BABYLON.StandardMaterial('cardMat', scene);
    m.diffuseTexture = tex;
    m.useAlphaFromDiffuseTexture = true;
    m.transparencyMode = BABYLON.Material.MATERIAL_ALPHATEST;
    m.alphaCutOff = 0.45;
    m.specularColor = new BABYLON.Color3(0, 0, 0);
    m.specularPower = 12;
    m.diffuseColor = new BABYLON.Color3(0.8, 0.8, 0.8);
    m.emissiveColor = new BABYLON.Color3(0.03, 0.028, 0.022);
    m.backFaceCulling = true;
    return m;
}

function holePose(seat, i) {
    const s = slots[slotOf(seat, my)];
    const mine = slotOf(seat, my) === 0;
    const c = s.cards[i];
    const jitter = (i === 0 ? -1 : 1) * 0.05 + Math.sin(seat * 3.1 + i) * 0.04;
    return { x: c.x, z: c.z, y: CARD_Y + i * 0.006, yaw: s.yaw + jitter, scale: mine ? 1.14 : 1 };
}

function boardPose(i) {
    const b = BOARD[i];
    return { x: b.x, z: b.z, y: CARD_Y, yaw: Math.sin(i * 2.3) * 0.04 };
}

function place(card, pose, faceUp) {
    card.position.set(pose.x, pose.y, pose.z);
    card.rotation.set(0, pose.yaw, faceUp ? 0 : Math.PI);
    card.root.scaling.setAll(pose.scale ?? 1);
    card.faceUp = faceUp;
}

function flyCard(card, pose, ms, { arc = 0.35, spin = 0, flipTo = null } = {}) {
    const x0 = card.position.x, y0 = card.position.y, z0 = card.position.z;
    const yaw0 = card.rotation.y, s0 = card.root.scaling.x;
    const z0r = card.rotation.z;
    const zTarget = flipTo === null ? z0r : (flipTo ? 0 : Math.PI);
    return tween(ms, t => {
        card.position.set(x0 + (pose.x - x0) * t, y0 + (pose.y - y0) * t + Math.sin(Math.PI * t) * arc, z0 + (pose.z - z0) * t);
        card.rotation.y = yaw0 + (pose.yaw - yaw0) * t + spin * Math.sin(Math.PI * t);
        card.rotation.z = z0r + (zTarget - z0r) * t;
        card.root.scaling.setAll(s0 + ((pose.scale ?? 1) - s0) * t);
    }, easeOut);
}

async function flipCard(card, code, lift = 0.22) {
    if (code >= 0 && card.code !== code) card.setCode(code);
    audio.flip();
    const y0 = card.position.y;
    const z0 = card.rotation.z;
    card.faceUp = true;
    await tween(360, t => {
        card.position.y = y0 + Math.sin(Math.PI * t) * lift;
        card.rotation.z = z0 * (1 - t);
    });
}

// ================================================================== chips
function flatChips(amount, max = 7) {
    const all = [];
    for (const { d, n } of breakdown(amount)) for (let i = 0; i < Math.min(n, 4); i++) all.push(d.value);
    if (all.length <= max) return all;
    const out = [];
    for (let i = 0; i < max; i++) out.push(all[Math.floor(i * all.length / max)]);
    return out;
}

/** Fly a handful of chips between two spots, then call onLand once they have all arrived. */
async function flyChips(amount, from, to, { ms = 480, stagger = 55, sound = 'stack' } = {}) {
    const values = flatChips(amount);
    const jobs = values.map(async (v, i) => {
        await sleep(i * stagger);
        const chip = factory.make(v);
        tmpMeshes.add(chip);
        const a = from.clone(), b = to.clone();
        a.x += (Math.random() - 0.5) * 0.08; a.z += (Math.random() - 0.5) * 0.08;
        b.x += (Math.random() - 0.5) * 0.12; b.z += (Math.random() - 0.5) * 0.12;
        chip.position.copyFrom(a);
        chip.rotation.set(0, Math.random() * 6, 0);
        const spin = (Math.random() - 0.5) * 3;
        await tween(ms, t => {
            chip.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * 0.45, a.z + (b.z - a.z) * t);
            chip.rotation.x = Math.sin(Math.PI * t) * spin * 0.4;
            chip.rotation.y += 0.02;
        }, easeOut);
        tmpMeshes.delete(chip);
        factory.dispose(chip);
    });
    await Promise.all(jobs);
    if (sound === 'stack') audio.chips(values.length);
    else if (sound === 'cascade') audio.chipsCascade(values.length * 2);
}

const above = (p, y = 0.1) => V3(p.x, TABLE_Y + y, p.z);

// ================================================================== table furniture
function buildTableBits() {
    factory = new ChipFactory(scene, shadow);
    for (let slot = 0; slot < 4; slot++) {
        const s = slots[slot];
        stacks[slot] = new Pile(factory, s.stack, s.side, { maxPerRow: slot % 2 ? 2 : 3, spacing: 0.25, rowSpacing: 0.25 });
        bets[slot] = new Pile(factory, s.bet, s.side, { maxPerRow: slot % 2 ? 2 : 3, spacing: 0.25, rowSpacing: 0.25 });
    }
    potPile = new Pile(factory, POT, { x: 1, z: 0 }, { maxPerRow: 4, spacing: 0.27, rowSpacing: 0.27 });

    backMats = [0, 1, 2].map(v => cardMaterial(T.toTexture(scene, cardBackCanvas(v), { name: 'back' + v })));

    // the deck
    deckMesh = new BABYLON.TransformNode('deck', scene);
    const body = BABYLON.MeshBuilder.CreateBox('deckBody', { width: CARD_W * 0.98, height: 0.13, depth: CARD_H * 0.98 }, scene);
    body.parent = deckMesh; body.position.y = 0.065;
    const edgeMat = new BABYLON.StandardMaterial('deckEdge', scene);
    edgeMat.diffuseColor = new BABYLON.Color3(0.9, 0.84, 0.68); edgeMat.specularColor = BABYLON.Color3.Black();
    body.material = edgeMat;
    const top = BABYLON.MeshBuilder.CreateGround('deckTop', { width: CARD_W, height: CARD_H }, scene);
    top.parent = deckMesh; top.position.y = 0.132; top.material = backMats[0];
    deckMesh.position.set(DECK.x, TABLE_Y, DECK.z);
    deckMesh.rotation.y = 0.12;
    shadow.addShadowCaster(body);

    // dealer button
    puck = BABYLON.MeshBuilder.CreateCylinder('puck', { diameter: 0.3, height: 0.045, tessellation: 32 }, scene);
    const pm = new BABYLON.StandardMaterial('puckMat', scene);
    pm.diffuseTexture = T.toTexture(scene, T.buttonCanvas(), { name: 'puck' });
    pm.specularColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    puck.material = pm;
    puck.position.set(DECK.x, TABLE_Y + 0.03, DECK.z + 0.5);
    puck.isVisible = false;
    shadow.addShadowCaster(puck);

    // glowing ring under whoever is to act
    ring = BABYLON.MeshBuilder.CreateGround('turnRing', { width: 1.9, height: 1.9 }, scene);
    const rm = new BABYLON.StandardMaterial('ringMat', scene);
    const tex = T.toTexture(scene, T.glowCanvas('255,196,70'), { name: 'ringTex' });
    tex.hasAlpha = true;
    rm.diffuseTexture = tex; rm.useAlphaFromDiffuseTexture = true;
    rm.emissiveColor = new BABYLON.Color3(1, 0.75, 0.3); rm.disableLighting = true;
    rm.alphaMode = BABYLON.Engine.ALPHA_ADD;
    ring.material = rm;
    ring.position.y = TABLE_Y + 0.004;
    ring.isVisible = false; ring.isPickable = false;
    let t = 0;
    scene.onBeforeRenderObservable.add(() => {
        t += engine.getDeltaTime() / 1000;
        if (ring.isVisible) ring.visibility = 0.55 + Math.sin(t * 4) * 0.25;
    });
}

// ================================================================== resolution
// The table is drawn offscreen first (for the colour grade, grain and antialiasing), so the drawing size must stay
// within what the browser says its GPU can handle, and sharpness is capped at 2x on very high-DPI screens. Without
// this, privacy-hardened browsers such as LibreWolf lost the whole table once the window got large.
function sizeLimit(engine) {
    const gl = engine._gl, caps = engine.getCaps();
    const sizes = [caps.maxTextureSize, caps.maxRenderTextureSize];
    try { sizes.push(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)); } catch { }
    return Math.min(...sizes.filter(n => n > 0));
}

function fitResolution(engine, canvas, limit) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth * ratio, h = canvas.clientHeight * ratio;
    const shrink = Math.max(1, w / limit, h / limit);
    engine.setHardwareScalingLevel(shrink / ratio);
    engine.resize();
}

// ================================================================== events
// Returns null when the table is up, otherwise why it couldn't start: 'load', 'graphics' or 'other'.
export async function init(canvasId) {
    if (started) return null;
    if (typeof BABYLON === 'undefined') return 'load';
    const canvas = document.getElementById(canvasId);
    try {
        engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false, antialias: true }, true);
    } catch (e) {
        console.error('3D table: no WebGL', e);
        engine = null;
        return 'graphics';
    }
    // Size the drawing before the scene builds its offscreen images.
    const limit = sizeLimit(engine);
    console.info(`3D table: drawing size limit ${limit}px, device pixel ratio ${window.devicePixelRatio}`);
    canvas.addEventListener('webglcontextlost', () => console.warn('3D table: the browser dropped the graphics context'));
    fitResolution(engine, canvas, limit);
    let built;
    try {
        built = buildScene(engine, canvas);
        ({ scene, camera, shadow } = built);
        buildTableBits();
    } catch (e) {
        console.error('3D table failed to build', e);
        engine.dispose();
        engine = null;
        return 'other';
    }
    started = true;
    engine.runRenderLoop(() => scene.render());
    addEventListener('resize', () => { fitResolution(engine, canvas, limit); built.fit(); });
    window.poker = { engine, scene, camera, stacks, bets, pot: () => potPile, state: () => ({ hole, board, my }) };
    addEventListener('pointerdown', audio.unlock, true);
    addEventListener('keydown', audio.unlock, true);
    return null;
}

export function dispose() { engine?.dispose(); started = false; }
export const unlockAudio = () => audio.unlock();
export const setMuted = m => audio.setMuted(m);
export function cue(name) { if (name === 'turn') audio.turn(); }

function clearCards() {
    for (const row of hole) for (const c of row) c.dispose();
    hole = [[], [], [], []];
    for (const c of board) c.dispose();
    board = [];
}

export function reset() {
    clearCards();
    for (const p of [...stacks, ...bets, potPile]) p.clear();
    for (const m of tmpMeshes) m.dispose();
    tmpMeshes.clear();
    puck.isVisible = false; puckSeat = -1;
    ring.isVisible = false; ringSlot = -1;
}

async function sweepCards() {
    const all = [...hole.flat(), ...board];
    hole = [[], [], [], []]; board = [];
    if (all.length === 0) return;
    const target = { x: DECK.x, y: TABLE_Y + 0.14, z: DECK.z, yaw: 0.12 };
    await Promise.all(all.map(async (c, i) => {
        await sleep(i * 25);
        await flyCard(c, { ...target, scale: 0.9 }, 330, { arc: 0.15, flipTo: false });
        c.dispose();
    }));
}

async function doShuffle(ms) {
    audio.shuffle(ms / speed);
    const t0 = performance.now();
    const sweep = sweepCards();
    const left = DECK.x - 0.5, right = DECK.x + 0.5;
    await sweep;
    // two half decks riffle together
    const halves = [[], []];
    for (let h = 0; h < 2; h++) {
        for (let i = 0; i < 9; i++) {
            const c = new CardObj(-1);
            place(c, { x: DECK.x, y: TABLE_Y + 0.14 + i * 0.004, z: DECK.z, yaw: 0.12 }, false);
            halves[h].push(c); tmpMeshes.add(c.root);
        }
    }
    deckMesh.setEnabled(false);
    await Promise.all(halves.flat().map((c, k) => {
        const h = k < 9 ? 0 : 1;
        return flyCard(c, { x: h ? right : left, y: TABLE_Y + 0.02 + (k % 9) * 0.006, z: DECK.z + (h ? 0.05 : -0.05), yaw: h ? -0.2 : 0.4 }, 260, { arc: 0.12 });
    }));
    // riffle
    const riffleMs = Math.max(300, ms - 1100);
    await Promise.all(halves.flat().map(async (c, k) => {
        const h = k < 9 ? 0 : 1, i = k % 9;
        await sleep(((i * 2 + h) / 18) * riffleMs * 0.7);
        await flyCard(c, { x: DECK.x, y: TABLE_Y + 0.14 + (i * 2 + h) * 0.004, z: DECK.z, yaw: 0.12 + (Math.random() - 0.5) * 0.05 }, riffleMs * 0.3, { arc: 0.08 });
    }));
    // bridge: lift and square the deck
    await tween(220, t => { for (const c of halves.flat()) c.position.y += Math.sin(Math.PI * t) * 0.004; });
    for (const c of halves.flat()) { tmpMeshes.delete(c.root); c.dispose(); }
    deckMesh.setEnabled(true);
    const left_ms = ms - (performance.now() - t0) * speed;
    if (left_ms > 50) await sleep(left_ms);
}

async function dealCard(seat, index, code) {
    const slot = slotOf(seat, my);
    const card = new CardObj(code);
    place(card, { x: DECK.x, y: TABLE_Y + 0.15, z: DECK.z, yaw: 0.12, scale: 0.95 }, false);
    hole[seat][index] = card;
    audio.deal();
    const pose = holePose(seat, index);
    await flyCard(card, pose, 260, { arc: 0.3, spin: 0.5 });
    if (slot === 0 && code >= 0) flipCard(card, code, 0.12);
}

async function playBet(seat, amount) {
    const slot = slotOf(seat, my);
    const stack = stacks[slot], bet = bets[slot];
    const from = above(slots[slot].stack, 0.25);
    stack.set(stack.amount - amount);
    await flyChips(amount, from, above(slots[slot].bet, 0.12), { ms: 420 });
    bet.set(bet.amount + amount);
}

async function playCollect() {
    const jobs = [];
    let total = 0;
    for (let slot = 0; slot < 4; slot++) {
        const bet = bets[slot];
        if (bet.amount <= 0) continue;
        const amt = bet.amount; total += amt;
        const from = above(slots[slot].bet, 0.12);
        bet.set(0);
        jobs.push(flyChips(amt, from, above(POT, 0.15), { ms: 430, sound: null }));
    }
    await Promise.all(jobs);
    if (total > 0) { potPile.set(potPile.amount + total); audio.chips(6); }
}

async function playPayout(seat, amount) {
    const slot = slotOf(seat, my);
    potPile.set(Math.max(0, potPile.amount - amount));
    if (slotOf(seat, my) === 0) audio.win();
    const pulse = hole[seat]?.length ? pulseCards(hole[seat]) : Promise.resolve();
    await flyChips(amount, above(POT, 0.2), above(slots[slot].stack, 0.2), { ms: 620, sound: 'cascade' });
    stacks[slot].set(stacks[slot].amount + amount);
    await pulse;
}

function pulseCards(cards) {
    return tween(900, t => {
        const k = 1 + Math.sin(Math.PI * t) * 0.12;
        for (const c of cards) c.root.scaling.setAll(k * (c.root.scaling.x > 1.05 ? 1 : 1));
    });
}

async function playFold(seat) {
    audio.fold();
    const cards = hole[seat]; hole[seat] = [];
    const slot = slots[slotOf(seat, my)];
    const target = { x: slot.pos.x + slot.dir.x * 0.5, y: CARD_Y + 0.02, z: slot.pos.z + slot.dir.z * 0.5, yaw: slot.yaw + 0.8, scale: 0.9 };
    await Promise.all(cards.map(async (c, i) => {
        await sleep(i * 60);
        await flyCard(c, { ...target, x: target.x + i * 0.04 }, 360, { arc: 0.2, flipTo: false, spin: 0.6 });
        await tween(180, t => c.root.scaling.setAll(0.9 * (1 - t) + 0.001));
        c.dispose();
    }));
}

async function playCheck(seat) {
    audio.check();
    const cards = hole[seat];
    await tween(340, t => { for (const c of cards) c.position.y += Math.sin(Math.PI * t) * 0.003; });
}

async function playBoard(e) {
    await Promise.all(e.cards.map(async (code, k) => {
        await sleep(k * 150);
        const idx = e.index + k;
        const card = new CardObj(code);
        place(card, { x: DECK.x, y: TABLE_Y + 0.15, z: DECK.z, yaw: 0.12 }, false);
        board[idx] = card;
        audio.deal();
        await flyCard(card, boardPose(idx), 320, { arc: 0.35, spin: 0.3 });
        await sleep(60);
        await flipCard(card, code, 0.2);
    }));
}

async function playReveal(e) {
    const cards = hole[e.seat] ?? [];
    await Promise.all(cards.map(async (c, i) => {
        await sleep(i * 130);
        if (c.faceUp) return;
        await flipCard(c, e.cards[i], 0.3);
    }));
}

async function playButton(seat) {
    const slot = slots[slotOf(seat, my)];
    const target = { x: slot.button.x, z: slot.button.z };
    puck.isVisible = true;
    if (puckSeat < 0) puck.position.set(target.x, TABLE_Y + 0.03, target.z);
    puckSeat = seat;
    const x0 = puck.position.x, z0 = puck.position.z;
    await tween(520, t => {
        puck.position.set(x0 + (target.x - x0) * t, TABLE_Y + 0.03 + Math.sin(Math.PI * t) * 0.25, z0 + (target.z - z0) * t);
        puck.rotation.y = t * 6.28;
    });
    audio.check();
}

export async function playEvent(e, mySeat, playbackSpeed = 1) {
    if (!started) return;
    my = mySeat; speed = playbackSpeed || 1;
    try {
        switch (e.type) {
            case 'shuffle': await doShuffle(e.durationMs); break;
            case 'button': await playButton(e.seat); break;
            case 'deal': await dealCard(e.seat, e.index, e.cards[0]); break;
            case 'bet': await playBet(e.seat, e.amount); break;
            case 'collect': await playCollect(); break;
            case 'payout': await playPayout(e.seat, e.amount); break;
            case 'fold': await playFold(e.seat); break;
            case 'check': await playCheck(e.seat); break;
            case 'board': await playBoard(e); break;
            case 'reveal': await playReveal(e); break;
            default: break;
        }
    } catch (err) { console.error('event failed', e.type, err); }
    // keep every client on the same clock: an event always lasts at least its server duration
    // (the server waits that long before it sends anything else)
}

// ================================================================== reconcile with the server's state
export function sync(state) {
    if (!started) return;
    my = state.mySeat;
    // players' chips and bets
    for (let seat = 0; seat < 4; seat++) {
        const slot = slotOf(seat, my);
        const p = state.players[seat];
        const chips = p && !p.busted ? p.chips : 0;
        if (stacks[slot].amount !== chips) stacks[slot].set(chips);
        const bet = p ? p.bet : 0;
        if (bets[slot].amount !== bet) bets[slot].set(bet);
    }
    if (potPile.amount !== state.pot) potPile.set(state.pot);

    // hole cards
    for (let seat = 0; seat < 4; seat++) {
        const p = state.players[seat];
        const want = p && !p.folded ? p.cards : [];
        const have = hole[seat];
        const mismatch = have.length !== want.length || want.some((c, i) => c >= 0 && have[i].code !== c)
            || want.some((c, i) => c >= 0 && !have[i].faceUp);
        if (mismatch) {
            for (const c of have) c.dispose();
            hole[seat] = want.map((code, i) => {
                const card = new CardObj(code);
                place(card, holePose(seat, i), code >= 0);
                return card;
            });
        }
    }

    // community cards
    const want = state.board;
    const mismatch = board.length !== want.length || want.some((c, i) => !board[i] || board[i].code !== c || !board[i].faceUp);
    if (mismatch) {
        for (const c of board) c?.dispose();
        board = want.map((code, i) => {
            const card = new CardObj(code);
            place(card, boardPose(i), true);
            return card;
        });
    }

    // dealer button
    const dealer = state.players.findIndex(p => p?.isDealer);
    if (dealer >= 0 && state.handNumber > 0) {
        puck.isVisible = true;
        if (dealer !== puckSeat) {
            const s = slots[slotOf(dealer, my)];
            puck.position.set(s.button.x, TABLE_Y + 0.03, s.button.z);
            puckSeat = dealer;
        }
    } else if (state.phase === 0) { puck.isVisible = false; puckSeat = -1; }

    // who is to act
    const acting = state.phase === 1 ? state.actingSeat : -1;
    if (acting >= 0) {
        const s = slots[slotOf(acting, my)];
        ring.position.set(s.pos.x + s.dir.x * 0.1, TABLE_Y + 0.004, s.pos.z + s.dir.z * 0.1);
        ring.isVisible = true;
    } else ring.isVisible = false;
}
// layout v2
