import { config } from './config.js';
import { FluidSolver } from './core/solver.js';
import { PointerInput } from './core/input.js';
import { BackgroundStage } from './core/background.js';
import { GestureController } from './core/gesture.js';
import { I18n } from './ui/i18n.js';
import { createPanel } from './ui/panel.js';
import { createLicenseManager } from './license.js';

const canvas = document.getElementById('fluid');
const cameraCanvas = document.getElementById('camera-bg');
const fog = document.getElementById('fog');
const video = document.getElementById('camera-video');
const toastElement = document.getElementById('toast');
const i18n = new I18n('zh');

let panel = null;
let toastTimer = null;

function showToast(message) {
    if (!toastElement) return;

    toastElement.textContent = message;
    toastElement.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toastElement.hidden = true;
    }, 3200);
}

function showError(error) {
    const overlay = document.createElement('div');
    overlay.className = 'fatal';

    const title = document.createElement('h2');
    title.textContent = i18n.t('errorTitle');

    const detail = document.createElement('pre');
    detail.textContent = error?.message ? String(error.message) : String(error);

    overlay.append(title, detail);
    document.body.append(overlay);
}

function boot() {
    const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
    });

    if (!gl) {
        throw new Error('WebGL2 is not available in this browser.');
    }

    if (!gl.getExtension('EXT_color_buffer_float')) {
        throw new Error('EXT_color_buffer_float is required for float render targets.');
    }

    function resizeCanvas(force = false) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
        const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));

        if (!force && canvas.width === width && canvas.height === height) {
            return false;
        }

        canvas.width = width;
        canvas.height = height;
        return true;
    }

    resizeCanvas(true);

    const solver = new FluidSolver(gl, canvas, config);
    const input = new PointerInput(canvas, solver, config);

    const gestureState = {
        enabled: false,
        status: 'off',
        message: '',
    };

    let gesture = null;

    const background = new BackgroundStage({
        config,
        canvas: cameraCanvas,
        fog,
        video,
        onStatus: (status) => {
            if (status.type === 'camera' && status.state === 'error') {
                showToast(i18n.t('cameraError'));
                panel?.sync();
            }
        },
    });

    gesture = new GestureController({
        config,
        solver,
        background,
        onStatus: (status, message) => {
            gestureState.status = status;
            gestureState.message = message ?? '';
            panel?.updateGestureStatus();
            if (status === 'error') {
                showToast(i18n.t('gestureError'));
            }
        },
        onStateChange: (enabled) => {
            gestureState.enabled = enabled;
            config.gestureEnabled = enabled;
            panel?.updateGestureStatus();
        },
    });

    let screenshotRequested = false;

    // 官方托管版授权：核心流体模拟永远可用；试用/激活只决定附加功能
    // （手势、摄像头背景、截图导出）。到期保留数据、设置与激活入口。
    const license = createLicenseManager({
        deviceName: `Floatlight Web · ${navigator.platform || 'browser'}`,
        onChange: () => panel?.sync(),
    });

    function canUseExtras() {
        if (license.isEntitled()) return true;
        showToast(i18n.t('licenseLocked'));
        panel?.setVisible(true);
        panel?.sync();
        return false;
    }

    function toggleGesture() {
        // 关闭手势永远允许；只有开启才需要权益。
        if (!gestureState.enabled && !canUseExtras()) {
            panel?.updateGestureStatus();
            return;
        }
        gesture.toggle();
    }

    panel = createPanel({
        config,
        i18n,
        solver,
        gestureState,
        license,
        onLicenseMessage: (message) => showToast(message),
        onQualityChange: () => solver.resize(true),
        onScreenshot: () => {
            if (canUseExtras()) screenshotRequested = true;
        },
        onBackgroundMode: async (mode) => {
            if (mode === 'camera' && !canUseExtras()) {
                panel?.sync();
                return;
            }
            await background.setMode(mode);
            panel?.sync();
        },
        onBackgroundColor: (color) => background.setColor(color),
        onGestureToggle: toggleGesture,
    });

    license.init()
        .then((snap) => {
            panel?.sync();
            if (!snap.entitled) showToast(i18n.t('licenseLocked'));
        })
        .catch(() => panel?.sync());

    function captureScreenshot() {
        const minSide = Math.max(1, Math.min(canvas.width, canvas.height));
        const scale = config.captureResolution / minSide;
        const width = Math.max(1, Math.round(canvas.width * scale));
        const height = Math.max(1, Math.round(canvas.height * scale));

        const snapshot = document.createElement('canvas');
        snapshot.width = width;
        snapshot.height = height;
        const context = snapshot.getContext('2d');

        if (config.backgroundMode === 'camera') {
            context.filter = 'blur(9px) brightness(0.7) saturate(1.2)';
            context.drawImage(cameraCanvas, 0, 0, width, height);
            context.filter = 'none';
        } else {
            context.fillStyle = config.background;
            context.fillRect(0, 0, width, height);
        }

        context.drawImage(canvas, 0, 0, width, height);

        snapshot.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `floatlight-${Date.now()}.png`;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'image/png');
    }

    window.addEventListener('resize', () => {
        if (resizeCanvas()) solver.resize(true);
        background.resize();
    });

    window.addEventListener('keydown', (event) => {
        const tag = event.target?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

        if (event.code === 'KeyP') {
            config.paused = !config.paused;
            panel?.sync();
        }

        if (event.code === 'Space') {
            event.preventDefault();
            solver.randomSplats(5 + Math.floor(Math.random() * 20));
        }

        if (event.code === 'KeyH') {
            panel?.toggleVisible();
        }

        if (event.code === 'KeyG') {
            toggleGesture();
        }
    });

    solver.randomSplats(6, 6);

    let lastTime = performance.now();
    let colorTimer = 0;

    function frame(time) {
        const dt = (time - lastTime) / 1000;
        lastTime = time;

        if (config.colorful) {
            colorTimer += dt * config.colorUpdateSpeed;
            if (colorTimer >= 1) {
                colorTimer %= 1;
                input.refreshColors();
                gesture?.refreshColors();
            }
        }

        solver.step(dt);
        solver.render();
        background.draw();

        if (screenshotRequested) {
            screenshotRequested = false;
            captureScreenshot();
        }

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

try {
    boot();
} catch (error) {
    console.error(error);
    showError(error);
}
