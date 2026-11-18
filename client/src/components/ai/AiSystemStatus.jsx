import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { call } from '../../api/client';
import useAsyncData from '../../hooks/useAsyncData';

export default function AiSystemStatus({ admin = false }) {
  const load = useCallback(() => call('/ai/status'), []);
  const { data, loading, error, reload } = useAsyncData(load);
  return <section className="mb-4 rounded-xl border border-[#dfe3da] bg-white p-4 text-xs dark:border-[#303a31] dark:bg-[#1b231c]">
    <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">AI subsystem</h2><button type="button" onClick={reload} disabled={loading} className="app-link">{loading ? 'Checking…' : 'Check connection'}</button></div>
    {error ? <p role="alert" className="mt-2">{error}</p> : <p className="mt-2">{loading ? 'Checking the model server…' : `Status: ${data?.status || 'unavailable'} · ${data?.provider || 'Unknown provider'}${data?.model ? ` · ${data.model}` : ''}`}</p>}
    {data?.errorCode && <p className="mt-1">{data.errorCode.replaceAll('_', ' ')}</p>}
    <p className="mt-2 leading-5">{admin ? 'Draft intake, clause explanations, optional clause recommendations and saved-version pre-review use the server AI endpoints. Open your drafts to use them with explicit consent.' : 'Open an assigned review to see the owner’s saved AI observations and submit your feedback. AI findings are advisory; they do not replace your review.'}</p>
    <Link className="app-link mt-2 inline-block" to={admin ? '/drafts' : '/reviews'}>{admin ? 'Open draft workspace' : 'Open review workspace'}</Link>
  </section>;
}
