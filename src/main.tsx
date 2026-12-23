import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for installable PWA & offline launch (safe no-op on unsupported browsers)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isCapacitorNative = Boolean(
    (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.(),
  );
  if (!isCapacitorNative) {
    registerSW({immediate: true});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
