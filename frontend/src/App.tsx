import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingBlock } from "@/components/ui/primitives";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import { BoilerModelsPage } from "@/pages/BoilerModelsPage";
import { ChangePasswordPage } from "@/pages/ChangePasswordPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { DocumentCenterPage } from "@/pages/DocumentCenterPage";
import { DocumentDetailPage } from "@/pages/DocumentDetailPage";
import { IssueDetailPage } from "@/pages/IssueDetailPage";
import { IssuesPage } from "@/pages/IssuesPage";
import { KnowledgePage } from "@/pages/KnowledgePage";
import { ListsSettingsPage } from "@/pages/ListsSettingsPage";
import { LoginPage } from "@/pages/LoginPage";
import { SearchPage } from "@/pages/SearchPage";
import { SupportSettingsPage } from "@/pages/SupportSettingsPage";
import { UsersPage } from "@/pages/UsersPage";
import { AssistantPage } from "@/pages/AssistantPage";
import { TechnicianShell } from "@/tech/TechnicianShell";
import { TechAddIssuePage } from "@/tech/pages/AddIssuePage";
import {
  TechNotificationsPage,
  TechProfilePage,
  TechSupportPage,
} from "@/tech/pages/AccountPages";
import { TechDiagnosePage } from "@/tech/pages/DiagnosePage";
import {
  TechDocumentPage,
  TechDocumentsPage,
  TechFavoritesPage,
  TechRecentPage,
  TechSearchPage,
} from "@/tech/pages/DocumentsPages";
import { TechHomePage } from "@/tech/pages/HomePage";
import { TechIssuePage, TechIssuesPage } from "@/tech/pages/IssuesPages";
import { TechModelPage, TechModelsPage } from "@/tech/pages/ModelsPages";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // 401s are handled by the API client's refresh flow; retrying them here
      // would just burn requests before the redirect to /login lands.
      retry: (failureCount, error) =>
        error instanceof ApiError && error.status < 500 ? false : failureCount < 2,
    },
  },
});

function RequireAuth({ children, adminOnly }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { user, loading, isAdmin } = useAuth();

  if (loading) return <LoadingBlock label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.must_change_password) return <Navigate to="/account/password" replace />;
  if (adminOnly && !isAdmin) {
    return (
      <div className="p-6">
        <EmptyState
          title="Administrators only"
          description="Ask an administrator if you need access to this area."
          action={
            <Button variant="outline" onClick={() => history.back()}>
              Go back
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}

function RequireSession({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PanelRoutes() {
  const { isAdmin } = useAuth();
  return isAdmin ? <AdminRoutes /> : <TechnicianRoutes />;
}

function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="documents" element={<DocumentCenterPage />} />
        <Route path="documents/:documentId" element={<DocumentDetailPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="issues" element={<IssuesPage />} />
        <Route path="issues/:issueId" element={<IssueDetailPage />} />
        <Route path="boiler-models" element={<BoilerModelsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="ai-knowledge" element={<KnowledgePage />} />
        <Route path="settings/lists" element={<ListsSettingsPage />} />
        <Route path="settings/support" element={<SupportSettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Technicians: the same sections as the mobile app, and nothing that manages the system. */
function TechnicianRoutes() {
  return (
    <Routes>
      <Route element={<TechnicianShell />}>
        <Route index element={<TechHomePage />} />
        <Route path="assistant" element={<AssistantPage />} />
        <Route path="assistant/:conversationId" element={<AssistantPage />} />
        <Route path="diagnose" element={<TechDiagnosePage />} />
        <Route path="issues" element={<TechIssuesPage />} />
        <Route path="issues/new" element={<TechAddIssuePage />} />
        <Route path="issues/:issueId" element={<TechIssuePage />} />
        <Route path="documents" element={<TechDocumentsPage />} />
        <Route path="documents/:documentId" element={<TechDocumentPage />} />
        <Route path="favorites" element={<TechFavoritesPage />} />
        <Route path="recent" element={<TechRecentPage />} />
        <Route path="search" element={<TechSearchPage />} />
        <Route path="models" element={<TechModelsPage />} />
        <Route path="models/:modelId" element={<TechModelPage />} />
        <Route path="notifications" element={<TechNotificationsPage />} />
        <Route path="profile" element={<TechProfilePage />} />
        <Route path="profile/:section" element={<TechProfilePage />} />
        <Route path="support" element={<TechSupportPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/account/password"
              element={
                <RequireSession>
                  <ChangePasswordPage />
                </RequireSession>
              }
            />

            {/* Admins get the admin panel; technicians the mobile app's sections. */}
            <Route
              path="*"
              element={
                <RequireAuth>
                  <PanelRoutes />
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
