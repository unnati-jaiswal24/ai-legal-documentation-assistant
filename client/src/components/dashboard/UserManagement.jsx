import {useSearchParams} from 'react-router-dom';
import Button from '../Button';
import DataTable from './DataTable';
import UserAccountActions from './UserAccountActions';
import {formatDashboardDate} from '../../utils/dashboardFormatters';

const filters=[['all','All users',null],['client','Clients','CLIENT'],['expert','Experts','EXPERT'],['admin','Admins','ADMIN']];
export default function UserManagement({data,reload}){
  const [params,setParams]=useSearchParams();
  const selected=filters.some(([value])=>value===params.get('role'))?params.get('role'):'all';
  const role=filters.find(([value])=>value===selected)[2];
  const users=data.users.filter(user=>!role||user.roles.includes(role));
  const profiles=new Map(data.expertRows.map(profile=>[profile.userId,profile]));
  const rows=users.map(user=>({...user,profile:profiles.get(user.id)}));
  const columns=[
    {key:'fullName',label:'User',searchValue:row=>`${row.fullName} ${row.email}`,render:row=><div className="min-w-40"><p className="text-xs font-semibold text-[#354136] dark:text-[#e0e6df]">{row.fullName}</p><p className="mt-1 break-words text-[10px] text-[#879084] dark:text-[#9ca69c]">{row.email}</p></div>},
    {key:'roles',label:'Roles',render:row=><div className="flex flex-wrap gap-1">{row.roles.map(value=><span key={value} className="rounded-full bg-[#edf3ec] px-2 py-1 text-[9px] font-semibold text-[#55775d] dark:bg-[#29382b] dark:text-[#b9cfb5]">{value}</span>)}</div>},
    ...(selected==='expert'?[
      {key:'expertProfile',label:'Expert profile',searchValue:row=>[row.profile?.university,row.profile?.degree,...(row.profile?.expertise||[])].filter(Boolean).join(' '),render:row=><div className="min-w-40"><p>{row.profile?.university||'—'}{row.profile?.degree&&` · ${row.profile.degree}`}</p>{row.profile?.expertise?.length>0&&<p className="mt-1 text-[10px] text-[#879084] dark:text-[#9ca69c]">{row.profile.expertise.join(', ')}</p>}</div>},
      {key:'completedReviews',label:'Reviews',sortValue:row=>row.profile?.completedReviews??-1,render:row=>row.profile?.completedReviews??'—'},
    ]:[]),
    {key:'createdAt',label:'Joined',render:row=>formatDashboardDate(row.createdAt)},
    {key:'actions',label:'Actions',sortable:false,render:row=><UserAccountActions account={row} onChanged={reload}/>},
  ];
  const placeholders={all:'Search all users',client:'Search clients',expert:'Search experts',admin:'Search admins'};
  return <div>
    <nav aria-label="User role filters" className="mb-5 flex flex-wrap gap-2">{filters.map(([value,label,requiredRole])=><Button key={value} aria-label={label} aria-pressed={selected===value} size="sm" variant={selected===value?'primary':'outline'} onClick={()=>{const next=new URLSearchParams(params);if(value==='all')next.delete('role');else next.set('role',value);setParams(next);}}>{label}<span aria-hidden="true" className="opacity-60">{data.users.filter(user=>!requiredRole||user.roles.includes(requiredRole)).length}</span></Button>)}</nav>
    <div className="surface-card overflow-hidden"><DataTable key={selected} rows={rows} columns={columns} pageSize={10} searchPlaceholder={placeholders[selected]} emptyMessage="No users match this search and role."/></div>
  </div>;
}
