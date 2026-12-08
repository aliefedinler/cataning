import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createGame, TERRAINS } from '../../engine';
import { INTRO_FOV, INTRO_SECONDS, introAt, MIN_CLEARANCE, obstacleTop, pickStops, planIntro } from '../intro';
import { boardLayout } from '../layout';

const END = { position: new Vector3(0, 10.5, 10), target: new Vector3(0, 0.26, 0.3) };

describe('opening flight', () => {
  for (const [seed, layout] of [
    ['demo', 'random'],
    ['abc', 'random'],
    ['fixed', 'fixed'],
  ] as const) {
    const board = boardLayout(createGame({ seed, layout, playerCount: 4 }).board);
    const plan = planIntro(board, END);

    it(`visits one tile of every terrain once (${seed})`, () => {
      const stops = pickStops(board.hexes);
      const terrains = stops.map((s) => s.terrain).sort();
      const present = [...new Set(board.hexes.map((h) => h.terrain))].sort();
      expect(terrains).toEqual(present);
      expect(present).toEqual([...TERRAINS].sort());
      // Each stop gets its caption in order, one after the other, and shows up on screen.
      for (let i = 1; i < plan.stops.length; i++) expect(plan.stops[i]!.t0).toBeGreaterThan(plan.stops[i - 1]!.t1);
      const seen = new Set<number>();
      for (let t = 0; t <= INTRO_SECONDS; t += 0.1) seen.add(introAt(plan, t, 34).shot);
      for (let i = 0; i < plan.stops.length; i++) expect(seen.has(i)).toBe(true);
    });

    it(`never flies into the ground, trees or peaks (${seed})`, () => {
      for (let t = 0; t <= INTRO_SECONDS; t += 0.05) {
        const f = introAt(plan, t, 34);
        expect(f.position.y).toBeGreaterThanOrEqual(obstacleTop(board.hexes, f.position.x, f.position.z) + MIN_CLEARANCE - 1e-2);
      }
    });

    it(`moves smoothly, without jumps (${seed})`, () => {
      let prev = introAt(plan, 0, 34);
      let fastest = 0;
      for (let t = 1 / 60; t <= INTRO_SECONDS; t += 1 / 60) {
        const f = introAt(plan, t, 34);
        fastest = Math.max(fastest, f.position.distanceTo(prev.position) * 60);
        // The view never whips round: pans are eased by the gimbal and stay under ~75°/s.
        const turn = f.look.clone().sub(f.position).normalize().angleTo(prev.look.clone().sub(prev.position).normalize()) * 60;
        expect(turn).toBeLessThan(1.3);
        prev = f;
      }
      // Calm near the ground; only the final climb to the table, high up, is quick.
      expect(fastest).toBeLessThan(8);
    });

    it(`lands exactly on the table view (${seed})`, () => {
      const f = introAt(plan, INTRO_SECONDS, 34);
      expect(f.position.distanceTo(END.position)).toBeLessThan(1e-6);
      expect(f.look.distanceTo(END.target)).toBeLessThan(1e-6);
      expect(f.fov).toBeCloseTo(34);
      expect(f.roll).toBeCloseTo(0);
      expect(f.cinematic).toBeCloseTo(0);
      expect(introAt(plan, 0, 34).fov).toBe(INTRO_FOV);
      expect(introAt(plan, 0, 34).cinematic).toBe(1);
    });
  }
});
