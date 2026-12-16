import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';
import './atlas.css';
import './folio.css';
import { DeepBlueApp } from './App';

function start(): void {
  try {
    const app = new DeepBlueApp();
    // Expose for debugging in the browser console without affecting behaviour.
    (window as unknown as { __deepBlue?: DeepBlueApp }).__deepBlue = app;
  } catch (err) {
    console.error('DEEP BLUE failed to start', err);
    const root = document.getElementById('app');
    if (root) {
      root.innerHTML = `<div class="boot-screen"><div class="boot-title">DEEP BLUE</div><div class="boot-sub">The simulation could not start</div><div class="boot-status">${String(err instanceof Error ? err.message : err)}</div><div style="margin-top:18px"><button onclick="location.reload()" class="btn primary">Reload</button></div></div>`;
    }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
