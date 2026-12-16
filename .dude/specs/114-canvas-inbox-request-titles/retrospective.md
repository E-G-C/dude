# Retrospective: Canvas Inbox request titles and bodies

## 2026-12-16T20:12:26Z — Ship completion

- Target: `.dude/ideas/114-canvas-inbox-request-titles.md` and `.dude/specs/114-canvas-inbox-request-titles/spec.md`.
- Dispatch outcome: `completed`.
- Strengths: The provider preserves optional-title compatibility and strict validation while Inbox and Review share one display helper. The approved title/body hierarchy, legacy fallback, body-aware search, supporting disclosure, and Review context are consistent; final verification passed 643 selected tests and captured 40 screenshots.
- Minor advisory: Combined gzip headroom is 10,567 B above the 358,400 B budget, leaving 567 B above the existing 10,000 B reclaimed-headroom gate. Confirm the GNU gzip margin in Linux CI before a later Canvas addition.
- Suggestion: The secondary `dude-bundle-import` producer guidance still omits `title`; a future pass could align it with `dude-work-intake` guidance. No follow-up task was created.
