import {useState} from 'react';
import {Database,RefreshCw,Sparkles} from 'lucide-react';
import {call} from '../../api/client';
import Button from '../Button';

export default function DashboardConnections({onRefreshDatabase,databaseLoading=false,databaseError=''}) {
  const [ai,setAi]=useState({status:'idle'});
  async function testAi(){
    setAi({status:'checking'});
    try{const result=await call('/ai/status');setAi({status:result.status==='ready'?'connected':result.status==='disabled'?'disabled':'unavailable'});}
    catch{setAi({status:'unavailable'});}
  }
  const labels={idle:'Not checked yet',checking:'Checking…',connected:'Connected',disabled:'Turned off',unavailable:'Not connected — try again'};
  return <section aria-label="Dashboard connections" className="mb-5 grid gap-3 lg:grid-cols-2">
    <Connection icon={Database} title="Database" status={databaseLoading?'Refreshing…':databaseError?'Refresh failed — try again':'Records up to date'} tone={databaseError?'error':databaseLoading?'neutral':'success'}>
      <Button size="sm" variant="outline" aria-label="Refresh database" aria-busy={databaseLoading} disabled={databaseLoading} onClick={onRefreshDatabase}><RefreshCw size={14} className={databaseLoading?'animate-spin':''}/>{databaseLoading?'Refreshing…':'Refresh database'}</Button>
    </Connection>
    <Connection icon={Sparkles} title="AI connection" status={labels[ai.status]} tone={ai.status==='connected'?'success':ai.status==='unavailable'?'error':'neutral'}>
      <Button size="sm" variant="outline" aria-label="Test AI connection" aria-busy={ai.status==='checking'} disabled={ai.status==='checking'} onClick={testAi}><RefreshCw size={14} className={ai.status==='checking'?'animate-spin':''}/>{ai.status==='checking'?'Testing…':'Test AI connection'}</Button>
    </Connection>
  </section>;
}
function Connection({icon:Icon,title,status,tone,children}){
  return <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
    <div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#edf3ec] text-[#55775d] dark:bg-[#29382b] dark:text-[#a9c5a9]"><Icon size={17}/></span><div><h2 className="text-xs font-semibold">{title}</h2><p role="status" className={`mt-1 flex items-center gap-1.5 text-[10px] ${tone==='error'?'text-[#a35447] dark:text-[#e3a18d]':'text-[#747c73] dark:text-[#adb6ab]'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone==='success'?'bg-[#779779]':tone==='error'?'bg-[#c67f68]':'bg-[#a7afa2]'}`}/>{status}</p></div></div>
    {children}
  </div>;
}
