import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import './features/symbiote-theme/symbiote.css';
import {
  checkForSWUpdate,
  handleVitePreloadError,
  setSWOfflineReady,
  setSWRegistration,
  setSWRegistrationError,
  setSWUpdateAvailable,
  triggerControlledReload,
} from './utils/swBridge';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    handleVitePreloadError(event);
  });
  window.addEventListener('online', () => {
    void checkForSWUpdate();
  });
}

try {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setSWUpdateAvailable(() => (updateSW ? updateSW(true) : Promise.resolve()));
      },
      onNeedReload() {
        triggerControlledReload();
      },
      onOfflineReady() {
        setSWOfflineReady();
      },
      onRegisteredSW(_swUrl, registration) {
        setSWRegistration(registration);
      },
      onRegisterError(error) {
        setSWRegistrationError(error);
      },
    });
  }
} catch (err) {
  setSWRegistrationError(err);
}

createRoot(document.getElementById('root')!).render(<App />);
