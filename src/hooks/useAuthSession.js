import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import Swal from 'sweetalert2';

const INACTIVITY_LIMIT_MS = 20 * 60 * 1000; // 20 minutes

export function useAuthSession() {
  const [session, setSession] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRecoveringPassword, setIsRecoveringPassword] = useState(false);

  const fetchProfile = useCallback(async (userId) => {
    const { data, error } = await supabase
      .from('user_profile')
      .select('*')
      .eq('id', userId)
      .single();
    if (!error && data) setUserProfile(data);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) fetchProfile(session.user.id);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveringPassword(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecoveringPassword(false);
      }

      setSession(session);
      if (session?.user) fetchProfile(session.user.id);
      else setUserProfile(null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [fetchProfile]);

  useEffect(() => {
    if (!session) return;
    let timer;

    const logoutDueToInactivity = async () => {
      setIsRecoveringPassword(false);
      await supabase.auth.signOut();
      Swal.fire({
        icon: 'info',
        title: 'Session Expired',
        text: 'Admin session closed due to inactivity.',
        timer: 4000,
        showConfirmButton: false,
      });
    };

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(logoutDueToInactivity, INACTIVITY_LIMIT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, resetTimer));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, resetTimer));
    };
  }, [session]);

  const completePasswordReset = useCallback(async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setIsRecoveringPassword(false);
    }
    return { error };
  }, []);

  return {
    session,
    userProfile,
    loading,
    isRecoveringPassword,
    completePasswordReset,
    cancelPasswordRecovery: () => setIsRecoveringPassword(false),
    refetchProfile: () => session?.user && fetchProfile(session.user.id),
  };
}