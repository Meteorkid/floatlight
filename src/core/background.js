export class BackgroundStage {
    constructor({ config, canvas, fog, video, onStatus }) {
        this.config = config;
        this.canvas = canvas;
        this.fog = fog;
        this.video = video;
        this.onStatus = onStatus;
        this.ctx = canvas.getContext('2d');
        this.stream = null;
        this.starting = null;

        this.resize();
        this.applyModeVisuals();
    }

    applyModeVisuals() {
        const camera = this.config.backgroundMode === 'camera';
        this.canvas.style.display = camera ? 'block' : 'none';
        this.fog.style.display = camera ? 'block' : 'none';
        document.body.style.backgroundColor = camera ? '#000000' : this.config.background;
    }

    async setMode(mode) {
        this.config.backgroundMode = mode;

        if (mode === 'black') this.config.background = '#000000';
        if (mode === 'white') this.config.background = '#ffffff';
        this.applyModeVisuals();

        if (mode === 'camera') {
            const ready = await this.ensureCamera();
            if (!ready) {
                this.config.backgroundMode = 'black';
                this.config.background = '#000000';
                this.applyModeVisuals();
            }
        }

        await this.syncCamera();
        return this.config.backgroundMode;
    }

    setColor(color) {
        this.config.background = color;
        if (this.config.backgroundMode !== 'camera') {
            document.body.style.backgroundColor = color;
        }
    }

    async syncCamera() {
        const needed = this.config.backgroundMode === 'camera' || this.config.gestureEnabled;
        if (needed) {
            await this.ensureCamera();
        } else {
            this.stopCamera();
        }
    }

    async ensureCamera() {
        if (this.stream && this.video.readyState >= 1) return true;
        if (this.starting) return this.starting;

        this.starting = (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error('getUserMedia is unavailable');
                }

                let stream;
                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: {
                            facingMode: 'user',
                            width: { ideal: 640 },
                            height: { ideal: 480 },
                        },
                        audio: false,
                    });
                } catch (error) {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: true,
                        audio: false,
                    });
                }

                this.stream = stream;
                this.video.srcObject = stream;
                await this.video.play();
                this.onStatus?.({ type: 'camera', state: 'ready' });
                return true;
            } catch (error) {
                this.onStatus?.({
                    type: 'camera',
                    state: 'error',
                    message: error?.message,
                });
                this.stopCamera();
                return false;
            } finally {
                this.starting = null;
            }
        })();

        return this.starting;
    }

    stopCamera() {
        if (this.stream) {
            this.stream.getTracks().forEach((track) => track.stop());
            this.stream = null;
        }

        this.video.srcObject = null;
        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.max(1, Math.round(window.innerWidth * dpr * 0.5));
        this.canvas.height = Math.max(1, Math.round(window.innerHeight * dpr * 0.5));
    }

    draw() {
        if (this.config.backgroundMode !== 'camera') return;

        const video = this.video;
        if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
            return;
        }

        const canvas = this.canvas;
        const ctx = this.ctx;
        const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
        const width = video.videoWidth * scale;
        const height = video.videoHeight * scale;

        ctx.save();
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(
            video,
            (canvas.width - width) / 2,
            (canvas.height - height) / 2,
            width,
            height,
        );
        ctx.restore();
    }
}
