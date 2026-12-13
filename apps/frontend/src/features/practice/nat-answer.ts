/**
 * NAT answer payload. The server contract accepts only `{ value }` for NAT
 * (any other key is a 422), so the question's unit is display-only and is
 * never sent. Blank input clears the answer.
 */
export function buildNatAnswer(raw: string): Record<string, unknown> | null {
  return raw.trim() === "" ? null : { value: raw };
}
