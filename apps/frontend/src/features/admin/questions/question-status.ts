// Status → badge tone for questions in the studio.

export const statusTone = {
  draft: "neutral",
  in_review: "warning",
  published: "success",
  rejected: "danger",
  archived: "neutral",
} as const;
