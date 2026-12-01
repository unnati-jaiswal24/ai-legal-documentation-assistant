import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Bell,ArrowUpRight,CheckCheck,RefreshCw} from 'lucide-react';
import {useNotifications,notificationHref} from '../notifications/NotificationsContext';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import {LoadingState,EmptyState} from '../components/StatePanel';
import {formatDashboardDate} from '../utils/dashboardFormatters';
export default function Notifications() {
 const {items,unreadCount,loading,error,nextCursor,refresh,markRead,markAllRead,loadMore}=useNotifications();
 const [filter,setFilter]=useState('all'),[busy,setBusy]=useState(false);const navigate=useNavigate();
 const visible=items.filter(item=>filter==='all'||!item.read);
 async function open(item){try{if(!item.read)await markRead(item.id);}catch{ /* Keep the related activity accessible if read-state saving fails. */ }const href=notificationHref(item);if(href)navigate(href);}
 return <div><PageHeader title="Notifications" description="Updates about your reviews, requested changes, and consultation messages." actions={<><Button variant="outline" size="sm" onClick={refresh} disabled={loading}><RefreshCw size={14}/>Refresh</Button><Button variant="outline" size="sm" disabled={!unreadCount||busy} onClick={async()=>{setBusy(true);try{await markAllRead();}catch{}finally{setBusy(false);}}}><CheckCheck size={14}/>Mark all as read</Button></>}/>
 <div className="mb-5 flex items-center gap-2"><Button size="sm" variant={filter==='all'?'primary':'outline'} aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All</Button><Button size="sm" variant={filter==='unread'?'primary':'outline'} aria-pressed={filter==='unread'} onClick={()=>setFilter('unread')}>Unread ({unreadCount})</Button></div>
 {error&&<p role="alert" className="mb-4 rounded-xl border p-4 text-sm">{error} Use Refresh to try again.</p>}
 {loading&&!items.length?<LoadingState label="Loading notifications…"/>:!visible.length?(error?null:<EmptyState title={filter==='unread'?(unreadCount?'Unread updates are in your history':'No unread notifications'):'You’re up to date'} description={filter==='unread'&&unreadCount?'Load older notifications below to see earlier unread updates.':'New review updates and replies will appear here automatically.'}/>):<ul className="overflow-hidden rounded-2xl border border-[#dfe4d8] bg-white dark:border-[#344236] dark:bg-[#1a231c]">{visible.map(item=><li key={item.id} data-testid={`notification-${item.id}`} className={`flex items-start gap-3 border-b border-[#e8ebe3] p-4 last:border-0 sm:p-5 dark:border-[#303a31] ${!item.read?'bg-[#f2f7ee] dark:bg-[#243126]':''}`}><span className="mt-1 rounded-xl bg-[#e3eddc] p-2 text-[#45653d] dark:bg-[#354a35] dark:text-[#c2d5b9]"><Bell size={16}/></span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h2 className="text-sm font-semibold">{item.title}</h2>{!item.read&&<span className="h-2 w-2 rounded-full bg-[#6d9363]" aria-label="Unread"/>}</div><p className="mt-1 text-sm leading-6 opacity-70">{item.message}</p><p className="mt-1 text-[10px] opacity-50">{formatDashboardDate(item.createdAt,{relative:true})}</p><div className="mt-3 flex flex-wrap gap-4">{notificationHref(item)&&<button type="button" className="app-link inline-flex items-center gap-1 text-xs font-semibold" onClick={()=>open(item)}>Open update<ArrowUpRight size={13}/></button>}{!item.read&&<button type="button" className="app-link text-xs" onClick={()=>markRead(item.id).catch(()=>{})}>Mark as read</button>}</div></div></li>)}</ul>}
 {nextCursor&&<div className="mt-5"><Button variant="outline" onClick={loadMore} disabled={loading}>{loading?'Loading…':'Load older notifications'}</Button></div>}
 </div>;
}
