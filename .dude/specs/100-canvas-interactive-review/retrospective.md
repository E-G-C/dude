# Retrospective: Play/Pause and multi-screen Review in Canvas

## 2026-12-23T20:09:57Z — Ship completion

- **Target:** `.dude/specs/100-canvas-interactive-review/spec.md` (owner `.dude/ideas/100-canvas-interactive-review.md`, tasks T000, T001, T004, T002, T003)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### Observations

- **What worked:** Testing real delivery from WebKit to Chromium raised the number of project mockups that can be sent as they open from 7 or 8 to 37 of 42. With real clicks, 85 of 90 marked screens arrived, and the other five were refused with a message. The check with two waiting requests covers both delivery and focus.
- **Major (known limit, no change):** Unsaved marks or notes are lost if another review opens before the 700 ms autosave of the last edit has started, or after a save has failed (`review.jsx:646-650`, `engine.mjs:1479-1483`). The coordinator checked it: Back leaves the autosave running, and the way to another review takes several clicks, so the first case hardly occurs. In the second case, Review shows "Not saved" before the switch.
- **Minor (works as specified):** When the reviewer resumes Play and pauses again without an action or a scroll, Review returns to the locked screen, even if a timer in the mockup has changed its text meanwhile (`engine.mjs:710-722`). US1 asks for that return.
- **Suggestion:** In one test run, count first-attempt deliveries separately from deliveries after a correction that Review itself suggests. In T002, moving one mark by 6 px, as Send asked, cost a whole attempt.
