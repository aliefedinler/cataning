import { useEffect } from 'react';
import { GameScreen } from './GameScreen';
import { SetupScreen } from './SetupScreen';
import { useSession } from './store';
import { useSoundSystem } from './sound';

export function App() {
  const client = useSession((s) => s.client);
  const toggleUi = useSession((s) => s.toggleUi);
  useSoundSystem();
  useEffect(() => {
    if (client) return; // the game screen has its own keys
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'h' || e.key === 'H') toggleUi();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [client, toggleUi]);
  return client ? <GameScreen /> : <SetupScreen />;
}
