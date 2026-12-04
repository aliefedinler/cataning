import { Vector3 } from 'three';

/** Sun direction (from the scene toward the sun). Shared with the ocean shader. */
export const SUN_DIRECTION = new Vector3(5, 9, 4).normalize();

export function Lights({ shadows, shadowMapSize }: { shadows: boolean; shadowMapSize: number }) {
  const sun = SUN_DIRECTION.clone().multiplyScalar(14);
  return (
    <>
      <hemisphereLight args={[0xfff1d8, 0x6c7d58, 1.35]} />
      <ambientLight intensity={0.18} color={0xffe9cc} />
      <directionalLight
        position={[sun.x, sun.y, sun.z]}
        intensity={2.3}
        color={0xfff0d6}
        castShadow={shadows}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={30}
      />
    </>
  );
}
