import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';

if (window.location.pathname !== '/') {
  const canonicalAddress = `/${window.location.search}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', canonicalAddress);
}

if('serviceWorker' in navigator)window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{});});

createRoot(document.getElementById('root')!).render(<><App/><a href="#/si-gesit" className="fixed top-0 left-1/2 -translate-x-1/2 z-50 rounded-b-md bg-amber-200 px-3 py-1 text-xs font-bold text-amber-950 print:hidden">STAGING · Si Gesit</a></>);
function syncPortalTheme(){document.documentElement.dataset.portalTheme=localStorage.getItem('vdp-theme')||'light'}
window.addEventListener('storage',syncPortalTheme);syncPortalTheme();
