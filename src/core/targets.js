export class RenderTarget {
    constructor(gl, width, height, options = {}) {
        this.gl = gl;
        this.width = 0;
        this.height = 0;
        this.filter = options.filter ?? gl.LINEAR;
        this.wrap = options.wrap ?? gl.CLAMP_TO_EDGE;
        this.texture = gl.createTexture();
        this.framebuffer = gl.createFramebuffer();
        this.resize(width, height);
    }

    resize(width, height) {
        const gl = this.gl;
        const nextWidth = Math.max(1, Math.floor(width));
        const nextHeight = Math.max(1, Math.floor(height));

        if (nextWidth === this.width && nextHeight === this.height) {
            return;
        }

        this.width = nextWidth;
        this.height = nextHeight;

        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, this.wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, this.wrap);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA16F,
            this.width,
            this.height,
            0,
            gl.RGBA,
            gl.HALF_FLOAT,
            null,
        );

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            this.texture,
            0,
        );

        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        if (status !== gl.FRAMEBUFFER_COMPLETE) {
            throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
        }
    }

    bind() {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.viewport(0, 0, this.width, this.height);
    }

    dispose() {
        const gl = this.gl;
        gl.deleteTexture(this.texture);
        gl.deleteFramebuffer(this.framebuffer);
    }
}

export class DoubleTarget {
    constructor(gl, width, height, options = {}) {
        this.gl = gl;
        this.width = width;
        this.height = height;
        this.options = options;
        this.read = new RenderTarget(gl, width, height, options);
        this.write = new RenderTarget(gl, width, height, options);
    }

    swap() {
        const previousRead = this.read;
        this.read = this.write;
        this.write = previousRead;
    }

    resize(width, height) {
        this.width = Math.max(1, Math.floor(width));
        this.height = Math.max(1, Math.floor(height));
        this.read.resize(this.width, this.height);
        this.write.resize(this.width, this.height);
    }

    dispose() {
        this.read.dispose();
        this.write.dispose();
    }
}
