import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { ChevronDown, DoorOpen } from 'lucide-react';
import { roleOptions } from './dashboardNavigation';

export default function ProfileDropdown({ role, person }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const container=useRef(null),trigger=useRef(null);
  const workspaces=roleOptions.filter(option=>person.roles?.includes(option.role));
  useEffect(()=>{if(!open)return;const outside=event=>{if(!container.current?.contains(event.target))setOpen(false);};const escape=event=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[open]);

  return (
    <div ref={container} className="relative">
      <button ref={trigger} type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="Open profile menu" className="flex items-center gap-2 rounded-full p-1 pr-2 hover:bg-[#eff2ec] dark:hover:bg-[#29332a]">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e6eee5] text-[10px] font-semibold text-[#45674c] dark:bg-[#2b3a2d] dark:text-[#c0d3bd]">{person.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
        <span className="hidden max-w-28 truncate text-left text-[10px] font-semibold text-[#536052] sm:block dark:text-[#d4dbd2]">{person.fullName}</span>
        <ChevronDown size={13} className="text-[#879084]" />
      </button>
      {open && (
        <div role="region" aria-label="Account menu" className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-[#e6e7df] bg-white p-2 shadow-xl dark:border-[#303a31] dark:bg-[#1b231c]">
          <div className="border-b border-[#ecece6] px-3 py-2.5 dark:border-[#303a31]">
            <p className="truncate text-xs font-semibold text-[#354136] dark:text-[#e0e6df]">{person.fullName}</p>
            <p className="mt-1 truncate text-[10px] text-[#879084]">{person.email}</p>
          </div>
          <div className="pt-2">
            <p className="px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#9aa197]">{workspaces.length>1?'Workspaces':'Workspace'}</p>
            {workspaces.map((option) => (
              <Link key={option.id} to={option.path} onClick={() => setOpen(false)} className={`flex items-center justify-between rounded-lg px-3 py-2 text-[10px] ${role === option.id ? 'font-semibold text-[#31583b] dark:text-[#b4c8b1]' : 'text-[#667067] hover:bg-[#f5f7f3] dark:text-[#b4bdb2] dark:hover:bg-[#252e26]'}`}>
                {option.label}
                <span className="text-[9px] text-[#9aa197]">{role === option.id ? 'Current' : 'Open'}</span>
              </Link>
            ))}
          </div>
          <button type="button" onClick={async () => { await logout(); navigate('/login'); }} className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[#ecece6] px-3 py-2.5 text-[11px] text-[#b64039] hover:bg-[#fff0ed] dark:border-[#303a31] dark:text-[#f08c80] dark:hover:bg-[#382320]"><DoorOpen size={14} /> Sign out</button>
        </div>
      )}
    </div>
  );
}
