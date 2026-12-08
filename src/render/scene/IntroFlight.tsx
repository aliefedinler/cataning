import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import type { Board } from '../../engine';
import { introAt, planIntro } from '../intro';
import { boardLayout } from '../layout';
import { tablePose } from './CameraRig';
import { live } from './live';

/** What the opening flight tells the interface as it goes. */
export interface IntroEvents {
  /** The caption for the tile in view, or null between tiles. */
  onCaption?: (caption: string | null) => void;
  /** The climb back to the table has begun (time for the title). */
  onFinale?: () => void;
  /** The camera has landed on the table view. */
  onDone?: () => void;
}

/**
 * Flies the camera through the opening: in from the sea, a slow tracking pass
 * past one tile of every terrain, then up and back to the table view. Floats
 * a little, like a drone holding position in the air. Takes the camera over
 * while mounted (the orbit controls are not mounted alongside it).
 */
export function IntroFlight({ board, fitRadius, onCaption, onFinale, onDone }: IntroEvents & { board: Board; fitRadius: number }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const layout = useMemo(() => boardLayout(board), [board]);
  const endFov = useRef(camera instanceof PerspectiveCamera ? camera.fov : 34);
  const plan = useMemo(() => {
    if (!(camera instanceof PerspectiveCamera)) return null;
    // Frame with the table camera's own lens, so the landing matches the orbit camera exactly.
    const lens = camera.clone();
    lens.fov = endFov.current;
    lens.updateProjectionMatrix();
    return planIntro(layout, tablePose(lens, size.width / size.height, fitRadius));
  }, [camera, layout, size.width, size.height, fitRadius]);
  const clock = useRef(0);
  const state = useRef({ caption: null as string | null, finale: false, done: false });
  const events = useRef({ onCaption, onFinale, onDone });
  events.current = { onCaption, onFinale, onDone };

  useEffect(
    () => () => {
      // Hand the look back to the game (also when the flight is skipped).
      live.cinematic = 0;
      if (camera instanceof PerspectiveCamera) {
        camera.fov = endFov.current;
        camera.updateProjectionMatrix();
      }
    },
    [camera],
  );

  useFrame((_, delta) => {
    if (!plan || !(camera instanceof PerspectiveCamera)) return;
    // A long frame (a tab switch, shader compiles on the first frames) should not jump the flight ahead.
    clock.current += Math.min(delta, 1 / 20);
    const t = clock.current;
    const f = introAt(plan, t, endFov.current);
    // Hovering: a slow, slightly irregular drift, smaller as the camera settles at the end.
    const hover = 1 - smoothEnd(t, plan.duration);
    f.position.x += (Math.sin(t * 0.37) * 0.6 + Math.sin(t * 0.91 + 1.3) * 0.4) * 0.0035 * hover;
    f.position.y += (Math.sin(t * 0.29 + 0.4) * 0.6 + Math.sin(t * 0.77) * 0.4) * 0.004 * hover;
    f.position.z += (Math.sin(t * 0.33 + 2.1) * 0.6 + Math.sin(t * 0.83 + 0.2) * 0.4) * 0.0035 * hover;
    camera.position.copy(f.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(f.look);
    camera.rotateZ(f.roll + Math.sin(t * 0.47 + 0.7) * 0.0025 * hover);
    camera.fov = f.fov;
    camera.near = 0.02;
    camera.updateProjectionMatrix();

    live.cinematic = f.cinematic;
    live.focus.copy(f.look);

    const s = state.current;
    const caption = f.shot >= 0 ? plan.stops[f.shot]!.caption : null;
    if (caption !== s.caption) {
      s.caption = caption;
      events.current.onCaption?.(caption);
    }
    if (!s.finale && t >= plan.finale) {
      s.finale = true;
      events.current.onFinale?.();
    }
    if (!s.done && t >= plan.duration) {
      s.done = true;
      events.current.onDone?.();
    }
  }, -2);

  return null;
}

function smoothEnd(t: number, duration: number): number {
  const k = Math.min(1, Math.max(0, (t - (duration - 4)) / 4));
  return k * k * (3 - 2 * k);
}
