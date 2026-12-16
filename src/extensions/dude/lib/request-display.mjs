// @ts-check
/**
 * Pure browser-safe deterministic display helper for Canvas Inbox and Review
 * request titles and bodies.
 *
 * Zero Node-only imports so frontend bundles and Node unit tests share the
 * exact same deduplication and legacy prompt-only fallback behavior.
 */

export const DEFAULT_TITLE_MAX_CHARS = 60;

/**
 * Resolve a bounded single-line display title and optional full body for a
 * Needs You request without silent data loss.
 *
 * - Explicit `title`: returns trimmed `title`, `body` as full original `prompt`
 *   when trimmed `prompt` differs from `title` (or `null` when identical), and
 *   `fallback: false`.
 * - Legacy prompt-only (`title` omitted or blank): extracts the first non-empty
 *   line, collapses internal whitespace, and preserves the full first line when
 *   `<= maxChars` code points (including exact `maxChars` with additional
 *   lines). Sets `body: null` only when `prompt.trim() === firstLine`;
 *   otherwise returns the complete original `prompt` in `body`. When the first
 *   line exceeds `maxChars` code points, clips within `maxChars - 1` preferring
 *   a word boundary when at least half the budget remains and appends `'…'`.
 *
 * @param {{ title?: unknown, prompt?: unknown } | null | undefined} request
 * @param {number} [maxChars=60]
 * @returns {{ title: string, body: string | null, fallback: boolean }}
 */
export function resolveRequestDisplay(request, maxChars = DEFAULT_TITLE_MAX_CHARS) {
  const limit = Number.isInteger(maxChars) && maxChars >= 1 ? maxChars : DEFAULT_TITLE_MAX_CHARS;
  const rawPrompt = typeof request?.prompt === 'string' ? request.prompt : '';
  const trimmedPrompt = rawPrompt.trim();

  if (typeof request?.title === 'string' && request.title.trim().length > 0) {
    const title = request.title.trim();
    const body = trimmedPrompt && trimmedPrompt !== title ? rawPrompt : null;
    return { title, body, fallback: false };
  }

  const firstLine = (rawPrompt.split(/\r\n|[\r\n\u2028\u2029]/).find((line) => line.trim().length > 0) || '')
    .replace(/\s+/g, ' ')
    .trim();
  const points = [...firstLine];
  if (points.length <= limit) {
    return {
      title: firstLine,
      body: trimmedPrompt === firstLine ? null : rawPrompt,
      fallback: true,
    };
  }

  if (limit === 1) {
    return { title: '…', body: rawPrompt, fallback: true };
  }

  const budget = limit - 1;
  const clippedPoints = points.slice(0, budget);
  const lastSpace = clippedPoints.lastIndexOf(' ');
  const chosenPoints = lastSpace >= Math.floor(budget / 2)
    ? clippedPoints.slice(0, lastSpace)
    : clippedPoints;
  const title = `${chosenPoints.join('').trimEnd()}…`;
  return { title, body: rawPrompt, fallback: true };
}
