import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { backdropTexture } from '../textures';

/** Screen-space gradient behind the diorama. */
export function Backdrop() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const tex = backdropTexture();
    scene.background = tex;
    return () => {
      scene.background = null;
      tex.dispose();
    };
  }, [scene]);
  return null;
}
