import { DENOMS, chipCanvas, toTexture } from './textures.js?v=1797640014';
import { TABLE_Y } from './layout.js?v=1797640014';

export const CHIP_R = 0.115;
export const CHIP_H = 0.04;

/** Greedy change-making: [{ d, n }] */
export function breakdown(amount) {
    const out = [];
    let rem = Math.max(0, Math.round(amount));
    for (const d of DENOMS) {
        const n = Math.floor(rem / d.value);
        if (n > 0) { out.push({ d, n }); rem -= n * d.value; }
    }
    return out;
}

export class ChipFactory {
    constructor(scene, shadow) {
        this.scene = scene;
        this.shadow = shadow;
        this.sources = new Map();
        for (const d of DENOMS) {
            const mat = new BABYLON.StandardMaterial('chip' + d.value, scene);
            mat.diffuseTexture = toTexture(scene, chipCanvas(d), { name: 'chipTex' + d.value });
            mat.specularColor = new BABYLON.Color3(0.35, 0.35, 0.35);
            mat.specularPower = 40;
            const m = BABYLON.MeshBuilder.CreateCylinder('chipSrc' + d.value, {
                diameter: CHIP_R * 2, height: CHIP_H, tessellation: 28,
                faceUV: [new BABYLON.Vector4(0, 0.5, 0.5, 1), new BABYLON.Vector4(0.5, 0.5, 1, 1), new BABYLON.Vector4(0, 0.5, 0.5, 1)],
            }, scene);
            m.material = mat;
            m.isVisible = false;
            m.setEnabled(false);
            this.sources.set(d.value, m);
        }
    }

    make(value) {
        const inst = this.sources.get(value).createInstance('chip');
        this.shadow?.addShadowCaster(inst);
        return inst;
    }

    dispose(inst) {
        this.shadow?.removeShadowCaster(inst);
        inst.dispose();
    }
}

/** A set of chip columns showing an amount, anchored at `center`, laid out along `axis` with wrap to a second row. */
export class Pile {
    constructor(factory, center, axis, { maxPerRow = 4, spacing = 0.27, rowSpacing = 0.27 } = {}) {
        Object.assign(this, { factory, center, axis, maxPerRow, spacing, rowSpacing });
        this.chips = [];
        this.amount = 0;
    }

    /** world position of the top of the pile (where flying chips should land) */
    top() {
        return new BABYLON.Vector3(this.center.x, TABLE_Y + 0.2, this.center.z);
    }

    set(amount) {
        for (const c of this.chips) this.factory.dispose(c);
        this.chips = [];
        this.amount = Math.max(0, amount);
        const cols = breakdown(this.amount);
        const rows = Math.ceil(cols.length / this.maxPerRow);
        const perp = { x: -this.axis.z, z: this.axis.x };
        cols.forEach((col, i) => {
            const row = Math.floor(i / this.maxPerRow), idx = i % this.maxPerRow;
            const inRow = Math.min(this.maxPerRow, cols.length - row * this.maxPerRow);
            const o = (idx - (inRow - 1) / 2) * this.spacing;
            const p = (row - (rows - 1) / 2) * this.rowSpacing;
            const x = this.center.x + this.axis.x * o + perp.x * p;
            const z = this.center.z + this.axis.z * o + perp.z * p;
            for (let k = 0; k < col.n; k++) {
                const chip = this.factory.make(col.d.value);
                // slightly untidy stacks
                chip.position.set(x + Math.sin(i * 7 + k * 3) * 0.006, TABLE_Y + CHIP_H / 2 + k * (CHIP_H + 0.002), z + Math.cos(i * 5 + k * 2) * 0.006);
                chip.rotation.y = (i * 1.7 + k * 0.9) % 6.28;
                this.chips.push(chip);
            }
        });
    }

    clear() { this.set(0); }
}
