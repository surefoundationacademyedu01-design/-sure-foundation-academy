import { useState } from 'react';
import { LockKeyhole, School, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';

export default function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function signIn(event) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setMessage(error ? error.message : 'Sign-in successful. Loading your account…');
  }

  return (
    <main className="page">
      <section className="panel">
        <div className="brand"><span className="brand-mark"><School size={27} /></span><div><strong>SURE FOUNDATION ACADEMY</strong><small>KNOWLEDGE IS POWER</small></div></div>
        <div className="eyebrow"><ShieldCheck size={15} /> SCHOOL MANAGEMENT PORTAL</div>
        <h1>Welcome back</h1>
        <p className="intro">Sign in with your school account to access the management portal.</p>
        {!isSupabaseConfigured && <div className="notice">Supabase is not connected yet. Add the two Vercel environment variables before deploying this application.</div>}
        <form onSubmit={signIn}>
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" />
          <button type="submit" disabled={!isSupabaseConfigured || busy}><LockKeyhole size={17} /> {busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        {message && <p className="message" role="status">{message}</p>}
        <footer>Nursery · Primary · Junior Secondary</footer>
      </section>
    </main>
  );
}