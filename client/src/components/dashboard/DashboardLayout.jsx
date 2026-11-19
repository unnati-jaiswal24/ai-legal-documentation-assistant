import { useMemo } from 'react';
import { Outlet, Navigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import DashboardShell from './DashboardShell';
import { rolePresentation } from './dashboardNavigation';

export default function DashboardLayout() {
  const { role } = useParams();
  const location = useLocation();
  const { user: authUser, loading } = useAuth();

  const activeRole = ['client', 'expert', 'admin'].includes(role) ? role : null;

  // Use the authenticated database account for every workspace.
  const person = useMemo(() => {
    if (authUser) {
      return {
        id: authUser.id,
        fullName: authUser.fullName || authUser.email?.split('@')[0] || 'SaralDocs member',
        email: authUser.email || '',
        role: authUser.role || 'CLIENT',
        roles: authUser.roles || [],
      };
    }
    return { id: null, fullName: '', email: '' };
  }, [authUser]);


  if (loading) return <p className="p-6">Restoring your session…</p>;
  if (!authUser) return <Navigate to="/login" replace />;
  if ((activeRole === 'admin' && !authUser.roles?.includes('ADMIN')) || (activeRole === 'expert' && !authUser.roles?.includes('EXPERT'))) return <Navigate to="/dashboard" replace />;
  if (!activeRole) return <Navigate to="/dashboard/client" replace />;
  if (location.pathname === '/dashboard/client' && authUser?.role === 'ADMIN') return <Navigate to="/dashboard/admin" replace />;
  if (location.pathname === '/dashboard/client' && authUser?.role === 'EXPERT') return <Navigate to="/dashboard/expert" replace />;
  const presentation = rolePresentation[activeRole];

  return <DashboardShell role={activeRole} person={person}><Outlet context={{ role: activeRole, person, presentation }}/></DashboardShell>;
}
