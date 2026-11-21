import {
  Bell, BriefcaseBusiness, ChartNoAxesCombined, ClipboardCheck,
  FileCheck2, FilePlus2, FileSearch, Files, GraduationCap, LayoutDashboard,
  Settings, ShieldCheck, UserRound, Users,
} from 'lucide-react';

export const roleOptions = [
  { id: 'client', label: 'Client', role: 'CLIENT', path: '/dashboard/client' },
  { id: 'expert', label: 'Expert', role: 'EXPERT', path: '/dashboard/expert' },
  { id: 'admin', label: 'Admin', role: 'ADMIN', path: '/dashboard/admin' },
];

export const dashboardNavigation = {
  client: [
    { label: 'Dashboard', icon: LayoutDashboard, path: '' },
    { label: 'My Documents', icon: Files, path: 'documents' },
    { label: 'Create Document', icon: FilePlus2, path: 'create-document' },
    { label: 'AI Document Review', icon: FileSearch, path: 'ai-review' },
    { label: 'Find Experts', icon: GraduationCap, path: 'experts' },
    { label: 'Reviews', icon: ClipboardCheck, path: 'review-requests' },
    { label: 'Consultations', icon: BriefcaseBusiness, path: 'consultations' },
    { label: 'Notifications', icon: Bell, path: 'notifications' },
    { label: 'My Profile', icon: UserRound, path: 'profile' },
    { label: 'Settings', icon: Settings, path: 'settings' },
  ],
  expert: [
    { label: 'Dashboard', icon: LayoutDashboard, path: '' },
    { label: 'My Profile', icon: UserRound, path: 'profile' },
    { label: 'Review Requests', icon: ClipboardCheck, path: 'review-requests' },
    { label: 'Active Reviews', icon: FileCheck2, path: 'active-reviews' },
    { label: 'Completed Reviews', icon: ShieldCheck, path: 'completed-reviews' },
    { label: 'Consultations', icon: BriefcaseBusiness, path: 'consultations' },
    { label: 'Template & Clause Approvals', icon: ShieldCheck, path: '/legal-review/studio' },
    { label: 'My Expertise', icon: GraduationCap, path: 'expertise' },
    { label: 'Portfolio', icon: BriefcaseBusiness, path: 'portfolio' },
    { label: 'Notifications', icon: Bell, path: 'notifications' },
    { label: 'Settings', icon: Settings, path: 'settings' },
  ],
  admin: [
    { label: 'Dashboard', icon: LayoutDashboard, path: '' },
    { label: 'Template Studio', icon: Files, path: '/admin/templates' },
    { label: 'User Management', icon: Users, path: 'users' },
    { label: 'Client Management', icon: UserRound, path: 'clients' },
    { label: 'Expert Management', icon: GraduationCap, path: 'experts' },
    { label: 'Expert Verification', icon: ShieldCheck, path: 'verification' },
    { label: 'Document Management', icon: Files, path: 'documents' },
    { label: 'Review Management', icon: ClipboardCheck, path: 'reviews' },
    { label: 'Analytics & Reports', icon: ChartNoAxesCombined, path: 'analytics' },
    { label: 'Notifications', icon: Bell, path: 'notifications' },
    { label: 'Settings', icon: Settings, path: 'settings' },
  ],
};

export const rolePresentation = {
  client: { title: 'Client workspace', label: 'Client', accent: 'Your agreements, reviews, and next steps.' },
  expert: { title: 'Expert workspace', label: 'Expert', accent: 'Build your profile and support thoughtful document reviews.' },
  admin: { title: 'Platform overview', label: 'Administrator', accent: 'Monitor platform health and manage community activity.' },
};

export function dashboardPath(role, section = '') {
  if (section.startsWith('/')) return section;
  const base = `/dashboard/${role}`;
  return section ? `${base}/${section}` : base;
}

// Translate document/review URLs into the same sections used on the dashboards.
export function activeDashboardSection(role, pathname, search = '') {
  const base = dashboardPath(role);
  if (pathname === base || pathname === '/workspace' || pathname === '/dashboard') return '';
  if (pathname.startsWith(`${base}/`)) { const section = pathname.slice(base.length + 1).split('/')[0]; return role === 'client' && section === 'review-history' ? 'review-requests' : section; }
  if (pathname.startsWith('/legal-review/studio')) return '/legal-review/studio';
  if (pathname.startsWith('/admin/')) return '/admin/templates';
  const reviewView = new URLSearchParams(search).get('view');
  if (pathname === '/reviews' && dashboardNavigation[role].some(item => item.path === reviewView)) return reviewView;
  if (pathname === '/reviews' || pathname.startsWith('/reviews/') || /\/request-review$/.test(pathname)) return role === 'admin' ? 'reviews' : 'review-requests';
  if (pathname === '/consultations' || /\/consult$/.test(pathname)) return 'consultations';
  if (pathname === '/experts') return 'experts';
  if (['/documents/new', '/drafts/new', '/templates'].includes(pathname)) return 'create-document';
  if (pathname === '/assistant') return 'ai-review';
  if (/^\/(drafts|documents)(\/|$)/.test(pathname)) return 'documents';
  if (pathname === '/notifications') return 'notifications';
  if (pathname === '/profile') return 'profile';
  if (pathname === '/settings') return 'settings';
  return null;
}
