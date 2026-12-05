import { worldAt, type WorldState } from '../../world';

/**
 * The world as of this frame (time of day and weather). The Sky component
 * updates it first thing every frame; everything else that changes with the
 * light or the weather reads it. One canvas, so one shared object is enough.
 */
export const live: { world: WorldState; time: number } = { world: worldAt(0), time: 0 };

/** Uniforms shared by every material that sways in the wind. */
export const windUniforms = { uTime: { value: 0 }, uWind: { value: 0.15 } };
