import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { HexId } from '../../engine';
import type { HexLayout } from '../layout';
import { litHexes, rollLightEnvelope } from '../roll-light';
import { rollUniforms } from './live';
import type { RollFx } from './RollFx';

/**
 * Drives the roll spotlight: when a roll comes in, the hexes with that number
 * (Gloom-blocked one excluded) light up and the rest darken, for everyone
 * watching. Draws nothing itself; it only sets the shared uniforms.
 */
export function RollLight({ fx, hexes, robberHex }: { fx: RollFx | null; hexes: HexLayout[]; robberHex: HexId | null }) {
  const lit = useMemo(() => (fx ? new Set(litHexes(hexes, fx.total, robberHex)) : null), [fx, hexes, robberHex]);
  const start = useRef<{ id: number; t0: number | null } | null>(null);
  if (fx && start.current?.id !== fx.id) start.current = { id: fx.id, t0: null };

  useEffect(() => {
    const slots = rollUniforms.uRollHex.value;
    slots.forEach((v, i) => {
      const h = hexes[i];
      if (h) v.set(h.center.x, h.center.z, lit?.has(h.id) ? 1 : 0);
      else v.set(0, 0, -1);
    });
  }, [hexes, lit]);
  // Nothing lit (a 7, or no roll yet): stay off.
  const active = !!lit && lit.size > 0;
  useEffect(() => () => void (rollUniforms.uRoll.value = 0), []);

  useFrame(({ clock }) => {
    const s = start.current;
    if (!active || !s) {
      rollUniforms.uRoll.value = 0;
      return;
    }
    s.t0 ??= clock.elapsedTime;
    rollUniforms.uRoll.value = rollLightEnvelope(clock.elapsedTime - s.t0);
  });
  return null;
}
