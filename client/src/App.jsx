import { AuthProvider } from './auth/AuthContext';
import AppRoutes from './routes/AppRoutes';
import { SettingsProvider } from './settings/SettingsContext';

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider><AppRoutes /></SettingsProvider>
    </AuthProvider>
  );
}
