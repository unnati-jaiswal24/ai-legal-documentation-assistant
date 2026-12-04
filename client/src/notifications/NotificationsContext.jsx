import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {useAuth} from '../auth/AuthContext';
import {call} from '../api/client';
const Context=createContext(null);
export function NotificationsProvider({children}) { const {user}=useAuth();return <NotificationSession key={user?.id||'anonymous'} id={user?.id}>{children}</NotificationSession>; }
function NotificationSession({id,children}) {
 const [items,setItems]=useState([]),[unreadCount,setUnreadCount]=useState(0),[nextCursor,setNextCursor]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const sequence=useRef(0),olderLoaded=useRef(false);
 const refresh=useCallback(async()=>{
  if(!id)return;const request=++sequence.current;setLoading(true);
  try{const result=await call('/notifications?limit=30');if(request!==sequence.current)return;
   setItems(current=>[...new Map([...result.items,...current.filter(item=>!result.items.some(fresh=>fresh.id===item.id))].map(item=>[item.id,item])).values()]);setUnreadCount(result.unreadCount);if(!olderLoaded.current)setNextCursor(result.nextCursor);setError('');
  }catch(failure){if(request===sequence.current)setError(failure.message||'Notifications could not be loaded.');}finally{if(request===sequence.current)setLoading(false);}
 },[id]);
 useEffect(()=>{
  if(!id)return;refresh();const update=()=>{if(document.visibilityState==='visible')refresh();};
  const timer=setInterval(update,15000);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);window.addEventListener('saraldocs:notifications',update);
  return()=>{sequence.current++;clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);window.removeEventListener('saraldocs:notifications',update);};
 },[id,refresh]);
 async function markRead(notificationId) {
  try{const result=await call(`/notifications/${notificationId}/read`,{method:'PUT'});sequence.current++;setUnreadCount(result.unreadCount);setItems(current=>current.map(item=>item.id===notificationId?{...item,read:true}:item));await refresh();}catch(failure){setError(failure.message);throw failure;}
 }
 async function markAllRead() {
  try{await call('/notifications/read-all',{method:'PUT'});sequence.current++;setItems(current=>current.map(item=>({...item,read:true})));setUnreadCount(0);await refresh();}catch(failure){setError(failure.message);throw failure;}
 }
 async function loadMore() {
  if(!nextCursor||loading)return;setLoading(true);const accountSequence=sequence.current;
  try{const page=await call(`/notifications?limit=30&cursor=${encodeURIComponent(nextCursor)}`);if(sequence.current!==accountSequence)return;olderLoaded.current=true;setItems(current=>[...new Map([...current,...page.items].map(item=>[item.id,item])).values()]);setNextCursor(page.nextCursor);setUnreadCount(page.unreadCount);setError('');}catch(failure){if(sequence.current===accountSequence)setError(failure.message);}finally{setLoading(false);}
 }
 return <Context.Provider value={{items,unreadCount,loading,error,nextCursor,refresh,markRead,markAllRead,loadMore}}>{children}</Context.Provider>;
}
export function useNotifications(){const context=useContext(Context);if(!context)throw new Error('NotificationsProvider is required.');return context;}
export function notificationHref(item) { return /^\/reviews(?:\/[0-9a-f-]{36}(?:#(?:review-conversation|review-summary|clause-\d+))?)?$/.test(item.href||'')||/^\/consultations\?chat=\d+$/.test(item.href||'')?item.href:null; }
