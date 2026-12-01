import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {ArrowRight,FilePlus2,FileText,Plus,RefreshCw,ScrollText,Search,Upload,X} from 'lucide-react';
import {studioCall} from '../../api/studio';
import useAsyncData from '../../hooks/useAsyncData';
import Button from '../../components/Button';
import Card from '../../components/Card';
import PageHeader from '../../components/PageHeader';
import {LoadingState,ErrorState} from '../../components/StatePanel';

const states={
  draft:{label:'Draft',tone:'bg-[#eef1e9] text-[#64715f] dark:bg-[#303a2c] dark:text-[#bcc8b5]'},
  changes:{label:'Changes requested',tone:'bg-[#fff2df] text-[#916823] dark:bg-[#3a3020] dark:text-[#dec58c]'},
  pending:{label:'Awaiting approval',tone:'bg-[#fff2df] text-[#916823] dark:bg-[#3a3020] dark:text-[#dec58c]'},
  approved:{label:'Ready to publish',tone:'bg-[#eaf2eb] text-[#42694a] dark:bg-[#293d2d] dark:text-[#b9d1b7]'},
  published:{label:'Published',tone:'bg-[#eaf2eb] text-[#42694a] dark:bg-[#293d2d] dark:text-[#b9d1b7]'},
  archived:{label:'Archived',tone:'bg-[#eff0ed] text-[#7d8479] dark:bg-[#2c322c] dark:text-[#a5ada1]'},
};
function templateState(template){
  if(template.status==='APPROVED')return 'published';
  if(template.status==='ARCHIVED')return 'archived';
  return {PENDING:'pending',APPROVED:'approved',CHANGES_REQUESTED:'changes'}[template.reviewStatus]||'draft';
}

export default function TemplateLibrary(){
  const navigate=useNavigate();
  const load=useCallback(()=>Promise.all([studioCall('/templates'),studioCall('/document-types')]),[]);
  const {data,loading,error,reload}=useAsyncData(load);
  const [query,setQuery]=useState(''),[status,setStatus]=useState('all');
  const [dialog,setDialog]=useState(null),[type,setType]=useState(''),[importText,setImportText]=useState('');
  const [busy,setBusy]=useState(false),[formError,setFormError]=useState('');
  const [templates=[],types=[]]=data||[];
  const activeTypes=types.filter(item=>item.active);
  const visible=templates.filter(template=>(status==='all'||templateState(template)===status)&&[template.title,template.documentType.typeName,`version ${template.versionNo}`].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function openDialog(name){setFormError('');setDialog(name);}
  async function create(event){
    event.preventDefault();setBusy(true);setFormError('');
    try{const template=await studioCall('/templates','POST',{documentTypeId:Number(type)});navigate(`/admin/templates/${template.templateId}`);}
    catch(failure){setFormError(failure.message);}finally{setBusy(false);}
  }
  async function importTemplate(event){
    event.preventDefault();setFormError('');let payload;
    try{payload=JSON.parse(importText);}catch{setFormError('Enter valid template JSON before importing.');return;}
    setBusy(true);
    try{const template=await studioCall('/templates/import','POST',payload);navigate(`/admin/templates/${template.templateId}`);}
    catch(failure){setFormError(failure.message);}finally{setBusy(false);}
  }
  return <>
    <PageHeader title="Template Studio" description="Create, review and publish agreement templates." actions={<>
      <Button size="sm" variant="outline" onClick={()=>openDialog('import')}><Upload size={15}/>Import template</Button>
      <Button size="sm" disabled={!data} onClick={()=>openDialog('create')}><Plus size={16}/>New template</Button>
    </>}/>
    <div className="mb-5 grid grid-cols-[minmax(0,1fr)_44px] gap-3 sm:grid-cols-[minmax(0,1fr)_190px_auto]">
      <label className="relative col-span-2 sm:col-span-1"><Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8b9389]"/><input aria-label="Search templates" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search templates or document types" className="form-control" style={{paddingLeft:'2.5rem'}}/></label>
      <select aria-label="Filter templates by status" value={status} onChange={event=>setStatus(event.target.value)} className="form-control"><option value="all">All statuses</option>{Object.entries(states).map(([value,item])=><option key={value} value={value}>{item.label}</option>)}</select>
      <button type="button" aria-label="Refresh templates" title="Refresh templates" disabled={loading} onClick={reload} className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#dfe2d9] bg-white text-[#657064] disabled:opacity-40 dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#bac5b5]"><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
    </div>
    {error&&<div className="mb-5"><ErrorState message={error} onRetry={reload}/></div>}
    {loading&&!data?<LoadingState label="Loading templates…"/>:data&&<>
      <p role="status" className="mb-3 text-xs text-[#879084] dark:text-[#9ca69c]">{visible.length} {visible.length===1?'template':'templates'}{query||status!=='all'?` of ${templates.length}`:''}</p>
      {!visible.length?<Card className="flex min-h-64 flex-col items-center justify-center gap-3 p-8 text-center"><FileText size={28} strokeWidth={1.4} className="text-[#78977b]"/><h2 className="font-serif text-2xl">{templates.length?'No matching templates':'Your template library starts here'}</h2><p className="max-w-sm text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">{templates.length?'Try another search or status.':'Create a template draft to define its fields, clauses and wording.'}</p>{templates.length?<Button size="sm" variant="outline" onClick={()=>{setQuery('');setStatus('all');}}>Clear filters</Button>:<Button size="sm" onClick={()=>openDialog('create')}><Plus size={14}/>New template</Button>}</Card>:
      <ul aria-label="Template library" className="grid gap-4 xl:grid-cols-2">{visible.map(template=>{
        const state=states[templateState(template)],title=template.title||template.documentType.typeName;
        return <li key={template.templateId}><Card className="flex h-full flex-col p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf3ec] text-[#55775d] dark:bg-[#29382b] dark:text-[#a9c5a9]"><FileText size={20}/></span><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${state.tone}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-60"/>{state.label}</span></div>
          {title!==template.documentType.typeName&&<p className="mb-1 text-[10px] uppercase tracking-wide text-[#879084] dark:text-[#9ca69c]">{template.documentType.typeName}</p>}
          <h2 className="break-words text-base font-semibold"><Link className="hover:underline focus-visible:underline" to={`/admin/templates/${template.templateId}`}>{title}</Link></h2>
          <p className="mt-1.5 text-xs text-[#879084] dark:text-[#9ca69c]">Version {template.versionNo}</p>
          {template.description&&<p className="mt-3 line-clamp-2 text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">{template.description}</p>}
          <div className="mt-auto pt-5"><div className="flex flex-wrap gap-4 border-t border-[#e6e9df] pt-4 text-xs text-[#747c73] dark:border-[#344037] dark:text-[#adb6ab]"><span className="inline-flex items-center gap-1.5"><FilePlus2 size={14}/>{template._count.fields} fields</span><span className="inline-flex items-center gap-1.5"><ScrollText size={14}/>{template._count.clauses} clauses</span></div>
            <Button as={Link} to={`/admin/templates/${template.templateId}`} size="sm" variant="outline" className="mt-5">Open template<ArrowRight size={14}/></Button>
          </div>
        </Card></li>;
      })}</ul>}
    </>}
    {dialog&&<StudioDialog title={dialog==='create'?'New template':'Import template'} busy={busy} onClose={()=>setDialog(null)}>
      {dialog==='create'?<form onSubmit={create} className="space-y-5"><p className="text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">Choose a document type. You’ll configure the fields, clauses and wording in the next step.</p>
        {!activeTypes.length?<p className="text-sm">Add an active <Link className="app-link" to="/admin/document-types">document type</Link> before creating a template.</p>:<label className="grid gap-2 text-sm font-medium">Document type<select required aria-label="Document type" className="form-control" value={type} onChange={event=>setType(event.target.value)} disabled={busy}><option value="">Choose document type</option>{activeTypes.map(item=><option key={item.documentTypeId} value={item.documentTypeId}>{item.typeName}</option>)}</select></label>}
        {formError&&<p role="alert" className="text-sm text-[#a35447] dark:text-[#e3a18d]">{formError}</p>}
        <div className="flex flex-wrap justify-end gap-3 border-t border-[#e6e9df] pt-5 dark:border-[#344037]"><Button variant="outline" disabled={busy} onClick={()=>setDialog(null)}>Cancel</Button><Button type="submit" disabled={busy||!type}>{busy?'Creating…':'Create template draft'}</Button></div>
      </form>:<form onSubmit={importTemplate} className="space-y-5"><p className="text-sm leading-6 text-[#747c73] dark:text-[#adb6ab]">Paste an exported template to create a new draft. Review it before submitting for approval.</p><label className="grid gap-2 text-sm font-medium">Versioned template JSON<textarea aria-label="Versioned template JSON" required rows={8} className="form-control font-mono text-xs" value={importText} onChange={event=>setImportText(event.target.value)} disabled={busy}/></label>
        {formError&&<p role="alert" className="text-sm text-[#a35447] dark:text-[#e3a18d]">{formError}</p>}
        <div className="flex flex-wrap justify-end gap-3 border-t border-[#e6e9df] pt-5 dark:border-[#344037]"><Button variant="outline" disabled={busy} onClick={()=>setDialog(null)}>Cancel</Button><Button type="submit" disabled={busy||!importText.trim()}>{busy?'Importing…':'Import as draft'}</Button></div>
      </form>}
    </StudioDialog>}
  </>;
}
function StudioDialog({title,busy,onClose,children}){
  const ref=useRef(null);
  useEffect(()=>{const previous=document.activeElement,dialog=ref.current;dialog.showModal();dialog.querySelector('select, textarea')?.focus();return()=>{dialog.close();previous?.focus();};},[]);
  return <dialog ref={ref} aria-labelledby="studio-dialog-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#dfe4d8] bg-[#fffefa] p-5 text-[#354136] shadow-2xl backdrop:bg-black/60 sm:p-6 dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#e0e6df]">
    <div className="mb-5 flex items-center justify-between gap-3"><h2 id="studio-dialog-title" className="font-serif text-2xl">{title}</h2><button type="button" aria-label="Close dialog" disabled={busy} onClick={onClose} className="rounded-full p-2 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/5"><X size={17}/></button></div>{children}
  </dialog>;
}
