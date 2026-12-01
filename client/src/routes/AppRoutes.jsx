import { lazy, Suspense, useLayoutEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import DashboardLayout from '../layouts/DashboardLayout';
import PublicLayout from '../layouts/PublicLayout';
import ProtectedRoute from '../components/ProtectedRoute';
import SaralDocsHero from '../components/SaralDocsHero';
import { LoadingState } from '../components/StatePanel';

const studioPage = (name) => lazy(() => import('../pages/admin/Studio').then((m) => ({ default: m[name] })));
const StudioLayout = studioPage('StudioLayout');
const StudioTypes = studioPage('DocumentTypes');
const StudioTemplates = studioPage('Templates');
const StudioTemplate = studioPage('TemplateEditor');
const StudioClauses = studioPage('Clauses');
const StudioClause = studioPage('ClauseEditor');
const StudioQueue = studioPage('LegalQueue');

const ProductionWorkspace=lazy(()=>import('../pages/ProductionWorkspace'));
const ProductionDashboardRedirect=lazy(()=>import('../pages/ProductionWorkspace').then(m=>({default:m.ProductionDashboardRedirect})));
const Home = lazy(() => import('../pages/Home'));
const Auth = lazy(() => import('../pages/Auth'));
const Drafts = lazy(() => import('../pages/Drafts'));
const NewDraft = lazy(() => import('../pages/NewDraft'));
const FillQuestions = lazy(() => import('../pages/FillQuestions'));
const Review = lazy(() => import('../pages/Review'));
const Preview = lazy(() => import('../pages/Preview'));
const Documents = lazy(() => import('../pages/Documents'));
const DocumentWorkflowRedirect = lazy(() => import('../pages/DocumentWorkflowRedirect'));
const ReviewWorkspace = lazy(() => import('../pages/ReviewWorkspace'));
const ReviewHistory = lazy(() => import('../pages/ReviewWorkspace').then(m=>({default:m.ReviewHistory})));
const RequestReview = lazy(() => import('../pages/ReviewWorkspace').then(m=>({default:m.RequestReview})));
const Settings = lazy(() => import('../pages/Settings'));
const Notifications = lazy(() => import('../pages/Notifications'));
const Consultations = lazy(() => import('../pages/Consultations'));
const Experts = lazy(() => import('../pages/Experts'));
const Consult = lazy(() => import('../pages/Consult'));
const Profile = lazy(() => import('../pages/Profile'));
const Limitations = lazy(() => import('../pages/Limitations'));
const NotFound = lazy(() => import('../pages/NotFound'));
const RoleDashboardLayout = lazy(() => import('../components/dashboard/DashboardLayout'));
const RoleDashboardHome = lazy(() => import('../pages/dashboard/RoleDashboardHome'));
const DashboardSection = lazy(() => import('../pages/dashboard/DashboardSection'));

function PageFallback() {
  return <main className="workspace-main"><div className="workspace-content"><LoadingState label="Opening page…" /></div></main>;
}

function AccountPageRedirect({section}) {
  const {user}=useAuth();
  const role=user?.role==='ADMIN'?'admin':user?.role==='EXPERT'?'expert':'client';
  return <Navigate replace to={`/dashboard/${role}/${section}`} />;
}

function DashboardRedirect() {
  const { user } = useAuth();
  const role = user?.role?.toLowerCase();
  if (role === 'admin') return <Navigate to="/dashboard/admin" replace />;
  if (role === 'expert') return <Navigate to="/dashboard/expert" replace />;
  if(import.meta.env.PROD)return <Navigate to="/workspace" replace/>;
  return <Navigate to="/dashboard/client" replace />;
}

function RoleDashboardEntry() {
  const { role } = useParams();
  const location = useLocation();
  const { user, loading } = useAuth();
  if (loading) return <PageFallback />;
  if (!user) return <Navigate to="/login" replace />;
  const requestedRole = role === 'student' ? 'EXPERT' : role?.toUpperCase();
  if (!user.roles?.includes(requestedRole)) return <Navigate to="/dashboard" replace />;
  if (role === 'student') return <Navigate replace to={location.pathname.replace('/dashboard/student','/dashboard/expert')+location.search+location.hash} />;
  return import.meta.env.PROD && role !== 'admin' && role !== 'expert' ? <ProductionDashboardRedirect /> : <RoleDashboardLayout />;
}

export default function AppRoutes() {
  const location = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      {location.pathname === '/' && <SaralDocsHero />}
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            {/* Unified auth page — handles both sign-up and sign-in tabs */}
            <Route path="auth" element={<Auth />} />
            <Route path="login" element={<Auth />} />
            <Route path="signup" element={<Auth />} />
            <Route path="limitations" element={<Limitations />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<StudioLayout />}>
              <Route path="admin" element={<Navigate to="/admin/templates" replace />} />
              <Route path="admin/document-types" element={<StudioTypes />} />
              <Route path="admin/templates" element={<StudioTemplates />} />
              <Route path="admin/templates/:id" element={<StudioTemplate />} />
              <Route path="admin/clauses" element={<StudioClauses />} />
              <Route path="admin/clauses/:id" element={<StudioClause />} />
              <Route path="legal-review/studio" element={<StudioQueue />} />
              <Route path="legal-review/studio/templates/:id" element={<StudioTemplate reviewMode />} />
              <Route path="legal-review/studio/clauses/:id" element={<StudioClause reviewMode />} />
            </Route>
            <Route element={<DashboardLayout />}>
              <Route path="dashboard" element={<DashboardRedirect />} />
              <Route path="assistant" element={<Navigate to="/documents" replace />} />
              <Route path="workspace" element={<ProductionWorkspace/>}/>
              <Route path="documents" element={<Drafts />} />
              <Route path="documents/new" element={<NewDraft />} />
              <Route path="documents/:id" element={<DocumentWorkflowRedirect />} />
              <Route path="documents/:id/edit" element={<FillQuestions />} />
              <Route path="documents/:id/questions" element={<FillQuestions />} />
              <Route path="documents/:id/review" element={<Review />} />
              <Route path="documents/:id/preview" element={<Preview />} />
              <Route path="documents/:id/versions" element={<Documents />} />
              <Route path="templates" element={<NewDraft />} />
              <Route path="legal-review" element={<ReviewHistory />} />
              <Route path="reviews" element={<ReviewHistory />} />
              <Route path="reviews/:id" element={<ReviewWorkspace />} />
              <Route path="drafts/:id/request-review" element={<RequestReview />} />
              <Route path="drafts" element={<Navigate replace to="/documents"/>} />
              <Route path="drafts/:id" element={<DocumentWorkflowRedirect/>} />
              <Route path="drafts/new" element={<NewDraft />} />
              <Route path="drafts/:id/fill" element={<FillQuestions />} />
              <Route path="drafts/:id/intake" element={<FillQuestions />} />
              <Route path="drafts/:id/review" element={<Review />} />
              <Route path="drafts/:id/preview" element={<Preview />} />
              <Route path="drafts/:id/documents" element={<Documents />} />
              <Route path="drafts/:id/consult" element={<Consult />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="consultations" element={<Consultations />} />
              <Route path="experts" element={<Experts />} />
              <Route path="profile" element={import.meta.env.PROD?<Profile/>:<AccountPageRedirect section="profile" />} />
              <Route path="settings" element={import.meta.env.PROD?<Settings/>:<AccountPageRedirect section="settings" />} />
            </Route>
          </Route>

          <Route path="dashboard/:role" element={<RoleDashboardEntry />}>
            <Route index element={<RoleDashboardHome />} />
            <Route path="notifications" element={<Navigate replace to="/notifications" />} />
            <Route path=":section" element={<DashboardSection />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}
