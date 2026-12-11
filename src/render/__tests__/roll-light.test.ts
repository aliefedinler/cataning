import { describe, expect, it } from 'vitest';
import type { HexLayout } from '../layout';
import { litHexes, ROLL_LIGHT_DELAY, ROLL_LIGHT_SECONDS, rollLightEnvelope as at } from '../roll-light';

/** Envelope measured from when the dice land. */
const rollLightEnvelope = (t: number) => at(ROLL_LIGHT_DELAY + t);

const hex = (id: number, number: number | null): HexLayout => ({ id, center: { x: id, z: 0 }, terrain: 'fields', number, coastal: false });
const board = [hex(0, 8), hex(1, 5), hex(2, 8), hex(3, null), hex(4, 6)];

describe('roll spotlight', () => {
  it('lights every hex with the rolled number', () => {
    expect(litHexes(board, 8, null)).toEqual([0, 2]);
    expect(litHexes(board, 6, null)).toEqual([4]);
  });
  it('leaves out the hex the Gloom blocks', () => {
    expect(litHexes(board, 8, 2)).toEqual([0]);
  });
  it('lights nothing on a 7 or a number not on the board', () => {
    expect(litHexes(board, 7, null)).toEqual([]);
    expect(litHexes(board, 12, null)).toEqual([]);
  });
  it('waits for the dice to land', () => {
    for (const t of [0, 0.3, ROLL_LIGHT_DELAY]) expect(at(t)).toBe(0);
  });
  it('then fades in, holds about a second at full strength, fades out', () => {
    expect(rollLightEnvelope(0)).toBe(0);
    expect(rollLightEnvelope(0.1)).toBeGreaterThan(0);
    expect(rollLightEnvelope(0.1)).toBeLessThan(1);
    for (const t of [0.25, 0.6, 1.0, 1.25]) expect(rollLightEnvelope(t)).toBe(1);
    expect(rollLightEnvelope(1.5)).toBeGreaterThan(0);
    expect(rollLightEnvelope(1.5)).toBeLessThan(1);
    expect(rollLightEnvelope(ROLL_LIGHT_SECONDS)).toBe(0);
    expect(rollLightEnvelope(5)).toBe(0);
    expect(rollLightEnvelope(-1)).toBe(0);
  });
});
