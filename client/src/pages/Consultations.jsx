import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileText, LoaderCircle, MessageCircle, RefreshCw, Search, Send } from 'lucide-react';
import { consultations, replyToConsultation } from '../api/consultations';
import { useAuth } from '../auth/AuthContext';
import useAsyncData from '../hooks/useAsyncData';
import { LoadingState, ErrorState, EmptyState } from '../components/StatePanel';

function time(value) { const date=new Date(value);return Number.isNaN(date.getTime())?'':date.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}); }
function day(value) { const date=new Date(value);return Number.isNaN(date.getTime())?'Date unavailable':date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); }
function initials(name) { return name.split(' ').filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'?'; }
function peer(item,userId) { return item.messages[0]?.senderId===userId ? {name:item.expert?.name||'Awaiting expert',role:'Expert'} : {name:item.messages[0]?.senderName||'Client',role:'Client'}; }
function activity(item) { return new Date(item.messages.at(-1)?.sentAt||item.createdAt).getTime()||0; }

export default function Consultations() {
  const {user}=useAuth();
  const [params]=useSearchParams();
  const requestedChat=Number(params.get('chat'))||null;
  const [selectedId,setSelectedId]=useState(requestedChat),[mobileChat,setMobileChat]=useState(Boolean(requestedChat)),[search,setSearch]=useState('');
  const load=useCallback(async()=>{const items=await consultations();setSelectedId(current=>current??items[0]?.id??null);return items;},[]),{data,loading,error,reload}=useAsyncData(load);
  useEffect(()=>{if(requestedChat){setSelectedId(requestedChat);setMobileChat(true);}},[requestedChat]);
  const [replies,setReplies]=useState({}),[sentMessages,setSentMessages]=useState({});
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible')reload();};
    const timer=setInterval(refresh,20000);window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[reload]);
  const items=(data||[]).map(item=>({...item,messages:[...new Map([...item.messages,...(sentMessages[item.id]||[])].map(message=>[message.id,message])).values()].sort((a,b)=>new Date(a.sentAt)-new Date(b.sentAt))})).sort((a,b)=>activity(b)-activity(a));
  const visible=items.filter(item=>[peer(item,user?.id).name,item.draftTitle,...item.messages.map(message=>message.text)].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  const missingRequested=Boolean(requestedChat&&selectedId===requestedChat&&!items.some(item=>item.id===requestedChat));
  const selected=missingRequested?null:visible.find(item=>item.id===selectedId)||visible[0];
  function sent(item,message,text) {
    setSentMessages(current=>({...current,[item.id]:[...(current[item.id]||[]),message]}));
    setReplies(current=>current[item.id]===text?{...current,[item.id]:''}:current);reload();
  }
  return <section aria-label="Consultations" className="flex h-full min-h-0 w-full flex-col">
    {!data&&loading?<div className="p-6"><LoadingState label="Loading conversations…"/></div>:!data&&error?<div className="p-6"><ErrorState message={error} onRetry={reload}/></div>:!items.length?<div className="flex h-full items-center justify-center p-6"><EmptyState title="No consultations yet" description="Ask an expert a question from your draft to start a conversation."/></div>:<>
      {error&&<div className="shrink-0 p-3"><ErrorState message={error} onRetry={reload}/></div>}
      <div aria-label="Consultation chat workspace" role="region" className="flex min-h-0 flex-1 overflow-hidden bg-white dark:bg-[#17221c]">
        <section aria-label="Conversation list" className={`${mobileChat&&selected?'hidden':'flex'} w-full shrink-0 flex-col border-r border-[#e2e7dd] md:flex md:w-[280px] xl:w-[320px] dark:border-[#344037]`}>
          <div className="flex h-16 shrink-0 items-center justify-between bg-[#f1f4ed] px-4 dark:bg-[#202e26]"><div><h2 className="text-sm font-semibold">Consultations</h2><p className="mt-0.5 text-[10px] opacity-60">{items.length} conversation{items.length===1?'':'s'}</p></div><button type="button" onClick={reload} aria-label="Refresh conversations" className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/5"><RefreshCw size={16} className={loading?'animate-spin':''}/></button></div>
          <label className="relative m-3 block"><Search size={15} className="absolute left-3 top-3 opacity-50"/><input aria-label="Search conversations" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search conversations" className="h-10 w-full rounded-xl bg-[#f1f4ed] pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-[#88a780] dark:bg-[#223027]"/></label>
          {missingRequested&&<p role="status" className="p-4 text-xs leading-5">This conversation is unavailable for this account. Choose another conversation below.</p>}
          <nav aria-label="Consultation conversations" className="min-h-0 flex-1 overflow-y-auto">{!visible.length&&<p className="p-5 text-sm opacity-65">No matching conversations.</p>}{visible.map(item=>{
            const person=peer(item,user.id),last=item.messages.at(-1),active=selected?.id===item.id;
            return <button key={item.id} type="button" aria-label={`Open conversation with ${person.name} about ${item.draftTitle}`} aria-current={active?'true':undefined} onClick={()=>{setSelectedId(item.id);setMobileChat(true);}} className={`flex w-full items-start gap-3 border-b border-[#edf0e8] p-4 text-left transition-colors dark:border-[#2b382f] ${active?'bg-[#e7efe1] dark:bg-[#2a3d2d]':'hover:bg-[#f6f8f3] dark:hover:bg-[#202e26]'}`}><Avatar name={person.name}/><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-semibold">{person.name}</span><time className="shrink-0 text-[9px] opacity-55">{time(last?.sentAt)}</time></span><span className="mt-1 block truncate text-[10px] opacity-65">{item.draftTitle}</span><span className="mt-1 block truncate text-[11px] opacity-65">{last?`${last.senderId===user.id?'You':last.senderName}: ${last.text}`:'No messages yet'}</span></span></button>;
          })}</nav><p className="shrink-0 border-t border-[#e2e7dd] p-3 text-center text-[9px] opacity-55 dark:border-[#344037]">New replies appear automatically. You can also refresh.</p>
        </section>
        {selected?<Conversation key={selected.id} item={selected} user={user} reply={replies[selected.id]||''} onChange={value=>setReplies(current=>({...current,[selected.id]:value}))} onSent={sent} mobileChat={mobileChat} onBack={()=>setMobileChat(false)}/>:<div className="hidden flex-1 flex-col items-center justify-center gap-3 p-8 text-center md:flex"><MessageCircle size={34} className="opacity-40"/><p className="text-sm opacity-65">Choose a conversation to read and reply.</p></div>}
      </div>
    </>}
  </section>;
}
function Avatar({name}) { return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#dce8d5] text-xs font-semibold text-[#42613d] dark:bg-[#40583f] dark:text-[#dcebd8]" aria-hidden="true">{initials(name)}</span>; }
function Conversation({item,user,reply,onChange,onSent,mobileChat,onBack}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const bottom=useRef(null),form=useRef(null),person=peer(item,user.id);
  useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[item.messages.length]);
  async function submit(event) {
    event.preventDefault();const text=reply.trim();if(!text||busy)return;
    setBusy(true);setError('');try{const message=await replyToConsultation(item.id,text);onSent(item,message,reply);}catch(failure){setError(failure.message||'Message could not be sent. Your reply is kept below.');}finally{setBusy(false);}
  }
  return <section aria-label={`Chat with ${person.name}`} className={`${mobileChat?'flex':'hidden'} min-w-0 flex-1 flex-col md:flex`}>
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[#e2e7dd] bg-[#f1f4ed] px-3 sm:px-5 dark:border-[#344037] dark:bg-[#202e26]"><button type="button" aria-label="Back to conversations" onClick={onBack} className="rounded-full p-1 md:hidden"><ArrowLeft size={19}/></button><Avatar name={person.name}/><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold">{person.name}</h2><p className="mt-0.5 truncate text-[10px] opacity-65">{person.role} · {item.draftTitle}</p></div><Link to="/reviews" aria-label="Document review workspace" title="Document reviews" className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/5"><FileText size={18}/></Link></header>
    <div role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions" className="min-h-0 flex-1 overflow-y-auto bg-[#eef1e7] px-4 py-5 sm:px-6 dark:bg-[#101c15]" style={{backgroundImage:'radial-gradient(circle, rgba(125,145,113,0.1) 1px, transparent 1px)',backgroundSize:'22px 22px'}}>
      <p className="mx-auto mb-5 max-w-sm rounded-lg bg-[#e4e9d9] px-3 py-2 text-center text-[10px] leading-4 text-[#63705b] dark:bg-[#263528] dark:text-[#b0bca7]">Messages are shared with the participants in this consultation. Expert feedback is advisory.</p>
      {item.messages.map((message,index)=>{const mine=message.senderId===user.id,showDay=index===0||day(item.messages[index-1].sentAt)!==day(message.sentAt);return <div key={message.id}>{showDay&&<div className="my-4 text-center"><span className="rounded-lg bg-white/80 px-3 py-1.5 text-[10px] text-[#687460] dark:bg-[#2b3b30] dark:text-[#bac8b5]">{day(message.sentAt)}</span></div>}<div className={`mb-3 flex ${mine?'justify-end':'justify-start'}`}><div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm sm:max-w-[78%] ${mine?'rounded-tr-sm bg-[#dcebcf] text-[#293d27] dark:bg-[#34533b] dark:text-[#e6f1e0]':'rounded-tl-sm bg-white text-[#354136] dark:bg-[#23332a] dark:text-[#dce5d8]'}`}><p className="mb-1 text-[10px] font-semibold opacity-65">{mine?'You':message.senderName}</p><p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{message.text}</p><p className="mt-1 text-right"><time dateTime={message.sentAt} className="text-[9px] opacity-55">{time(message.sentAt)}</time></p></div></div></div>;})}<div ref={bottom}/>
    </div>
    {item.canReply?<form ref={form} onSubmit={submit} className="shrink-0 border-t border-[#e2e7dd] bg-[#f1f4ed] p-3 dark:border-[#344037] dark:bg-[#202e26]">{error&&<p role="alert" className="mb-2 text-xs text-[#a14f3d] dark:text-[#e3a18d]">{error}</p>}<div className="flex items-end gap-3"><textarea aria-label="Your reply" placeholder="Type a message…" rows={2} maxLength={5000} disabled={busy} value={reply} onChange={event=>onChange(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();form.current?.requestSubmit();}}} className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-2xl border-0 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#8ba885] dark:bg-[#17251d]"/><button type="submit" aria-label="Send reply" disabled={busy||!reply.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#426c43] text-white disabled:opacity-40 dark:bg-[#83a67b] dark:text-[#142313]">{busy?<LoaderCircle size={19} className="animate-spin"/>:<Send size={18}/>}</button></div><p className="mt-1.5 px-2 text-[9px] opacity-50">Enter to send · Shift + Enter for a new line</p></form>:<p className="shrink-0 border-t border-[#344037] p-4 text-xs opacity-65">Replies are unavailable for this account. You can still read the conversation.</p>}
  </section>;
}
