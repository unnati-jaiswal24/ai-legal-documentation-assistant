import {useSyncExternalStore} from 'react';
import {useSettings} from '../settings/SettingsContext';
const query='(prefers-reduced-motion: reduce)';
function subscribe(listener){
  const media=window.matchMedia(query);
  media.addEventListener('change',listener);
  return ()=>media.removeEventListener('change',listener);
}
// Subscribe so changing the OS preference also updates an already-open workflow.
export default function useMotionPreference(){
  const {preferences}=useSettings();
  const systemReduced=useSyncExternalStore(subscribe,()=>window.matchMedia(query).matches,()=>false);
  return systemReduced||preferences.reduceMotion;
}
