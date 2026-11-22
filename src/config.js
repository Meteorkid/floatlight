const isMobile = /Mobi|Android/i.test(navigator.userAgent);

export const DYE_QUALITY = {
    high: 1024,
    medium: 512,
    low: 256,
    veryLow: 128,
};

export const SIM_RESOLUTIONS = [32, 64, 128, 256];

export const config = {
    quality: isMobile ? 'medium' : 'high',
    simResolution: 128,
    dyeResolution: isMobile ? DYE_QUALITY.medium : DYE_QUALITY.high,
    pressureIterations: 20,
    pressure: 0.8,
    densityDissipation: 1.0,
    velocityDissipation: 0.2,
    curl: 30,
    splatRadius: 0.25,
    splatForce: 6000,
    shading: true,
    colorful: true,
    colorUpdateSpeed: 10,
    waterMode: false,
    paused: false,
    bloom: true,
    bloomIterations: 8,
    bloomResolution: 256,
    bloomIntensity: 0.8,
    bloomThreshold: 0.6,
    bloomSoftKnee: 0.7,
    sunrays: true,
    sunraysResolution: 196,
    sunraysWeight: 1.0,
    background: '#000000',
    backgroundMode: 'black',
    gestureEnabled: false,
    captureResolution: 512,
};
