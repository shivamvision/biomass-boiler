import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  CheckCheck,
  ClipboardList,
  Clock,
  Flame,
  Globe,
  Heart,
  LifeBuoy,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Phone,
  PlusCircle,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { BoilerModelPhoto } from "@/components/ApiImage";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Card, EmptyState, LoadingBlock } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import { cn, formatDate, formatRelative, initials } from "@/lib/utils";
import type { AppNotification, BoilerModelBrief, Page, ProfileFields, UserBoiler } from "@/types";
import { BoilerModelField, MenuRow, TechPage, errorText, useUnreadCount } from "@/tech/shared";

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "it", label: "Italiano" },
];

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function TechNotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const unread = useUnreadCount();

  const list = useInfiniteQuery({
    queryKey: ["notifications", "list"],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.listNotifications({ page: pageParam, page_size: 20 }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  const markLocal = (match: (n: AppNotification) => boolean) =>
    queryClient.setQueryData<{ pages: Page<AppNotification>[]; pageParams: unknown[] }>(
      ["notifications", "list"],
      (old) =>
        old && {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            items: p.items.map((n) => (match(n) ? { ...n, read: true } : n)),
          })),
        },
    );
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  const readAll = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onMutate: () => markLocal(() => true),
    onSettled: refresh,
  });
  const readOne = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onMutate: (id) => markLocal((n) => n.id === id),
    onSettled: refresh,
  });

  return (
    <TechPage
      title="Notifications"
      actions={
        unread > 0 && (
          <Button variant="ghost" onClick={() => readAll.mutate()}>
            <CheckCheck />
            Mark all as read
          </Button>
        )
      }
    >
      <p className="text-sm text-muted-foreground">{unread} unread</p>
      {list.isLoading ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="size-5" />}
          title="You're all caught up"
          description="Updates on your cases will appear here."
        />
      ) : (
        <Card className="divide-y divide-border">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                if (!n.read) readOne.mutate(n.id);
                if (n.issue_id) navigate(`/issues/${n.issue_id}`);
              }}
              className={cn(
                "flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-accent",
                !n.read && "bg-primary/5",
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full",
                  n.read ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary",
                )}
              >
                {n.kind === "issue_created" ? <ClipboardList className="size-4" /> : <Bell className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm", !n.read && "font-semibold")}>{n.title}</span>
                <span className="block text-sm text-muted-foreground">{n.body}</span>
                <span className="block text-xs text-muted-foreground">{formatRelative(n.created_at)}</span>
              </span>
              {!n.read && <span className="mt-2 size-2 rounded-full bg-primary" />}
            </button>
          ))}
        </Card>
      )}
      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            Load more
          </Button>
        </div>
      )}
    </TechPage>
  );
}

// ---------------------------------------------------------------------------
// Profile hub and its sections (/profile/:section)
// ---------------------------------------------------------------------------

export function TechProfilePage() {
  const { section } = useParams();
  switch (section) {
    case "personal":
      return <PersonalSection />;
    case "address":
      return <AddressSection />;
    case "boilers":
      return <BoilersSection />;
    case "notifications":
      return <NotificationPrefsSection />;
    case "security":
      return <SecuritySection />;
    default:
      return <ProfileHub />;
  }
}

function ProfileHub() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const language = LANGUAGES.find((l) => l.value === user?.language)?.label ?? "English";

  return (
    <TechPage title="My Profile">
      <Link
        to="/profile/personal"
        className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary/50"
      >
        <span className="flex size-16 items-center justify-center rounded-full bg-primary/15 text-xl font-semibold text-primary">
          {user ? initials(user.full_name) : "?"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">{user?.full_name}</span>
          <span className="block text-sm text-muted-foreground">{user?.email}</span>
          <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Technician
          </span>
        </span>
        <Pencil className="size-4 text-muted-foreground" />
      </Link>

      <Card className="p-1">
        <MenuRow icon={<UserIcon className="size-5" />} title="Personal Information" subtitle="Name, email, phone, company details" to="/profile/personal" />
        <MenuRow icon={<MapPin className="size-5" />} title="Address" subtitle="Manage your address information" to="/profile/address" />
        <MenuRow icon={<Flame className="size-5" />} title="My Boiler Models" subtitle="View and manage your registered boilers" to="/profile/boilers" />
        <MenuRow icon={<Heart className="size-5" />} title="Favorites" subtitle="Your saved documents and boiler models" to="/favorites" />
        <MenuRow icon={<ClipboardList className="size-5" />} title="My Issues" subtitle="Cases you reported and their status" to="/issues" />
        <MenuRow icon={<MessagesSquare className="size-5" />} title="AI Conversations" subtitle="Your chats with the HERZ AI Assistant" to="/assistant" />
        <MenuRow icon={<Bell className="size-5" />} title="Notifications" subtitle="Manage your notification preferences" to="/profile/notifications" />
        <MenuRow icon={<ShieldCheck className="size-5" />} title="Privacy & Security" subtitle="Password and account security" to="/profile/security" />
        <MenuRow icon={<LifeBuoy className="size-5" />} title="Help & Support" subtitle="Get help or contact our support team" to="/support" />
        <MenuRow icon={<Globe className="size-5" />} title="Language" subtitle={language} onClick={() => setLanguageOpen(true)} />
      </Card>

      <Button variant="destructive" onClick={() => setConfirmLogout(true)}>
        <LogOut />
        Logout
      </Button>

      <LanguageDialog open={languageOpen} onClose={() => setLanguageOpen(false)} />
      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={async () => {
          await logout();
          navigate("/login", { replace: true });
        }}
        title="Sign out?"
        message="You can sign in again at any time."
        confirmLabel="Logout"
        destructive
      />
    </TechPage>
  );
}

function LanguageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (language: string) => api.updateMe({ language }),
    onSuccess: async () => {
      await refreshUser();
      onClose();
    },
    onError: (e) => toast.error("Could not save", errorText(e)),
  });
  return (
    <Dialog open={open} onClose={onClose} title="Choose language" description="Also used for AI answers, notifications and emails." size="sm">
      <div className="space-y-1">
        {LANGUAGES.map((l) => (
          <button
            key={l.value}
            type="button"
            onClick={() => save.mutate(l.value)}
            disabled={save.isPending}
            className={cn(
              "flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm hover:bg-accent",
              user?.language === l.value && "font-semibold text-primary",
            )}
          >
            {l.label}
            {user?.language === l.value && <CheckCheck className="size-4" />}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

function BackToProfile() {
  return (
    <Link to="/profile" className="text-sm text-muted-foreground hover:text-primary hover:underline">
      ← My Profile
    </Link>
  );
}

/** Saves a set of profile fields with PATCH /auth/me, like the app's ProfileForm. */
function ProfileForm<K extends string>({
  title,
  intro,
  fields,
  before,
  required,
}: {
  title: string;
  intro?: string;
  fields: { key: K; label: string; type?: string }[];
  before?: ReactNode;
  required?: { key: K; error: string };
}) {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const initial = Object.fromEntries(
    fields.map((f) => [f.key, ((user as unknown as Record<string, string | null>)?.[f.key] ?? "") as string]),
  ) as Record<K, string>;
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => setValues(initial), [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = fields.some((f) => (values[f.key] ?? "").trim() !== (initial[f.key] ?? "").trim());
  const missing = required && !values[required.key]?.trim();

  const save = useMutation({
    mutationFn: () =>
      api.updateMe(Object.fromEntries(fields.map((f) => [f.key, values[f.key].trim()])) as Partial<ProfileFields>),
    onSuccess: async () => {
      await refreshUser();
      toast.success("Saved");
    },
    onError: (e) => toast.error("Could not save", errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!missing) save.mutate();
  };

  return (
    <TechPage title={title} description={intro}>
      <BackToProfile />
      <form onSubmit={submit}>
        <Card className="space-y-4 p-5">
          {before}
          {fields.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              error={submitted && required?.key === f.key && missing ? required.error : undefined}
            >
              <Input
                type={f.type ?? "text"}
                value={values[f.key]}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </Field>
          ))}
          <Button type="submit" disabled={!dirty} loading={save.isPending}>
            <CheckCheck />
            Save changes
          </Button>
        </Card>
      </form>
    </TechPage>
  );
}

function PersonalSection() {
  const { user } = useAuth();
  return (
    <ProfileForm
      title="Personal Information"
      required={{ key: "full_name", error: "Enter your name" }}
      before={
        <Field label="Email" hint="Your email is your sign-in. Ask an administrator to change it.">
          <Input value={user?.email ?? ""} disabled />
        </Field>
      }
      fields={[
        { key: "full_name", label: "Full name" },
        { key: "phone", label: "Phone", type: "tel" },
        { key: "company", label: "Company" },
        { key: "job_title", label: "Job title" },
      ]}
    />
  );
}

function AddressSection() {
  return (
    <ProfileForm
      title="Address"
      intro="Used by the HERZ team when they need to reach you on site."
      fields={[
        { key: "address_line1", label: "Address line 1" },
        { key: "address_line2", label: "Address line 2" },
        { key: "city", label: "City" },
        { key: "postal_code", label: "Postal code" },
        { key: "region", label: "Region / Province" },
        { key: "country", label: "Country" },
      ]}
    />
  );
}

function NotificationPrefsSection() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [languageOpen, setLanguageOpen] = useState(false);
  const save = useMutation({
    mutationFn: (value: boolean) => api.updateMe({ notify_case_updates: value }),
    onSuccess: () => refreshUser(),
    onError: (e) => toast.error("Could not save", errorText(e)),
  });
  const on = save.isPending ? Boolean(save.variables) : Boolean(user?.notify_case_updates);

  return (
    <TechPage title="Notifications" description="Choose which updates appear in your notifications.">
      <BackToProfile />
      <Card className="p-1">
        <label className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 hover:bg-accent">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Case updates</span>
            <span className="block text-xs text-muted-foreground">
              When someone changes the status or priority of a case you reported
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 accent-[var(--primary)]"
            checked={on}
            disabled={save.isPending}
            onChange={(e) => save.mutate(e.target.checked)}
          />
        </label>
        <MenuRow
          icon={<Globe className="size-5" />}
          title="App language"
          subtitle={`${LANGUAGES.find((l) => l.value === user?.language)?.label ?? "English"} · Also used for AI answers, notifications and emails`}
          onClick={() => setLanguageOpen(true)}
        />
      </Card>
      <LanguageDialog open={languageOpen} onClose={() => setLanguageOpen(false)} />
    </TechPage>
  );
}

function SecuritySection() {
  const { user, login } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const tooShort = next.length > 0 && next.length < 10;
  const mismatch = confirm.length > 0 && confirm !== next;
  const ready = current && next.length >= 10 && next === confirm;

  const change = useMutation({
    mutationFn: async () => {
      await api.changePassword(current, next);
      // Changing the password signs out every session, this one included.
      await login(user!.email, next);
    },
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password updated");
    },
    onError: (e) => toast.error("Could not change the password", errorText(e)),
  });

  return (
    <TechPage title="Privacy & Security" description={`Signed in as ${user?.email ?? ""}`}>
      <BackToProfile />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) change.mutate();
        }}
      >
        <Card className="space-y-4 p-5">
          <div>
            <p className="font-semibold">Change password</p>
            <p className="text-sm text-muted-foreground">Changing your password signs you out on every device.</p>
          </div>
          <Field label="Current password">
            <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="New password" error={tooShort ? "At least 10 characters" : undefined}>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="At least 10 characters"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </Field>
          <Field label="Confirm new password" error={mismatch ? "Passwords don't match" : undefined}>
            <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!ready} loading={change.isPending}>
            <CheckCheck />
            Update password
          </Button>
        </Card>
      </form>
    </TechPage>
  );
}

// ---------------------------------------------------------------------------
// My boilers
// ---------------------------------------------------------------------------

function BoilersSection() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<UserBoiler | "new" | null>(null);
  const [removing, setRemoving] = useState<UserBoiler | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["my-boilers"], queryFn: () => api.myBoilers() });

  const remove = useMutation({
    mutationFn: (id: string) => api.removeBoiler(id),
    onSuccess: () => {
      setRemoving(null);
      queryClient.invalidateQueries({ queryKey: ["my-boilers"] });
    },
    onError: (e) => toast.error("Could not remove", errorText(e)),
  });

  return (
    <TechPage
      title="My"
      accent="Boilers"
      description="Register the boilers you look after. Diagnose and Add Issue can then fill in the model, serial and site for you."
      actions={
        <Button onClick={() => setEditing("new")}>
          <PlusCircle />
          Register a boiler
        </Button>
      }
    >
      <BackToProfile />
      {isLoading ? (
        <LoadingBlock />
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Flame className="size-5" />}
          title="No boilers registered"
          description="Add the boilers you service to pick them quickly when diagnosing."
          action={<Button onClick={() => setEditing("new")}>Register a boiler</Button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data!.map((b) => (
            <Card key={b.id} className="flex gap-4 p-4">
              {b.boiler_model ? (
                <Link to={`/models/${b.boiler_model.id}`}>
                  <BoilerModelPhoto imageUrl={b.boiler_model.image_url} className="h-20 w-16" />
                </Link>
              ) : (
                <BoilerModelPhoto imageUrl={null} className="h-20 w-16" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                <p className="font-semibold">{b.nickname || b.boiler_model?.name || b.serial_number}</p>
                <p className={b.boiler_model ? "text-primary" : "text-muted-foreground"}>
                  {b.boiler_model ? boilerModelLabel(b.boiler_model) : "Model not set"}
                </p>
                {b.serial_number && <p className="text-muted-foreground">S/N {b.serial_number}</p>}
                {b.site_name && (
                  <p className="flex items-center gap-1 text-muted-foreground">
                    <MapPin className="size-3.5" />
                    {b.site_name}
                  </p>
                )}
                {b.installed_on && <p className="text-muted-foreground">Installed {formatDate(b.installed_on)}</p>}
              </div>
              <div className="flex flex-col gap-1">
                <Button variant="ghost" size="icon" onClick={() => setEditing(b)} aria-label="Edit boiler" title="Edit boiler">
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive"
                  onClick={() => setRemoving(b)}
                  aria-label="Remove"
                  title="Remove"
                >
                  <Trash2 />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {editing && <BoilerDialog boiler={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
        loading={remove.isPending}
        destructive
        confirmLabel="Remove"
        title="Remove this boiler?"
        message="Cases already logged for it are kept."
      />
    </TechPage>
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime());

function BoilerDialog({ boiler, onClose }: { boiler: UserBoiler | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [model, setModel] = useState<BoilerModelBrief | null>(
    boiler?.boiler_model
      ? { id: boiler.boiler_model.id, name: boiler.boiler_model.name, model_number: boiler.boiler_model.model_number }
      : null,
  );
  const [form, setForm] = useState({
    nickname: boiler?.nickname ?? "",
    serial_number: boiler?.serial_number ?? "",
    site_name: boiler?.site_name ?? "",
    site_address: boiler?.site_address ?? "",
    installed_on: boiler?.installed_on ?? "",
    notes: boiler?.notes ?? "",
  });
  const [submitted, setSubmitted] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: key === "serial_number" ? e.target.value.toUpperCase() : e.target.value }));

  const dateError =
    form.installed_on && (form.installed_on.length >= 10 || submitted) && !validDate(form.installed_on)
      ? "Use the format YYYY-MM-DD"
      : undefined;
  const identityError =
    submitted && !model && !form.serial_number.trim() && !form.nickname.trim()
      ? "Choose a model, or enter a serial number or a name"
      : undefined;

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        boiler_model_id: model?.id ?? null,
        ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null])),
      };
      return boiler ? api.updateBoiler(boiler.id, payload) : api.addBoiler(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-boilers"] });
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const ok = (model || form.serial_number.trim() || form.nickname.trim()) && !(form.installed_on && !validDate(form.installed_on));
    if (ok) save.mutate();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={boiler ? "Edit boiler" : "Register boiler"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button form="boiler-form" type="submit" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="boiler-form" onSubmit={submit} className="space-y-4">
        <BoilerModelField value={model} onChange={({ model: m }) => setModel(m)} showMyBoilers={false} />
        <Field label="Name" error={identityError}>
          <Input value={form.nickname} onChange={set("nickname")} maxLength={120} placeholder="e.g. School boiler room" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Serial number">
            <Input value={form.serial_number} onChange={set("serial_number")} maxLength={120} />
          </Field>
          <Field label="Installed on" hint="Format YYYY-MM-DD" error={dateError}>
            <Input value={form.installed_on} onChange={set("installed_on")} maxLength={10} placeholder="2024-05-31" />
          </Field>
        </div>
        <Field label="Site name">
          <Input value={form.site_name} onChange={set("site_name")} maxLength={200} />
        </Field>
        <Field label="Site address">
          <Textarea rows={2} value={form.site_address} onChange={set("site_address")} />
        </Field>
        <Field label="Notes">
          <Textarea rows={3} value={form.notes} onChange={set("notes")} />
        </Field>
        {save.isError && <p className="text-sm text-destructive">{errorText(save.error)}</p>}
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Help & Support
// ---------------------------------------------------------------------------

export function TechSupportPage() {
  const { data, isLoading } = useQuery({ queryKey: ["support"], queryFn: () => api.getSupport(), staleTime: 300_000 });
  const tel = (s: string) => `tel:${s.replace(/[^\d+]/g, "")}`;

  const rows: { icon: ReactNode; label: string; value: string | null; href?: string }[] = data
    ? [
        { icon: <Phone className="size-5" />, label: "Call us", value: data.phone, href: data.phone ? tel(data.phone) : undefined },
        {
          icon: <AlertCircle className="size-5" />,
          label: "Emergency line",
          value: data.emergency_phone,
          href: data.emergency_phone ? tel(data.emergency_phone) : undefined,
        },
        {
          icon: <MessageCircle className="size-5" />,
          label: "WhatsApp",
          value: data.whatsapp,
          href: data.whatsapp ? `https://wa.me/${data.whatsapp.replace(/\D/g, "")}` : undefined,
        },
        { icon: <Mail className="size-5" />, label: "Email", value: data.email, href: data.email ? `mailto:${data.email}` : undefined },
        {
          icon: <Globe className="size-5" />,
          label: "Website",
          value: data.website,
          href: data.website ? (/^https?:\/\//.test(data.website) ? data.website : `https://${data.website}`) : undefined,
        },
        {
          icon: <MapPin className="size-5" />,
          label: "Address",
          value: data.address,
          href: data.address
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.address)}`
            : undefined,
        },
        { icon: <Clock className="size-5" />, label: "Opening hours", value: data.hours },
      ].filter((r) => r.value)
    : [];

  return (
    <TechPage
      title="How can we"
      accent="help you?"
      description={`${data?.company_name ? `${data.company_name} · ` : ""}Contact the HERZ technical team.`}
    >
      {isLoading ? (
        <LoadingBlock />
      ) : rows.length === 0 && !data?.message ? (
        <EmptyState
          icon={<LifeBuoy className="size-5" />}
          title="Support details not available"
          description="Your administrator has not added contact details yet."
        />
      ) : (
        <>
          {data?.message && (
            <Card className="border-primary/30 bg-primary/5 p-4 text-sm whitespace-pre-wrap">{data.message}</Card>
          )}
          <Card className="divide-y divide-border">
            {rows.map((r) => {
              const body = (
                <>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    {r.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs text-muted-foreground">{r.label}</span>
                    <span className="block text-sm font-medium whitespace-pre-wrap">{r.value}</span>
                  </span>
                </>
              );
              return r.href ? (
                <a
                  key={r.label}
                  href={r.href}
                  target={r.href.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-3 px-4 py-3 hover:bg-accent"
                >
                  {body}
                </a>
              ) : (
                <div key={r.label} className="flex items-center gap-3 px-4 py-3">
                  {body}
                </div>
              );
            })}
          </Card>
        </>
      )}
    </TechPage>
  );
}
