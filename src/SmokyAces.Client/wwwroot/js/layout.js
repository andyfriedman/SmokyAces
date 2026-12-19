// Where everything sits on the table. Slot 0 is always the local player (nearest the camera); the rest run clockwise.
export const TABLE_Y = 1.0;
export const FELT_A = 3.1;   // felt semi-axes
export const FELT_B = 1.95;

const v = (x, z) => ({ x, z });
// positions below were laid out for a 2.45 x 1.55 felt; PX/PZ stretch them onto the bigger table
export const PX = 1.2, PZ = 1.15;
const p = (x, z) => ({ x: x * PX, z: z * PZ });

// pos: centre of the hole cards, dir: toward the table centre, side: the player's right-hand direction
const SLOT_DEFS = [
    { pos: p(0, -1.0), dir: v(0, 1), side: v(1, 0), yaw: 0 },
    { pos: p(-1.95, 0), dir: v(1, 0), side: v(0, -1), yaw: Math.PI / 2 },
    { pos: p(0, 1.0), dir: v(0, -1), side: v(-1, 0), yaw: Math.PI },
    { pos: p(1.95, 0), dir: v(-1, 0), side: v(0, 1), yaw: -Math.PI / 2 },
];

// Hand-placed so nothing overlaps and every chip stays on the felt (the felt is an ellipse, semi-axes 3.1 x 1.95).
const STACK = [p(0.95, -1.1), p(-1.4, -0.5), p(-0.95, 1.1), p(1.4, 0.5)];
const BET = [p(0.5, -0.5), p(-1.2, 0.5), p(-0.5, 0.5), p(1.25, -0.62)];

export const slots = SLOT_DEFS.map((d, i) => ({
    ...d,
    cards: [0, 1].map(k => v(d.pos.x + d.side.x * (k - 0.5) * 0.5, d.pos.z + d.side.z * (k - 0.5) * 0.5)),
    stack: STACK[i],
    bet: BET[i],
    button: v(d.pos.x - d.side.x * 0.75 + d.dir.x * 0.1, d.pos.z - d.side.z * 0.75 + d.dir.z * 0.1),
}));

export const BOARD = [0, 1, 2, 3, 4].map(i => p((i - 2) * 0.56, 0.0));
export const DECK = v(-1.75, 1.0);
export const POT = p(0.2, 0.62);

export const slotOf = (seat, mySeat) => (seat - mySeat + 4) % 4;
