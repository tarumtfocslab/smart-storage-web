import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import Swal from 'sweetalert2';
import { User, Mail, Shield, LogOut, Check, KeyRound } from 'lucide-react';

export function AccountProfileTab({ session, userProfile, refetchProfile }) {
  const [fullName, setFullName] = useState(userProfile?.full_name || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [loading, setLoading] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    setFullName(userProfile?.full_name || '');
    setUsername(userProfile?.username || '');
  }, [userProfile?.full_name, userProfile?.username]);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!session?.user?.id) return;
    setLoading(true);

    const { error } = await supabase
      .from('user_profile')
      .update({
        full_name: fullName.trim(),
        username: username.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.user.id);

    if (error) {
      Swal.fire('Update Failed', error.message, 'error');
    } else {
      Swal.fire('Success', 'Admin profile updated successfully!', 'success');
      if (refetchProfile) refetchProfile();
    }
    setLoading(false);
  };

  const handleSendPasswordReset = async () => {
    const email = session?.user?.email;
    if (!email) return;

    const confirm = await Swal.fire({
      title: 'Send Password Reset Email?',
      html: `We will send a recovery link to <b>${email}</b>.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4f46e5',
      confirmButtonText: 'Send Email',
    });

    if (!confirm.isConfirmed) return;

    setSendingReset(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    setSendingReset(false);

    if (error) {
      Swal.fire('Error', error.message, 'error');
    } else {
      Swal.fire('Recovery Email Sent', `Check ${email} for your password reset link.`, 'success');
    }
  };

  const handleLogout = async () => {
    const res = await Swal.fire({
      title: 'Sign Out?',
      text: 'Are you sure you want to end your admin session?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Yes, Sign Out',
    });
    if (res.isConfirmed) {
      await supabase.auth.signOut();
    }
  };

  return (
    <div style={{ maxWidth: 640 }}>
      <h2 className="fw-bold mb-1">Administrator Profile</h2>
      <p className="text-muted mb-4">Manage admin credentials and session configuration.</p>

      <div className="modern-card mb-4">
        <form onSubmit={handleUpdateProfile}>
          <div className="mb-3">
            <label className="form-label fw-semibold small">Admin Email</label>
            <div className="input-group">
              <span className="input-group-text bg-light"><Mail size={16} /></span>
              <input className="form-control bg-light" readOnly value={session?.user?.email || ''} />
            </div>
          </div>

          <div className="mb-3">
            <label className="form-label fw-semibold small">Full Name</label>
            <div className="input-group">
              <span className="input-group-text bg-white"><User size={16} /></span>
              <input
                className="form-control"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="mb-3">
            <label className="form-label fw-semibold small">Username</label>
            <div className="input-group">
              <span className="input-group-text bg-white">@</span>
              <input
                className="form-control mono"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="mb-4">
            <label className="form-label fw-semibold small">Access Privilege</label>
            <div className="input-group">
              <span className="input-group-text bg-light"><Shield size={16} /></span>
              <input
                className="form-control bg-light text-capitalize"
                readOnly
                value={userProfile?.role || 'administrator'}
              />
            </div>
          </div>

          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 pt-2 border-top">
            <button
              type="button"
              className="btn btn-outline-secondary rounded-3 fw-semibold"
              onClick={handleSendPasswordReset}
              disabled={sendingReset || !session?.user?.email}
            >
              <KeyRound size={15} className="me-1" />
              {sendingReset ? 'Sending...' : 'Reset Password via Email'}
            </button>

            <button
              type="submit"
              className="btn btn-primary px-4 rounded-3 fw-semibold"
              style={{ background: '#4f46e5', border: 'none' }}
              disabled={loading}
            >
              <Check size={16} className="me-1" /> {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      <div className="modern-card border-danger-subtle bg-danger-subtle bg-opacity-10 d-flex justify-content-between align-items-center">
        <div>
          <h6 className="fw-bold text-danger mb-1">End Admin Session</h6>
          <p className="small text-muted mb-0">Sign out securely from this workstation.</p>
        </div>
        <button className="btn btn-danger rounded-3 px-3 fw-semibold" onClick={handleLogout}>
          <LogOut size={16} className="me-1" /> Sign Out
        </button>
      </div>
    </div>
  );
}