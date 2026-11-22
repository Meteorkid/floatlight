import { FullscreenPass } from './pass.js';
import { RenderTarget, DoubleTarget } from './targets.js';
import { createFullscreenVAO } from './gl-utils.js';
import { generateColor } from './colors.js';
import * as SH from '../shaders/index.js';

const MAX_DT = 1 / 60;
const NOISE_SIZE = 64;

export class FluidSolver {
    constructor(gl, canvas, config) {
        this.gl = gl;
        this.canvas = canvas;
        this.config = config;

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        this.vao = createFullscreenVAO(gl);
        gl.bindVertexArray(this.vao);

        this.passes = {
            advection: new FullscreenPass(gl, SH.ADVECTION_FRAG, SH.VERTEX_SHADER),
            splat: new FullscreenPass(gl, SH.SPLAT_FRAG, SH.VERTEX_SHADER),
            curl: new FullscreenPass(gl, SH.CURL_FRAG, SH.VERTEX_SHADER),
            vorticity: new FullscreenPass(gl, SH.VORTICITY_FRAG, SH.VERTEX_SHADER),
            divergence: new FullscreenPass(gl, SH.DIVERGENCE_FRAG, SH.VERTEX_SHADER),
            pressure: new FullscreenPass(gl, SH.PRESSURE_FRAG, SH.VERTEX_SHADER),
            gradient: new FullscreenPass(gl, SH.GRADIENT_FRAG, SH.VERTEX_SHADER),
            scale: new FullscreenPass(gl, SH.SCALE_FRAG, SH.VERTEX_SHADER),
            bloomPrefilter: new FullscreenPass(gl, SH.BLOOM_PREFILTER_FRAG, SH.VERTEX_SHADER),
            bloomBlur: new FullscreenPass(gl, SH.BLOOM_BLUR_FRAG, SH.VERTEX_SHADER),
            bloomFinal: new FullscreenPass(gl, SH.BLOOM_FINAL_FRAG, SH.VERTEX_SHADER),
            sunraysMask: new FullscreenPass(gl, SH.SUNRAYS_MASK_FRAG, SH.VERTEX_SHADER),
            sunrays: new FullscreenPass(gl, SH.SUNRAYS_FRAG, SH.VERTEX_SHADER),
            blur: new FullscreenPass(gl, SH.BLUR_FRAG, SH.VERTEX_SHADER),
            display: new FullscreenPass(gl, SH.DISPLAY_FRAG, SH.VERTEX_SHADER),
        };

        this.noiseTexture = this.createNoiseTexture(NOISE_SIZE);
        this.noiseSize = NOISE_SIZE;

        this.velocity = null;
        this.dye = null;
        this.pressure = null;
        this.divergence = null;
        this.curlTarget = null;
        this.bloomBase = null;
        this.bloomMips = [];
        this.sunraysMask = null;
        this.sunrays = null;
        this.sunraysTemp = null;

        this.createTargets();
    }

    createNoiseTexture(size) {
        const gl = this.gl;
        const data = new Uint8Array(size * size);
        for (let index = 0; index < data.length; index += 1) {
            data[index] = Math.floor(Math.random() * 256);
        }

        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.R8,
            size,
            size,
            0,
            gl.RED,
            gl.UNSIGNED_BYTE,
            data,
        );
        gl.bindTexture(gl.TEXTURE_2D, null);
        return texture;
    }

    resolutionFor(shortSide) {
        const aspect = this.canvas.width / Math.max(1, this.canvas.height);
        const base = Math.max(16, Math.round(shortSide));
        const longSide = Math.max(16, Math.round(base * Math.max(aspect, 1 / aspect)));

        return aspect >= 1
            ? { width: longSide, height: base }
            : { width: base, height: longSide };
    }

    createTargets() {
        this.disposeTargets();

        const sim = this.resolutionFor(this.config.simResolution);
        const dye = this.resolutionFor(this.config.dyeResolution);

        this.simSize = sim;
        this.dyeSize = dye;
        this.simTexel = [1 / sim.width, 1 / sim.height];
        this.dyeTexel = [1 / dye.width, 1 / dye.height];

        const options = { filter: this.gl.LINEAR };
        this.velocity = new DoubleTarget(this.gl, sim.width, sim.height, options);
        this.dye = new DoubleTarget(this.gl, dye.width, dye.height, options);
        this.pressure = new DoubleTarget(this.gl, sim.width, sim.height, options);
        this.divergence = new RenderTarget(this.gl, sim.width, sim.height, options);
        this.curlTarget = new RenderTarget(this.gl, sim.width, sim.height, options);

        this.createBloomTargets(options);
        this.createSunraysTargets(options);

        this.allTargets().forEach((target) => this.clearTarget(target));
    }

    createBloomTargets(options) {
        const resolution = this.resolutionFor(this.config.bloomResolution);
        this.bloomBase = new RenderTarget(
            this.gl,
            resolution.width,
            resolution.height,
            options,
        );
        this.bloomMips = [];

        for (let index = 0; index < this.config.bloomIterations; index += 1) {
            const width = resolution.width >> (index + 1);
            const height = resolution.height >> (index + 1);
            if (width < 2 || height < 2) break;
            this.bloomMips.push(new RenderTarget(this.gl, width, height, options));
        }
    }

    createSunraysTargets(options) {
        const resolution = this.resolutionFor(this.config.sunraysResolution);
        this.sunraysMask = new RenderTarget(
            this.gl,
            resolution.width,
            resolution.height,
            options,
        );
        this.sunrays = new RenderTarget(
            this.gl,
            resolution.width,
            resolution.height,
            options,
        );
        this.sunraysTemp = new RenderTarget(
            this.gl,
            resolution.width,
            resolution.height,
            options,
        );
    }

    allTargets() {
        return [
            this.velocity.read,
            this.velocity.write,
            this.dye.read,
            this.dye.write,
            this.pressure.read,
            this.pressure.write,
            this.divergence,
            this.curlTarget,
            this.bloomBase,
            ...this.bloomMips,
            this.sunraysMask,
            this.sunrays,
            this.sunraysTemp,
        ];
    }

    disposeTargets() {
        const targets = [
            this.velocity,
            this.dye,
            this.pressure,
            this.divergence,
            this.curlTarget,
            this.bloomBase,
            ...this.bloomMips,
            this.sunraysMask,
            this.sunrays,
            this.sunraysTemp,
        ];

        targets.forEach((target) => target?.dispose());

        this.velocity = null;
        this.dye = null;
        this.pressure = null;
        this.divergence = null;
        this.curlTarget = null;
        this.bloomBase = null;
        this.bloomMips = [];
        this.sunraysMask = null;
        this.sunrays = null;
        this.sunraysTemp = null;
    }

    clearTarget(target) {
        target.bind();
        this.gl.clearColor(0, 0, 0, 1);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    }

    resize(force = false) {
        const sim = this.resolutionFor(this.config.simResolution);
        const dye = this.resolutionFor(this.config.dyeResolution);
        const unchanged = this.simSize
            && sim.width === this.simSize.width
            && sim.height === this.simSize.height
            && dye.width === this.dyeSize.width
            && dye.height === this.dyeSize.height;

        if (!force && unchanged) return;
        this.createTargets();
    }

    clear() {
        [this.velocity.read, this.velocity.write, this.dye.read, this.dye.write]
            .forEach((target) => this.clearTarget(target));
    }

    splat(x, y, dx, dy, color) {
        const aspect = this.canvas.width / Math.max(1, this.canvas.height);
        let radius = this.config.splatRadius / 100;
        if (aspect > 1) radius *= aspect;

        this.passes.splat.render(this.velocity.write, {
            uAspect: aspect,
            uPoint: [x, y],
            uColor: [dx, dy, 0],
            uRadius: radius,
        }, {
            uTarget: this.velocity.read.texture,
        });
        this.velocity.swap();

        this.passes.splat.render(this.dye.write, {
            uAspect: aspect,
            uPoint: [x, y],
            uColor: color,
            uRadius: radius,
        }, {
            uTarget: this.dye.read.texture,
        });
        this.dye.swap();
    }

    randomSplats(count = 8, intensity = 10) {
        for (let index = 0; index < count; index += 1) {
            const color = generateColor(this.config.waterMode)
                .map((value) => value * intensity);
            const x = Math.random();
            const y = Math.random();
            const dx = 1000 * (Math.random() - 0.5);
            const dy = 1000 * (Math.random() - 0.5);
            this.splat(x, y, dx, dy, color);
        }
    }

    step(dt) {
        if (this.config.paused) return;

        const stepDt = Math.min(Math.max(dt, 0), MAX_DT);
        if (stepDt <= 0) return;

        const config = this.config;
        const texel = this.simTexel;

        this.passes.curl.render(this.curlTarget, {
            uTexelSize: texel,
        }, {
            uVelocity: this.velocity.read.texture,
        });

        this.passes.vorticity.render(this.velocity.write, {
            uTexelSize: texel,
            uDt: stepDt,
            uStrength: config.curl,
        }, {
            uVelocity: this.velocity.read.texture,
            uCurl: this.curlTarget.texture,
        });
        this.velocity.swap();

        this.passes.divergence.render(this.divergence, {
            uTexelSize: texel,
        }, {
            uVelocity: this.velocity.read.texture,
        });

        this.passes.scale.render(this.pressure.write, {
            uValue: config.pressure,
        }, {
            uTexture: this.pressure.read.texture,
        });
        this.pressure.swap();

        for (let iteration = 0; iteration < config.pressureIterations; iteration += 1) {
            this.passes.pressure.render(this.pressure.write, {
                uTexelSize: texel,
            }, {
                uPressure: this.pressure.read.texture,
                uDivergence: this.divergence.texture,
            });
            this.pressure.swap();
        }

        this.passes.gradient.render(this.velocity.write, {
            uTexelSize: texel,
        }, {
            uPressure: this.pressure.read.texture,
            uVelocity: this.velocity.read.texture,
        });
        this.velocity.swap();

        this.passes.advection.render(this.velocity.write, {
            uTexelSize: texel,
            uDt: stepDt,
            uDissipation: config.velocityDissipation,
        }, {
            uVelocity: this.velocity.read.texture,
            uSource: this.velocity.read.texture,
        });
        this.velocity.swap();

        this.passes.advection.render(this.dye.write, {
            uTexelSize: texel,
            uDt: stepDt,
            uDissipation: config.densityDissipation,
        }, {
            uVelocity: this.velocity.read.texture,
            uSource: this.dye.read.texture,
        });
        this.dye.swap();
    }

    applyBloom() {
        if (this.bloomMips.length < 2) return;

        const gl = this.gl;
        const { bloomThreshold: threshold, bloomSoftKnee: softKnee } = this.config;
        const knee = threshold * softKnee + 0.0001;

        gl.disable(gl.BLEND);
        this.passes.bloomPrefilter.render(this.bloomBase, {
            uCurve: [threshold - knee, knee * 2, 0.25 / knee],
            uThreshold: threshold,
        }, {
            uTexture: this.dye.read.texture,
        });

        let last = this.bloomBase;
        for (const mip of this.bloomMips) {
            this.passes.bloomBlur.render(mip, {
                uTexelSize: [1 / last.width, 1 / last.height],
            }, {
                uTexture: last.texture,
            });
            last = mip;
        }

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let index = this.bloomMips.length - 2; index >= 0; index -= 1) {
            const destination = this.bloomMips[index];
            this.passes.bloomBlur.render(destination, {
                uTexelSize: [1 / last.width, 1 / last.height],
            }, {
                uTexture: last.texture,
            });
            last = destination;
        }
        gl.disable(gl.BLEND);

        this.passes.bloomFinal.render(this.bloomBase, {
            uTexelSize: [1 / last.width, 1 / last.height],
            uIntensity: this.config.bloomIntensity,
        }, {
            uTexture: last.texture,
        });
    }

    applySunrays() {
        this.passes.sunraysMask.render(this.sunraysMask, {}, {
            uTexture: this.dye.read.texture,
        });

        this.passes.sunrays.render(this.sunrays, {
            uWeight: this.config.sunraysWeight,
        }, {
            uTexture: this.sunraysMask.texture,
        });

        this.passes.blur.render(this.sunraysTemp, {
            uTexelSize: [1 / this.sunrays.width, 0],
        }, {
            uTexture: this.sunrays.texture,
        });

        this.passes.blur.render(this.sunrays, {
            uTexelSize: [0, 1 / this.sunrays.height],
        }, {
            uTexture: this.sunraysTemp.texture,
        });
    }

    render() {
        if (this.config.bloom) this.applyBloom();
        if (this.config.sunrays) this.applySunrays();

        const gl = this.gl;
        const width = Math.max(1, gl.drawingBufferWidth);
        const height = Math.max(1, gl.drawingBufferHeight);

        this.passes.display.render(null, {
            uTexelSize: [1 / width, 1 / height],
            uDitherScale: [width / this.noiseSize, height / this.noiseSize],
            uShading: this.config.shading ? 1 : 0,
            uBloomEnabled: this.config.bloom ? 1 : 0,
            uSunraysEnabled: this.config.sunrays ? 1 : 0,
        }, {
            uDye: this.dye.read.texture,
            uBloom: this.bloomBase.texture,
            uSunrays: this.sunrays.texture,
            uDithering: this.noiseTexture,
        });
    }
}
