export const VERTEX_SHADER = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const ADVECTION_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uDissipation;

void main() {
    vec2 velocity = texture(uVelocity, vUv).xy;
    vec2 sourceUv = vUv - uDt * velocity * uTexelSize;
    vec4 sampled = texture(uSource, sourceUv);
    fragColor = sampled / (1.0 + uDissipation * uDt);
}
`;

export const SPLAT_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTarget;
uniform float uAspect;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uRadius;

void main() {
    vec2 offset = vUv - uPoint;
    offset.x *= uAspect;

    vec3 splat = exp(-dot(offset, offset) / max(uRadius, 1e-7)) * uColor;
    vec3 base = texture(uTarget, vUv).xyz;
    fragColor = vec4(base + splat, 1.0);
}
`;

export const CURL_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform vec2 uTexelSize;

void main() {
    float left = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).y;
    float right = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).y;
    float bottom = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).x;
    float top = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).x;
    fragColor = vec4(0.5 * (right - left - top + bottom), 0.0, 0.0, 1.0);
}
`;

export const VORTICITY_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uTexelSize;
uniform float uStrength;
uniform float uDt;

void main() {
    float left = abs(texture(uCurl, vUv - vec2(uTexelSize.x, 0.0)).x);
    float right = abs(texture(uCurl, vUv + vec2(uTexelSize.x, 0.0)).x);
    float bottom = abs(texture(uCurl, vUv - vec2(0.0, uTexelSize.y)).x);
    float top = abs(texture(uCurl, vUv + vec2(0.0, uTexelSize.y)).x);
    float center = texture(uCurl, vUv).x;

    vec2 force = 0.5 * vec2(top - bottom, right - left);
    force /= length(force) + 0.0001;
    force *= uStrength * center;
    force.y *= -1.0;

    vec2 velocity = texture(uVelocity, vUv).xy + force * uDt;
    fragColor = vec4(velocity, 0.0, 1.0);
}
`;

export const DIVERGENCE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform vec2 uTexelSize;

void main() {
    float left = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).x;
    float right = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).x;
    float bottom = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).y;
    float top = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).y;
    fragColor = vec4(0.5 * (right - left + top - bottom), 0.0, 0.0, 1.0);
}
`;

export const PRESSURE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;

void main() {
    float left = texture(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
    float right = texture(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
    float bottom = texture(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
    float top = texture(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
    float divergence = texture(uDivergence, vUv).x;
    float pressure = (left + right + bottom + top - divergence) * 0.25;
    fragColor = vec4(pressure, 0.0, 0.0, 1.0);
}
`;

export const GRADIENT_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;

void main() {
    float left = texture(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
    float right = texture(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
    float bottom = texture(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
    float top = texture(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
    vec2 velocity = texture(uVelocity, vUv).xy;
    velocity -= vec2(right - left, top - bottom) * 0.5;
    fragColor = vec4(velocity, 0.0, 1.0);
}
`;

export const SCALE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform float uValue;

void main() {
    fragColor = uValue * texture(uTexture, vUv);
}
`;

export const BLOOM_PREFILTER_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec3 uCurve;
uniform float uThreshold;

void main() {
    vec3 color = texture(uTexture, vUv).rgb;
    float brightness = max(color.r, max(color.g, color.b));
    float soft = clamp(brightness - uCurve.x, 0.0, uCurve.y);
    soft = uCurve.z * soft * soft;
    color *= max(soft, brightness - uThreshold) / max(brightness, 0.0001);
    fragColor = vec4(color, 0.0);
}
`;

export const BLOOM_BLUR_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;

void main() {
    vec2 offset = uTexelSize * 1.33333333;
    vec4 sum = texture(uTexture, vUv - vec2(offset.x, 0.0));
    sum += texture(uTexture, vUv + vec2(offset.x, 0.0));
    sum += texture(uTexture, vUv - vec2(0.0, offset.y));
    sum += texture(uTexture, vUv + vec2(0.0, offset.y));
    fragColor = sum * 0.25;
}
`;

export const BLOOM_FINAL_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uIntensity;

void main() {
    vec2 offset = uTexelSize * 1.33333333;
    vec4 sum = texture(uTexture, vUv - vec2(offset.x, 0.0));
    sum += texture(uTexture, vUv + vec2(offset.x, 0.0));
    sum += texture(uTexture, vUv - vec2(0.0, offset.y));
    sum += texture(uTexture, vUv + vec2(0.0, offset.y));
    fragColor = sum * 0.25 * uIntensity;
}
`;

export const SUNRAYS_MASK_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;

void main() {
    vec4 color = texture(uTexture, vUv);
    float brightness = max(color.r, max(color.g, color.b));
    color.a = 1.0 - min(max(brightness * 20.0, 0.0), 0.8);
    fragColor = color;
}
`;

export const SUNRAYS_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform float uWeight;

const int ITERATIONS = 16;

void main() {
    const float density = 0.3;
    const float decay = 0.95;
    const float exposure = 0.7;

    vec2 coord = vUv;
    vec2 direction = (vUv - 0.5) * (density / float(ITERATIONS));
    float illumination = 1.0;
    float result = texture(uTexture, vUv).a;

    for (int index = 0; index < ITERATIONS; index += 1) {
        coord -= direction;
        float sampleValue = texture(uTexture, coord).a;
        result += sampleValue * illumination * uWeight;
        illumination *= decay;
    }

    fragColor = vec4(result * exposure, 0.0, 0.0, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;

void main() {
    vec2 offset = uTexelSize * 1.33333333;
    vec4 sum = texture(uTexture, vUv) * 0.29411764;
    sum += texture(uTexture, vUv - offset) * 0.35294117;
    sum += texture(uTexture, vUv + offset) * 0.35294117;
    fragColor = sum;
}
`;

export const DISPLAY_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDye;
uniform sampler2D uBloom;
uniform sampler2D uSunrays;
uniform sampler2D uDithering;
uniform vec2 uTexelSize;
uniform vec2 uDitherScale;
uniform float uShading;
uniform float uBloomEnabled;
uniform float uSunraysEnabled;

vec3 linearToGamma(vec3 color) {
    color = max(color, vec3(0.0));
    return max(1.055 * pow(color, vec3(0.416666667)) - 0.055, vec3(0.0));
}

void main() {
    vec3 color = texture(uDye, vUv).rgb;

    if (uShading > 0.5) {
        vec3 lc = texture(uDye, vUv - vec2(uTexelSize.x, 0.0)).rgb;
        vec3 rc = texture(uDye, vUv + vec2(uTexelSize.x, 0.0)).rgb;
        vec3 tc = texture(uDye, vUv + vec2(0.0, uTexelSize.y)).rgb;
        vec3 bc = texture(uDye, vUv - vec2(0.0, uTexelSize.y)).rgb;

        float dx = length(rc) - length(lc);
        float dy = length(tc) - length(bc);
        vec3 normal = normalize(vec3(dx, dy, length(uTexelSize)));
        vec3 light = vec3(0.0, 0.0, 1.0);
        float diffuse = clamp(dot(normal, light) + 0.7, 0.7, 1.0);
        color *= diffuse;
    }

    float sunrays = 1.0;
    if (uSunraysEnabled > 0.5) {
        sunrays = texture(uSunrays, vUv).r;
        color *= sunrays;
    }

    if (uBloomEnabled > 0.5) {
        vec3 bloom = texture(uBloom, vUv).rgb;
        if (uSunraysEnabled > 0.5) {
            bloom *= sunrays;
        }
        float noise = texture(uDithering, vUv * uDitherScale).r * 2.0 - 1.0;
        bloom += noise / 255.0;
        bloom = linearToGamma(bloom);
        color += bloom;
    }

    float alpha = max(color.r, max(color.g, color.b));
    fragColor = vec4(color, alpha);
}
`;
