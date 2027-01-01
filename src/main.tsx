import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';

// حذف كاش الصوت القديم (محرّك النطق السابق) حتى لا يبقى أي حمل مهدر على المتصفح
if ('caches' in window) {
  void caches
    .keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('le-tts')).map((n) => caches.delete(n))))
    .catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
