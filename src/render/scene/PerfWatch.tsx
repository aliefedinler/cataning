import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { FrameWatch } from '../perf';

/** Calls `onSlow` when the frame rate stays low (see FrameWatch). */
export function PerfWatch({ onSlow }: { onSlow: () => void }) {
  const watch = useMemo(() => new FrameWatch(), []);
  const cb = useRef(onSlow);
  cb.current = onSlow;
  useFrame((_, dt) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (watch.frame(dt)) cb.current();
  });
  return null;
}
