import type { Resource } from '../engine';

/**
 * Resource icons drawn with Canvas 2D paths: our own simple shapes, no fonts or
 * image files. Used on port signs now and on cards and the HUD later.
 * `size` is the icon's full width; it is drawn centered on (cx, cy).
 */
export function drawResourceIcon(ctx: CanvasRenderingContext2D, r: Resource, cx: number, cy: number, size: number): void {
  const s = size / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const outline = '#3a2c20';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  switch (r) {
    case 'timber': {
      // Three stacked logs, ends showing.
      const logs: [number, number][] = [
        [-20, 14],
        [20, 14],
        [0, -20],
      ];
      for (const [x, y] of logs) {
        ctx.fillStyle = '#9a6a3f';
        ctx.beginPath();
        ctx.arc(x, y, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e0b981';
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 4;
      }
      break;
    }
    case 'clay': {
      // A small brick wall.
      ctx.fillStyle = '#c0603a';
      const rows = [-24, 0, 24];
      rows.forEach((y, i) => {
        const offset = i % 2 === 0 ? 0 : 18;
        for (let x = -45 + offset - (i % 2 === 0 ? 0 : 36); x < 45; x += 36) {
          const left = Math.max(-42, x);
          const right = Math.min(42, x + 34);
          if (right - left < 8) continue;
          ctx.beginPath();
          ctx.rect(left, y - 11, right - left, 22);
          ctx.fill();
          ctx.stroke();
        }
      });
      break;
    }
    case 'wool': {
      // A sheep: fluffy body, dark face and legs.
      ctx.fillStyle = '#3a302b';
      for (const x of [-18, -6, 10, 22]) {
        ctx.fillRect(x - 3, 10, 7, 26);
      }
      ctx.fillStyle = '#f5f1e6';
      const puffs: [number, number, number][] = [
        [-22, 0, 16],
        [-6, -10, 17],
        [12, -8, 16],
        [24, 4, 14],
        [4, 8, 18],
        [-14, 10, 15],
      ];
      ctx.beginPath();
      for (const [x, y, rad] of puffs) {
        ctx.moveTo(x + rad, y);
        ctx.arc(x, y, rad, 0, Math.PI * 2);
      }
      ctx.fill();
      for (const [x, y, rad] of puffs) {
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fill();
      ctx.fillStyle = '#3a302b';
      ctx.beginPath();
      ctx.ellipse(38, -10, 11, 14, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'grain': {
      // A wheat stalk with paired kernels.
      ctx.strokeStyle = '#8a6a2a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 46);
      ctx.lineTo(0, -40);
      ctx.stroke();
      ctx.fillStyle = '#e6b84a';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const y = -34 + i * 15;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * 11, y, 8, 14, side * 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.ellipse(0, -46, 7, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'stone': {
      // A faceted rock.
      const pts: [number, number][] = [
        [-42, 26],
        [-34, -8],
        [-10, -32],
        [22, -28],
        [42, 0],
        [36, 28],
      ];
      ctx.fillStyle = '#9ea2a8';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c5c8cc';
      ctx.beginPath();
      ctx.moveTo(-34, -8);
      ctx.lineTo(-10, -32);
      ctx.lineTo(22, -28);
      ctx.lineTo(4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, -4);
      ctx.lineTo(42, 0);
      ctx.moveTo(4, -4);
      ctx.lineTo(-6, 28);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}
