import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  Bot,
  ChevronRight,
  ClipboardList,
  Flame,
  Heart,
  PlusCircle,
  Search,
  type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { DocumentThumb } from "@/components/ApiImage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { formatBytes, formatRelative } from "@/lib/utils";
import { IssueRow, SectionTitle } from "@/tech/shared";

const QUICK: { label: string; icon: LucideIcon; to: string }[] = [
  { label: "Ask AI Assistant", icon: Bot, to: "/assistant" },
  { label: "Browse Documentation", icon: BookOpen, to: "/documents" },
  { label: "Browse Boiler Models", icon: Flame, to: "/models" },
  { label: "Start Diagnose", icon: Activity, to: "/diagnose" },
  { label: "My Issues", icon: ClipboardList, to: "/issues" },
  { label: "My Favorites", icon: Heart, to: "/favorites" },
];

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function TechHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const firstName = user?.full_name?.split(" ")[0] ?? "";

  const recent = useQuery({ queryKey: ["recently-viewed", 10], queryFn: () => api.recentlyViewed(10) });
  const issues = useQuery({ queryKey: ["issues", "home"], queryFn: () => api.listIssues({ page_size: 3 }) });

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {greeting()}, {firstName} 👋
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Welcome <span className="text-primary">back!</span>
        </h1>
        <p className="text-sm text-muted-foreground">How can we help you today?</p>
      </div>

      <button
        type="button"
        onClick={() => navigate("/search")}
        className="flex h-11 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 text-left text-sm text-muted-foreground hover:border-primary/50"
      >
        <Search className="size-4" />
        Quick search for manuals, error codes, models...
      </button>

      <Card className="p-4">
        <SectionTitle title="Quick Access" />
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {QUICK.map(({ label, icon: Icon, to }) => (
            <Link
              key={to}
              to={to}
              className="flex flex-col items-center gap-2 rounded-lg p-3 text-center text-xs font-medium transition-colors hover:bg-primary/5"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              {label}
            </Link>
          ))}
        </div>
      </Card>

      <Link
        to="/issues/new"
        className="flex items-center gap-4 rounded-xl border border-primary/30 bg-primary/5 p-5 transition-colors hover:bg-primary/10"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <ClipboardList className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Add the Issue to the Main System</span>
          <span className="block text-sm text-muted-foreground">
            Report an issue, error or fault to create a service case and get support from HERZ
            technical team.
          </span>
        </span>
        <Button tabIndex={-1} className="hidden sm:inline-flex">
          Add Issue / Create Case
          <PlusCircle />
        </Button>
        <ChevronRight className="size-5 text-muted-foreground sm:hidden" />
      </Link>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <SectionTitle
            title="Recently Viewed Manuals"
            action={
              <Link to="/recent" className="text-sm font-medium text-primary hover:underline">
                View All
              </Link>
            }
          />
          {recent.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (recent.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Manuals you open will appear here.</p>
          ) : (
            <div className="space-y-1">
              {recent.data!.slice(0, 5).map(({ document, viewed_at }) => (
                <Link
                  key={document.id}
                  to={`/documents/${document.id}`}
                  className="flex items-center gap-3 rounded-lg p-2 hover:bg-accent"
                >
                  <DocumentThumb doc={document} className="h-12 w-9" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{document.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {document.extension.toUpperCase()} • {formatBytes(document.size_bytes)} • Viewed{" "}
                      {formatRelative(viewed_at)}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-4">
          <SectionTitle
            title="Recent Activity"
            action={
              <Link to="/issues" className="text-sm font-medium text-primary hover:underline">
                View All
              </Link>
            }
          />
          {issues.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (issues.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No cases yet. Report a fault to create one.</p>
          ) : (
            <div className="space-y-1">
              {issues.data!.items.map((issue) => (
                <IssueRow key={issue.id} issue={issue} />
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
