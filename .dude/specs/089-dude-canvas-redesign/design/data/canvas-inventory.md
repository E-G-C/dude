# Current Dude Canvas UI inventory (read-only research, 2026-12-07)

Source: explore agent over src/extensions/dude/frontend/*.jsx, lib/*.mjs, README.md, docs/commands.md.
File:line references are into src/extensions/dude/.

## 1. Shell and navigation

- Top-level destinations, in order: Overview (GridRegular), Now (RecordRegular), Needs you (CommentRegular), New idea (AddRegular), Settings (SettingsRegular). Settings sits in the rail footer; no destination badge/count is shown in the rail today. [frontend/app.jsx:23-24, 610-650]
- Navigation rail expands/collapses; in the narrow/modal state it opens as a dialog with a dimmer and Close control. [frontend/app.jsx:619-650]
- The header has ONE work selector/search, labeled "Working on" when a record is selected and "Browsing" otherwise. "Clear" clears the lookup and returns discovery to All records; it retains requests, drafts, and Review work. [frontend/app.jsx:185-199; README.md:325-351]
- Header also has "Refresh" (or "Reload packs" in Settings) and a compact "Find work" search control at narrow command widths. [frontend/app.jsx:1035-1058]
- Work list switches to a compact list when its measured width is below 620px. Now docks task detail at 1080px and wider; below 1080px the detail stays in the page flow. [frontend/app.jsx:221-225, 346-372]
- Theme: Dude's Fluent light/dark theme follows the device. "Follow GitHub app theme" is a persisted Appearance setting; when on, Canvas follows the host app's tone, colors, and fonts. The product has NO manual light/dark chooser. [frontend/settings.jsx:725-742; ui/index.html:1-14]

## 2. Work list (Overview)

- Columns: Name, Status, Progress. Name shows the zero-padded lifecycle number, title, and slug. Progress shows text and, when there are incomplete tasks, a progress bar. [frontend/app.jsx:155-183]
- Rows open the exact selected record. The finder scope is Open / Closed / All (default Open). Clear returns to discovery. [docs/commands.md:1114-1123]
- Status words come from the work-index group: active -> "In progress", blocked -> "Blocked", next -> "Next by recorded dependencies", awaiting-definition -> "Awaiting definition", defined-awaiting-work -> "Defined", prioritized-later -> "Recorded for later", completed -> "Completed". A resolved idea shows "Resolved idea". Unknown -> "Status unavailable" / "Work status unavailable". [frontend/app.jsx:26-30, 66]
- Task states: Pending, In progress, Blocked, Done. Task filters: All, Pending, In progress, Blocked, Done (with counts). [frontend/app.jsx:32-34]
- Ordering: number-based chronological ordering (guardrail: show the zero-padded number beside name, status, and progress in every layout; the number means capture order only, never priority).

## 3. Now (item details)

Main column, in order:
1. "Next step" (or "No next step" / "Next step unavailable"): next instruction, source coverage, task key/source, or an unavailable notice.
2. "Recorded blockers", when present: reason and source path/task or issue ID.
3. "Lifecycle and progress": stage, task counts, progress, authority explanation; resolved caveat "This idea is resolved in the source. Resolution does not mean it was implemented."
4. "Tasks" (read-only, marked "Read only"): status filters, phase groups, task title/state/key, readiness notes; selecting a task opens read-only task detail.
5. "Activity": dated events, or "No dated feature activity is exposed by this read."
Eyebrow above the title: "Defined feature" / "Draft idea" / "Resolved idea".

Docked properties/evidence (right side at >=1080px), in order: "Selected record"; "What you wanted to do" (drafts) or "Captured intent" (otherwise); optional "Recorded owner dispositions"; "Sources and freshness"; optional "Review history".

Controls: "Back to Overview", "Respond to request" / "Choose request (n)", "Review design" / "Review design requests", task status filters, task-row inspection, opening sealed review history. Task rows are read-only.

Empty: "No record is selected" + "Use Search work in the command bar or choose a row in Overview to open its Now view."

## 4. Needs you

Class labels: onboarding -> "Getting started"; fact -> "Clarification"; preview -> "Design review"; manual_observation -> "Host observation"; permission -> "Permission"; scope_choice -> "Scope choice". [frontend/needs-you.jsx:30-31]

- Fact/onboarding render a text or select input per declared fields. Manual observation calls out "Human-only step" and why automation is unavailable. Scope choice offers choose/clarify paths. Permission can be accepted or "Decline".
- A request carries: owner, class, prompt, whyHuman (why only a human can answer), unblocks (what it unblocks), blocking (true/false), scope (session, idea path, or idea+spec paths), source revision, class fields.
- Responses go to the same owner, bound to request handle + revision; Canvas then waits for the owner's acknowledgment. "Sent" is not "Accepted" or "Applied".
- "Defer" has an optional "Deferral note" and sends a defer response; it does not capture an idea. "Save as idea" is the separate explicit capture path; "Saved" shows only after the owner acknowledges and Canvas reads the saved idea back.
- Empty states: "No current requests can be confirmed" (uncertain) or "No current requests from the joined owner"; both can offer "New idea". "All requests" returns to the list.

## 4b. New idea

Heading "New idea"; one description field; "Submit" (captures and continues brainstorming in chat), "Save" (keeps it for later; starts nothing else), "Cancel" (returns to Needs you and keeps the unsent text in this tab). The draft is unfiled and not attached to the work selection.

## 5. Review

Opens from an eligible current preview request (Design review) or design link. Renders the exact canonical HTML mock, freshly captured.
- Header: request prompt and "Source" (artifact path). Controls: "Save markup", "Comments (n)", "Notes and more", "Send annotations", "Restore recorded view".
- Tools: select, comment, box, circle, arrow, line, highlight; undo/redo; tool position reset; toolbar orientation switch.
- Inspector "Comments and geometry": annotation list, editable comment text and geometry, "Done". Comment text stays local until sent.
- "Send annotations" sends numbered feedback plus an actual PNG. Feedback asks for revision; approval is separate and applies only to the current revision. History: "Sealed review history", "Recorded feedback only".

## 6. Settings

Sections: Packs, Pack sources, Accounts, Appearance, About.
- Packs: Installed / Available views; filters View, Use case, Source, and "Clear"; select a pack for details; operation buttons (add/remove/refresh) open dialogs with file lists, confirmations, and outcomes; "Reload packs"; "Show in Installed".
- Pack sources: "Add source" (location + optional ref), "Remove", "Show packs in Available", "Cancel", "Reload packs" / "Read again".
- Accounts: "GitHub sign-in", used only for Canvas's HTTPS pack-source reads (not the CLI, not bundle updates).
- Appearance: "Follow GitHub app theme" toggle.
- About: Dude version, repository, update channel, update check, "Update to <tag>" when available, "Review update", "Later", "What's new". Bundle upgrade is a preview-and-confirm flow with optional "Also update installed packs".
- Artifact import: "Import an agent or skill" with a Source field; permission goes to "Open Needs you"; receipt with written/uncertain files.

## 7. Current visual system (to be replaced in the mock)

Fluent UI React v9 tokens, Fluent light/dark themes, Fluent type ramp, small/medium radii, shadow16 for floating surfaces. Static shell fallback colors #f5f5f5 (light) and #141414 (dark).

## 9. Capability envelope (real actions only)

Real: refresh/reread workspace (/api/refresh); search, filter, select work (local); respond to current Needs you requests (/api/needs-you/respond); capture with Submit or Save (/api/needs-you/capture); Defer; open Review and send annotations; update Dude (preview + confirm); pack add/remove/refresh (/api/packs/action); add/remove pack sources and reload catalogs (/api/packs/sources); GitHub sign-in for source reads (/api/github-session); artifact import requests (/api/imports/request); the local appearance preference.

Read-only: task state and detail, lifecycle, blockers, activity, intent and dispositions, source freshness, sealed review history.

NOT supported (do not mock as working): editing task state, approving or closing tasks, running Work or Ship from Canvas, chat turns, automatic retries, Git or release actions, editing ideas/specs, a manual light/dark switch, window controls, multi-user features, notifications outside the app.

## Exact strings addendum (verified in source)

- Progress cell: "<done> of <total> tasks" (for example "3 of 3 tasks"), or "Progress not established" when no tasks exist. A progress bar shows only when tasks exist and are not all done. [frontend/app.jsx:55-57, 172-177]
- Number fallback: "No. unavailable". Name cell = number, then semibold title, then slug as a muted eyebrow.
- Work finder when a record is selected: caption "Working on" (or "Browsing"), number, title, and a subtle "Clear" button (aria-label "Clear work selection"; tooltip "Clear the work lookup to an empty search and All records. Requests, drafts, and Review work are retained."). [frontend/app.jsx:185-199]
- Needs you request phase words: Checking the source, Current request, Responding, Awaiting acknowledgment, Accepted, Applied, Permission acknowledged, Declined, Deferred, Stale context, Outside input received, Cancelled, Unavailable, Delivery uncertain, Capture requested, Awaiting capture delivery, Capture prepared. [frontend/needs-you.jsx:33-40]
- Needs you response controls: select placeholder "Choose an option"; field "Your answer"; manual observation field "Result"; permission sections "Exact operation", "Owner eligibility context", "Required literal confirmation", "Enter the exact confirmation", buttons "Send permission", "Decline", "Send decline"; scope choice radios "Choose an alternative" / "Ask for clarification" and select "Alternative"; preview button "Open Review" and checkbox "I approve the exact revision I reviewed."; all other classes "Send response". [frontend/needs-you.jsx:275-395]
- "Defer" reveals "Deferral note (optional)" and "Request deferral". "Save as idea" reveals "Intent to retain" and "Capture this intent". [frontend/needs-you.jsx:397-420]
- Request detail sections: "This request is about", "Why your input is needed", "What this unblocks", "Other current requests"; back button "All requests"; list heading "Needs you"; past items "Request receipts". Responding hints: "Sending this response. Do not submit it again." / "Your response is unsent and stays in this tab." [frontend/needs-you.jsx:147, 440-494]
- New idea: heading "New idea", field label "Your idea", buttons "Submit", "Save", "Cancel". [frontend/needs-you.jsx:210-225]
