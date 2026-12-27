import {expect, test} from "bun:test";
import {createMotionReader, deviceAngles, orientationUp, screenAngles} from "../src/tools/level/tilt";

test("both accelerometer conventions agree on raised right and top edges", () => {
    const up = orientationUp(12, -6);
    for (const scale of [9.81, -9.81]) {
        const read = createMotionReader();
        const result = read({x: up.x * scale, y: up.y * scale, z: up.z * scale})!;
        expect(result.x).toBeCloseTo(up.x);
        expect(result.y).toBeCloseTo(up.y);
        expect(deviceAngles(result).roll).toBeGreaterThan(0);
        expect(deviceAngles(result).pitch).toBeCloseTo(12);
        // Turning through vertical must not change the learned sign.
        expect(read({x: 0, y: 0, z: -scale})!.z).toBeCloseTo(-1);
    }
});

test("orientation resolves motion polarity even when starting upright", () => {
    const read = createMotionReader();
    expect(read({x: 0, y: -9.8, z: 0}, orientationUp(90, 0))!.y).toBeCloseTo(1);
    expect(read({x: -9.8, y: 0, z: 0})!.x).toBeCloseTo(1);
    expect(read({x: 0, y: 0, z: 0})).toBeUndefined();
    expect(read({x: NaN, y: 0, z: 1})).toBeUndefined();
});

test("calibrate in device coordinates before mapping to the screen", () => {
    const zero = {roll: 1, pitch: -2, vial: 5};
    const angles = {roll: 4, pitch: 3, vial: 95};
    expect(screenAngles(angles, zero, 0)).toEqual({roll: 3, pitch: 5, vial: 90});
    expect(screenAngles(angles, zero, 90)).toEqual({roll: -5, pitch: 3, vial: 0});
    expect(screenAngles(angles, zero, 180)).toEqual({roll: -3, pitch: -5, vial: -90});
    expect(screenAngles(angles, zero, -90)).toEqual({roll: 5, pitch: -3, vial: 180});
    expect(screenAngles(angles, zero, 270).roll).toBe(5);
});
