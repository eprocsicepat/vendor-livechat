import {useEffect} from 'react';

import {reloadAfterSignIn} from '../loginGuide';
import CredentialsForm from './CredentialsForm';
import illustration from '../assets/images/business-partner-login.png';
import logo from '../assets/images/partner-mark.webp';
import './login.css';

export default function LoginPage({passwordChangeRequired,onAuthenticated=reloadAfterSignIn}: {passwordChangeRequired: boolean;onAuthenticated?:()=>void}) {
  useEffect(()=>{document.title='Masuk | SiCepat Business Partner';return ()=>{document.title='Portal Vendor | SiCepat Ekspres'}},[]);
  return (
    <main className="partner-login">
      <div className="login-column">
        <header className="partner-header">
          <a href="#/" aria-label="Kembali ke halaman utama SiCepat Ekspres"><img src={logo} alt="SiCepat Ekspres"/></a>
          <span className="partner-name">Business Partner</span>
        </header>
        <div className="login-center">
          <section className="partner-form" aria-labelledby="partner-title">
            <h1 id="partner-title">Selamat datang!</h1>
            <p className="login-intro">Silakan masuk ke akun Anda. Gunakan akun Vendor atau Procurement untuk melanjutkan diskusi.</p>
            <CredentialsForm passwordChangeRequired={passwordChangeRequired} onAuthenticated={onAuthenticated}/>
            <p className="signup-link">Belum punya akun? <a href="#/register">Daftar vendor</a></p>
            <a className="login-secondary project-back" href="#/projects">Kembali ke daftar project</a>
          </section>
        </div>
      </div>
      <div className="partner-art" aria-hidden="true"><img src={illustration} alt=""/></div>

    </main>
  );
}


