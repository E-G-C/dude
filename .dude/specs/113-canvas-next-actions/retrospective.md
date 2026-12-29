# Retrospective: Canvas Next Action Representation

## 2026-12-29T04:14:53Z — Feature completion

- Target: `.dude/specs/113-canvas-next-actions/spec.md` (T001@c4e91b07, T002@7d2fa6b3, T003@b85c0e1d, T004@e6a3974f)
- Dispatch outcome: completed

### Strengths / What worked

- Testing caught real interaction failures: autopilot dismissed an unanswered card, and a small window hid why a form failed to send.
- Review caught what passing tests missed: an incoming card could blank Canvas during Review or image editing. T004's valid examples also missed instructions that could omit the work item or treat deletion as an ordinary decision instead of a permission.
- T003 used time well: UI and server work proceeded in parallel on separate files, followed by one integrated check of all four parts.

### Major Issues

None observed

### Minor Issues

- **Issue:** T002 repeated broad checks after both consequential defects surfaced in round one. **Impact:** Testing, review, and corrections consumed roughly four of 6½ hours. **Recommended fix:** Run testing and review once in parallel, combine findings, then check only the corrections.

### Suggestions

- **Issue:** Even 106 real examples left unfamiliar situations undefined until the user asked. **Impact:** New situations could lose their Canvas representation. **Recommended fix:** Define the fallback alongside the initial examples: `Decide` for answers, with a custom form when needed; `Good to know` for information.
