export function hsvToRgb(hue, saturation, value) {
    const h = ((hue % 1) + 1) % 1;
    const sector = Math.floor(h * 6);
    const fraction = h * 6 - sector;
    const p = value * (1 - saturation);
    const q = value * (1 - fraction * saturation);
    const t = value * (1 - (1 - fraction) * saturation);

    switch (sector % 6) {
        case 0: return [value, t, p];
        case 1: return [q, value, p];
        case 2: return [p, value, t];
        case 3: return [p, q, value];
        case 4: return [t, p, value];
        default: return [value, p, q];
    }
}

export function generateColor(waterMode = false) {
    if (waterMode) {
        const [red, green, blue] = hsvToRgb(Math.random(), 0.05, 1.0);
        return [red * 0.04, green * 0.04, blue * 0.04];
    }

    const [red, green, blue] = hsvToRgb(Math.random(), 1.0, 1.0);
    return [red * 0.15, green * 0.15, blue * 0.15];
}
