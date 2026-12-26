---
title: Mockup Opens in Review
slug: mockup-opens-in-review
status: resolved
spec_path:
---

# Idea: Mockup Opens in Review

## Idea

> "also one functionlaity that is not in Sharpie yet, is when a mockup is requested, to open directly in sharpie, rather that user having to locate the file and open it"

Today, when Dude produces or updates a design mockup, the user has to find the
file and open it themselves. The user wants the mockup to open directly in the
visual review canvas instead. In the user's framing, this functionality does
not exist in Sharpie yet.

At 2026-12-26T21:51:04Z, through Canvas, the user wrote:

> that's it feature holds that's still needed review the code I think this has become obsolete check if we still need to implement this

## Open Questions

These questions no longer need answers because this idea is resolved.

1. Where should this capability live: as a change to Sharpie itself, as a
   change to the design workflow that opens the existing Sharpie canvas, or
   split across both?
   Recommendation: the design workflow should own the decision to open, and
   Sharpie should stay a general-purpose viewer that accepts a path. That keeps
   Sharpie reusable and puts the workflow knowledge where the exact
   `preview_path` already lives. The user framed this as "not in Sharpie yet",
   so their framing may differ.
   Answer:

2. When should it open automatically: on every mock create or update, only on
   first creation, only when the user asks to see it, or on an explicit
   approval checkpoint?
   Recommendation: open on creation and on an explicit request to view, and on
   later updates focus the already-open panel rather than reopening. Automatic
   reopening on every incremental edit risks stealing focus during a fast
   iteration loop.
   Answer:

3. How should the panel be addressed so repeated opens do not spawn
   duplicates?
   Recommendation: derive a stable `instanceId` from the feature identity so
   the same feature's mock always reuses one panel, since re-opening a known
   `instanceId` focuses and reloads instead of duplicating. Leave the exact
   derivation to definition.
   Answer:

4. What happens when the review canvas is unavailable or not installed?
   Recommendation: degrade to reporting the exact `preview_path` as today,
   never fail the design loop, and never block mock creation. State plainly
   that review is unavailable and how to enable it.
   Answer:

5. Does this cover only the primary `preview_path` artifact, or also supporting
   files, screenshots, and multi-file mocks?
   Recommendation: scope it to the one canonical primary artifact first,
   since the design workflow already treats that as the sole orientation
   entrypoint and live authority.
   Answer:

6. Does this depend on the Sharpie code being copied into this repository, as
   feature 052 plans for its later Review cycle, or should it work against
   Sharpie as a separately installed extension?
   Recommendation: define the behavior against the canvas contract rather than
   against a particular copy, so it holds either way. Sequencing against 052's
   later Review cycle remains a real open question.
   Answer:

## Assumptions

- **Coordinator working assumption:** This is one bounded connection
  capability: remove the manual step between Dude producing or updating a
  mockup and the user viewing it in the visual review canvas.
- **Coordinator working assumption:** This idea remains separate from feature
  052 and idea 053; neither is expanded by this capture.
- **Coordinator working assumption:** The verified context below records the
  current evidence and available contracts without resolving the open product
  choices on the user's behalf.

<!-- dude:managed:start -->
## Resolved

Resolved on 2026-12-26 after the user asked whether this is still needed. A
check of the code found that nobody has to look for a mockup file anymore.

- **Works today:** Dude sends a preview request that names the exact HTML mockup
  and version. The user opens it with `Open Review` in `Inbox` or
  `Open in Review` on the feature page. If Canvas is unavailable, Dude gives the
  exact path in chat. Feature 057 built Review into Dude Canvas, so the separate
  Sharpie extension is not needed. Feature 089 added `Inbox` and the feature
  page, and 100 made the mockup interactive during review.
- **Not built:** Review does not open by itself, because 057 made opening it a
  deliberate step. The extension SDK in Copilot 1.0.126-4 has
  `session.rpc.canvas.open`, but nobody has tried it for this. Review also takes
  only HTML mockups, not PDFs.
- **Gap closed on 2026-12-26:** The user said "add it", so the design pack now
  tells Dude to send this preview request for each HTML mockup it shows.

Reopening requires an explicit user `brainstorm mockup-opens-in-review`.

## Coordinator Log

- 2026-09-02 UTC - brainstorm first-capture draft staged for coordinator publication; captured the request to open Dude-produced or updated mockups directly in the visual review canvas, the demonstrated feature-052 friction, the existing design-workflow and Sharpie canvas contracts, six unanswered questions, and separation from feature 052 and idea 053; definition deferred to explicit `define mockup-opens-in-review`
- 2026-12-26T21:54:15Z - brainstorm: Resolved this idea without a package because nobody has to look for the mockup file anymore. Through Canvas, the user wrote that it seems obsolete and asked for a check of the code. The check found that Dude's preview request names the exact mockup, and the user opens it in Review from `Inbox` or the feature page (features 057, 089, and 100). Opening Review automatically was not built. Reopening requires an explicit brainstorm.
- 2026-12-26T22:16:02Z - brainstorm: Recorded that the gap in the design pack was closed after the user said "add it": `dude-pack-design-workflow` now tells Dude to send a preview request for each HTML mockup it shows.
<!-- dude:managed:end -->
