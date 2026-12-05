import { useRef, useState } from 'react';
import { AVATAR_ICONS, type Avatar } from '../client';
import { ICON_NAME } from './avatar-art';
import type { PlayerId } from '../engine';
import { Modal, Swatch } from './components';

/** Size of a stored photo (square, CSS pixels × 2 for sharp screens at the largest swatch). */
const PHOTO_SIZE = 128;

/**
 * Turns a picked picture into a small square JPEG data URL: the middle of the
 * picture, cropped square and scaled to 128 px. The original never leaves the
 * browser and is not kept.
 */
export async function photoFromFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not a picture.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That picture is too big (over 25 MB).');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't read that picture. Try a JPEG or PNG.");
  }
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = PHOTO_SIZE;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error("Couldn't read that picture.");
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.85);
}

const same = (a: Avatar | undefined, b: Avatar | undefined) =>
  a?.kind === b?.kind && (a?.kind === 'icon' ? a.icon === (b as typeof a).icon : a?.kind === 'photo' ? a.src === (b as typeof a).src : true);

/** Pick a player's picture: plain color, one of the icons, or a photo from the device. */
export function AvatarPicker({
  p,
  name,
  value,
  onChange,
  onClose,
}: {
  p: PlayerId;
  name: string;
  value: Avatar | undefined;
  onChange: (avatar: Avatar | undefined) => void;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choose = (a: Avatar | undefined) => {
    onChange(a);
    onClose();
  };
  return (
    <Modal title={`Picture for ${name || `Player ${p + 1}`}`} onClose={onClose}>
      <div className="avatar-grid" role="radiogroup" aria-label="Icon">
        <button type="button" role="radio" aria-checked={!value} aria-label="Color only" title="Color only" className={!value ? 'on' : ''} onClick={() => choose(undefined)}>
          <Swatch p={p} size={40} avatar={null} />
        </button>
        {AVATAR_ICONS.map((icon) => {
          const a: Avatar = { kind: 'icon', icon };
          const on = same(value, a);
          return (
            <button key={icon} type="button" role="radio" aria-checked={on} aria-label={ICON_NAME[icon]} title={ICON_NAME[icon]} className={on ? 'on' : ''} onClick={() => choose(a)}>
              <Swatch p={p} size={40} avatar={a} />
            </button>
          );
        })}
      </div>
      <div className="row avatar-photo">
        {value?.kind === 'photo' && <Swatch p={p} size={48} avatar={value} />}
        <button type="button" disabled={busy} onClick={() => file.current?.click()}>
          {value?.kind === 'photo' ? 'Choose another photo' : 'Upload a photo'}
        </button>
        {value?.kind === 'photo' && (
          <button type="button" onClick={() => choose(undefined)}>
            Remove photo
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            setError(null);
            try {
              choose({ kind: 'photo', src: await photoFromFile(f) });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't use that picture.");
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      {error && <p className="warn">{error}</p>}
      <p className="muted small">Photos are cropped square, made small, and stay on this device.</p>
    </Modal>
  );
}
