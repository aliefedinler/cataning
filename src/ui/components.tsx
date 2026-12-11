import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { Avatar, AvatarIcon } from '../client';
import { RESOURCES, type BagInput, type PlayerId, type Resource } from '../engine';
import { drawResourceIcon, PLAYER_COLORS, RESOURCE_COLORS } from '../render';
import { ICON_ART } from './avatar-art';
import { RESOURCE_NAME } from './names';
import { useSession } from './store';

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const iconCache = new Map<Resource, string>();

/** Resource icon as an image, drawn once with the same code as the 3D port signs. */
export function iconUrl(r: Resource): string {
  let url = iconCache.get(r);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const ctx = c.getContext('2d');
    if (ctx) drawResourceIcon(ctx, r, 48, 50, 84);
    url = c.toDataURL();
    iconCache.set(r, url);
  }
  return url;
}

export function ResourceIcon({ r, size = 22 }: { r: Resource; size?: number }) {
  return <img className="ricon" src={iconUrl(r)} width={size} height={size} alt={RESOURCE_NAME[r]} title={RESOURCE_NAME[r]} />;
}

/** A resource card with its count. */
export function ResourceCard({ r, n, dim, flash }: { r: Resource; n: number; dim?: boolean; flash?: boolean }) {
  return (
    <div
      className={`rcard${dim ? ' dim' : ''}${flash ? ' flash' : ''}`}
      style={{ ['--rc' as string]: css(RESOURCE_COLORS[r]) }}
      aria-label={`${n} ${RESOURCE_NAME[r]}`}
    >
      <ResourceIcon r={r} size={30} />
      <span className="n">{n}</span>
    </div>
  );
}

/** Inline list of resources: icon ×n. `big` shows each as a labeled chip ("2 Stone"). */
export function Bag({ bag, empty = '—', big = false }: { bag: BagInput; empty?: string; big?: boolean }) {
  const items = RESOURCES.filter((r) => (bag[r] ?? 0) > 0);
  if (!items.length) return <span className="muted">{empty}</span>;
  if (big) {
    return (
      <span className="bag big">
        {items.map((r) => (
          <span key={r} className="bag-chip" style={{ ['--rc' as string]: css(RESOURCE_COLORS[r]) }}>
            <ResourceIcon r={r} size={34} />
            <span>
              <b>{bag[r]}</b> {RESOURCE_NAME[r]}
            </span>
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className="bag">
      {items.map((r) => (
        <span key={r} className="bag-item">
          {bag[r]! > 1 && <b>{bag[r]}</b>}
          <ResourceIcon r={r} size={18} />
        </span>
      ))}
    </span>
  );
}

export function playerCss(p: PlayerId): string {
  return css(PLAYER_COLORS[p % PLAYER_COLORS.length]!.hex);
}

/** Player color chip with that player's pattern, so color is never the only cue. */
/** Dark or light ink for an icon on this player color. */
const inkOn = (hex: number) => (((hex >> 16) & 255) * 0.3 + ((hex >> 8) & 255) * 0.55 + (hex & 255) * 0.15 > 120 ? '#231a13' : '#fbf6ec');

/**
 * A player's mark: their picture (photo or icon) framed in their color, or the
 * plain color with its pattern. In a game the picture comes from the seat;
 * pass `avatar` to show a specific one (`null` for plain color).
 */
export function Swatch({ p, size = 18, avatar }: { p: PlayerId; size?: number; avatar?: Avatar | null }) {
  const fromSeat = useSession((s) => s.client?.seats[p]?.avatar);
  const a = avatar === undefined ? fromSeat : (avatar ?? undefined);
  const info = PLAYER_COLORS[p % PLAYER_COLORS.length]!;
  const style = { ['--pc' as string]: css(info.hex), ['--ink' as string]: inkOn(info.hex), width: size, height: size };
  if (a?.kind === 'photo') {
    return (
      <span className="swatch photo" style={style} title={info.name} aria-hidden>
        <img src={a.src} alt="" draggable={false} />
      </span>
    );
  }
  const art = a?.kind === 'icon' ? ICON_ART[a.icon as AvatarIcon] : undefined;
  if (art) {
    return (
      <span className="swatch icon" style={style} title={info.name} aria-hidden>
        <svg viewBox="0 0 24 24">{art}</svg>
      </span>
    );
  }
  return <span className={`swatch pat-${info.pattern}`} style={style} title={info.name} aria-hidden />;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]],
};

export function Die({ value, rolling }: { value: number; rolling?: boolean }) {
  return (
    <span className={`die${rolling ? ' rolling' : ''}`} aria-label={String(value)}>
      {(PIPS[value] ?? []).map(([r, c], i) => (
        <i key={i} style={{ gridRow: r + 1, gridColumn: c + 1 }} />
      ))}
    </span>
  );
}

/** − n + control for picking card counts. */
export function Stepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: ReactNode }) {
  return (
    <div className="stepper">
      <span className="lab">{label}</span>
      <button type="button" aria-label="less" disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="val">{value}</span>
      <button type="button" aria-label="more" disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export function Modal({ title, children, onClose, wide, className }: { title: ReactNode; children: ReactNode; onClose?: () => void; wide?: boolean; className?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // Keyboard users land inside the dialog, Tab stays inside it, and focus goes back where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    const focusable = () => [...(el?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])];
    (focusable().find((f) => !f.classList.contains('x')) ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusable();
      if (!f.length) return;
      const first = f[0]!;
      const last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el?.addEventListener('keydown', onKey);
    return () => {
      el?.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="modal-back" onClick={onClose ? (e) => e.target === e.currentTarget && onClose() : undefined}>
      <div ref={box} className={`modal${wide ? ' wide' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <header>
          <h2 id={id}>{title}</h2>
          {onClose && (
            <button type="button" className="x" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}
