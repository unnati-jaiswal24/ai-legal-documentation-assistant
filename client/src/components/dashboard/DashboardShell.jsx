import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { listNotifications } from '../../services/userService';
import DashboardNavbar from './DashboardNavbar';
import DashboardSidebar from './DashboardSidebar';

function readSession(key) { try { return sessionStorage.getItem(key); } catch { return null; } }
function saveSession(key, value) { try { sessionStorage.setItem(key, value); } catch { /* Navigation still works when storage is unavailable. */ } }

// Every authenticated page uses the same navigation and header.
export default function DashboardShell({ role: requestedRole, person: suppliedPerson, children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const fullChat = /^\/(?:dashboard\/(?:client|expert)\/)?consultations\/?$/.test(pathname);
  const workspaceKey = `saraldocs_workspace_${user?.id}`;
  const remembered = readSession(workspaceKey);
  const granted = role => user?.roles?.includes(role.toUpperCase());
  const role = requestedRole || (remembered && granted(remembered) ? remembered : user?.role?.toLowerCase()) || 'client';
  const collapsedKey = `saraldocs_sidebar_collapsed_${user?.id}`;
  const [collapsed, setCollapsed] = useState(() => readSession(collapsedKey) === 'true');
  const [mobileOpen, setMobileOpen] = useState(false), [notifications, setNotifications] = useState([]);
  const person = useMemo(() => suppliedPerson || { id: user?.id, fullName: user?.fullName || user?.email?.split('@')[0] || 'SaralDocs member', email: user?.email || '', role: user?.role, roles: user?.roles || [] }, [suppliedPerson, user]);
  useEffect(() => { if (requestedRole && user?.roles?.includes(requestedRole.toUpperCase())) saveSession(workspaceKey, requestedRole); }, [requestedRole, user, workspaceKey]);
  useEffect(() => {
    if (!person.id) return;
    let active = true;
    listNotifications(person.id).then(items => { if (active) setNotifications(items); }).catch(() => { if (active) setNotifications([]); });
    return () => { active = false; };
  }, [person.id]);
  return <div className={`${fullChat ? 'h-dvh overflow-hidden' : 'min-h-screen'} bg-[#f7f7f3] text-[#29332a] md:flex dark:bg-[#121813] dark:text-[#e8ece6]`}>
    <DashboardSidebar role={role} collapsed={collapsed} onToggle={() => setCollapsed(current => { saveSession(collapsedKey, String(!current)); return !current; })} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)}/>
    <div className={`min-w-0 flex-1 ${fullChat ? 'flex h-full min-h-0 flex-col' : ''}`}><DashboardNavbar role={role} person={person} notifications={notifications} onMobileMenu={() => setMobileOpen(true)}/><main className={fullChat ? 'min-h-0 min-w-0 flex-1 overflow-hidden' : 'min-w-0 p-4 sm:p-6 lg:p-8'}><div className={fullChat ? 'h-full min-h-0 w-full' : 'mx-auto w-full max-w-[1440px]'}>{children}</div></main></div>
  </div>;
}
