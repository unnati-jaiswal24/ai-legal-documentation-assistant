import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import LiveDemoSection from '../sections/LiveDemoSection';
import HowItWorksSection from '../sections/HowItWorksSection';
import FeaturesSection from '../sections/FeaturesSection';
import TemplatesSection from '../sections/TemplatesSection';
import TrustSection from '../sections/TrustSection';
import FinalCTASection from '../sections/FinalCTASection';
import FAQSection from '../sections/FAQSection';
import Auth from './Auth';

export default function Home() {
  const { user } = useAuth();
  const location = useLocation();

  // Handle incoming smooth scroll if page was navigated with a hash like /#auth or /#templates
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      const timer = setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [location.hash]);

  return (
    <main className="bg-[#faf9f6] text-[#202820] dark:bg-[#101410] dark:text-[#f1f3ee]">
      <LiveDemoSection />
      {!user && (
        <section id="auth-section" className="border-t border-[#e8ebe5] bg-[#f4f5ef]/50 dark:border-[#283229] dark:bg-[#141a15]/50">
          <Auth isSection />
        </section>
      )}
      <TemplatesSection />
      <HowItWorksSection />
      <FeaturesSection />
      <TrustSection />
      <FAQSection />
      <FinalCTASection />
    </main>
  );
}
