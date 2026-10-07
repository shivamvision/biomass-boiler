import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  KeyRound,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users as UsersIcon,
} from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import {
  Badge,
  Card,
  EmptyState,
  LoadingBlock,
  Pagination,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { useDebounced } from "@/hooks/useDebounced";
import { ApiError, api } from "@/lib/api";
import { formatRelative, initials } from "@/lib/utils";
import type { ProfileFields, User, UserCreated } from "@/types";

const PAGE_SIZE = 15;

export function UsersPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: me } = useAuth();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput, 300);
  const [role, setRole] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [credential, setCredential] = useState<UserCreated | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [editing, setEditing] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users", { page, search, role }],
    queryFn: () =>
      api.listUsers({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        role: role || undefined,
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["users"] });

  const toggleActive = useMutation({
    mutationFn: (user: User) => api.updateUser(user.id, { is_active: !user.is_active }),
    onSuccess: (user) => {
      toast.success(user.is_active ? "Account enabled" : "Account disabled");
      invalidate();
    },
    onError: (e) => toast.error("Could not update", asMessage(e)),
  });

  const changeRole = useMutation({
    mutationFn: ({ user, nextRole }: { user: User; nextRole: string }) =>
      api.updateUser(user.id, { role: nextRole }),
    onSuccess: () => {
      toast.success("Role updated");
      invalidate();
    },
    onError: (e) => toast.error("Could not change role", asMessage(e)),
  });

  const resetPassword = useMutation({
    mutationFn: (user: User) => api.resetUserPassword(user.id),
    onSuccess: (result) => {
      setResetting(null);
      setCredential(result);
      invalidate();
    },
    onError: (e) => toast.error("Could not reset password", asMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (user: User) => api.deleteUser(user.id),
    onSuccess: (response) => {
      toast.success(response.detail);
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast.error("Could not delete", asMessage(e)),
  });

  const users = usersQuery.data?.items ?? [];

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Users"
        description="Create accounts, assign roles and reset credentials."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus />
            New user
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <Input
            className="min-w-56 flex-1"
            placeholder="Search by name or email…"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
          />
          <Select
            className="w-40"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Any role</option>
            <option value="admin">Administrators</option>
            <option value="user">Standard users</option>
          </Select>
        </div>

        {usersQuery.isLoading ? (
          <LoadingBlock label="Loading users…" />
        ) : users.length === 0 ? (
          <EmptyState
            icon={<UsersIcon className="size-5" />}
            title="No users match"
            description="Try a different search term."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">User</th>
                  <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Company</th>
                  <th className="px-2 py-2.5 font-medium">Role</th>
                  <th className="px-2 py-2.5 font-medium">Status</th>
                  <th className="hidden px-2 py-2.5 font-medium md:table-cell">Last sign-in</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isSelf = user.id === me?.id;
                  return (
                    <tr
                      key={user.id}
                      className="border-b border-border last:border-0 hover:bg-accent/40"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                            {initials(user.full_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {user.full_name}
                              {isSelf && (
                                <span className="ml-1.5 text-xs text-muted-foreground">
                                  (you)
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-2 py-3 lg:table-cell">
                        <p className="truncate">{user.company ?? "—"}</p>
                        {(user.phone || user.job_title) && (
                          <p className="truncate text-xs text-muted-foreground">
                            {[user.job_title, user.phone].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-3">
                        <Select
                          className="h-8 w-32 text-xs"
                          value={user.role}
                          disabled={isSelf || changeRole.isPending}
                          onChange={(e) =>
                            changeRole.mutate({ user, nextRole: e.target.value })
                          }
                        >
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                        </Select>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={user.is_active ? "success" : "default"}>
                            {user.is_active ? "Active" : "Disabled"}
                          </Badge>
                          {user.must_change_password && (
                            <Badge variant="warning">Temp password</Badge>
                          )}
                        </div>
                      </td>
                      <td className="hidden px-2 py-3 text-muted-foreground md:table-cell">
                        {formatRelative(user.last_login_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Edit details"
                            aria-label={`Edit ${user.full_name}`}
                            onClick={() => setEditing(user)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Reset password"
                            onClick={() => setResetting(user)}
                          >
                            <KeyRound />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isSelf || toggleActive.isPending}
                            onClick={() => toggleActive.mutate(user)}
                          >
                            {user.is_active ? "Disable" : "Enable"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete user"
                            disabled={isSelf}
                            onClick={() => setDeleting(user)}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={usersQuery.data?.total ?? 0}
          onPageChange={setPage}
        />
      </Card>

      <CreateUserDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(result) => {
          setCreateOpen(false);
          setCredential(result);
          invalidate();
        }}
      />

      <CredentialDialog credential={credential} onClose={() => setCredential(null)} />

      {editing && (
        <EditUserDialog
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            invalidate();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(resetting)}
        onClose={() => setResetting(null)}
        onConfirm={() => resetting && resetPassword.mutate(resetting)}
        loading={resetPassword.isPending}
        destructive={false}
        confirmLabel="Reset password"
        title="Reset this password?"
        message={
          <>
            A new temporary password will be generated for{" "}
            <strong className="text-foreground">{resetting?.full_name}</strong>, and every
            active session for that account will be signed out.
          </>
        }
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
        loading={remove.isPending}
        title="Delete this user?"
        message={
          <>
            <strong className="text-foreground">{deleting?.full_name}</strong> will lose
            access immediately. Documents they uploaded are kept and become unassigned.
          </>
        }
      />
    </div>
  );
}

/* ---------------------------------------------------------------- dialogs */

function CreateUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (result: UserCreated) => void;
}) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("user");
  const [setOwnPassword, setSetOwnPassword] = useState(false);
  const [password, setPassword] = useState("");

  const reset = () => {
    setEmail("");
    setFullName("");
    setRole("user");
    setSetOwnPassword(false);
    setPassword("");
  };

  const create = useMutation({
    mutationFn: () =>
      api.createUser({
        email: email.trim().toLowerCase(),
        full_name: fullName.trim(),
        role,
        password: setOwnPassword ? password : undefined,
        must_change_password: true,
      }),
    onSuccess: (result) => {
      reset();
      onCreated(result);
    },
    onError: (e) => toast.error("Could not create user", asMessage(e)),
  });

  const valid =
    email.includes("@") && fullName.trim().length > 0 && (!setOwnPassword || password.length >= 10);

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Create a user"
      description="The account is usable immediately; the holder must set their own password on first sign-in."
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button onClick={() => create.mutate()} loading={create.isPending} disabled={!valid}>
            Create user
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Full name" htmlFor="fullname">
          <Input
            id="fullname"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Rina Kaur"
          />
        </Field>
        <Field label="Email" htmlFor="useremail">
          <Input
            id="useremail"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="rina@company.com"
          />
        </Field>
        <Field
          label="Role"
          htmlFor="userrole"
          hint="Administrators manage users, collections and every document."
        >
          <Select id="userrole" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="user">User — upload, browse and search</option>
            <option value="admin">Administrator — full control</option>
          </Select>
        </Field>

        <Checkbox
          label="Set the password myself instead of generating one"
          checked={setOwnPassword}
          onChange={(e) => setSetOwnPassword(e.target.checked)}
        />

        {setOwnPassword && (
          <Field label="Password" htmlFor="userpw" hint="At least 10 characters.">
            <Input
              id="userpw"
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

const PROFILE_FIELDS = [
  "phone",
  "company",
  "job_title",
  "address_line1",
  "address_line2",
  "city",
  "postal_code",
  "region",
  "country",
] as const satisfies readonly (keyof ProfileFields)[];

const LANGUAGE_LABELS: Record<string, string> = { en: "English", it: "Italiano" };

function EditUserDialog({
  user,
  onClose,
  onSaved,
}: {
  user: User;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState(user.full_name);
  const [profile, setProfile] = useState<Record<keyof ProfileFields, string>>(
    () =>
      Object.fromEntries(PROFILE_FIELDS.map((key) => [key, user[key] ?? ""])) as Record<
        keyof ProfileFields,
        string
      >,
  );

  const set = (key: keyof ProfileFields) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setProfile((current) => ({ ...current, [key]: e.target.value }));

  const save = useMutation({
    mutationFn: () =>
      api.updateUser(user.id, {
        full_name: fullName.trim(),
        ...Object.fromEntries(
          PROFILE_FIELDS.map((key) => [key, profile[key].trim() || null]),
        ),
      }),
    onSuccess: () => {
      toast.success("User details saved");
      onSaved();
    },
    onError: (e) => toast.error("Could not save", asMessage(e)),
  });

  const field = (key: keyof ProfileFields, label: string, props: { maxLength: number }) => (
    <Field label={label} htmlFor={`profile-${key}`}>
      <Input id={`profile-${key}`} value={profile[key]} onChange={set(key)} {...props} />
    </Field>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Edit user details"
      description={`${user.email} · engineers can also edit these from their Profile in the app.`}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!fullName.trim()}
          >
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="profile-name">
            <Input
              id="profile-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={200}
            />
          </Field>
          {field("phone", "Phone", { maxLength: 40 })}
          {field("company", "Company", { maxLength: 200 })}
          {field("job_title", "Job title", { maxLength: 120 })}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium">Address</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("address_line1", "Address line 1", { maxLength: 200 })}
            {field("address_line2", "Address line 2", { maxLength: 200 })}
            {field("city", "City", { maxLength: 120 })}
            {field("postal_code", "Postal code", { maxLength: 20 })}
            {field("region", "Region / province", { maxLength: 120 })}
            {field("country", "Country", { maxLength: 120 })}
          </div>
        </div>

        <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          <p>
            App language:{" "}
            <span className="font-medium text-foreground">
              {LANGUAGE_LABELS[user.language] ?? user.language}
            </span>
          </p>
          <p className="mt-1">
            Notifications — case updates:{" "}
            <span className="font-medium text-foreground">
              {user.notify_case_updates ? "on" : "off"}
            </span>
            {user.role === "admin" && (
              <>
                {" · "}new cases:{" "}
                <span className="font-medium text-foreground">
                  {user.notify_new_cases ? "on" : "off"}
                </span>
              </>
            )}
          </p>
          <p className="mt-1">Language and notification preferences are set by the user in the app.</p>
        </div>
      </div>
    </Dialog>
  );
}

function CredentialDialog({
  credential,
  onClose,
}: {
  credential: UserCreated | null;
  onClose: () => void;
}) {
  const toast = useToast();
  if (!credential) return null;

  const password = credential.temporary_password;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Account ready"
      size="sm"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-4 text-sm">
        <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 p-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" />
          <p className="text-warning-foreground dark:text-warning">
            This password is shown once and is not recoverable. Share it over a secure
            channel.
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-muted-foreground">Email</p>
          <p className="font-medium">{credential.user.email}</p>
        </div>

        {password ? (
          <div className="space-y-1">
            <p className="text-muted-foreground">Temporary password</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md bg-muted px-3 py-2 font-mono text-sm">
                {password}
              </code>
              <Button
                variant="outline"
                size="icon"
                aria-label="Copy password"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(password);
                    toast.success("Copied to clipboard");
                  } catch {
                    toast.error("Could not copy", "Select the text and copy it manually.");
                  }
                }}
              >
                <Copy />
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground">
            You set this password yourself, so it is not displayed here.
          </p>
        )}
      </div>
    </Dialog>
  );
}

function asMessage(error: unknown): string | undefined {
  return error instanceof ApiError ? error.message : undefined;
}
