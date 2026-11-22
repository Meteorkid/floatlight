import { generateColor } from './colors.js';

const HANDS_VERSION = '0.4.1675469240';
const HANDS_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${HANDS_VERSION}/hands.js`;
const TIPS = [4, 8, 12, 16, 20];
const PIPS = [3, 6, 10, 14, 18];
const MCPS = [2, 5, 9, 13, 17];
const SMOOTHING = 0.65;
const SPLASH_COOLDOWN = 800;

let handsLoading = null;

function loadHandsScript() {
    if (window.Hands) return Promise.resolve();
    if (handsLoading) return handsLoading;

    handsLoading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = HANDS_URL;
        script.crossOrigin = 'anonymous';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            handsLoading = null;
            reject(new Error('Failed to load MediaPipe Hands'));
        };
        document.head.append(script);
    });

    return handsLoading;
}

export class GestureController {
    constructor({ config, solver, background, onStatus, onStateChange }) {
        this.config = config;
        this.solver = solver;
        this.background = background;
        this.onStatus = onStatus;
        this.onStateChange = onStateChange;
        this.enabled = false;
        this.busy = false;
        this.hands = null;
        this.pointers = new Map();
        this.lastSplash = 0;
        this.lastSent = 0;
        this.sending = false;
        this.loopHandle = null;
    }

    async toggle() {
        if (this.busy) return;
        if (this.enabled) {
            this.disable();
        } else {
            await this.enable();
        }
    }

    async enable() {
        if (this.enabled || this.busy) return;
        this.busy = true;
        this.onStatus?.('loading');

        try {
            this.config.gestureEnabled = true;
            const cameraReady = await this.background.ensureCamera();
            if (!cameraReady) throw new Error('Camera unavailable');

            await loadHandsScript();
            if (!window.Hands) throw new Error('MediaPipe Hands is unavailable');

            if (!this.hands) {
                this.hands = new window.Hands({
                    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${HANDS_VERSION}/${file}`,
                });
                this.hands.setOptions({
                    maxNumHands: 1,
                    modelComplexity: 0,
                    minDetectionConfidence: 0.6,
                    minTrackingConfidence: 0.5,
                });
                this.hands.onResults((results) => this.handleResults(results));
            }

            this.enabled = true;
            this.pointers.clear();
            this.onStatus?.('on');
            this.onStateChange?.(true);
            this.background.syncCamera();
            this.loop();
        } catch (error) {
            this.config.gestureEnabled = false;
            this.enabled = false;
            this.pointers.clear();
            this.onStatus?.('error', error?.message);
            this.onStateChange?.(false);
            await this.background.syncCamera();
        } finally {
            this.busy = false;
        }
    }

    disable() {
        this.enabled = false;
        this.config.gestureEnabled = false;
        this.pointers.clear();

        if (this.loopHandle) {
            cancelAnimationFrame(this.loopHandle);
            this.loopHandle = null;
        }

        this.onStatus?.('off');
        this.onStateChange?.(false);
        this.background.syncCamera();
    }

    loop() {
        if (!this.enabled) return;

        const now = performance.now();
        const video = this.background.video;
        if (!this.sending && now - this.lastSent > 66 && video && video.readyState >= 2) {
            this.sending = true;
            this.lastSent = now;
            this.hands.send({ image: video })
                .catch(() => {})
                .finally(() => {
                    this.sending = false;
                });
        }

        this.loopHandle = requestAnimationFrame(() => this.loop());
    }

    handleResults(results) {
        if (!this.enabled) return;

        const landmarks = results.multiHandLandmarks?.[0];
        if (!landmarks) {
            this.pointers.clear();
            return;
        }

        const fingers = this.getFingers(landmarks);
        const now = performance.now();
        if (fingers.length >= 5 && now - this.lastSplash > SPLASH_COOLDOWN) {
            this.lastSplash = now;
            this.solver.randomSplats(10 + Math.floor(Math.random() * 15));
        }

        let tracked = fingers;
        if (this.isPinching(landmarks) && fingers.length > 1) {
            tracked = fingers.filter((finger) => finger.id === 1);
            if (tracked.length === 0) tracked = [fingers[0]];
        }

        this.syncPointers(tracked);
    }

    isExtended(landmarks, index) {
        const tip = landmarks[TIPS[index]];
        const pip = landmarks[PIPS[index]];
        const mcp = landmarks[MCPS[index]];

        if (index === 0) {
            const wrist = landmarks[0];
            return Math.abs(tip.x - wrist.x) > Math.abs(mcp.x - wrist.x) + 0.02;
        }

        return tip.y < pip.y && pip.y < mcp.y;
    }

    getFingers(landmarks) {
        const fingers = [];

        for (let index = 0; index < TIPS.length; index += 1) {
            if (!this.isExtended(landmarks, index)) continue;
            fingers.push({
                id: index,
                x: landmarks[TIPS[index]].x,
                y: landmarks[TIPS[index]].y,
            });
        }

        return fingers;
    }

    isPinching(landmarks) {
        const thumb = landmarks[4];
        const index = landmarks[8];
        const indexMcp = landmarks[5];

        if (index.y > indexMcp.y) return false;

        const dx = thumb.x - index.x;
        const dy = thumb.y - index.y;
        return Math.sqrt(dx * dx + dy * dy) < 0.05;
    }

    syncPointers(fingers) {
        const aspect = this.solver.canvas.width / Math.max(1, this.solver.canvas.height);
        const force = this.config.splatForce;
        const activeIds = new Set();

        for (const finger of fingers) {
            activeIds.add(finger.id);
            let pointer = this.pointers.get(finger.id);

            if (!pointer) {
                pointer = {
                    smoothX: finger.x,
                    smoothY: finger.y,
                    uv: [1 - finger.x, 1 - finger.y],
                    color: generateColor(this.config.waterMode),
                };
                this.pointers.set(finger.id, pointer);
                continue;
            }

            pointer.smoothX += (finger.x - pointer.smoothX) * SMOOTHING;
            pointer.smoothY += (finger.y - pointer.smoothY) * SMOOTHING;

            const uv = [1 - pointer.smoothX, 1 - pointer.smoothY];
            let dx = uv[0] - pointer.uv[0];
            let dy = uv[1] - pointer.uv[1];

            if (aspect < 1) dx *= aspect;
            if (aspect > 1) dy /= aspect;

            pointer.uv = uv;

            if (Math.abs(dx) + Math.abs(dy) < 1e-6) continue;
            this.solver.splat(uv[0], uv[1], dx * force, dy * force, pointer.color);
        }

        for (const id of this.pointers.keys()) {
            if (!activeIds.has(id)) this.pointers.delete(id);
        }
    }

    refreshColors() {
        for (const pointer of this.pointers.values()) {
            pointer.color = generateColor(this.config.waterMode);
        }
    }
}
