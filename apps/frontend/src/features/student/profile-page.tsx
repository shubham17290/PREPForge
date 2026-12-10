"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/components/ui/overlay";
import { subjectsService, authService } from "@/services";
import { ApiError } from "@/lib/api";
import { Card, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Input, PasswordInput, Select } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/route-progress-store";

export function ProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname() ?? "/profile";
  const subjects = useApi(() => subjectsService.list(), [], {
    key: "subjects:list",
    staleTime: 120_000,
  });
  const subjectItems = subjects.data?.items ?? [];
  const targetSubject = user?.target_subject_id
    ? subjectItems.find((subject) => subject.id === user.target_subject_id)
    : null;
  const initial = (user?.full_name || user?.email || "U").slice(0, 1).toUpperCase();
  const [editing, setEditing] = useState(false);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
        eyebrow="Account"
        title="Your profile"
        description="Account details, appearance preferences, and session security."
      />

      <div className="space-y-5">
        <Card>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg2 border border-line bg-surface-2 text-xl font-semibold text-ink">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-ink">
                  {user?.full_name ?? "—"}
                </h2>
                <Badge tone="neutral" className="capitalize">
                  {user?.role ?? "student"}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-sm text-secondary">{user?.email ?? "—"}</p>
            </div>
            {!editing && (
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <Icon name="edit" size={14} />
                Edit profile
              </Button>
            )}
          </div>

          {editing && user ? (
            <ProfileEditForm
              key={user.id}
              initialName={user.full_name}
              initialSubjectId={user.target_subject_id ?? ""}
              subjects={subjectItems}
              onDone={() => setEditing(false)}
            />
          ) : (
            <dl className="mt-5 divide-y divide-line-subtle border-t border-line-subtle">
              <Row
                label="Target subject"
                value={
                  targetSubject?.name ??
                  (user?.target_subject_id ? "—" : "All GATE CS & IT subjects")
                }
              />
              <Row label="Member since" value={formatDate(user?.created_at)} />
            </dl>
          )}
        </Card>

        <Card>
          <h2 className="text-[15px] font-semibold text-ink">Preferences</h2>
          <div className="mt-3 flex items-center justify-between gap-4 rounded-md2 border border-line bg-bg px-4 py-3">
            <div>
              <p className="text-sm font-medium text-ink">Color theme</p>
              <p className="text-xs text-muted">Pure-black dark or light — saved on this device.</p>
            </div>
            <ThemeToggle />
          </div>
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-ink">Security</h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              onClick={() => {
                void logout().then(() =>
                  // Keep the guard's preserved destination so signing back
                  // in returns to the page we logged out from.
                  pushWithProgress(router, `/login?next=${encodeURIComponent(pathname)}`),
                );
              }}
            >
              <Icon name="logout" size={14} />
              Log out
            </Button>
          </div>
          <ChangePasswordForm />
        </Card>
      </div>
    </div>
  );
}

function ProfileEditForm({
  initialName,
  initialSubjectId,
  subjects,
  onDone,
}: {
  initialName: string;
  initialSubjectId: string;
  subjects: ReadonlyArray<{ id: string; name: string }>;
  onDone: () => void;
}) {
  const { updateUser } = useAuth();
  const { notify } = useToast();
  const [name, setName] = useState(initialName);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const trimmed = name.trim();
  const dirty = trimmed !== initialName || subjectId !== initialSubjectId;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setErrors({ full_name: "Name must be 2–80 characters." });
      return;
    }
    const body: { full_name?: string; target_subject_id?: string | null } = {};
    if (trimmed !== initialName) body.full_name = trimmed;
    if (subjectId !== initialSubjectId) body.target_subject_id = subjectId || null;
    setSaving(true);
    setErrors({});
    try {
      const me = await authService.updateProfile(body);
      updateUser(me);
      notify("Profile updated.", "success");
      onDone();
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        notify(error instanceof ApiError ? error.message : "Could not save your profile.", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="mt-5 space-y-4 border-t border-line-subtle pt-5"
      noValidate
    >
      <Input
        label="Full name"
        required
        value={name}
        maxLength={80}
        autoComplete="name"
        onChange={(event) => setName(event.target.value)}
        error={errors["full_name"]}
      />
      <Select
        label="Target subject"
        value={subjectId}
        onChange={(event) => setSubjectId(event.target.value)}
        error={errors["target_subject_id"]}
        hint="Used to focus your dashboard and practice suggestions."
      >
        <option value="">All GATE CS &amp; IT subjects</option>
        {subjects.map((subject) => (
          <option key={subject.id} value={subject.id}>
            {subject.name}
          </option>
        ))}
      </Select>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function ChangePasswordForm() {
  const { notify } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (!current) local["current_password"] = "Enter your current password.";
    if (next.length < 8 || next.length > 72 || !/[a-zA-Z]/.test(next) || !/\d/.test(next)) {
      local["new_password"] = "8–72 characters with at least one letter and one digit.";
    } else if (next === current) {
      local["new_password"] = "New password must be different from the current one.";
    }
    if (!local["new_password"] && confirm !== next) local["confirm"] = "Passwords don't match.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setSaving(true);
    try {
      await authService.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      notify("Password changed. Other devices have been signed out.", "success");
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        const fields = { ...error.fieldErrors };
        // Strength errors are reported on "password" by the shared validator.
        if (fields["password"] && !fields["new_password"])
          fields["new_password"] = fields["password"];
        setErrors(fields);
      } else {
        notify(
          error instanceof ApiError ? error.message : "Could not change your password.",
          "error",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4" noValidate>
      <p className="text-sm text-secondary">
        Change your password. You&apos;ll stay signed in here; every other device is signed out.
      </p>
      <PasswordInput
        label="Current password"
        required
        value={current}
        autoComplete="current-password"
        onChange={(event) => setCurrent(event.target.value)}
        error={errors["current_password"]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordInput
          label="New password"
          required
          value={next}
          autoComplete="new-password"
          onChange={(event) => setNext(event.target.value)}
          error={errors["new_password"]}
          hint="At least 8 characters, with a letter and a digit."
        />
        <PasswordInput
          label="Confirm new password"
          required
          value={confirm}
          autoComplete="new-password"
          onChange={(event) => setConfirm(event.target.value)}
          error={errors["confirm"]}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/reset-password"
          className="text-sm text-secondary underline-offset-4 hover:text-ink hover:underline"
        >
          Forgot your current password?
        </Link>
        <Button type="submit" loading={saving}>
          <Icon name="lock" size={14} />
          Update password
        </Button>
      </div>
    </form>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className={cn("text-right text-sm font-medium text-ink", className)}>{value}</dd>
    </div>
  );
}
