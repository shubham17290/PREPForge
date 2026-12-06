"use client";
// Bookmarks, Mistake notebook (subject-filterable, embedded previews), and Profile.
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { authService, questionsService, studentService, subjectsService } from "@/services";
import type { PublicQuestion } from "@/types/api";
import { Card, Badge, difficultyTone } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, PasswordInput, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/navigation";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/states";
import { useToast } from "@/components/ui/overlay";
import { formatDate } from "@/utils/format";
import { cn } from "@/lib/utils";

export function BookmarksPage() {
  const [page, setPage] = useState(1);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const router = useRouter();
  const { notify } = useToast();
  const { data, initialLoading, fetching, error, retry } = useApi(
    () => studentService.bookmarks(page),
    [page],
  );

  async function onRemove(bookmarkId: string) {
    setRemovingId(bookmarkId);
    try {
      await studentService.removeBookmark(bookmarkId);
      notify("Bookmark removed", "info");
      retry();
    } catch (removeError) {
      notify(
        removeError instanceof ApiError ? removeError.message : "Could not remove bookmark.",
        "error",
      );
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Bookmarks" }]}
        eyebrow="Saved for revision"
        title="Bookmarks"
        description="Questions you pinned during practice — revisit them before your next mock."
        badge={
          fetching ? (
            <Badge tone="primary" dot>
              Refreshing…
            </Badge>
          ) : undefined
        }
        actions={
          <Link href="/practice" className={buttonVariants({ variant: "primary" })}>
            <Icon name="sparkles" size={16} />
            Start practice
          </Link>
        }
      />

      {initialLoading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState error={error} retry={retry} />
      ) : (data?.items ?? []).length === 0 ? (
        <EmptyState
          icon="bookmark"
          message="No bookmarks yet — star questions while practicing."
          cta="Start practice"
          onCta={() => router.push("/practice")}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(data?.items ?? []).map((bookmark) => (
              <li key={bookmark.id}>
                <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/questions/${bookmark.question.id}`}
                      className="line-clamp-2 text-[15px] font-medium leading-relaxed text-ink transition-colors hover:text-secondary"
                    >
                      {bookmark.question.body}
                    </Link>
                    <p className="mt-2 text-xs capitalize text-secondary">
                      {[
                        bookmark.question.subject.name,
                        bookmark.question.topic?.name,
                        bookmark.question.difficulty,
                        `Saved ${formatDate(bookmark.created_at)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/questions/${bookmark.question.id}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      Open
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger-soft"
                      loading={removingId === bookmark.id}
                      onClick={() => void onRemove(bookmark.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={data?.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}

export function MistakesPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [subjectId, setSubjectId] = useState("");
  const subjects = useApi(() => subjectsService.list(), [], { cacheKey: "subjects:list" });

  // Backend embeds question previews in /mistakes. Fallback batch fetch only if absent.
  const details = useApi(async () => {
    const list = await studentService.mistakes(page, subjectId ? { subject_id: subjectId } : {});
    const rows = await Promise.all(
      (list.items ?? []).map(async (item) => {
        if (item.question?.subject) {
          return {
            id: item.question_id,
            question: item.question as unknown as PublicQuestion,
            lastIncorrectAt: item.last_incorrect_at,
          };
        }
        try {
          const q = await questionsService.get(item.question_id);
          return { id: item.question_id, question: q, lastIncorrectAt: item.last_incorrect_at };
        } catch {
          return null;
        }
      }),
    );
    return { rows: rows.filter((r): r is NonNullable<typeof r> => r !== null), meta: list.meta };
  }, [page, subjectId]);

  return (
    <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mistakes" }]}
        eyebrow="Recovery loop"
        title="Mistake review"
        description="Unresolved misses from completed sessions. Answer correctly in practice to clear them."
        badge={
          details.fetching ? (
            <Badge tone="primary" dot>
              Updating…
            </Badge>
          ) : undefined
        }
        actions={
          <Link href="/practice?mode=mistake" className={buttonVariants({ variant: "primary" })}>
            <Icon name="refresh" size={16} />
            Practice mistakes →
          </Link>
        }
      />

      <div className="mb-5 max-w-xs">
        <Select
          aria-label="Filter mistakes by subject"
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All subjects</option>
          {(subjects.data?.items ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>

      {details.initialLoading ? (
        <SkeletonList rows={4} />
      ) : details.error ? (
        <ErrorState error={details.error} retry={details.retry} />
      ) : (details.data?.rows ?? []).length === 0 ? (
        <EmptyState
          icon="check-circle"
          message={
            subjectId ? "No unresolved mistakes in this subject." : "No mistakes — keep it up!"
          }
          cta="Practice more"
          onCta={() => router.push("/practice")}
        />
      ) : (
        <>
          <ul className="grid gap-4 lg:grid-cols-2">
            {(details.data?.rows ?? []).map(({ id, question, lastIncorrectAt }) => (
              <li key={id}>
                <Link href={`/questions/${id}`} className="group block h-full rounded-lg2">
                  <Card interactive className="flex h-full flex-col justify-between">
                    <p className="line-clamp-3 text-[15px] font-medium leading-relaxed text-ink">
                      {question.body}
                    </p>
                    <div className="mt-4">
                      <div className="flex flex-wrap gap-1.5">
                        {question.type_code && (
                          <Badge tone="primary">{question.type_code.toUpperCase()}</Badge>
                        )}
                        {question.gate_year && (
                          <Badge tone="neutral">GATE {question.gate_year}</Badge>
                        )}
                        {question.difficulty && (
                          <Badge tone={difficultyTone(question.difficulty)} className="capitalize">
                            {question.difficulty}
                          </Badge>
                        )}
                        {question.topic && <Badge tone="neutral">{question.topic.name}</Badge>}
                      </div>
                      <div className="mt-3.5 flex items-center justify-between border-t border-line-subtle pt-3 text-xs">
                        <span className="text-muted">
                          Last missed {formatDate(lastIncorrectAt)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-secondary transition-colors group-hover:text-ink">
                          Open question
                          <Icon
                            name="arrow-right"
                            size={13}
                            className="transition-transform group-hover:translate-x-1"
                          />
                        </span>
                      </div>
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination meta={details.data?.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}

export function ProfilePage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const subjects = useApi(() => subjectsService.list(), [], { cacheKey: "subjects:list" });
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
                void logout().then(() => router.push("/login"));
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
