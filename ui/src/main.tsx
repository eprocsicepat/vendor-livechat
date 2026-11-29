import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';

if (window.location.pathname !== '/') {
  const canonicalAddress = `/${window.location.search}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', canonicalAddress);
}

if('serviceWorker' in navigator)window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{});});

createRoot(document.getElementById('root')!).render(<App/>);
function syncPortalTheme(){document.documentElement.dataset.portalTheme=localStorage.getItem('vdp-theme')||'light'}
window.addEventListener('storage',syncPortalTheme);syncPortalTheme();
