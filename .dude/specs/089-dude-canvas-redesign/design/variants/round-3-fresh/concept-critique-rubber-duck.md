# Rubber Duck critique of the round-3 concept plan (r1), verbatim

Reviewer: built-in rubber-duck agent, dispatched by the coordinator on 2026-12-08 before any round-3 build. Subject: `round-3-concept-plan.md` (r1) and `theme-schema.md`.

## 1. Verdict

**REJECT this plan as the next builder brief.** "Home and journeys" could work, but the proposed interaction still risks becoming the same records browser with more destinations, cards, and themes. More seriously, it reverses Canvas's recorded purpose and promises facts that the supplied projections cannot establish. The prose is readable, but "in motion," "ready," and "shipped" introduce misleading certainty.

References below use the concept plan and theme schema. Layout concerns are concept risks, not measured failures of an unbuilt UI.

## 2. Top issues

### Blockers

**1. The division of labor contradicts the accepted product direction.**

Evidence: Plan section 3 says, "Chat is where you tell Dude what to do." However, 052's accepted direction (`.dude/ideas/052-dude-canvas-ui.md`) explicitly makes Canvas the primary graphical interaction layer, intended to replace most routine chat interaction. It also says, "It was never meant to be just a dashboard."

Impact: This could deliver another polished observation surface when the underlying dissatisfaction concerns the interaction model.

Fix: Keep Canvas beside chat, but restore **Canvas for supported task-specific interactions; chat for unsupported or ambiguous work**. Copy command is a reasonable temporary bridge, not the product's permanent operating model. Do not invent executable controls where no endpoint exists.

**2. The proposed "journey" overstates what the evidence means.**

Evidence: Plan sections 5-6 promise "In motion," Work/Ship progress, milestone dates, recently finished work, and independent-review cards from log text. The supplied snapshots establish:

- 87 completed task-bearing items, six package-less closed items, and 11 captured items.
- No unfinished tasks recorded in that snapshot; not proof that no agent is currently working.
- No completion timestamps in the work index.
- Recent activity text, not structured task verification or independent-review results.
- No Needs you snapshot proving the proposed "no current requests" state.

The existing task contract (`docs/commands.md`) explicitly separates recorded task state, live activity, verification, review, and release.

Impact: Attractive visualizations would turn limited records into operational claims. A shipment-tracker metaphor particularly invites "all tasks done = shipped."

Fix: Use recorded stage and task counts without implying live execution or release. Label connection health **Connected**, not **Live**. Show review statements as attributed reports unless result evidence is actually available. Omit unsupported milestone dates and "recently" ordering. Say **11 captured items**, not "11 ready to define."

### Major issues

**3. The freshness is mostly navigational, not experiential.**

Evidence: Plan sections 4-7 replace the rail with tabs, the grid with stage cards, and Now with an item page containing Overview, Tasks, documents, Design, Activity, and possibly Details. The signature visual vocabulary (rounded cards, pills, monograms, rings) is generic.

Impact: The user may recognize today's browser immediately, despite a different opening screen.

Fix: Give the concept one defining interaction: **a contextual work-and-decision workspace**. Its opening should show the relevant outcome, present situation, next useful action, and supporting artifact. Use a compact journey to explain that situation, rather than making every item a miniature project-management dashboard. Make Dude visible through recorded handoffs and useful explanations, not animated avatars or invented activity.

**4. The narrow-panel layout has no credible space budget yet.**

Evidence: Plan section 4 puts four destinations, a request count, Search, and Settings into 48px; section 5 also adds a `+`. Labels disappear below 420px, exactly where unfamiliar navigation needs explanation. The same panel must accommodate item tabs and a docked composer. The round-2 review already found content pushed below the usable viewport at 280x450.

Impact: Removing the rail can simply move the congestion overhead. Automatically switching to a multi-column board at 900px can also make work harder to read as the panel gets wider.

Fix:

- Use labeled top navigation when it fits; a labeled current-section menu when it does not. Do not rely on icons alone.
- Keep Home to one attention summary and one relevant work summary before secondary content.
- Make the board optional, governed by minimum card width, not a mandatory 900px transformation.
- Keep essential item information outside secondary tabs; disclose documents and history.
- Preserve list position, filters, and focus when returning from an item.

**5. The feature map lists features but weakens their relationships.**

Evidence: Plan section 5 compresses lane, blockers, review, and next action into generic cards; Team becomes a directory. Plan section 7 makes every Activity actor Dude.

Impact: Users can see more objects without understanding how Dude coordinates them.

Fix the representation explicitly:

- **Lanes:** show whether the item is definition-only, Lightweight, or Tracked, and which source governs it. Never fill unavailable tracked facts from a Markdown mirror.
- **Ship:** represent it as lifecycle advancement, not a lane or deployment guarantee.
- **Blockers:** distinguish explicit blocker reasons, dependency waiting, human requests, and review rejection. Preserve recorded types and routes.
- **Review:** preserve the independent reviewer's identity and verdict where supported. "Dude reported a review" is different from "Dude reviewed."
- **Team:** distinguish Dude the coordinator from specialists; a roster does not establish assignment or current activity.
- **Learning:** present saved lessons as knowledge. Do not imply that storing a lesson automatically changes behavior or promotes a skill.
- **Classification:** restore the quiet recorded words inherited by 089; do not substitute lifecycle-based "idea/feature" labels or introduce classification questions.

**6. The appearance model mixes independent concepts and expands too far.**

Evidence: Plan section 8 treats "GitHub app" as both a mode and a preset, requires seven presets with two modes each, offers typography overrides, and leaves Fluent-versus-Primer unresolved.

Impact: Users cannot predict which choice wins. The builder must validate a large appearance matrix before the basic interaction has earned approval.

Fix:

- Separate **appearance source/mode**, **preset**, **typography**, and **density**, with explicit precedence.
- Define whether Match GitHub app follows its complete colors/fonts or only its light/dark tone.
- Start with Dude, Strata, and Clearline. Keep Paper and Fluent Classic in comparison material.
- Treat operating-system forced colors as required accessibility behavior, not something satisfied by a "High contrast" gallery card.
- Keep Fluent v9. Primer migration adds component and behavioral regression risk without solving the information architecture.
- Use actual local/system or host-provided fonts. Disclosed fallbacks are honest, but cannot validate the appearance or geometry of absent fonts.

Baked Strata/Clearline copies are the correct approach. Independence must hold during builds/generation as well as runtime.

**7. The schema's contrast table does not cover the promised interface.**

Evidence: The schema covers base and selected surfaces, but not all rendered hover/pressed combinations, search highlights, or focus against accent fills. It also lacks the typography and density rules needed to implement its font-size choices consistently. Round 2 failed specifically on highlighted and composited states.

Impact: Every JSON pairing could pass while search results, buttons, dialogs, or scaled text still fail.

Fix: Retain Fluent's complete state theming and map the small Canvas semantic layer onto it. Define the necessary typography, line-height, and density behavior centrally; do not build a parallel design-system engine.

Add behavioral acceptance cases for:

- Tab/navigation semantics and visible selection.
- Dialog/drawer focus, Escape, and focus restoration.
- Screen-reader progress names and request-count updates.
- Text spacing and enlarged text without clipped controls.
- Focus remaining unobscured by sticky chrome or the composer.
- Keyboard alternatives to annotation dragging.
- Forced colors and contrast in actual rendered interaction states.

**8. The first mock is too broad to diagnose another rejection.**

Evidence: Plan section 6 contains 14 screen entries, cross-domain search, a capability catalog, memory browsing, management settings, and a theme platform.

Impact: A rejection would not reveal whether the problem was the new interaction, visual language, navigation, or incomplete behavior.

Fix: Judge a few complete flows first. Merge completed/in-progress item screens into one template with fixtures; reuse one request-response surface; use one catalog pattern for specialists, skills, and packs. Defer universal search, milestone reconstruction, full-history presentation, and agent-skill relationship inference.

Plain metadata browsing and bounded specification/plan reads are feasible additions. The existing inert Markdown renderer (`src/extensions/dude/frontend/markdown.jsx`) provides a useful starting point. Live assignments, historical milestone reconstruction, and normalized verdicts are not merely "new reads."

### Minor

**9. Copy command needs an honest fallback.**

Evidence: Plan section 3 assumes clipboard access. The current extension integration (`src/extensions/dude/extension.mjs`) supplies a Canvas URL, but does not establish clipboard permission in the embedded host.

Impact: The only offered bridge could appear to work while copying nothing.

Fix: Attempt copying on explicit activation, announce success only after confirmation, and expose selectable command text on failure. Include the exact target in commands. Also exploit the existing target input when opening Canvas from context rather than always sending users through Home.

## 3. Concrete edits for the builder brief

1. Restore the product purpose: Canvas handles supported graphical interactions; chat is the fallback. Mark command copying as a first-slice limitation.
2. Choose one signature interaction: a contextual workspace showing outcome, present situation, next action, and relevant artifact. Keep history and provenance secondary.
3. Use one shared stage interpretation everywhere. Keep task completion, release, verification, review, dependency waiting, and human requests separate.
4. Budget the narrow layout first. Demonstrate meaningful content at 360-560px and 280x450. Replace overflowing labeled navigation with a labeled menu, not unexplained icons.
5. Replace the permanent composer with explicit quick capture. Expand it on demand, preserve the draft across navigation, and retain existing admission, uncertainty, Submit/Save, and Cancel semantics. It must not resemble a second general chat input.
6. Keep the Work list primary at every width. Preserve number-based chronology and complete discovery. Show Completed and Closed separately; make any board optional.
7. Build four end-to-end flows: orient/find/open work; answer or review a request; inspect installed capabilities; change appearance. Reuse templates and existing management behavior.
8. Keep Fluent v9 and three initial presets. Define mode/preset/font precedence. Use only fonts actually available in the mock; preserve forced-colors support.
9. Declare each displayed field's source and availability. Use snapshot timestamps, persist illustrative-state labels across navigation, and never fabricate request absence, assignments, dates, or verdicts.
10. Validate rendered states and interactions before presenting approval. Include clipboard failure, incomplete request coverage, disconnects, uncertain delivery, focus restoration, enlarged text, and Review viewport usability. Show the material departures from the approved baseline explicitly.

## 4. What is good and must be kept

- The accurate diagnosis: Canvas currently uses Fluent; Strata and Clearline are not secretly styling it.
- Canvas beside chat, focused artifact Review, and one active response form.
- Read-only tasks; exact-item requests; advisory-inclusive counts; Sent/Accepted/Applied separation; revision-bound approval.
- Semantic theme roles, offline typography, and deliberately baked optional-pack styling.
- Both a calm real-data snapshot and a clearly labeled busy fixture. The calm state must remain useful without inventing activity.

## 5. Questions only the user can answer

1. For the first usable redesign, is **Copy command** acceptable temporarily, or must routine Define/Continue actions work inside Canvas?
2. Should **Match GitHub app** reproduce the host's colors and fonts, or only follow light/dark while preserving the chosen Dude preset?
