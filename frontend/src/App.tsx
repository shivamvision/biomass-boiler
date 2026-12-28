import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { AssistantPage } from "@/pages/AssistantPage";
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

function RequireAuth({
  children,
  adminOnly,
  technicianOnly,
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
  technicianOnly?: boolean;
}) {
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
  if (technicianOnly && isAdmin) {
    return (
      <div className="p-6">
        <EmptyState
          title="For technicians"
          description="The AI assistant is part of the technicians' panel. Their conversations are listed on each issue."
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

            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="documents" element={<DocumentCenterPage />} />
              <Route path="documents/:documentId" element={<DocumentDetailPage />} />
              <Route path="search" element={<SearchPage />} />
              {["assistant", "assistant/:conversationId"].map((path) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    <RequireAuth technicianOnly>
                      <AssistantPage />
                    </RequireAuth>
                  }
                />
              ))}
              <Route path="issues" element={<IssuesPage />} />
              <Route path="issues/:issueId" element={<IssueDetailPage />} />
              <Route path="boiler-models" element={<BoilerModelsPage />} />
              <Route
                path="users"
                element={
                  <RequireAuth adminOnly>
                    <UsersPage />
                  </RequireAuth>
                }
              />
              <Route
                path="ai-knowledge"
                element={
                  <RequireAuth adminOnly>
                    <KnowledgePage />
                  </RequireAuth>
                }
              />
              <Route
                path="settings/lists"
                element={
                  <RequireAuth adminOnly>
                    <ListsSettingsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="settings/support"
                element={
                  <RequireAuth adminOnly>
                    <SupportSettingsPage />
                  </RequireAuth>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
