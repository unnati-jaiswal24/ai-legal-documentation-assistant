import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { consultations, replyToConsultation } from '../api/consultations';
import useAsyncData from '../hooks/useAsyncData';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import Card from '../components/Card';
import { LoadingState, ErrorState, EmptyState } from '../components/StatePanel';

export default function Consultations() {
  const load = useCallback(() => consultations(), []);
  const { data, loading, error, reload } = useAsyncData(load);
  return <div><PageHeader title="Consultations" description="Questions and replies shared between clients and their assigned experts." />
    {loading && !data ? <LoadingState /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No consultations yet" description="Assigned questions will appear here. Clients can ask a question from their draft preview." /> : <div className="space-y-4">{data.map(item => <ConsultationThread key={item.id} item={item} reload={reload} />)}</div>}
  </div>;
}
function ConsultationThread({ item, reload }) {
  const [reply,setReply]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event){event.preventDefault();setBusy(true);setError('');try{await replyToConsultation(item.id,reply);setReply('');await reload();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <Card className="p-5"><h2 className="font-semibold">{item.draftTitle} · {item.status}</h2><p className="my-2 text-sm">Expert: {item.expert?.name || 'Unassigned'}</p><ul className="space-y-3">{item.messages.map(message => <li key={message.id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{message.senderName}</p><p className="mt-1 whitespace-pre-wrap break-words">{message.text}</p></li>)}</ul>
    {item.canReply && <form onSubmit={submit} className="mt-4"><label className="block text-sm">Your reply<textarea required maxLength={5000} value={reply} onChange={e=>setReply(e.target.value)} className="form-control my-2" /></label><Button type="submit" disabled={busy}>{busy?'Sending…':'Send reply'}</Button>{error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</form>}
    <Link className="app-link mt-4 inline-block text-xs" to="/reviews">Document review workspace</Link>
  </Card>;
}
