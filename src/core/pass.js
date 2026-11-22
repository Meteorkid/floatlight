import { createProgram } from './gl-utils.js';

export class FullscreenPass {
    constructor(gl, fragmentSource, vertexSource) {
        this.gl = gl;
        this.program = createProgram(gl, vertexSource, fragmentSource);
        this.uniforms = new Map();

        const uniformCount = gl.getProgramParameter(this.program, gl.ACTIVE_UNIFORMS);
        for (let index = 0; index < uniformCount; index += 1) {
            const info = gl.getActiveUniform(this.program, index);
            const name = info.name.replace(/\[0\]$/, '');
            this.uniforms.set(name, {
                location: gl.getUniformLocation(this.program, info.name),
                type: info.type,
            });
        }
    }

    render(target, values = {}, textures = {}) {
        const gl = this.gl;

        if (target) {
            target.bind();
        } else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        }

        gl.useProgram(this.program);

        let unit = 0;
        for (const [name, texture] of Object.entries(textures)) {
            const uniform = this.uniforms.get(name);
            if (!uniform) continue;

            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(uniform.location, unit);
            unit += 1;
        }

        for (const [name, value] of Object.entries(values)) {
            const uniform = this.uniforms.get(name);
            if (!uniform) continue;
            this.setUniform(uniform, value);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    setUniform(uniform, value) {
        const gl = this.gl;

        switch (uniform.type) {
            case gl.FLOAT:
                gl.uniform1f(uniform.location, value);
                break;
            case gl.FLOAT_VEC2:
                gl.uniform2fv(uniform.location, value);
                break;
            case gl.FLOAT_VEC3:
                gl.uniform3fv(uniform.location, value);
                break;
            case gl.FLOAT_VEC4:
                gl.uniform4fv(uniform.location, value);
                break;
            case gl.INT:
            case gl.BOOL:
                gl.uniform1i(uniform.location, value);
                break;
            default:
                break;
        }
    }
}
