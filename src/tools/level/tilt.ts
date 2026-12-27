export type Vector3 = {x: number; y: number; z: number};
export type Calibration = {roll: number; pitch: number; vial: number};
const degrees = 180 / Math.PI;

// Device axes point right, toward the top edge and out of the display.
export function orientationUp(beta: number, gamma: number): Vector3 {
    const b = beta / degrees;
    const g = gamma / degrees;
    return {x: -Math.sin(g) * Math.cos(b), y: Math.sin(b), z: Math.cos(b) * Math.cos(g)};
}

export function createMotionReader() {
    let polarity: number | undefined;
    return ({x, y, z}: Vector3, reference?: Vector3): Vector3 | undefined => {
        const length = Math.hypot(x, y, z);
        if (!Number.isFinite(length) || length === 0) return;
        // Some browsers report gravity, others the opposite acceleration.
        // Without orientation, assume the first near-flat reading is face up.
        if (reference) {
            const dot = x * reference.x + y * reference.y + z * reference.z;
            if (Math.abs(dot) > length * 0.8) polarity = Math.sign(dot);
        } else if (!polarity && Math.abs(z) > length * 0.5) {
            polarity = Math.sign(z);
        }
        const scale = (polarity ?? 1) / length;
        return {x: x * scale, y: y * scale, z: z * scale};
    };
}

export function deviceAngles({x, y, z}: Vector3): Calibration {
    return {
        roll: Math.atan2(x, Math.hypot(y, z)) * degrees,
        pitch: Math.atan2(y, Math.hypot(x, z)) * degrees,
        vial: Math.atan2(x, y) * degrees
    };
}

export function screenAngles(angles: Calibration, zero: Calibration, angle: number): Calibration {
    const roll = angles.roll - zero.roll;
    const pitch = angles.pitch - zero.pitch;
    const vial = angles.vial - zero.vial - angle;
    switch ((angle + 360) % 360) {
        case 90: return {roll: -pitch, pitch: roll, vial};
        case 180: return {roll: -roll, pitch: -pitch, vial};
        case 270: return {roll: pitch, pitch: -roll, vial};
        default: return {roll, pitch, vial};
    }
}
