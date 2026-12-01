import {useCallback,useEffect,useRef} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {ArrowRight,Clock3,FileText,RefreshCw,TriangleAlert,X} from 'lucide-react';
import {call} from '../../api/client';
import useAsyncData from '../../hooks/useAsyncData';
import Button from '../../components/Button';
import Card from '../../components/Card';
import PageHeader from '../../components/PageHeader';
import DataTable from '../../components/dashboard/DataTable';
import {LoadingState,ErrorState} from '../../components/StatePanel';

const documentViews=[['all','All documents',()=>true],['attention','Needs attention',row=>row.attention.length>0],['active','Under review',row=>['review_pending','under_review'].includes(row.status)],['drafts','Drafting',row=>row.status==='in_progress'],['ready','Ready for review',row=>row.status==='generated'],['changes','Changes requested',row=>row.status==='changes_requested'],['reviewed','Reviewed',row=>row.status==='reviewed'],['finalized','Finalized',row=>row.status==='finalized'],['archived','Archived',row=>row.status==='archived']];
const reviewViews=[['all','All review rounds',()=>true],['attention','Needs attention',row=>row.attention.length>0],['unassigned','Unassigned',row=>row.status==='pending'&&!row.expert],['waiting','Awaiting expert response',row=>row.status==='pending'&&!!row.expert],['active','In progress',row=>row.status==='accepted'],['completed','Completed',row=>row.status==='completed'],['closed','Closed / interrupted',row=>['rejected','cancelled','interrupted'].includes(row.status)]];
const labels={in_progress:'Drafting',generated:'Ready for review',review_pending:'Waiting for expert',under_review:'Under review',changes_requested:'Changes requested',reviewed:'Reviewed',finalized:'Finalized',archived:'Archived',pending:'Pending',accepted:'In progress',completed:'Completed',rejected:'Declined',cancelled:'Cancelled',interrupted:'Interrupted'};
const date=value=>value?new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—';
const timestamp=value=>value?new Date(value).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const words=value=>String(value||'').toLowerCase().replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());
const recordUrl=(mode,id)=>`/dashboard/admin/${mode}?record=${encodeURIComponent(id)}`;
const userUrl=person=>`/dashboard/admin/users?${new URLSearchParams({q:person.email})}`;
function State({value}){return <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${['completed','reviewed','finalized'].includes(value)?'bg-[#eaf2eb] text-[#42694a] dark:bg-[#293d2d] dark:text-[#b9d1b7]':['pending','review_pending','changes_requested'].includes(value)?'bg-[#fff2df] text-[#916823] dark:bg-[#3a3020] dark:text-[#dec58c]':'bg-[#eef1e9] text-[#64715f] dark:bg-[#303a2c] dark:text-[#bcc8b5]'}`}>{labels[value]||words(value)}</span>;}
function Person({person}){return person?<div className="min-w-32"><p className="font-medium">{person.name}</p>{person.email&&<p className="mt-1 text-[10px] opacity-60">{person.email}</p>}{person.deleted&&<p className="mt-1 text-[10px] opacity-60">Account removed</p>}</div>:<span className="opacity-60">Unassigned</span>;}
function NextAction({action}){return <div className="min-w-40 max-w-64"><p className="text-[10px] font-semibold uppercase tracking-wide opacity-55">{action.owner==='None'?'No pending action':action.owner}</p><p className="mt-1 text-xs leading-5">{action.label}</p></div>;}
function Attention({items}){return items.length>0&&<div className="mt-2 flex flex-wrap gap-1">{items.map(item=><span key={item.code} className="inline-flex items-center gap-1 rounded bg-[#fff2df] px-1.5 py-1 text-[9px] text-[#916823] dark:bg-[#3a3020] dark:text-[#dec58c]"><TriangleAlert size={10}/>{item.label}</span>)}</div>;}

export default function AdminOperations({mode}){
  const documentsMode=mode==='documents';
  const [params,setParams]=useSearchParams();
  const load=useCallback(()=>call('/admin/operations'),[]),{data,loading,error,reload}=useAsyncData(load);
  const views=documentsMode?documentViews:reviewViews,view=views.some(([key])=>key===params.get('view'))?params.get('view'):'all';
  const documentId=documentsMode?null:params.get('document'),record=params.get('record');
  const source=(data?.[mode]||[]).filter(row=>!documentId||row.documentId===documentId),rows=source.filter(views.find(([key])=>key===view)[2]);
  const related=documentId?data?.documents.find(row=>row.id===documentId):null;
  function changeView(value){const next=new URLSearchParams(params);if(value==='all')next.delete('view');else next.set('view',value);next.delete('record');setParams(next);}
  function open(row){const next=new URLSearchParams(params);next.set('record',row.id);setParams(next);}
  const columns=[
    {key:'title',label:documentsMode?'Document':'Agreement / round',searchValue:row=>`${row.title} ${row.reference} ${row.id} ${row.versionNo||''}`,render:row=><div className="min-w-44"><button type="button" className="text-left text-xs font-semibold text-[#45674c] hover:underline dark:text-[#b9d1b7]" onClick={()=>open(row)}>{row.title}<ArrowRight size={12} className="ml-1 inline"/></button><p className="mt-1 text-[9px] opacity-55">{row.reference}{!documentsMode&&` · ${row.versionNo?`Version ${row.versionNo}`:'Legacy request'}${row.roundNo?` · Round ${row.roundNo}`:''}`}</p><p className="mt-1 text-[9px] opacity-55">{documentsMode?'Updated':'Requested'} {date(documentsMode?row.updatedAt:row.requestedAt)}</p></div>},
    {key:'client',label:'Owner',sortValue:row=>row.client?.name,searchValue:row=>`${row.client?.name} ${row.client?.email}`,render:row=><Person person={row.client}/>},
    {key:'expert',label:'Expert',sortValue:row=>(documentsMode?row.connection?.expert:row.expert)?.name,searchValue:row=>{const person=documentsMode?row.connection?.expert:row.expert;return `${person?.name||''} ${person?.email||''}`;},render:row=><Person person={documentsMode?row.connection?.expert:row.expert}/>},
    {key:'status',label:documentsMode?'Workflow / versions':'Status / due date',searchValue:row=>`${row.status} ${row.attention.map(item=>`${item.code} ${item.label}`).join(' ')}`,render:row=><div className="min-w-36"><State value={row.status}/><p className="mt-2 text-[10px] opacity-60">{documentsMode?row.latestVersionNo?`Latest v${row.latestVersionNo} · ${row.versionCount} saved`:'No saved versions':row.dueAt?`Requested due ${date(row.dueAt)}`:'No due date set'}</p>{row.outcome&&<p className="mt-1 text-[10px] opacity-60">{words(row.outcome)}</p>}<Attention items={row.attention}/></div>},
    {key:'nextAction',label:'Next action',searchValue:row=>`${row.nextAction.owner} ${row.nextAction.label}`,sortValue:row=>row.nextAction.owner,render:row=><NextAction action={row.nextAction}/>},
  ];
  return <>
    <PageHeader title={documentsMode?'Document Management':'Review Management'} description={documentsMode?'Track document ownership, saved versions and the next step in each agreement.':'Monitor assignments, review progress and requests that need attention.'} actions={<Button variant="outline" size="sm" onClick={reload} disabled={loading}><RefreshCw size={14} className={loading?'animate-spin':''}/>Refresh</Button>}/>
    {error&&<div className="mb-5"><ErrorState message={error} onRetry={reload}/></div>}
    {loading&&!data?<LoadingState label="Loading platform records…"/>:data&&<>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">{[['all',documentsMode?'All documents':'All review rounds',source.length,FileText],['attention','Needs attention',source.filter(row=>row.attention.length).length,TriangleAlert],['active',documentsMode?'Under review':'In progress',source.filter(row=>documentsMode?['review_pending','under_review'].includes(row.status):row.status==='accepted').length,Clock3]].map(([key,label,count,Icon])=><button type="button" key={key} onClick={()=>changeView(key)} aria-pressed={view===key} className={`surface-card flex items-center justify-between gap-3 p-4 text-left ${view===key?'ring-1 ring-[#78977b]':''}`}><div><p className="text-xs opacity-65">{label}</p><p className="mt-2 text-2xl font-semibold">{count}</p></div><Icon size={20} className="text-[#78977b]"/></button>)}</div>
      {documentId&&<div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#edf3ec] p-3 text-xs dark:bg-[#29382b]"><span>Reviews for {related?.title||'this document'}{related&&` · ${related.reference}`}</span><Link className="app-link" to={recordUrl('documents',documentId)}>View document record</Link><button className="app-link" onClick={()=>{const next=new URLSearchParams(params);next.delete('document');setParams(next);}}>Show all documents</button></div>}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs">{documentsMode?'Documents':'Review queue'}<select aria-label={documentsMode?'Document view':'Review queue'} value={view} onChange={event=>changeView(event.target.value)} className="form-control w-auto! py-2!">{views.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><p className="text-[10px] opacity-55">Updated {timestamp(data.updatedAt)}</p></div>
      <div className="surface-card overflow-hidden"><DataTable key={`${mode}:${view}:${documentId||''}`} columns={columns} rows={rows} searchPlaceholder={documentsMode?'Search documents, owners, or experts':'Search agreements, clients, or experts'} pageSize={8} emptyMessage="No records match this view and search."/></div>
    </>}
    {record&&<RecordDialog key={`${mode}:${record}`} mode={mode} id={record} onClose={()=>{const next=new URLSearchParams(params);next.delete('record');setParams(next,{replace:true});}}/>}
  </>;
}
function RecordDialog({mode,id,onClose}){
  const ref=useRef(null),documentMode=mode==='documents';
  const load=useCallback(()=>call(`/admin/operations/${mode}/${id}`),[mode,id]),{data,loading,error,reload}=useAsyncData(load);
  useEffect(()=>{const previous=document.activeElement,dialog=ref.current;dialog.showModal();return()=>{dialog.close();previous?.focus();};},[]);
  const record=data?.[documentMode?'document':'review'];
  return <dialog ref={ref} aria-labelledby="operations-record-title" onCancel={event=>{event.preventDefault();onClose();}} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-4xl overflow-y-auto rounded-2xl border border-[#dfe4d8] bg-[#fffefa] p-5 text-[#354136] shadow-2xl backdrop:bg-black/60 sm:p-7 dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#e0e6df]">
    <div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wider opacity-55">{record?.reference||'Operational record'}</p><h2 id="operations-record-title" className="mt-1 font-serif text-2xl">{documentMode?'Document record':'Review record'}</h2></div><button type="button" aria-label="Close record" onClick={onClose} className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/5"><X size={18}/></button></div>
    {loading?<LoadingState label="Loading record history…"/>:error?<ErrorState message={error} onRetry={reload}/>:record&&<>
      <h3 className="text-base font-semibold">{record.title}</h3><div className="mb-5 mt-2 flex flex-wrap items-center gap-2"><State value={record.status}/>{record.versionNo&&<span className="text-xs opacity-65">Saved version {record.versionNo}</span>}{record.outcome&&<span className="text-xs opacity-65">{words(record.outcome)}</span>}</div>
      <Attention items={record.attention}/><Card className="my-5 p-4"><h3 className="mb-2 text-xs font-semibold">What happens next</h3><NextAction action={record.nextAction}/></Card>
      <div className="mb-5 grid gap-3 sm:grid-cols-2"><AccountCard title="Document owner" person={record.client}/><AccountCard title="Assigned expert" person={documentMode?record.connection?.expert:record.expert}/></div>
      {documentMode?<>
        <div className="mb-5 flex flex-wrap gap-3"><Button as={Link} variant="outline" size="sm" to={`/dashboard/admin/reviews?document=${record.id}`}>View review rounds<ArrowRight size={13}/></Button>{record.activeReviewId&&<Button as={Link} size="sm" to={recordUrl('reviews',record.activeReviewId)}>View active review</Button>}</div>
        <Info title="Saved versions">{data.versions.length?<ul className="divide-y divide-[#e6e9df] dark:divide-[#344037]">{data.versions.map(version=><li key={version.versionNo} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"><span className="font-semibold">Version {version.versionNo}</span><span className="opacity-65">{timestamp(version.generatedAt)}</span><code title={version.contentHash||undefined} className="text-[10px] opacity-55">{version.contentHash?`${version.contentHash.slice(0,12)}…`:'Legacy · no saved content'}</code></li>)}</ul>:<p className="text-xs opacity-65">No saved version has been generated.</p>}</Info>
        <Info title="Review rounds"><ReviewLinks rows={data.reviews}/></Info>
        <Info title="Expert connection history">{data.connections.length?<ul className="space-y-3">{data.connections.map(connection=><li key={connection.id} className="text-xs"><p className="font-semibold">{connection.expert?.name} · {words(connection.status)}</p><p className="mt-1 opacity-60">{date(connection.createdAt)}{connection.endedAt&&` – ${date(connection.endedAt)}`}{connection.endReason&&` · ${words(connection.endReason)}`}</p></li>)}</ul>:<p className="text-xs opacity-65">No expert connection yet.</p>}</Info>
      </>:<>
        {data.document&&<div className="mb-5"><Button as={Link} variant="outline" size="sm" to={recordUrl('documents',data.document.id)}>View document record<ArrowRight size={13}/></Button></div>}
        <Info title="Review timing"><dl className="grid gap-3 text-xs sm:grid-cols-3"><div><dt className="opacity-55">Requested</dt><dd className="mt-1">{timestamp(record.requestedAt)}</dd></div><div><dt className="opacity-55">Requested due date</dt><dd className="mt-1">{record.dueAt?timestamp(record.dueAt):'No due date set'}</dd></div><div><dt className="opacity-55">Completed</dt><dd className="mt-1">{timestamp(record.completedAt)}</dd></div></dl></Info>
        <Info title="Saved version and review activity"><p className="text-xs">{record.version?`Version ${record.versionNo} · Generated ${date(record.version.generatedAt)}`:'This legacy request has no saved document version.'}</p><p className="mt-2 text-xs opacity-65">{record.counts.annotations} clause comments · {record.counts.messages} review replies · {record.counts.feedback} AI feedback records</p></Info>
        <Info title="Other review rounds for this document"><ReviewLinks rows={data.otherReviews}/></Info>
      </>}
      <Info title="Recorded activity"><p className="mb-3 text-[10px] opacity-55">Most recent 100 recorded events.</p>{data.events.length?<ol className="max-h-64 space-y-4 overflow-y-auto">{data.events.map(event=><li key={event.auditId} className="border-l-2 border-[#c9d8c8] pl-3 text-xs dark:border-[#4a634a]"><p className="font-medium">{words(event.action)}</p><p className="mt-1 text-[10px] opacity-60">{event.user?.fullName||'System'} · {timestamp(event.createdAt)}</p></li>)}</ol>:<p className="text-xs opacity-65">No events were recorded for this record.</p>}</Info>
    </>}
  </dialog>;
}
function AccountCard({title,person}){return <Card className="p-4"><h3 className="mb-3 text-[10px] font-semibold uppercase tracking-wide opacity-55">{title}</h3><Person person={person}/>{person?.email&&<Link className="app-link mt-3 inline-block text-xs" to={userUrl(person)}>Manage account</Link>}</Card>;}
function Info({title,children}){return <section className="my-5 rounded-xl border border-[#e0e5d9] p-4 dark:border-[#39443a]"><h3 className="mb-3 text-sm font-semibold">{title}</h3>{children}</section>;}
function ReviewLinks({rows}){return rows.length?<ul className="space-y-3">{rows.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><Link className="app-link" to={recordUrl('reviews',row.id)}>{row.reference} · {row.versionNo?`Version ${row.versionNo}`:'Legacy'}{row.roundNo?` · Round ${row.roundNo}`:''}</Link><State value={row.status}/></li>)}</ul>:<p className="text-xs opacity-65">No review rounds recorded.</p>;}
