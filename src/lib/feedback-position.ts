// Position helpers for the draggable floating Feedback button. Pure functions so they can be unit tested.

export type FeedbackPosition = { x: number; y: number };
export type Size = { width: number; height: number };

export const FEEDBACK_POSITION_KEY = "blossom-feedback-position";
export const FEEDBACK_DRAG_THRESHOLD = 6;
export const FEEDBACK_EDGE_MARGIN = 12;

/** Keeps the button fully inside the viewport, with a small margin from each edge. */
export function clampFeedbackPosition(
  position: FeedbackPosition,
  viewport: Size,
  button: Size,
  margin = FEEDBACK_EDGE_MARGIN,
  bottomInset = 0,
): FeedbackPosition {
  const maxX = Math.max(margin, viewport.width - button.width - margin);
  // bottomInset reserves space for fixed chrome such as the app's mobile tab bar.
  const maxY = Math.max(margin, viewport.height - button.height - margin - Math.max(0, bottomInset));
  const x = Number.isFinite(position.x) ? position.x : margin;
  const y = Number.isFinite(position.y) ? position.y : margin;
  return {
    x: Math.round(Math.min(Math.max(x, margin), maxX)),
    y: Math.round(Math.min(Math.max(y, margin), maxY)),
  };
}

export function movedBeyondThreshold(
  start: FeedbackPosition,
  current: FeedbackPosition,
  threshold = FEEDBACK_DRAG_THRESHOLD,
): boolean {
  // Moved more than the threshold counts as a drag; at or under it is a tap/click.
  return Math.hypot(current.x - start.x, current.y - start.y) > threshold;
}

export function parseStoredFeedbackPosition(raw: string | null): FeedbackPosition | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FeedbackPosition> | null;
    if (!parsed || typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}
