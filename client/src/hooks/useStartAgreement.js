import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function getStartAgreementNavigation(user, loading = false) {
  if (loading) return null;
  if (!user) {
    return { to: '/login', options: { state: { from: '/drafts/new?auto=true' } } };
  }
  return { to: '/drafts/new?auto=true' };
}

export function smoothScrollTo(targetId) {
  const targetElement = document.getElementById(targetId);
  if (!targetElement) return false;

  targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

export default function useStartAgreement() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  const startAgreement = useCallback(() => {
    if (loading) return;

    // If authenticated: scroll down to agreement templates (#templates)
    // If not authenticated: scroll down to auth page/section (#auth)
    const targetId = user ? 'templates' : 'auth';
    const scrolled = smoothScrollTo(targetId);

    if (!scrolled) {
      // If target element is not in DOM on the current route, navigate with hash
      navigate(`/#${targetId}`);
    }
  }, [user, loading, navigate]);

  return {
    startAgreement,
    loading,
  };
}
