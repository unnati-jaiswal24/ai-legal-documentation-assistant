import {documentWorkflowPath} from '../../utils/documentWorkflow';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, FilePlus2, FileSearch, Files, FileStack, GraduationCap, MessageSquareText, Sparkles, Trash2 } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../api/client';
import { getUserDrafts, deleteMockDraft } from '../../api/mock';
import AiChatbox from '../../components/ai/AiChatbox';
import DashboardHeader from '../../components/dashboard/DashboardHeader';
import DataTable from '../../components/dashboard/DataTable';
import EmptyState from '../../components/dashboard/EmptyState';
import RecentActivity from '../../components/dashboard/RecentActivity';
import SectionCard from '../../components/dashboard/SectionCard';
import StatCard from '../../components/dashboard/StatCard';
import StatusBadge from '../../components/dashboard/StatusBadge';
import useDashboardData from '../../hooks/useDashboardData';
import { formatDashboardDate } from '../../utils/dashboardFormatters';

function ActionCard({ to, icon: Icon, title, description, tone = 'green' }) {
  const tones = {
    green: 'bg-[#edf3ec] text-[#527256]',
    amber: 'bg-[#fbf2df] text-[#9a7433]',
    blue: 'bg-[#edf2f7] text-[#54718d]',
  };
  return (
    <Link to={to} className="group rounded-xl border border-[#e7e9e2] p-4 transition hover:-translate-y-0.5 hover:border-[#cbd7c9] hover:shadow-md dark:border-[#303a31] dark:hover:border-[#4a5d4b]">
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tones[tone]}`}><Icon size={16} /></span>
      <p className="mt-3 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#465147] dark:text-[#d4dbd2]">{title}<ArrowRight size={13} className="text-[#8f9a8d] transition-transform group-hover:translate-x-0.5" /></p>
      <p className="mt-1 text-[9px] leading-4 text-[#899187]">{description}</p>
    </Link>
  );
}

export default function ClientDashboard() {
  const { person } = useOutletContext();
  const { data, loading } = useDashboardData();
  const [dbDrafts, setDbDrafts] = useState([]);
  const [loadingDrafts, setLoadingDrafts] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);

  // Sync drafts directly with the database API
  const fetchDrafts = useCallback(async () => {
    try {
      const res = await api.drafts();
      const list = Array.isArray(res) ? res : res?.drafts || [];
      setDbDrafts(list);
    } catch {
      setDbDrafts([]);
    } finally {
      setLoadingDrafts(false);
    }
  }, []);

  useEffect(() => {
    fetchDrafts();
  }, [fetchDrafts]);

  const client = data?.clients.find((profile) => profile.userId === person.id) || null;

  const handleDeleteDraft = async (id, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this draft?')) return;
    try {
      await api.deleteDraft(id);
    } catch {
      // ignore network errors if any
    }
    deleteMockDraft(id);
    setDbDrafts((prev) => prev.filter((d) => String(d.id || d.draftId) !== String(id)));
  };

  // Combine database drafts with local user-keyed drafts
  const docs = useMemo(() => {
    const userDrafts = getUserDrafts(person.id);
    const map = new Map();

    const resolveDoc = (d) => ({
      id: d.id,
      title: d.template?.title || d.title || d.template?.typeName || 'Untitled Agreement',
      documentType: d.template?.typeName || d.template?.documentType?.name || d.documentType || 'Freelance Service Agreement',
      createdAt: d.createdAt || d.created_at,
      updatedAt: d.updatedAt || d.updated_at || d.createdAt,
      status: d.status || 'draft',
    });

    // 1. Database drafts
    for (const d of dbDrafts) {
      if (!d || !d.id) continue;
      map.set(String(d.id), resolveDoc(d));
    }

    // 2. User local drafts (skip if already in DB)
    for (const d of userDrafts) {
      if (!d || !d.id || map.has(String(d.id))) continue;
      map.set(String(d.id), resolveDoc(d));
    }

    // Deduplicate display titles: append " #N" for entries sharing the same base title
    const sorted = Array.from(map.values()).sort(
      (a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
    );
    const titleCount = {};
    const titleSeen = {};
    for (const doc of sorted) titleCount[doc.title] = (titleCount[doc.title] || 0) + 1;
    for (const doc of sorted) {
      if (titleCount[doc.title] > 1) {
        titleSeen[doc.title] = (titleSeen[doc.title] || 0) + 1;
        doc.title = `${doc.title} #${titleSeen[doc.title]}`;
      }
    }
    return sorted;
  }, [dbDrafts, person.id]);

  const requests = useMemo(() => {
    if (!client) return [];
    return (data?.requestRows || [])
      .filter((request) => request.clientId === client.id)
      .sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));
  }, [client, data?.requestRows]);

  const openReviews = requests.filter((request) => ['pending', 'accepted'].includes(request.status)).length;
  const completedReviews = requests.filter((request) => request.status === 'completed').length;
  const inProgressDrafts = docs.filter((document) => ['draft', 'in_progress'].includes(document.status)).length;
  const completedDocs = docs.filter((document) => document.status === 'completed').length;
  const user = data?.users.find((item) => item.id === person.id);

  const activity = useMemo(() => {
    if (!client) return [];
    return (data?.activity || []).filter((item) => item.actorId === person.id
      || (['review_accepted', 'review_requested'].includes(item.type) && requests.some((request) => request.id === item.entityId))
      || (item.type === 'review_completed' && data?.reviews.some((review) => review.id === item.entityId && review.clientId === client.id)));
  }, [client, person.id, data?.activity, requests, data?.reviews]);

  const documentColumns = [
    {
      key: 'title',
      label: 'Document',
      render: (row) => (
        <Link
          to={documentWorkflowPath(row)}
          className="font-semibold text-[#354136] hover:text-[#31583b] hover:underline dark:text-[#e0e6df] dark:hover:text-[#a9c5a9]"
        >
          {row.title}
        </Link>
      ),
    },
    { key: 'documentType', label: 'Type' },
    { key: 'createdAt', label: 'Created', render: (row) => formatDashboardDate(row.createdAt), sortValue: (row) => row.createdAt },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'actions',
      label: 'Action',
      sortable: false,
      render: (row) => (
        <div className="flex items-center gap-2">
          <Link
            to={documentWorkflowPath(row)}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#55775d] hover:underline dark:text-[#a9c5a9]"
          >
            Open <ArrowRight size={12} />
          </Link>
          <button
            type="button"
            onClick={(e) => handleDeleteDraft(row.id, e)}
            className="rounded p-1 text-[#9aa197] transition hover:bg-[#fae8e8] hover:text-[#b43434] dark:hover:bg-[#3d1f1f] dark:hover:text-[#f87171]"
            title="Delete draft"
            aria-label="Delete draft"
          >
            <Trash2 size={13} />
          </button>
        </div>
      ),
    },
  ];

  const reviewColumns = [
    { key: 'studentName', label: 'Reviewer' },
    { key: 'documentTitle', label: 'Document', render: (row) => <span className="font-medium text-[#465147] dark:text-[#d4dbd2]">{row.documentTitle}</span> },
    { key: 'requestedAt', label: 'Requested', render: (row) => formatDashboardDate(row.requestedAt), sortValue: (row) => row.requestedAt },
    { key: 'requestedCompletionAt', label: 'Due', render: (row) => formatDashboardDate(row.requestedCompletionAt), sortValue: (row) => row.requestedCompletionAt },
    { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  ];

  const isInitialLoading = loading && loadingDrafts;

  return (
    <div>
      <DashboardHeader
        title={`Good morning, ${person.fullName.split(' ')[0]}.`}
        description={person.email ? `${person.email} · Keep your freelance agreements moving, one clear step at a time.` : 'A clear view of your legal documents, review progress, and what to do next.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#d6ded5] bg-white px-4 text-[11px] font-semibold text-[#465147] transition hover:bg-[#f6f8f5] dark:border-[#354437] dark:bg-[#182119] dark:text-[#d4dbd2]"
            >
              <Bot size={15} className="text-[#55775d] dark:text-[#88b08e]" />
              <span>AI drafting assistant</span>
            </button>
            <Link
              to="/documents/new"
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#31583b] px-4 text-[11px] font-semibold text-white transition hover:bg-[#284b32] dark:bg-[#779779] dark:text-[#101a12]"
            >
              <FilePlus2 size={14} /> Create document
            </Link>
          </div>
        }
      />

      <section aria-label="Document and review summary" className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Total documents" value={isInitialLoading ? '—' : docs.length} icon={Files} helper="Across your workspace" />
        <StatCard label="In progress" value={isInitialLoading ? '—' : inProgressDrafts} icon={FilePlus2} tone="blue" helper="Ready to continue" />
        <StatCard label="Pending reviews" value={isInitialLoading ? '—' : openReviews} icon={FileSearch} tone="amber" helper="Waiting or in progress" />
        <StatCard label="Completed" value={isInitialLoading ? '—' : (completedDocs + completedReviews)} icon={Sparkles} tone="green" helper="Agreements finalized" />
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.85fr]">
        <SectionCard title="Your documents" description="Recently created agreements synced with your database." action={<Link to="/dashboard/client/documents" className="text-[10px] font-semibold text-[#55775d] hover:underline dark:text-[#a9c5a9]">View all</Link>}>
          {docs.length ? (
            <DataTable columns={documentColumns} rows={docs.slice(0, 5)} searchPlaceholder="Search your documents" pageSize={5} />
          ) : (
            <EmptyState
              title="No documents yet"
              description="Choose a reviewed template to create your first document."
              action={<Link to="/documents/new" className="text-[10px] font-semibold text-[#55775d] hover:underline">Create document</Link>}
            />
          )}
        </SectionCard>
        <SectionCard title="Recent activity" description="A short timeline of your workspace updates.">
          <RecentActivity items={activity.slice(0, 5)} />
        </SectionCard>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_0.85fr]">
        <SectionCard title="Review requests" description="Track the experts reviewing your documents." action={<Link to="/dashboard/client/review-requests" className="text-[10px] font-semibold text-[#55775d] hover:underline dark:text-[#a9c5a9]">All requests</Link>}>
          {requests.length ? <DataTable columns={reviewColumns} rows={requests.slice(0, 5)} searchPlaceholder="Search review requests" pageSize={5} filterOptions={[
            { value: 'pending', label: 'Pending' },
            { value: 'accepted', label: 'Accepted' },
            { value: 'completed', label: 'Completed' },
            { value: 'rejected', label: 'Rejected' },
          ]} /> : <EmptyState title="No review requests" description="Request a expert review when you want a second set of eyes." />}
        </SectionCard>
        <SectionCard title="Quick actions" description="Pick up the next step that works for you.">
          <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-2">
            <ActionCard to="/documents/new" icon={FilePlus2} title="Create a document" description="Start from a reviewed template." />
            <ActionCard to="/templates" icon={FileStack} title="Browse templates" description="Explore vetted legal agreements." tone="blue" />
            <ActionCard to="/dashboard/client/review-requests" icon={Sparkles} title="Request a review" description="Invite a verified expert." tone="amber" />
            <ActionCard to="/dashboard/client/experts" icon={GraduationCap} title="Find experts" description="Explore verified reviewer profiles." tone="blue" />
          </div>
        </SectionCard>
      </div>

      <p className="mt-5 flex items-start gap-2 rounded-xl border border-[#e9e9e2] bg-[#fbfcfa] p-3 text-[9px] leading-4 text-[#899187] dark:border-[#303a31] dark:bg-[#1b231c]">
        <MessageSquareText size={13} className="mt-0.5 shrink-0 text-[#78977b]" />
        Expert feedback is advisory. It is not professional legal advice or a substitute for review by a qualified advocate.
      </p>

      {/* Docked AI Chatbox Panel */}
      <AiChatbox
        isDocked
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        title="SaralDocs Drafting Assistant"
      />

      {/* Floating Trigger Button when chat is closed */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-6 right-6 z-30 flex items-center gap-2 rounded-full bg-[#31583b] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#284b32] focus-visible:outline-[#31583b] dark:bg-[#779779] dark:text-[#101a12]"
          aria-label="Open AI drafting assistant chatbox"
        >
          <Sparkles size={15} />
          <span>Ask AI Assistant</span>
        </button>
      )}

      {user?.email && <span className="sr-only">Signed in as {user.email}</span>}
    </div>
  );
}
