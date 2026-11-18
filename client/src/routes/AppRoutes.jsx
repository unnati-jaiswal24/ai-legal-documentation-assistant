import { lazy, Suspense, useLayoutEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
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
const Dashboard = lazy(() => import('../pages/Dashboard'));
const Drafts = lazy(() => import('../pages/Drafts'));
const NewDraft = lazy(() => import('../pages/NewDraft'));
const FillQuestions = lazy(() => import('../pages/FillQuestions'));
const Review = lazy(() => import('../pages/Review'));
const Preview = lazy(() => import('../pages/Preview'));
const Documents = lazy(() => import('../pages/Documents'));
const DocumentDetails = lazy(() => import('../pages/DocumentDetails'));
const ReviewWorkspace = lazy(() => import('../pages/ReviewWorkspace'));
const ReviewHistory = lazy(() => import('../pages/ReviewWorkspace').then(m=>({default:m.ReviewHistory})));
const RequestReview = lazy(() => import('../pages/ReviewWorkspace').then(m=>({default:m.RequestReview})));
const AssistantUnavailable = lazy(() => import('../pages/AssistantUnavailable'));
const Settings = lazy(() => import('../pages/Settings'));
const Consult = lazy(() => import('../pages/Consult'));
const Consultations = lazy(() => import('../pages/Consultations'));
const Profile = lazy(() => import('../pages/Profile'));
const Limitations = lazy(() => import('../pages/Limitations'));
const NotFound = lazy(() => import('../pages/NotFound'));
const RoleDashboardLayout = lazy(() => import('../components/dashboard/DashboardLayout'));
const RoleDashboardHome = lazy(() => import('../pages/dashboard/RoleDashboardHome'));
const DashboardSection = lazy(() => import('../pages/dashboard/DashboardSection'));

function PageFallback() {
  return <main className="workspace-main"><div className="workspace-content"><LoadingState label="Opening page…" /></div></main>;
}

function DashboardRedirect() {
  const { user } = useAuth();
  if(import.meta.env.PROD)return <Navigate to="/workspace" replace/>;
  const role = user?.role?.toLowerCase();
  if (role === 'admin') return <Navigate to="/dashboard/admin" replace />;
  if (role === 'law_student' || role === 'student') return <Navigate to="/dashboard/student" replace />;
  return <Navigate to="/dashboard/client" replace />;
}

export default function AppRoutes() {
  const location = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      {(!import.meta.env.PROD||location.pathname==='/')&&!location.pathname.startsWith('/dashboard/') && !location.pathname.startsWith('/admin') && !location.pathname.startsWith('/legal-review/studio') && <SaralDocsHero />}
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
              <Route path="assistant" element={<Navigate to="/dashboard/client/ai-review" replace />} />
              <Route path="workspace" element={<ProductionWorkspace/>}/>
              <Route path="documents" element={<Drafts documentsMode />} />
              <Route path="documents/new" element={<NewDraft />} />
              <Route path="documents/:id" element={<DocumentDetails />} />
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
              <Route path="drafts" element={<Drafts/>} />
              <Route path="drafts/new" element={<NewDraft />} />
              <Route path="drafts/:id/fill" element={<FillQuestions />} />
              <Route path="drafts/:id/intake" element={<FillQuestions />} />
              <Route path="drafts/:id/review" element={<Review />} />
              <Route path="drafts/:id/preview" element={<Preview />} />
              <Route path="drafts/:id/documents" element={<Documents />} />
              <Route path="drafts/:id/consult" element={<Consult />} />
              <Route path="consultations" element={<Navigate to="/dashboard/client/law-students" replace />} />
              <Route path="profile" element={import.meta.env.PROD?<Profile/>:<Navigate to="/dashboard/client/profile" replace />} />
              <Route path="settings" element={import.meta.env.PROD?<Settings/>:<Navigate to="/dashboard/client/settings" replace />} />
            </Route>
          </Route>

          <Route path="dashboard/:role" element={import.meta.env.PROD?<ProductionDashboardRedirect/>:<RoleDashboardLayout />}>
            <Route index element={<RoleDashboardHome />} />
            <Route path=":section" element={<DashboardSection />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}
