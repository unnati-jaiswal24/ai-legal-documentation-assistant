import {useCallback} from 'react';
import {Link} from 'react-router-dom';
import {useParams} from 'react-router-dom';
import {call} from '../api/client';
import useAsyncData from '../hooks/useAsyncData';
import CollaborationPanel from '../components/CollaborationPanel';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import {LoadingState,ErrorState} from '../components/StatePanel';
export default function Consult(){
 const {id}=useParams(),load=useCallback(()=>call(`/drafts/${id}/collaboration`),[id]),{data,loading,error,reload}=useAsyncData(load);const c=data?.current;
 return <div className="mx-auto max-w-3xl"><PageHeader title="Talk to your document expert" description="Keep questions, feedback, and follow-up reviews together with the same expert."/>{loading?<LoadingState/>:error?<ErrorState message={error} onRetry={reload}/>:<><CollaborationPanel draftId={id} onUpdated={reload}/>{c?.canChat?<Button as={Link} to={`/consultations?chat=${c.chatId}`}>Open document chat</Button>:!c?<section className="surface-card p-5"><h2 className="font-semibold">Start with a saved agreement review</h2><p className="my-3 text-sm">Save a version and request an expert review. When your chosen expert accepts, this document’s chat opens for your questions.</p><Button as={Link} to={`/drafts/${id}/documents`}>Choose a saved version</Button></section>:c.status==='PENDING'?<p className="text-sm">Your invitation is waiting for acceptance. You’ll be notified when the expert responds.</p>:null}</>}<Link className="app-link mt-5 block text-sm" to={`/drafts/${id}/documents`}>Back to saved agreements</Link></div>;
}
