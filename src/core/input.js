import { generateColor } from './colors.js';

export class PointerInput {
    constructor(element, solver, config) {
        this.element = element;
        this.solver = solver;
        this.config = config;
        this.active = new Map();

        element.addEventListener('pointerdown', (event) => this.onDown(event));
        element.addEventListener('pointermove', (event) => this.onMove(event));
        element.addEventListener('pointerup', (event) => this.onUp(event));
        element.addEventListener('pointercancel', (event) => this.onUp(event));
        element.addEventListener('pointerleave', (event) => {
            if (!element.hasPointerCapture?.(event.pointerId)) {
                this.onUp(event);
            }
        });
    }

    toUv(event) {
        const rect = this.element.getBoundingClientRect();
        return [
            (event.clientX - rect.left) / Math.max(rect.width, 1),
            1 - (event.clientY - rect.top) / Math.max(rect.height, 1),
        ];
    }

    onDown(event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;

        const uv = this.toUv(event);
        this.active.set(event.pointerId, {
            uv,
            color: generateColor(this.config.waterMode),
        });
        this.element.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    }

    onMove(event) {
        const pointer = this.active.get(event.pointerId);
        if (!pointer) return;

        const uv = this.toUv(event);
        const aspect = this.element.width / Math.max(1, this.element.height);
        let dx = uv[0] - pointer.uv[0];
        let dy = uv[1] - pointer.uv[1];

        if (aspect < 1) dx *= aspect;
        if (aspect > 1) dy /= aspect;

        pointer.uv = uv;

        if (Math.abs(dx) + Math.abs(dy) < 1e-6) return;

        const force = this.config.splatForce;
        this.solver.splat(uv[0], uv[1], dx * force, dy * force, pointer.color);
        event.preventDefault();
    }

    onUp(event) {
        this.active.delete(event.pointerId);
    }

    refreshColors() {
        for (const pointer of this.active.values()) {
            pointer.color = generateColor(this.config.waterMode);
        }
    }
}
