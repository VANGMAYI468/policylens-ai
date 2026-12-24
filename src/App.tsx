import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminUnlockModal } from './components/auth/AdminUnlockModal';
import { AppLayout } from './components/layout/AppLayout';
import { WorkspaceManageModal } from './components/workspace/WorkspaceManageModal';
import { AuthProvider } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import { ThemeProvider } from './context/ThemeContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AssistantPage } from './pages/AssistantPage';
import { EvaluationPage } from './pages/EvaluationPage';
import { OverviewPage } from './pages/OverviewPage';
import { PolicyLibraryPage } from './pages/PolicyLibraryPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <ThemeProvider>
      <SettingsProvider>
        <AuthProvider>
          <WorkspaceProvider>
            <BrowserRouter>
              <AppLayout>
                <Routes>
                  <Route path="/" element={<OverviewPage />} />
                  <Route path="/assistant" element={<AssistantPage />} />
                  <Route path="/library" element={<PolicyLibraryPage />} />
                  <Route path="/evaluation" element={<EvaluationPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </AppLayout>
              <AdminUnlockModal />
              <WorkspaceManageModal />
            </BrowserRouter>
          </WorkspaceProvider>
        </AuthProvider>
      </SettingsProvider>
    </ThemeProvider>
  );
}
