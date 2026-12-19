// Card faces and backs, drawn procedurally and deliberately worn: creases, scuffed corners, stains, yellowed edges.
import { makeCanvas, mulberry32 } from './textures.js?v=1797640014';

export const CARD_W = 0.42;
export const CARD_H = 0.6;
const W = 256, H = 358, R = 18;

const INK_BLACK = '#1b1612';
const INK_RED = '#a3261c';

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function pip(ctx, suit, x, y, s, flip = false) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.rotate(Math.PI);
    ctx.scale(s, s);
    ctx.beginPath();
    switch (suit) {
        case 2: // hearts
            ctx.moveTo(0, 0.9);
            ctx.bezierCurveTo(-1.5, -0.1, -1.0, -1.2, 0, -0.45);
            ctx.bezierCurveTo(1.0, -1.2, 1.5, -0.1, 0, 0.9);
            break;
        case 1: // diamonds
            ctx.moveTo(0, -1.1); ctx.quadraticCurveTo(0.2, -0.3, 0.8, 0); ctx.quadraticCurveTo(0.2, 0.3, 0, 1.1);
            ctx.quadraticCurveTo(-0.2, 0.3, -0.8, 0); ctx.quadraticCurveTo(-0.2, -0.3, 0, -1.1);
            break;
        case 3: // spades
            ctx.moveTo(0, -1.05);
            ctx.bezierCurveTo(1.7, 0.1, 1.1, 0.9, 0.3, 0.5);
            ctx.quadraticCurveTo(0.35, 0.9, 0.55, 1.1); ctx.lineTo(-0.55, 1.1); ctx.quadraticCurveTo(-0.35, 0.9, -0.3, 0.5);
            ctx.bezierCurveTo(-1.1, 0.9, -1.7, 0.1, 0, -1.05);
            break;
        default: // clubs
            ctx.arc(0, -0.5, 0.52, 0, Math.PI * 2);
            ctx.moveTo(0.95, 0.35); ctx.arc(0.52, 0.35, 0.52, 0, Math.PI * 2);
            ctx.moveTo(-0.0, 0.35); ctx.arc(-0.52, 0.35, 0.52, 0, Math.PI * 2);
            ctx.moveTo(0, 0); ctx.lineTo(0.28, 1.1); ctx.lineTo(-0.28, 1.1);
    }
    ctx.fill();
    ctx.restore();
}

// standard pip layouts on a 3-column grid (x in -1..1, y in -1..1)
const LAYOUTS = {
    2: [[0, -1], [0, 1]],
    3: [[0, -1], [0, 0], [0, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
    9: [[-1, -1], [1, -1], [-1, -0.33], [1, -0.33], [0, 0], [-1, 0.33], [1, 0.33], [-1, 1], [1, 1]],
    10: [[-1, -1], [1, -1], [0, -0.66], [-1, -0.33], [1, -0.33], [-1, 0.33], [1, 0.33], [0, 0.66], [-1, 1], [1, 1]],
};

const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

function wear(ctx, rnd, { back = false } = {}) {
    // subtle paper grain
    for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rnd() < 0.5 ? `rgba(90,60,25,${0.03 + rnd() * 0.05})` : `rgba(255,250,235,${0.05 + rnd() * 0.07})`;
        ctx.fillRect(rnd() * W, rnd() * H, 0.6 + rnd() * 1.6, 0.6 + rnd() * 1.0);
    }
    // gently yellowed, darkened edges
    const edge = 18;
    const sides = [[0, 0, W, 0, 0, edge], [0, H, W, H, 0, -edge], [0, 0, 0, H, edge, 0], [W, 0, W, H, -edge, 0]];
    for (const [x1, y1, x2, y2, dx, dy] of sides) {
        const g = ctx.createLinearGradient(x1, y1, x1 + dx, y1 + dy);
        g.addColorStop(0, 'rgba(120,85,35,0.16)');
        g.addColorStop(1, 'rgba(120,85,35,0)');
        ctx.fillStyle = g;
        if (dx === 0) ctx.fillRect(x1, dy > 0 ? y1 : y1 + dy, W, Math.abs(dy)); else ctx.fillRect(dx > 0 ? x1 : x1 + dx, y1, Math.abs(dx), H);
    }
    // soft, rubbed corners
    for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
        const r = 10 + rnd() * 10;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, back ? 'rgba(240,225,190,.6)' : 'rgba(245,238,215,.65)');
        g.addColorStop(1, 'rgba(245,238,215,0)');
        ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
}

function finish(canvas) {
    // punch rounded corners out of the card
    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000';
    roundRect(ctx, 0, 0, W, H, R); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // a bevel line along the edge
    ctx.strokeStyle = 'rgba(120,90,50,.45)'; ctx.lineWidth = 2;
    roundRect(ctx, 1, 1, W - 2, H - 2, R); ctx.stroke();
    return canvas;
}

// crown for kings and queens, a plumed cap for jacks; drawn in the current ink
function courtCrest(ctx, rank, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.9;
    if (rank === 11) {                       // jack: cap with a feather
        ctx.beginPath(); ctx.ellipse(0, 8, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-20, 6); ctx.quadraticCurveTo(-16, -20, 6, -20); ctx.quadraticCurveTo(22, -20, 20, 6); ctx.closePath(); ctx.fill();
        ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(8, -18); ctx.bezierCurveTo(30, -34, 44, -22, 38, -4); ctx.stroke();
    } else {
        const k = rank === 13, n = k ? 3 : 5, wd = k ? 74 : 70, top = k ? -22 : -16;
        ctx.beginPath();
        ctx.moveTo(-wd / 2, 14);
        ctx.lineTo(-wd / 2, 0);
        for (let i = 0; i < n; i++) {
            const x0 = -wd / 2 + wd * i / n, x1 = -wd / 2 + wd * (i + 0.5) / n, x2 = -wd / 2 + wd * (i + 1) / n;
            ctx.lineTo(x0, i ? 0 : 0);
            ctx.lineTo(x1, top);
            ctx.lineTo(x2, 0);
        }
        ctx.lineTo(wd / 2, 14);
        ctx.closePath(); ctx.fill();
        for (let i = 0; i < n; i++) {        // jewels on the tips
            const x1 = -wd / 2 + wd * (i + 0.5) / n;
            ctx.beginPath(); ctx.arc(x1, top - 4, k ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1; ctx.fillStyle = '#efe2bd';   // band highlight
        ctx.fillRect(-wd / 2 + 6, 7, wd - 12, 2.5);
    }
    ctx.restore();
}

export function cardFaceCanvas(card) {
    const rank = card % 13 + 2, suit = Math.floor(card / 13);
    const rnd = mulberry32(card * 7919 + 17);
    const c = makeCanvas(W * 2, H * 2), ctx = c.getContext('2d');
    ctx.scale(2, 2);

    // slightly different paper tint per card
    const t = rnd();
    ctx.fillStyle = `rgb(${240 + t * 6 | 0},${229 + t * 6 | 0},${200 + t * 8 | 0})`;
    ctx.fillRect(0, 0, W, H);

    const color = suit === 1 || suit === 2 ? INK_RED : INK_BLACK;
    ctx.fillStyle = color; ctx.strokeStyle = color;
    ctx.globalAlpha = 0.9;

    // inner border, slightly off register like cheap printing
    ctx.lineWidth = 2;
    roundRect(ctx, 10 + rnd() * 1.5, 10 + rnd() * 1.5, W - 22, H - 22, 8); ctx.stroke();

    const label = RANK_LABEL[rank] ?? String(rank);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const font = (n) => `bold ${n}px "Georgia","DejaVu Serif",serif`;
    for (const flip of [false, true]) {
        ctx.save();
        if (flip) { ctx.translate(W, H); ctx.rotate(Math.PI); }
        ctx.font = font(label.length > 1 ? 40 : 48);
        ctx.fillText(label, 36, 44);
        pip(ctx, suit, 36, 86, 15);
        ctx.restore();
    }

    if (rank <= 10) {
        const s = rank === 2 || rank === 3 ? 30 : 24;
        for (const [gx, gy] of LAYOUTS[rank]) pip(ctx, suit, W / 2 + gx * 52, H / 2 + gy * 100, s, gy > 0);
    } else if (rank === 14) {
        pip(ctx, suit, W / 2, H / 2, 70);
    } else {
        // court cards: a framed panel with a stylised crest
        const x = 54, y = 66, w = W - 108, h = H - 132;
        ctx.globalAlpha = 0.18; ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.9; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
        ctx.font = font(92);
        ctx.fillText(label, W / 2, H / 2 - 4);
        courtCrest(ctx, rank, W / 2, y + 50);                 // crown (or plumed cap) above the letter
        pip(ctx, suit, W / 2, y + h - 36, 20);                // suit emblem below it
    }
    ctx.globalAlpha = 1;
    wear(ctx, rnd);
    return finish(c);
}

export function cardBackCanvas(variant = 0) {
    const rnd = mulberry32(99 + variant * 31);
    const c = makeCanvas(W * 2, H * 2), ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#efe2bd'; ctx.fillRect(0, 0, W, H);
    // burnt-orange field with a gold and brown sunburst
    const m = 14;
    ctx.fillStyle = '#b8521a';
    roundRect(ctx, m, m, W - 2 * m, H - 2 * m, 10); ctx.fill();
    ctx.save();
    roundRect(ctx, m, m, W - 2 * m, H - 2 * m, 10); ctx.clip();
    ctx.translate(W / 2, H / 2);
    for (let i = 0; i < 28; i++) {
        ctx.fillStyle = i % 2 ? '#7a2e0d' : '#d9892a';
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.arc(0, 0, 320, i * Math.PI / 14, (i + 1) * Math.PI / 14); ctx.closePath(); ctx.fill();
    }
    for (const [r, col] of [[92, '#efe2bd'], [84, '#7a2e0d'], [64, '#e3a72f'], [56, '#b8521a'], [30, '#efe2bd']]) {
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#7a2e0d'; ctx.font = 'bold 40px "Georgia",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SA', 0, 2);
    ctx.restore();
    ctx.strokeStyle = '#efe2bd'; ctx.lineWidth = 3;
    roundRect(ctx, m + 6, m + 6, W - 2 * m - 12, H - 2 * m - 12, 8); ctx.stroke();
    wear(ctx, rnd, { back: true });
    return finish(c);
}
