import { Vector3 } from 'three';
import { worldAt, type Ground, type WorldState } from '../../world';

/**
 * The world as of this frame (time of day and weather). The Sky component
 * updates it first thing every frame; everything else that changes with the
 * light or the weather reads it. One canvas, so one shared object is enough.
 */
export const live: {
  world: WorldState;
  time: number;
  /** What the weather has left behind: wet ground, settled snow. */
  ground: Ground;
  /** How cold the villagers feel (0..1): the weather's chill, plus a little at night. */
  cold: number;
  /** 1 during the opening flight (golden light, haze, crisp close shadows, film look), 0 in play. */
  cinematic: number;
  /** What the opening flight's camera is looking at: shadows and focus center on it. */
  focus: Vector3;
} = { world: worldAt(0), time: 0, ground: { wet: 0, snow: 0 }, cold: 0, cinematic: 0, focus: new Vector3() };

/** Uniforms shared by every material that sways in the wind. */
export const windUniforms = { uTime: { value: 0 }, uWind: { value: 0.15 } };

/** Uniforms shared by every surface that gets wet or snowed on. */
export const groundUniforms = { uSnow: { value: 0 }, uWet: { value: 0 } };

/** Land hexes the roll spotlight can address (the base board has 19). */
export const MAX_ROLL_HEXES = 19;

/**
 * The roll spotlight, shared by tiles, props and the coast. `uRollHex[i]` is
 * (x, z, state): state 1 for a hex that produces on the roll, 0 for one that
 * dims, -1 for an unused slot. `uRoll` is the strength (0 = off).
 */
export const rollUniforms = {
  uRollHex: { value: Array.from({ length: MAX_ROLL_HEXES }, () => new Vector3(0, 0, -1)) },
  uRoll: { value: 0 },
};
