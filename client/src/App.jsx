import { NotificationsProvider } from './notifications/NotificationsContext';
import { AuthProvider } from './auth/AuthContext';
import AppRoutes from './routes/AppRoutes';
import { SettingsProvider } from './settings/SettingsContext';

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider><NotificationsProvider><AppRoutes /></NotificationsProvider></SettingsProvider>
    </AuthProvider>
  );
}
