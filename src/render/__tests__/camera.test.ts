import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { frame } from '../framing';

/** Where the island's rim lands on screen once the camera is placed by `frame`. */
function onScreen(aspect: number, free: [number, number], freeX: [number, number] = [-1, 1]) {
  const base = new PerspectiveCamera(38, aspect, 0.1, 200);
  const dir = new Vector3(0, 0.73, 0.68).normalize();
  const fit = frame(base, aspect, 5, new Vector3(0, 0, 0), dir, free, freeX);
  const cam = base.clone();
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  cam.position.copy(fit.target).addScaledVector(dir, fit.distance);
  cam.lookAt(fit.target);
  cam.updateMatrixWorld();
  let y0 = Infinity;
  let y1 = -Infinity;
  let x = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const v = new Vector3(Math.cos(a) * 5, 0, Math.sin(a) * 5).project(cam);
    y0 = Math.min(y0, v.y);
    y1 = Math.max(y1, v.y);
    x = Math.max(x, Math.abs(v.x));
    x0 = Math.min(x0, v.x);
    x1 = Math.max(x1, v.x);
  }
  return { y0, y1, x, x0, x1 };
}

describe('camera framing', () => {
  it('keeps the whole island on a wide screen', () => {
    const s = onScreen(16 / 9, [-1, 1]);
    expect(s.x).toBeLessThan(0.97);
    expect(s.y0).toBeGreaterThan(-1);
    expect(s.y1).toBeLessThan(1);
  });

  it('fits the island between the interface panels and centres it there', () => {
    // An upright phone: panels cover the top fifth and the bottom third.
    const free: [number, number] = [-0.35, 0.6];
    const s = onScreen(375 / 812, free);
    expect(s.y0).toBeGreaterThan(free[0]);
    expect(s.y1).toBeLessThan(free[1]);
    expect(s.x).toBeLessThan(0.97);
    expect(Math.abs((s.y0 + s.y1) / 2 - (free[0] + free[1]) / 2)).toBeLessThan(0.08);
  });

  it('moves the island beside a side panel (the title screen)', () => {
    // A 1024 x 768 window with a 380 px panel on the left.
    const freeX: [number, number] = [-1 + (2 * 380) / 1024, 1];
    const s = onScreen(1024 / 768, [-1, 1], freeX);
    expect(s.x0).toBeGreaterThan(freeX[0]);
    expect(s.x1).toBeLessThan(1);
    expect(Math.abs((s.x0 + s.x1) / 2 - (freeX[0] + 1) / 2)).toBeLessThan(0.08);
  });
});
