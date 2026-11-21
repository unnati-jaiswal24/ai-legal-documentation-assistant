import {flushSync} from 'react-dom';
import {toggleThemeWithTransition} from '../utils/themeTransition';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { call } from '../api/client';

const defaults = { theme: 'system', reduceMotion: false, showNotificationBadge: true };
const SettingsContext = createContext(null);
export function SettingsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id;
  const activeUserId=useRef(userId);
  useEffect(()=>{activeUserId.current=userId;},[userId]);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [record, setRecord] = useState(null);
  const [revision, setRevision] = useState(0);
  const [anonymous, setAnonymous] = useState(() => {
    let theme; try { theme = localStorage.getItem('saraldocs-theme'); } catch { /* Storage can be unavailable. */ }
    return { ...defaults, theme: ['light', 'dark', 'system'].includes(theme) ? theme : 'system' };
  });
  const current = record?.userId === userId ? record : null;
  const preferences = userId ? current?.data || defaults : anonymous;
  const loading = !!userId && !current;
  const error = current?.error || '';
  useEffect(() => {
    if (!userId) return;
    let active = true;
    call('/settings').then(data => { if (active) setRecord({ userId, data, error: '' }); })
      .catch(e => { if (active) setRecord({ userId, data: null, error: e.message }); });
    return () => { active = false; };
  }, [userId, revision]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = event => setSystemDark(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const darkMode = preferences.theme === 'dark' || preferences.theme === 'system' && systemDark;
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.classList.toggle('reduce-motion', preferences.reduceMotion);
    try { localStorage.setItem('saraldocs-theme', preferences.theme); } catch { /* Database remains authoritative. */ }
  }, [darkMode, preferences.theme, preferences.reduceMotion]);
  const savePreferences = useCallback(async (changes, {transitionEvent} = {}) => {
    // Capture the button before React clears the event's currentTarget across await.
    const origin=transitionEvent?{currentTarget:transitionEvent.currentTarget,clientX:transitionEvent.clientX,clientY:transitionEvent.clientY,detail:transitionEvent.detail}:null;
    const data=userId?await call('/settings', {method:'PUT',body:changes}):{...anonymous,...changes};
    if(activeUserId.current!==userId)return data;
    const update=()=>{if(userId)setRecord(previous=>previous?.userId===userId?{userId,data,error:''}:previous);else setAnonymous(data);};
    if(origin&&changes.theme&&!data.reduceMotion){
      await toggleThemeWithTransition(origin,()=>{
        if(activeUserId.current!==userId)return;
        flushSync(update);
        document.documentElement.classList.toggle('dark',data.theme==='dark'||data.theme==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
      });
    }else update();
    return data;
  }, [userId, anonymous]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const value = useMemo(() => ({ preferences, darkMode, loading, error, savePreferences, reload }), [preferences, darkMode, loading, error, savePreferences, reload]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings must be used inside SettingsProvider');
  return value;
}
