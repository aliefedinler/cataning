import { PerspectiveCamera, Plane, Ray, Vector2, Vector3 } from 'three';

/**
 * Frames the island in the free part of the screen (`free`: bottom and top,
 * `freeX`: left and right, in normalized device coordinates, between the
 * interface panels). Returns the
 * smallest distance along `dir` at which a circle of `radius` on the table,
 * plus some height, fits with a small margin, and the orbit target moved along
 * the table so the island sits in the middle of the free band.
 */
export function frame(
  base: PerspectiveCamera,
  aspect: number,
  radius: number,
  target: Vector3,
  dir: Vector3,
  free: [number, number] = [-1, 1],
  freeX: [number, number] = [-1, 1],
): { distance: number; target: Vector3 } {
  const cam = base.clone();
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  const points: Vector3[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (const y of [0, 0.6]) points.push(new Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
  }
  // Keep a small margin inside the free band, and never let the band get silly thin.
  const lo = Math.min(free[0] + 0.06, 0.2);
  const hi = Math.max(free[1] - 0.06, lo + 0.5);
  const left = Math.min(freeX[0] + 0.04, 0.2);
  const right = Math.max(freeX[1] - 0.04, left + 0.6);
  const place = (d: number, t: Vector3) => {
    cam.position.copy(t).addScaledVector(dir, d);
    cam.lookAt(t);
    cam.updateMatrixWorld();
  };
  const span = () => {
    let y0 = Infinity;
    let y1 = -Infinity;
    let x0 = Infinity;
    let x1 = -Infinity;
    for (const p of points) {
      const v = p.clone().project(cam);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
    }
    return { y0, y1, x0, x1 };
  };
  const fits = (d: number) => {
    place(d, target);
    const s = span();
    return s.x1 - s.x0 < right - left && s.y1 - s.y0 < hi - lo;
  };
  let near = 4;
  let far = 60;
  for (let i = 0; i < 30; i++) {
    const mid = (near + far) / 2;
    if (fits(mid)) far = mid;
    else near = mid;
  }
  const distance = far;
  // Slide the target along the table so the island's middle shows at the middle of the free area.
  const t = target.clone();
  const table = new Plane(new Vector3(0, 1, 0), -target.y);
  const ray = new Ray();
  const onTable = (ndc: Vector2, out: Vector3) => {
    ray.origin.copy(cam.position);
    ray.direction.set(ndc.x, ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
    return ray.intersectPlane(table, out);
  };
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < 3; i++) {
    place(distance, t);
    const s = span();
    const now = new Vector2((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2);
    const want = new Vector2((left + right) / 2, (lo + hi) / 2);
    if (!onTable(now, a) || !onTable(want, b)) break;
    t.add(a.sub(b));
  }
  return { distance, target: t };
}
