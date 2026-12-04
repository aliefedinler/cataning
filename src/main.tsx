import '@fontsource/fraunces/latin-700.css';
import '@fontsource/fraunces/latin-800.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');

/**
 * Number tokens and port signs are drawn into canvas textures once and cached,
 * so the display font must be loaded first. Give up after a short wait and fall
 * back to the system serif rather than block the game.
 */
async function fontsReady(): Promise<void> {
  const loads = Promise.all([document.fonts.load('800 64px Fraunces'), document.fonts.load('700 64px Fraunces')]);
  await Promise.race([loads, new Promise((r) => setTimeout(r, 2500))]);
}

void fontsReady().then(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
