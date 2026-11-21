import { Outlet } from 'react-router-dom';
import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import Footer from '../components/Footer';
import Navbar from '../components/Navbar';
import { useLocation } from 'react-router-dom';
import { useSettings } from '../settings/SettingsContext';

export default function PublicLayout() {
  const location = useLocation();
  const { darkMode, preferences, savePreferences } = useSettings();
  const systemReducedMotion = useReducedMotion();
  const reduceMotion = systemReducedMotion || preferences.reduceMotion;
  const [themeError, setThemeError] = useState('');
  const [switchingTheme,setSwitchingTheme]=useState(false);

  async function toggleDarkMode(event) {
    if(switchingTheme)return;
    setSwitchingTheme(true);setThemeError('');
    try { await savePreferences({ theme: darkMode ? 'light' : 'dark' },{transitionEvent:event}); }
    catch (e) { setThemeError(e.message); }
    finally {setSwitchingTheme(false);}
  }

  return (
    <div className="min-h-screen bg-[#faf9f6] dark:bg-[#101410]">
      <Navbar darkMode={darkMode} toggleDarkMode={toggleDarkMode} />
      {themeError && <p role="alert" className="p-3 text-sm text-red-700">{themeError}</p>}
      <motion.div
        key={location.pathname}
        initial={reduceMotion ? false : { opacity: 0, y: 7 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.24, ease: 'easeOut' }}
      >
        <Outlet />
      </motion.div>
      <Footer />
    </div>
  );
}
