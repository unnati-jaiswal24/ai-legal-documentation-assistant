import { useState } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import NotificationDropdown from './NotificationDropdown';
import ProfileDropdown from './ProfileDropdown';
import { useSettings } from '../../settings/SettingsContext';

export default function DashboardNavbar({ role, person, onMobileMenu }) {
  const { darkMode, loading, error, savePreferences } = useSettings();
  const [themeError, setThemeError] = useState('');
  const [savingTheme, setSavingTheme] = useState(false);

  async function toggleTheme(event) {
    setThemeError(''); setSavingTheme(true);
    try { await savePreferences({ theme: darkMode ? 'light' : 'dark' },{transitionEvent:event}); }
    catch (e) { setThemeError(e.message); }
    finally { setSavingTheme(false); }
  }

  return (
    <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 border-b border-[#e6e7df] bg-[#fbfaf7]/95 px-4 backdrop-blur sm:px-6 lg:px-8 dark:border-[#303a31] dark:bg-[#171e18]/95">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={onMobileMenu} aria-label="Open dashboard navigation" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#657064] hover:bg-[#eff2ec] md:hidden dark:text-[#c0c8bf] dark:hover:bg-[#29332a]"><Menu size={18} /></button>
        <span className="truncate text-[10px] font-medium text-[#879084] sm:hidden">{role === 'admin' ? 'Platform admin' : role === 'expert' ? 'Expert workspace' : 'Client workspace'}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <button type="button" onClick={toggleTheme} disabled={loading || !!error || savingTheme} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} className="flex h-9 w-9 items-center justify-center rounded-full text-[#6d776c] hover:bg-[#eff2ec] dark:text-[#c0c8bf] dark:hover:bg-[#29332a]">{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button>
        {themeError && <span role="alert" className="max-w-48 text-xs text-red-700">{themeError}</span>}
        <NotificationDropdown />
        <span className="mx-1 hidden h-7 w-px bg-[#e5e6de] sm:block dark:bg-[#303a31]" />
        <ProfileDropdown role={role} person={person} />
      </div>
    </header>
  );
}
