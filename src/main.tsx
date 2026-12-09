import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(
        new CustomEvent('nazmyar:sw-update', {
          detail: { applyUpdate: () => updateSW?.(true) },
        })
      );
    },
    onOfflineReady() {
      window.dispatchEvent(new CustomEvent('nazmyar:sw-offline-ready'));
    },
    onRegisterError(error) {
      window.dispatchEvent(
        new CustomEvent('nazmyar:sw-error', {
          detail: { message: error instanceof Error ? error.message : String(error) },
        })
      );
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
