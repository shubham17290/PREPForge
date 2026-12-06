"use client";
// Question studio routes — list, create, edit (moderators get the review view).
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { adminService } from "@/services";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { EditorForm } from "./questions/question-editor-form";
import { ModeratorReviewView } from "./questions/moderator-review";

export { AdminQuestionsPage } from "./questions/questions-list-page";

export function AdminQuestionEditorPage({ editId }: { editId?: string }) {
  return editId ? <EditQuestion id={editId} /> : <NewQuestion />;
}

function NewQuestion() {
  return <EditorForm title="Add question" initial={null} onSubmit={adminService.createQuestion} />;
}

function EditQuestion({ id }: { id: string }) {
  const { user } = useAuth();
  const detail = useApi(() => adminService.getQuestion(id), [id]);
  const existing = detail.data;

  if (detail.initialLoading) {
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={6} />
      </div>
    );
  }
  if (detail.error || !existing) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <ErrorState
          error={detail.error ?? { message: "Question not found." }}
          retry={detail.retry}
        />
        <div className="mt-4 text-center">
          <Link
            className="text-sm font-medium text-ink underline-offset-4 hover:underline"
            href="/admin/questions"
          >
            ← Back to questions
          </Link>
        </div>
      </div>
    );
  }
  if (user?.role === "moderator") {
    return <ModeratorReviewView question={existing} onChanged={detail.retry} />;
  }

  return (
    <EditorForm
      key={`${existing.id}-v${existing.version}`}
      title={existing.status === "published" ? "New revision" : "Edit question"}
      initial={existing}
      onSubmit={(body) => adminService.updateQuestion(id, body)}
    />
  );
}
