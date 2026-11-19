import {useCallback} from 'react';
import {Link} from 'react-router-dom';
import {experts} from '../api/consultations';
import useAsyncData from '../hooks/useAsyncData';
import PageHeader from '../components/PageHeader';
import Card from '../components/Card';
import {LoadingState,ErrorState,EmptyState} from '../components/StatePanel';
export default function Experts(){
 const load=useCallback(()=>experts(),[]),{data,loading,error,reload}=useAsyncData(load);
 return <div><PageHeader title="Experts" description="The same verified experts are available for document reviews and draft consultations."/>{loading?<LoadingState/>:error?<ErrorState message={error} onRetry={reload}/>:!data?.length?<EmptyState title="No verified experts available" description="Experts will appear here after administrator verification."/>:<div className="grid gap-4 md:grid-cols-2">{data.map(expert=><Card key={expert.id} className="p-5"><h2 className="font-semibold">{expert.name}</h2><p className="my-2 text-sm">{expert.isAvailable?'Available':'Currently unavailable'}</p><p className="text-sm">{expert.expertise.join(', ')||'Expertise not listed'}</p>{expert.degree&&<p className="mt-2 text-xs">{expert.degree}{expert.university?` · ${expert.university}`:''}</p>}</Card>)}</div>}<p className="my-5 text-sm">Choose an expert when asking a question from a draft, or when requesting a review of a saved version.</p><Link className="app-link" to="/drafts">Open your drafts</Link></div>;
}
