import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, UserRound } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useSettings } from '../settings/SettingsContext';
import { call } from '../api/client';
import Button from '../components/Button';
import Card from '../components/Card';
import FormField from '../components/FormField';
import PageHeader from '../components/PageHeader';
import { LoadingState, ErrorState } from '../components/StatePanel';

export default function Settings({ profilePath = '/profile' }) {
  const { user } = useAuth();
  const { preferences, loading, error, reload, savePreferences } = useSettings();
  const [edits, setEdits] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const values = { ...preferences, ...edits };
  function update(key, value) { setEdits(previous => ({ ...previous, [key]: value })); setMessage(''); setSaveError(''); }
  async function save(event) {
    event.preventDefault(); if (!edits) return; setSaving(true); setMessage(''); setSaveError('');
    try { await savePreferences(edits); setEdits(null); setMessage('Settings saved to your account.'); }
    catch (e) { setSaveError(e.message); }
    finally { setSaving(false); }
  }
  return <div className="space-y-5">
    <PageHeader title="Settings" description="Manage your appearance, notifications and account security." />
    <Card className="p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Your account</h2><p className="mt-2 break-words text-sm">{user?.fullName} · {user?.email}</p></div><Button as={Link} to={profilePath} variant="outline"><UserRound size={15} /> Edit profile</Button></div></Card>
    {loading ? <LoadingState label="Loading your settings…" /> : error ? <ErrorState message={error} onRetry={reload} /> : <Card className="p-5 sm:p-7">
      <form onSubmit={save} className="space-y-6">
        <fieldset disabled={saving} className="space-y-6">
          <div><h2 className="mb-4 text-sm font-semibold">Appearance</h2><FormField label="Theme" htmlFor="settings-theme" hint="System follows your device’s appearance. Your choice is saved with your account."><select id="settings-theme" value={values.theme} onChange={e => update('theme', e.target.value)} className="form-control"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></FormField></div>
          <label className="flex items-start justify-between gap-4 text-sm"><span><span className="block font-medium">Reduce page transitions</span><span className="mt-1 block text-xs leading-5 text-[#747c73] dark:text-[#adb6ab]">Minimize page and theme animations. Your device’s reduced motion preference is also respected.</span></span><input type="checkbox" checked={values.reduceMotion} onChange={e => update('reduceMotion', e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#31583b]" /></label>
          <div className="border-t border-[#e6e7df] pt-5 dark:border-[#39443a]"><h2 className="mb-4 text-sm font-semibold">Notifications</h2><label className="flex items-start justify-between gap-4 text-sm"><span><span className="block font-medium">Show unread notification badge</span><span className="mt-1 block text-xs leading-5 text-[#747c73] dark:text-[#adb6ab]">Show the unread indicator on your workspace bell. Notifications remain available in your inbox.</span></span><input type="checkbox" checked={values.showNotificationBadge} onChange={e => update('showNotificationBadge', e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#31583b]" /></label></div>
          {message && <p role="status" className="text-sm text-[#55775d] dark:text-[#a9c5a9]">{message}</p>}
          {saveError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{saveError}</p>}
          <Button type="submit" disabled={!edits || saving}><Save size={15} />{saving ? 'Saving…' : 'Save preferences'}</Button>
        </fieldset>
      </form>
    </Card>}
    <PasswordSettings />
  </div>;
}

function PasswordSettings() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError('');
    if (newPassword !== confirmPassword) { setError('New passwords do not match.'); return; }
    setBusy(true);
    try { await call('/settings/password', { method: 'POST', body: { currentPassword, newPassword } }); window.location.replace('/login?passwordUpdated=1'); }
    catch (e) { setError(e.message); setBusy(false); }
  }
  return <Card className="p-5 sm:p-7"><h2 className="text-sm font-semibold">Change password</h2><p className="my-3 text-xs leading-5 text-[#747c73] dark:text-[#adb6ab]">Changing your password signs you out on every device. Use at least 12 characters; the maximum is 72 UTF-8 bytes.</p><form onSubmit={submit}><fieldset disabled={busy} className="space-y-4">
    <FormField label="Current password" htmlFor="settings-current-password"><input id="settings-current-password" type="password" required autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="form-control" /></FormField>
    <FormField label="New password" htmlFor="settings-new-password"><input id="settings-new-password" type="password" required minLength={12} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="form-control" /></FormField>
    <FormField label="Confirm new password" htmlFor="settings-confirm-password"><input id="settings-confirm-password" type="password" required minLength={12} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="form-control" /></FormField>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Updating password…' : 'Update password'}</Button>
  </fieldset></form></Card>;
}
