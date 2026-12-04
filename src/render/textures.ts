import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { pips, type PortKind } from '../engine';
import { drawResourceIcon } from './icons';
import { BACKDROP_BOTTOM, BACKDROP_TOP, RED_NUMBER, TOKEN_EDGE, TOKEN_FACE, TOKEN_TEXT, portColor } from './palette';

/**
 * Canvas-drawn textures. Text uses the bundled Fraunces font (SIL OFL 1.1);
 * main.tsx waits for it to load before the first texture is drawn.
 */
export const FONT_STACK = `Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif`;

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function toTexture(c: HTMLCanvasElement): Texture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const tokenCache = new Map<number, Texture>();

/**
 * Face of a number token: the number, pips for its odds, red for 6 and 8.
 * 6 and 9 get an underline so they can't be confused.
 */
export function tokenTexture(n: number): Texture {
  const hit = tokenCache.get(n);
  if (hit) return hit;
  const S = 256;
  const [c, ctx] = canvas(S);
  const red = n === 6 || n === 8;
  ctx.fillStyle = css(TOKEN_EDGE);
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = css(TOKEN_FACE);
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 90, 50, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.4, 0, Math.PI * 2);
  ctx.stroke();

  const ink = css(red ? RED_NUMBER : TOKEN_TEXT);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const fontSize = red ? 124 : 112;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const label = String(n);
  const m = ctx.measureText(label);
  const baseline = S * 0.6;
  ctx.fillText(label, S / 2, baseline);
  if (n === 6 || n === 9) {
    ctx.fillRect(S / 2 - m.width / 2, baseline + 8, m.width, 7);
  }
  const dots = pips(n);
  const r = 9;
  const gap = 24;
  const y = S * 0.79;
  for (let i = 0; i < dots; i++) {
    ctx.beginPath();
    ctx.arc(S / 2 + (i - (dots - 1) / 2) * gap, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = toTexture(c);
  tokenCache.set(n, t);
  return t;
}

const portCache = new Map<PortKind, Texture>();

/**
 * A round port sign: resource icon (or "?" crates for any-resource ports) and the
 * trade ratio in large, heavy figures on a light face, so it reads from the
 * default camera distance.
 */
export function portTexture(kind: PortKind): Texture {
  const hit = portCache.get(kind);
  if (hit) return hit;
  const S = 512;
  const [c, ctx] = canvas(S);
  ctx.fillStyle = css(0x5f432c);
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = css(0xfbf4e2);
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.475, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 30;
  ctx.strokeStyle = css(portColor(kind));
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = css(TOKEN_TEXT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (kind === 'any') {
    ctx.font = `800 196px ${FONT_STACK}`;
    ctx.fillText('3:1', S / 2, S * 0.6);
    ctx.font = `700 70px ${FONT_STACK}`;
    ctx.fillText('any', S / 2, S * 0.78);
  } else {
    drawResourceIcon(ctx, kind, S / 2, S * 0.34, 190);
    ctx.font = `800 156px ${FONT_STACK}`;
    ctx.fillText('2:1', S / 2, S * 0.83);
  }
  const t = toTexture(c);
  portCache.set(kind, t);
  return t;
}

/** Soft vertical gradient behind the diorama, like a lit tabletop backdrop. */
export function backdropTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, css(BACKDROP_TOP));
  g.addColorStop(1, css(BACKDROP_BOTTOM));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  return toTexture(c);
}
