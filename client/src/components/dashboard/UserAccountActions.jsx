import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';

export default function UserAccountActions({ account, onChanged }) {
  const { user } = useAuth();
  const [action, setAction] = useState(null);
  const [message, setMessage] = useState('');
  return <div>
    <div className="flex flex-wrap gap-2 text-xs">
      {['CLIENT', 'EXPERT', 'ADMIN'].filter(role => !account.roles?.includes(role)).map(role => <button key={role} disabled={account.id === user?.id} title={account.id === user?.id ? 'You cannot change your own signed-in administrator role.' : undefined} className="app-link disabled:cursor-not-allowed disabled:opacity-40" onClick={() => { setMessage(''); setAction(role); }}>Change to {role.toLowerCase()}</button>)}
      <button disabled={account.id === user?.id} title={account.id === user?.id ? 'You cannot delete your own signed-in administrator account.' : undefined} className="text-red-700 disabled:cursor-not-allowed disabled:opacity-40" onClick={() => { setMessage(''); setAction('DELETE'); }}>Delete user</button>
    </div>
    {message && <p role="status" className="mt-2 text-xs">{message}</p>}
    {action && <AccountConfirmation account={account} action={action} onClose={() => setAction(null)} onSuccess={async () => { setAction(null); setMessage(action === 'DELETE' ? 'Account deleted.' : 'Role changed. The user must sign in again.'); await onChanged(); }} />}
  </div>;
}

function AccountConfirmation({ account, action, onClose, onSuccess }) {
  const dialog = useRef(null);
  const [email, setEmail] = useState('');
  const [university, setUniversity] = useState('');
  const [degree, setDegree] = useState('');
  const [year, setYear] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const deleting = action === 'DELETE';
  const law = action === 'EXPERT';
  const title = deleting ? 'Delete user account?' : `Change role to ${law ? 'expert' : action === 'ADMIN' ? 'administrator' : 'client'}?`;
  useEffect(() => { const element = dialog.current; element.showModal(); return () => element.close(); }, []);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await call(`/admin/users/${account.id}${deleting ? '' : '/roles'}`, { method: deleting ? 'DELETE' : 'POST', body: { confirmEmail: email,
        ...(!deleting ? { role: action } : {}), ...(law ? { profile: { university, degree, academicYear: year ? Number(year) : null, expertise: [] } } : {}) } });
      await onSuccess();
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return createPortal(<dialog ref={dialog} aria-labelledby="account-action-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }} className="m-auto max-h-[90vh] w-[min(32rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-[#dfe3da] bg-white p-6 text-[#29332a] shadow-xl backdrop:bg-black/40 dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#e8ece6]">
    <h2 id="account-action-title" className="text-lg font-semibold">{title}</h2>
    <p className="my-3 break-words text-sm">{account.fullName} · {account.email}</p>
    <p className="mb-4 text-sm leading-6">{deleting ? 'This revokes access, removes the account from active users and anonymizes its profile. Active reviews involving this account will be cancelled. Existing documents, review history and audit records are retained. This action cannot be undone here.' : <>{law ? 'This switches the account to verified EXPERT access for consultations, document reviews, and template and clause approvals.' : action === 'ADMIN' ? 'This switches the account to administrator access for user and platform management.' : 'This switches the account to CLIENT access for drafting documents and requesting expert assistance.'} The previous role is removed. Saved documents and history are retained. Complete or close active reviews and expert connections first. The user must sign in again.</>}</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="space-y-3">
        {law && <>
          <label className="block text-sm">University<input maxLength={200} value={university} onChange={e => setUniversity(e.target.value)} className="form-control mt-1" /></label>
          <label className="block text-sm">Degree<input maxLength={150} value={degree} onChange={e => setDegree(e.target.value)} className="form-control mt-1" /></label>
          <label className="block text-sm">Academic year<input type="number" min={1} max={6} value={year} onChange={e => setYear(e.target.value)} className="form-control mt-1" /></label>
        </>}
        <label className="block text-sm">Type the account email to confirm<input autoFocus required type="email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} className="form-control mt-1" /></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="rounded-full border px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={email.trim().toLowerCase() !== account.email.toLowerCase()} className={`rounded-full px-4 py-2 text-sm text-white disabled:opacity-40 ${deleting ? 'bg-red-700' : 'bg-[#31583b]'}`}>{busy ? 'Saving…' : deleting ? 'Confirm deletion' : 'Confirm role change'}</button>
        </div>
      </fieldset>
    </form>
  </dialog>, document.body);
}
