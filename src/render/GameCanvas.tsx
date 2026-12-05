import { Canvas } from '@react-three/fiber';
import { lazy, Suspense } from 'react';
import { NeutralToneMapping } from 'three';
import { QUALITY } from './quality';
import { BoardScene, type BoardSceneProps } from './scene/BoardScene';
import { CameraRig, type CameraViewRequest, type ViewInsets } from './scene/CameraRig';
import { PerfWatch } from './scene/PerfWatch';

// Post-processing is ~90 KB gzipped. Load it after the board is on screen, and never on Low.
const Effects = lazy(() => import('./scene/Effects').then((m) => ({ default: m.Effects })));

/**
 * The 3D view. The render layer only reads game data passed in as props;
 * it never imports UI state and never changes rules.
 */
export function GameCanvas({
  view,
  insets,
  onSlow,
  ...props
}: BoardSceneProps & {
  view?: CameraViewRequest;
  insets?: ViewInsets;
  /** Called when the frame rate stays low at this quality (to step quality down). */
  onSlow?: () => void;
}) {
  const q = QUALITY[props.quality];
  return (
    // Remount on quality change: shadow maps and MSAA are set when the context is created.
    <Canvas
      key={props.quality}
      shadows={q.shadows ? 'percentage' : false}
      dpr={q.dpr}
      camera={{ position: [0, 10.2, 9.4], fov: 34, near: 0.02, far: 80 }}
      gl={{ antialias: q.post === 'none', powerPreference: 'high-performance' }}
      onCreated={(state) => {
        state.gl.toneMapping = NeutralToneMapping;
        // Dev-only handle for profiling from the console; stripped from production builds.
        if (import.meta.env.DEV) (window as unknown as { __hex?: unknown }).__hex = state;
      }}
      onPointerMissed={() => props.onHoverHex?.(null)}
    >
      <BoardScene {...props} />
      <CameraRig fitRadius={4.75} view={view} insets={insets} />
      {onSlow && <PerfWatch onSlow={onSlow} />}
      {q.post !== 'none' && (
        <Suspense fallback={null}>
          <Effects post={q.post} />
        </Suspense>
      )}
    </Canvas>
  );
}
