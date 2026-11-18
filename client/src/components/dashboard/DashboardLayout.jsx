import { useEffect, useMemo, useState } from 'react';
import { Outlet, Navigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { listNotifications } from '../../services/userService';
import DashboardNavbar from './DashboardNavbar';
import DashboardSidebar from './DashboardSidebar';
import { rolePresentation } from './dashboardNavigation';

export default function DashboardLayout() {
  const { role } = useParams();
  const location = useLocation();
  const { user: authUser, loading } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);

  const activeRole = ['client', 'student', 'admin'].includes(role) ? role : null;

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

  useEffect(() => {
    if (!person.id) return;
    let active = true;
    listNotifications(person.id).then((items) => {
      if (active) setNotifications(items);
    }).catch(() => { if (active) setNotifications([]); });
    return () => { active = false; };
  }, [person.id]);

  if (loading) return <p className="p-6">Restoring your session…</p>;
  if (!authUser) return <Navigate to="/login" replace />;
  if ((activeRole === 'admin' && !authUser.roles?.includes('ADMIN')) || (activeRole === 'student' && !authUser.roles?.includes('LAW_STUDENT'))) return <Navigate to="/dashboard" replace />;
  if (!activeRole) return <Navigate to="/dashboard/client" replace />;
  if (location.pathname === '/dashboard/client' && authUser?.role === 'ADMIN') return <Navigate to="/dashboard/admin" replace />;
  if (location.pathname === '/dashboard/client' && authUser?.role === 'LAW_STUDENT') return <Navigate to="/dashboard/student" replace />;
  const presentation = rolePresentation[activeRole];

  return (
    <div className="min-h-screen bg-[#f7f7f3] text-[#29332a] md:flex dark:bg-[#121813] dark:text-[#e8ece6]">
      <DashboardSidebar
        role={activeRole}
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />
      <div className="min-w-0 flex-1">
        <DashboardNavbar role={activeRole} person={person} notifications={notifications} onMobileMenu={() => setMobileOpen(true)} />
        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1440px]">
            <Outlet context={{ role: activeRole, person, presentation }} />
          </div>
        </main>
      </div>
    </div>
  );
}
