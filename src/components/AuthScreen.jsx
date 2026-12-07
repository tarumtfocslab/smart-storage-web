import React, { useState } from 'react';
import { supabase } from '../supabaseClient';
import Swal from 'sweetalert2';
import { Lock, Mail, ArrowRight, ShieldCheck } from 'lucide-react';

export function AuthScreen() {
  const [mode, setMode] = useState('login'); // 'login' | 'forgot'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) Swal.fire('Authentication Failed', error.message, 'error');
    } else if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) {
        Swal.fire('Error', error.message, 'error');
      } else {
        Swal.fire('Password Reset Sent', 'Check your email inbox for recovery instructions.', 'success');
        setMode('login');
      }
    }
    setLoading(false);
  };

  return (
    <div className="d-flex align-items-center justify-content-center min-vh-100 bg-light p-3">
      <div className="modern-card p-4 p-md-5 shadow-lg" style={{ width: '100%', maxWidth: 420 }}>
        <div className="text-center mb-4">
          <div className="d-inline-flex p-3 rounded-4 bg-primary-subtle text-primary mb-3">
            <ShieldCheck size={28} />
          </div>
          <h3 className="fw-bold mb-1">Smart Storage Hub</h3>
          <p className="text-muted small">
            {mode === 'login' && 'Administrator Portal — Sign in to manage inventory'}
            {mode === 'forgot' && 'Reset administrator account password'}
          </p>
        </div>

        <form onSubmit={handleAuth}>
          <div className="mb-3">
            <label className="form-label fw-semibold small">Admin Email</label>
            <div className="input-group">
              <span className="input-group-text bg-white"><Mail size={16} /></span>
              <input type="email" className="form-control" required placeholder="admin@domain.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>

          {mode === 'login' && (
            <div className="mb-3">
              <label className="form-label fw-semibold small">Password</label>
              <div className="input-group">
                <span className="input-group-text bg-white"><Lock size={16} /></span>
                <input type="password" className="form-control" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="d-flex justify-content-end mt-2">
                <button type="button" className="btn btn-link p-0 small text-decoration-none" onClick={() => setMode('forgot')}>
                  Forgot password?
                </button>
              </div>
            </div>
          )}

          <button type="submit" className="btn btn-primary w-100 py-2 fw-semibold d-flex align-items-center justify-content-center gap-2 mt-3" style={{ background: '#4f46e5', border: 'none' }} disabled={loading}>
            {loading ? 'Authenticating...' : (
              <>
                {mode === 'login' && 'Administrator Sign In'}
                {mode === 'forgot' && 'Send Recovery Email'}
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        {mode === 'forgot' && (
          <div className="text-center mt-3">
            <button className="btn btn-link p-0 small text-decoration-none" onClick={() => setMode('login')}>
              ← Back to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}