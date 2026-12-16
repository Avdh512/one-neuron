import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles.css';
import { App } from './ui/App';

const app = new App(document.getElementById('app') as HTMLElement);
void app.init().catch((err) => {
  console.error(err);
  const loading = document.getElementById('world-loading');
  if (loading) {
    loading.innerHTML = `<div class="loading-error"><b>Could not start the simulation</b><span>${String(err?.message ?? err)}</span></div>`;
  }
});
