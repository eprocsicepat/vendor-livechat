import {useEffect, useRef, useState, type FormEvent} from 'react';

import {Captcha,hasVerification} from './GoogleCaptcha';

type ChallengePurpose = 'login' | 'recover';
type AuthResponse = {
  username?: string; temporaryPassword?: string; passwordChangeRequired?: boolean;
  user?: {id: string}; id?: string; question?: string; code?: string; error?: string;
};

async function request(path: string, data?: Record<string, unknown>): Promise<AuthResponse> {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
  } : {cache: 'no-store'});
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Permintaan gagal. Coba kembali.'), {code:result.code});
  return result;
}

function Verification({purpose}: {purpose: ChallengePurpose}) {
  const [active, setActive] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [challenge, setChallenge] = useState<{id: string; question: string} | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!active) return;
    let current = true;
    setError('');
    setChallenge(null);
    request('local-challenge?purpose=' + purpose)
      .then(data => {
        if (!data.id || !data.question) throw Error('Pertanyaan verifikasi tidak tersedia.');
        if (current) setChallenge({id: data.id, question: data.question});
      })
      .catch(err => { if (current) setError(err.message); });
    return () => {current = false;};
  }, [active, attempt, purpose]);

  return <div className="login-verification">
    <label className="login-verification-trigger">
      <input type="checkbox" required checked={active} onChange={e => setActive(e.target.checked)} />
      <span>Saya bukan robot</span>
    </label>
    {!active && <small>Verifikasi staging</small>}
    {active && (challenge ? <label className="login-field">
      <span>{challenge.question}</span>
      <input name="localChallengeId" type="hidden" value={challenge.id}/>
      <input name="localAnswer" aria-label={challenge.question} inputMode="numeric" maxLength={2} pattern="[0-9]{1,2}" autoComplete="off" required/>
    </label> : error ? <><span role="alert" className="login-error">{error}</span>
      <button type="button" onClick={() => setAttempt(n => n+1)}>Coba lagi</button></> :
      <small role="status">Memuat pertanyaan…</small>)}
  </div>;
}

function RecoveryDialog({onClose, onRecovered}: {onClose: () => void; onRecovered: (name: string) => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{name: string; password: string} | null>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (!hasVerification(data)) {setError('Selesaikan verifikasi terlebih dahulu.'); return;}
    setError(''); setBusy(true);
    try {
      const reply = await request('recover', data);
      if (!reply.username || !reply.temporaryPassword) throw Error('Kredensial pemulihan tidak tersedia.');
      setResult({name: reply.username, password: reply.temporaryPassword});
      onRecovered(reply.username);
    } catch (err) {setError(err instanceof Error ? err.message : 'Pemulihan gagal.'); setAttempt(n => n+1);}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className="login-dialog" aria-labelledby="recovery-title" onCancel={event => {if (busy) event.preventDefault();}} onClose={onClose}>
    <h2 id="recovery-title">{result ? 'Password sementara Anda' : 'Pemulihan akun vendor'}</h2>
    {result ? <>
      <p>Masuk dengan kredensial berikut, lalu buat password baru.</p>
      <p>Username <strong>{result.name}</strong></p>
      <p>Password sementara <code>{result.password}</code></p>
      <button type="button" className="login-primary" onClick={() => dialog.current?.close()}>Kembali ke login</button>
    </> : <form className="login-form" onSubmit={recover}>
      <p>Gunakan email, nomor WhatsApp, dan PIN pemulihan yang terdaftar.</p>
      <label className="login-field"><span>Email</span><input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
      <label className="login-field"><span>Nomor WhatsApp</span><input name="phone" type="tel" autoComplete="tel" maxLength={22} required/></label>
      <label className="login-field"><span>PIN pemulihan</span><input name="pin" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required/></label>
      <Captcha action="recover" key={attempt}><Verification purpose="recover"/></Captcha>
      {error && <p className="login-error" role="alert">{error}</p>}
      <div className="login-dialog-actions">
        <button className="login-secondary" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Batal</button>
        <button className="login-primary" type="submit" disabled={busy}>Verifikasi data</button>
      </div>
    </form>}
  </dialog>;
}

export default function CredentialsForm({onAuthenticated, passwordChangeRequired = false}: {
  onAuthenticated: () => void; passwordChangeRequired?: boolean;
}) {
  const [username, setUsername] = useState('');
  const [restricted, setRestricted] = useState(passwordChangeRequired);
  const [recovery, setRecovery] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    if (restricted && data.password !== data.confirmation) {setError('Konfirmasi password belum sama.'); return;}
    if (!restricted && !hasVerification(data)) {setError('Selesaikan verifikasi terlebih dahulu.'); return;}
    setBusy(true);
    try {
      const reply = restricted ? await request('change-password', {password: data.password}) : await request('login', data);
      if (reply.passwordChangeRequired) {setRestricted(true);return;}
      if (!reply.user) throw Error('Sesi belum berhasil dibuat.');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Coba kembali.');
      if (err instanceof Error && 'code' in err && err.code === 'PASSWORD_RESET_SESSION_REQUIRED') setRestricted(false);
      setAttempt(n => n+1);
    } finally {setBusy(false);}
  }
  return <>
    <form key={restricted ? 'new-password' : 'login'} className="login-form" onSubmit={submit}>
      {restricted ? <>
        <p>Buat password baru untuk menggantikan password sementara Anda.</p>
        <label className="login-field"><span>Password baru</span><input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
        <label className="login-field"><span>Ulangi password baru</span><input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
      </> : <>
        <label className="login-field"><span>Username</span><input type="text" name="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Masukkan username" autoComplete="username" autoCapitalize="none" spellCheck={false} required/></label>
        <label className="login-field"><span>Password</span><input type="password" name="password" placeholder="Masukkan password" autoComplete="current-password" required/></label>
        <Captcha action="login" key={attempt}><Verification purpose="login"/></Captcha>
      </>}
      {error && <p className="login-error" role="alert">{error}</p>}
      <button type="submit" className="login-primary" disabled={busy}>{busy ? 'Memproses…' : restricted ? 'Simpan password baru' : 'Masuk'}</button>
    </form>
    {!restricted && <button type="button" className="login-secondary" disabled={busy} onClick={() => setRecovery(true)}>Lupa password?</button>}
    {recovery && <RecoveryDialog onClose={() => setRecovery(false)} onRecovered={setUsername}/>}
  </>;
}
