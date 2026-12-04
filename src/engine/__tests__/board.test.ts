import { describe, expect, it } from 'vitest';
import { fixedBoard, randomBoard, redNumbersSeparated } from '../board';
import { NUMBER_TOKENS, pips, PORT_KINDS, TERRAIN_COUNTS, TERRAIN_RESOURCE } from '../constants';
import { createGame } from '../create';
import { seedToState } from '../rng';
import type { Board, Resource } from '../types';
import { T } from './helpers';

function checkBoard(board: Board) {
  const counts: Record<string, number> = {};
  for (const h of board.hexes) counts[h.terrain] = (counts[h.terrain] ?? 0) + 1;
  expect(counts).toEqual(TERRAIN_COUNTS);
  for (const h of board.hexes) {
    if (h.terrain === 'desert') expect(h.number).toBeNull();
    else expect(h.number).not.toBeNull();
  }
  const numbers = board.hexes.flatMap((h) => (h.number === null ? [] : [h.number])).sort((a, b) => a - b);
  expect(numbers).toEqual([...NUMBER_TOKENS]);
  expect(redNumbersSeparated(board)).toBe(true);
  expect(board.ports.map((p) => p.kind).sort()).toEqual([...PORT_KINDS].sort());
  const portVertices = board.ports.flatMap((p) => T.edges[p.edgeId]!.vertices);
  expect(new Set(portVertices).size).toBe(18);
  for (const p of board.ports) expect(T.coast).toContain(p.edgeId);
}

describe('fixed layout', () => {
  it('uses the standard pieces and rules', () => {
    checkBoard(fixedBoard());
  });

  it('is balanced: each resource gets 11-12 pips', () => {
    const totals: Partial<Record<Resource, number>> = {};
    for (const h of fixedBoard().hexes) {
      const r = TERRAIN_RESOURCE[h.terrain];
      if (r) totals[r] = (totals[r] ?? 0) + pips(h.number);
    }
    for (const v of Object.values(totals)) {
      expect(v).toBeGreaterThanOrEqual(11);
      expect(v).toBeLessThanOrEqual(12);
    }
  });

  it('keeps equal numbers apart', () => {
    const b = fixedBoard();
    b.hexes.forEach((h, i) => {
      for (const n of T.hexes[i]!.neighbors) {
        if (h.number !== null) expect(b.hexes[n]!.number).not.toBe(h.number);
      }
    });
  });
});

describe('random board', () => {
  it('is valid and keeps 6s and 8s apart across 300 seeds', () => {
    for (let i = 0; i < 300; i++) checkBoard(randomBoard({ rng: seedToState(`board-${i}`) }));
  });

  it('is the same for the same seed and differs between seeds', () => {
    expect(randomBoard({ rng: seedToState('a') })).toEqual(randomBoard({ rng: seedToState('a') }));
    expect(randomBoard({ rng: seedToState('a') })).not.toEqual(randomBoard({ rng: seedToState('b') }));
  });

  it('starts the robber on the desert', () => {
    for (let i = 0; i < 20; i++) {
      const s = createGame({ seed: i });
      expect(s.board.hexes[s.robberHex]!.terrain).toBe('desert');
    }
  });
});
