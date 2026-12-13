---
title: Dude Canvas Redesign
slug: dude-canvas-redesign
status: defined
spec_path: .dude/specs/089-dude-canvas-redesign/spec.md
work_intent: explore
work_domain: design
---

# Idea: Dude Canvas Redesign

## Idea

At 2026-10-29T12:52:47.779Z, the user wrote:

> a note, I'm not statisfied wit the current UI, however for the current features shoul I focus on the concepts rather that UI , i owuld tha be a fair statemett?

Dude agreed and recommended splitting 067: 067 would keep the concepts and change no screens, its Canvas parts would move to a later UI feature along with the user's UI concerns, and 087 would wait for that feature too.

At 2026-10-29T12:56:40.960Z, the user replied:

> split 067

At 2026-12-07T02:05:06Z, the user wrote:

> look at this mockup, infer the  styles/visual elements  and generate a mockup equivalent for  Dude
>
> here is the mockup /Users/eg/work/Zoob/zoob-wireframes-v12.html

A few minutes later (exact time not recorded), the user added:

> and I mean the UI style/element/styles evreything visual related, I'd like to see how Dude Canvas would look

Dude produced round 1 of a Zoob-style Canvas mock.

At 2026-12-08T03:39:58Z, the user wrote:

> do an adversarial but constructive critique. Then using your knowldge find ways to improve it .  turn this effor in the Feature 089, so keep the mockups and anything useful as part of the brainstorming

At 2026-12-08T12:41:43Z, the user wrote:

> v2 resembles more the current  ui which I despise. I need you to offer a new fresh approach to the UI. Look again to the dudes features. Analyze them. See how can we represent those in a UI. Where should it go? Choose a fresh approach. Allow the use of themes like the GitHub app for example. We are tied to single theme right now but we don't offer how to change those think about the fonts the colors what visual design system do we have and themes now we have strata and clear line but i don't know which one is applied to the current dude but i don't like it

At 2026-12-09T04:11:21Z, the user attached a GHCapp screenshot and wrote:

> Overall round 3 is step forward, here are some observations. 
>
> - I prefer  three rails style , I'm providing with the code and screenshot of a mockup resembling the github app that is of my like  use it for inspiration.
> - see this code under `/Users/eg/work/myGHCapp` and screenshot as an example 
> - also I prefer the visual style shown in that mockup I'm providing  is of my preference 
> -  the use of the  colors, as shown in  round 3 are also good,  I like it 
> - avoide typical vibe code styles ( do some research on visual vibe coded patterns 
> - For the workbench , epics, features,Tasks see this mockup on as inspiration, as we're looking to redesign it as well mockup `/Users/eg/Downloads/proto/dude-workbench-prototype-v2.html`

At 2026-12-09T14:17:53Z, the user wrote:

> do a. adversarial constructive review the user experience of the mokup , identlfy improvements, make sure to represent the use cases, scenarios, etx

Dude ran an independent Reviewer UX and 14-scenario audit of Round 4 (rejected with 13 shipped-capability regressions and 9 major UX findings) and a Spec Lead scenario-to-UX improvement blueprint, then asked four open questions.

At 2026-12-09T16:54:13Z, the user replied:

> - I don't recall the first silce that you are refering to.. Chat should be seconday, last option and maybe  complementary. the whole idea is to provide abstraction via user interface, So the user does not need to remember every command. So the Copy option defeats the purpose 
> - 'd like to adopt the concepts or capabilities options, to "group" or abstract the work in a logical way as Dude supports it currently there is not support in the tha canvas .  
> - I don't like the "Needs you" label come up with a label
> - Use visual elements whenever helps the user to quickly understand the content. For example, when indicating progress, you could do maybe a timeline with different states of what a computer now. Use diagrams whenever it helps, or visual representations per se, when helps the user to understand a process.

At 2026-12-09T20:44:35Z, the user wrote:

> ok, you are sending me lots of info and need you to break it down on what I need you to follow on. 
>
> so please 
>  Human-facing Writing
>
> instructions
>
>
> Inbox feels right. Now, when the agents needs input form the user, and please mark this as to be split for later into it's own feature , we will use https://github.com/a2ui-project/a2ui so the user does not have to type much of the answer, for example If the agent needs something, we'll provide options to the user in a UI manner. For example, a checkbox or a combo box or other selections. So the user does not have to type much back. If the user wants to provide a text answer, that's okay. but the default would be agent will provide the users with the options so they can just choose and click a button and that'll be all
>
>
> I'm clarifying this because the UI needs to provide the space for the options or whatever UI element is needed to be provided to the user needs space. Right now it's just a big text box for the user to write on. So that should change somehow.

At 2026-12-09T21:50:56Z, the user attached a screenshot of the four-box Inbox stepper (Pending -> Sent -> Accepted -> Applied) and wrote:

> 1. the flow in the screenshot is always the same and some steps invisible to the user. in other words is redudant 
> 2. theme light, clearline
> 3. full colors and theme, so it will feel natural extension of the github app itself
> 4. fold it into a  drawer
> 5. system/host fonts
>
> I see Epics associated only wiht beads, that should not be the case. It should an option in either beads or lightweight excecution ( no beads) s

At 2026-12-10T14:45:22Z, the user attached three screenshots (Workbench dependency diagram annotated "There is nothing 'above'", Inbox annotated around the Why/What cards, and the old single-textbox New work screen) and wrote:

> in the workbench the dependencies mentions above, but postional speaking, there is nothing vertically above
>
> - For visual elements, are you using mermaid diagrams? if so, use https://github.com/obsidianmd/pele see how to add it to the app https://pele.run/#install-title and the many types of supported diagrams https://pele.run/compatibility 
> - in the inbox the blocks of Why , What sound very AI slopp, remove them ( see anotated screenshot)
> - New work, is lacking. Dude support few type of new work. These should be represented  via UI, for example, Github issues, should retrieve the isses or provide a search ( get some ideas from the Github app ) the point is, the user could locate the issue visually and click on it. Remove friction,, make it easy forthe user. Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen? Bugs or things that are not working correctly ( things like `dude flag`), not in github?, review dude's feauture and how represent them.. spin out subagents as needed when needed to cover these needs . Also in new work when brainstorming the user provide existing notes, markdown screenshots, all that is missing, there is no way for the user to provide context on their request
> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these can be deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple, the implementation cluld take inspiration from the previois macos launcher app for example https://launchosapp.com  in the case of Dude the user clocks on the left rail icon, and in hte middle rails is presented with a grid of icons with a corresponding label and in the right rail a descripton of the "app" . you could suggest a name for this feature, exmple, apps/extensions/companions..
> - some of the things described deserved their own feature and you should split them, we are adding them here so we can "see" a prototype of how they would look and fit in the mockup
> - we wll continue the brainstorming sesssion reviewing other parts of the app later. for now work on these, make sur to capture the details in the brainstorm secstion so we don't lose indeas and inspiration on things to implement

At 2026-12-10T20:36:00Z, the user attached an annotated screenshot showing `Work`, `Apps`, and `Installed apps` in the left rail and wrote:

> - Work should have a chevron allowing it expand/contract the seccion
> - Team & knowledge should also be collapsable ( like a github app section, see previous sample app mockup)
> - apps should be it's own section at the same level as work and expadable
> - installed apps should be listed under apps 
> - Inbox section shoul resemble sor of email client, unread notification in bold to differenciate them from the read ones

At 2026-12-11T01:03:27Z, the user attached a screenshot of `089 Dude Canvas Redesign` showing the previous single-page feature layout and wrote:

> - when  opening a mockup for  review  for anotate the mockup  should preservre same behavior as it's now, ( floating toolbar...etc ) 
> - could you do a review  of the logic organization for a given feaure  ( see screenshot as an example) it feels little dissorienting,  propose an easier to understand design (It's not about removing, but make it simple and clear to understand the process, where we are, what's next, and everything else. If you could, add also a Kanban board, if it needs to be breaks down in more than one screen that's fine
> -

Later (exact time not recorded in transcript), the user wrote:

> often when I'm presented with a mockup it's an HTML file which it has some functionality right resembling the real thing so what happened with the mockup and the review is it's presented to me as a static HTML so I can annotate it but I cannot interact with the mockup itself I would like you to maybe add a button in the toolbar so maybe resembling a play button like in music or something that when I play it and I interact with the mockup I am in the live stage where I can click buttons open things and so on so when I get to the part where I want to anottate it up I put some sort of   "pause" ,  so I can annotate it using the toolbar annotation tools. Is that even possible? Ask me any question that you might have.

At 2026-12-11T01:49:52Z (2026-12-10T20:49:52-05:00), the user replied:

> 1. default to play
> 2. let you collect multiple paused snapshots (Screen A + Screen B) and send them together in one review report
> 3. split

At 2026-12-11T02:35:03Z (2026-12-10T21:35:03.318-05:00), the user attached an annotated screenshot showing `Peers >` directly under `Team & knowledge >` on the left rail and wrote:

> - Aceptable the mockup design review. if any change is needed we will tackle later
> - Add another top level section on the left rail dedicated for agent to agent collaboration. This section we can call it peers. I have provided a screenshot annotated. There you're going to probably want to add a plus sign somehow to indicate that you would like to peer with another dude to share or work or collaborate with that other dude through the network or locally and that will expand the agent to agent collaboration features that we have in the future so we're representing now the ui where it's going to be how it's going to start looking up take a look to the agent to agent collaboration features already implemented see if there are things that we should take into consideration, for example, how to pair another dude with another dude, and probably the UI that needs to happen for that, so we can start materializing and giving shape to that feature.

## Open Questions

For definition; no answer is needed to capture this idea.

1. What about the current Canvas UI does not work for you, and on which screens?
   Answer: At 2026-12-08T12:41:43Z, the user wrote "v2 resembles more the current  ui which I despise." and "We are tied to single theme right now but we don't offer how to change those"
2. Should the redesign keep 052's approved desktop workspace as its baseline and change parts of it, or start from a new direction? Either way, the Canvas continuity guardrail requires showing layout and navigation departures from that baseline and getting your explicit approval.
   Answer: At 2026-12-08T12:41:43Z, the user wrote "I need you to offer a new fresh approach to the UI." and "Choose a fresh approach."
3. Should the first slice show the kind of work, stage, and progress that moved from 067, or should that wait until the overall direction is settled?
   Answer:

4. Do you need several records open at once, as round 1's record tabs and side preview allow, or is round 2's single Working on record with a quick return to Overview enough?
   Answer:
5. Which Zoob qualities must the redesign keep: the warm paper palette, raspberry accent, compact density, pane structure, or all of them? When Follow GitHub app theme is on, are the app's own colors and fonts acceptable in place of Zoob's palette and type?
   Answer:
6. Which density should the redesign target by default: Zoob's compact 13px text with 28px controls, or Fluent-sized 14px text with 32px controls?
   Answer:

7. For the first usable redesign, is Copy command acceptable for now, or must Define and Continue work inside Canvas through a new send-to-session capability?
   Answer: At 2026-12-09T16:54:13Z, the user wrote "Chat should be seconday, last option and maybe  complementary. the whole idea is to provide abstraction via user interface, So the user does not need to remember every command. So the Copy option defeats the purpose"
8. Should "GitHub app" follow the app's full colors and fonts, or only its light or dark tone?
   Answer: At 2026-12-09T21:50:56Z, the user wrote "full colors and theme, so it will feel natural extension of the github app itself"
9. Which theme should be the default: Dude, Strata, or Clearline?
   Answer: At 2026-12-09T21:50:56Z, the user wrote "theme light, clearline"

10. At about 750-900px, should navigation stay docked even if work columns disappear, including Owner and Priority in the Workbench v2 proposal, or fold into a drawer as in GHCapp?
   Answer: At 2026-12-09T21:50:56Z, the user wrote "fold it into a  drawer"
11. Should Workbench v2 remain presentation inspiration, or should we pursue its different product model: tracked epics and bugs, owners, priority, severity, triage, and people editing tracked work?
   Answer:

12. Does "Inbox" work as the replacement label for "Needs you", or do you prefer one of the alternatives (Requests, Decisions, Checkpoints)?
   Answer: At 2026-12-09T20:44:35Z, the user wrote "Inbox feels right."
13. For fonts in Canvas themes, should Canvas stick to Theme vs System font pairs with honest fallback reporting, or bundle custom font files (Inter, JetBrains Mono, Atkinson Hyperlegible, Noto Sans Mono)?
   Answer: At 2026-12-09T21:50:56Z, the user wrote "system/host fonts"
14. Which name fits the pack mini-apps launcher best: Apps, Extensions, or Companions?
   Answer:

## Assumptions

No additional user assumptions supplied.

<!-- dude:managed:start -->
## Defined outcome

Defined at `.dude/specs/089-dude-canvas-redesign/spec.md` (`work_type: design`, `design_status: proposed`, `preview_path: .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`), with technical design in `plan.md` and canonical task units in `tasks.md`. Phase 1 aligns the canonical mock strictly to this feature's eight in-scope surfaces, removes the seven split-out future prototypes to satisfy Functional Realism, passes independent review, and requires explicit user approval of both the exact mock and departures from 052's baseline before any product UI source changes.

## Intent And Scope

Rework the Canvas UI that the user is not satisfied with, and present 067's concepts in Canvas: the kind of work Dude records for each item (its classification), the shared stage rule, and the read-only progress report. The user rejected round 2's reskin for resembling today's UI and asked for a fresh approach, including themes, fonts, and colors. The latest request also names the Workbench for redesign.

Round 5, revision 8 is the current unapproved brainstorm candidate. The three-pane workspace keeps work in the center and provides direct session actions, with chat secondary. The default is Clearline light with system/host fonts; when Canvas follows the GitHub app, it uses the app's full theme, including its colors and fonts. Below 1080px, navigation folds into a drawer.

Revision 8 adds a top-level collapsible `Peers` Agent-to-Agent (A2A) rail section directly below `Team & knowledge`, with a `+` pairing trigger, `Peers` overview, peer detail view, and a 4-step `Pair with a Dude` wizard grounded in Dude's implemented A2A engine. Earlier Round 5 additions stay intact: revision 7's interactive Play / Pause and multi-snapshot Review (found acceptable by the user during brainstorm review, with any follow-up changes deferred); revision 6's five-tab feature workspace (Overview, Tasks with an in-feature Kanban board alongside Checklist and Flow, Spec & Plan, Design, and Activity) with a single-active clickable lifecycle timeline, unified Status & Next step card, and preserved Review floating toolbar; collapsible `Work`, `Apps` (with installed pack apps listed underneath), and `Team & knowledge` sidebar sections; the email-client Inbox list with Why/What cards removed and space reserved for structured agent controls; the `Follows` Workbench dependency heading; `obsidianmd/pele` Mermaid source disclosures; the 4-mode `New work` intake; and the LaunchOS-inspired `Apps` launcher with a `writing`-pack Prose Polisher drag-and-drop prototype. Several prototyped capabilities, including interactive Play / Pause Review and the Peers A2A UI, are tracked below as split-out candidates.

Rounds 1-4 remain history. An independent UX audit rejected round 4 for 13 shipped-capability regressions and led to the round-5 UX blueprint. The current mock, layout departures, and open choices still need the user's decisions; Reviewer approval to show a brainstorm candidate grants no design approval or implementation authority.

With the split the user chose, 067 keeps those concepts and changes no screens, so the user will not see most of 067's concept changes until this idea shows them in Canvas. These Canvas parts move here from 067:

- Neutral work-item wording in place of idea and feature labels
- Capture form copy and status messages
- Quiet classification words in the work list and details
- The stage and progress report shown in the work list and details
- Waiting for you, based on the Canvas request feed
- 067's design gate and its continuity list of existing workspace parts to keep

067's re-definition records the exact requirement IDs that moved.

## Transfer From 067

`.dude/specs/067-work-type-presentation/design/pre-split-spec.md` and `.dude/specs/067-work-type-presentation/design/pre-split-plan.md` keep 067's spec and plan word for word as they stood before the split. Together they are the complete record of what moved here, including every moved requirement, plan section, and acceptance check. 067's spec lists the moved IDs and maps the removed plan sections under Moved To 089.

The obligations below come from that pre-split definition and cover what the six bullets above leave out. They are inherited obligations, not an approved design: no mock, wording, or layout among them is approved, and this idea's definition revisits each one alongside the open questions above. Question 2 decides the baseline they apply to, and question 3 decides whether the first slice carries them. Each group names the pre-split IDs it carries, and some bullets add checks from the pre-split plan.

Wording and guidance (FR-001 to FR-003):

- Use neutral work-item wording in capture entry points and actions, the work list, and details, and never call an item an idea or a feature because of its lifecycle state.
- Show mockup and Review guidance only when the item's definition records the design workflow or a current preview request exists for it. When Canvas cannot read all current requests, say that it cannot confirm whether a preview request is waiting, never that none is.

Classification (FR-007 in part, FR-035 to FR-037, SC-009, and the Canvas parts of SC-005 and SC-007):

- Show a recorded classification only as quiet plain words near the title, such as Fix · Code, never as labeled fields. Keep the recorded values available beside the words, so a later reader such as 087 never has to parse the words.
- Show nothing for an unrecorded or unrecognized value: no Not set, Other, Unrecognized, or Unavailable text, no warning or warning styling, and no instruction to set, confirm, or change it. Offer no classification control. After the user corrects a value in chat, the list and details show the new words on their next read.
- Classification never replaces or hides the title, captured description, stage, next step, current requests, or progress. Unavailable describes only a record, request source, or run evidence that could not be read, never an unrecorded classification.

Stage, report, and requests (SC-001 and the Canvas parts of FR-019, FR-023 to FR-025, FR-029, FR-030, and SC-006):

- Show the same stage in the list and details, from 067's shared stage rule, in place of today's stage words such as Idea, Verified, and Completed without a package. Dependency and order notes stay beside the stage and never change it.
- A record that cannot be read shows its stage and progress as unavailable and says nothing about its classification.
- Details show exactly the report Dude assembles for the item on screen, never one left over from an earlier read or another item, and add no phase, checkpoint, gate, waiting state, live-activity claim, or percentage of their own. Parts with nothing recorded go into one plain sentence.
- Show Waiting for you, with the request's kind and owner, only for a current request for the user's response about this exact item, whether its owner marks it blocking or advisory. Its source is the live request feed, never a file. It adds no required gate or blocker, leaves the stage unchanged, and is answered only through the existing Respond to request entry, which agrees with it for the same requests. Design approval stays the only required gate.
- When the request source is unavailable or partial, say so with the reason, never None or an empty list. A blank answer slot, history, or inventory never shows that anyone is waiting.

Capture (FR-012 to FR-014, FR-016, the Canvas part of FR-015, SC-003, and VSC-005):

- The form asks only for the description and offers Submit, Save, and Cancel. Submit saves it and continues brainstorming in chat, Save keeps it for later and starts nothing else, and Cancel returns to Needs you and keeps the draft. It has no intent or domain field, category choice, hidden required value, classification confirmation, or text explaining categories.
- A capture carries the user's literal text unchanged, and the Submit or Save choice, through sending, delivery, and the owner's read-back. It carries no classification.
- Show Saved only after Dude confirms the capture and Canvas reads the saved item back. Then name the saved item and show any note from the owner, with no classification result or comparison. If the read-back fails, do not show Saved. When the capture matched an existing item, report Saved for the item the read-back names and keep that item's recorded classification.
- When a capture cannot be sent, keep the draft and say why in plain words, with the next step. Name the first condition that applies, in this order: no connection, an unfinished import, a pending request in Needs you, which the user is asked to finish first, an earlier capture not yet confirmed, then a busy session. Keep that notice linked to the disabled Submit and Save buttons for assistive technology. Never send the capture later without the user's action. After a failure known to be unsent, send the same text again only when the user acts, and let the user edit it first.
- Never resend a capture after uncertain delivery. Keep the draft until the owner reconciles the capture.
- During Submit's brainstorm, Dude may ask one plain-language question when the outcome, scope, or route is unclear, never one only to classify. Save asks nothing.
- Capture messages avoid internal terms such as joined agent, owner, receipt, unfiled, reconcile, and metadata. The Needs you action that keeps a request's text for later, today Save as idea, says that it neither answers the request nor gives permission.

Continuity, approval, and checks (FR-033, FR-034, SC-008, VSC-001 to VSC-004, and the Canvas part of SC-010):

- Keep 067's continuity list and navigation's current destinations and order unless the user approves a departure, as the Canvas continuity guardrail requires. The list is 052's desktop workspace; 062's single search with Working on and Clear, the expandable rail, the compact list below 620px of list width, and the docked task detail at 1080px and wider; 057's capture and response behavior; and 085's ordinary and app-following light and dark appearance.
- Record the user's explicit approval of the exact mock before any UI source change or implementation-task derivation.
- At 1440x900, at 768x900, and with list content narrower than 620px, every row shows its number, title, stage, progress, and any classification words without a new column, clipped text, or page-wide horizontal scrolling, and its accessible name includes the same facts. Content reflows at 200% zoom, and below 1080px the task detail stays in the page flow.
- Text and essential controls meet WCAG 2.2 AA in ordinary and app-following light and dark, meaning never depends on color alone, and keyboard focus and accessible names cover every new element. The built screens match the approved mock.
- Run the complete automated interaction checks before any human check in the host. Then, in an installed project, capture one clearly described defect with Submit and one vague description with Save: only the first gets a classification, and Dude asks no question only to classify either one.
- Describe the new wording, classification words, stage meanings and the changed stage words, report, and capture messages in the Canvas documentation, and add the new checks to Canvas maintainer acceptance.

The pre-split plan also records how 067 meant to build these parts, including the UI rebuild, its legal file, and the hash pins. That is reference input for this idea's definition, which makes its own technical choices.

## Design History

067's round 1 to round 3 mocks, their preserved variants, and their verification stay under `.dude/specs/067-work-type-presentation/design/` as reference input. Round 3, the canonical mock at `.dude/specs/067-work-type-presentation/design/work-type-presentation.html`, is `proposed`, not approved, and nothing in that folder is approved for this idea. It renders 067's proposal inside today's Canvas workspace, and the user's editor had it open when they wrote the first message above. Because the user is not satisfied with the current UI, these mocks are inputs, not a baseline.

The later mocks and reviews are recorded in [Zoob v12 Visual Exploration](#zoob-v12-visual-exploration).

## Zoob v12 Visual Exploration

These are brainstorm-stage proposals, not product source. Neither round is approved, no definition or design package exists for this idea, and neither round answers questions 1-6. Approval of an exact mock revision must go through the design workflow after definition.

The user rejected round 2 on 2026-12-08 for resembling today's UI. Round 3 followed; these earlier rounds remain history.

### Mockups and source records

The mockups remain outside the repository in the coordinator's session folder, `/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/`. Paths below are relative to that folder. Idea 027 cites its out-of-repository prototype the same way, under Scratch evidence in `.dude/ideas/027-backlog-report-usability.md`.

- Round 1: `dude-canvas-zoob/dude-canvas-zoob-v1.html`, 239,551 bytes, SHA-256 `87c7d0419e2faf798b2f7662d00ff9e3d94bb6349b25a5947da9e0e216988479`. Its 19 screenshots are in `dude-canvas-zoob/screenshots/`.
- Round 2: `dude-canvas-zoob/dude-canvas-zoob-v2.html`, 278,590 bytes, SHA-256 `e7b76967c05d81491e29596d53c790409f92b4d8ec790dea890366b97d6333b5`. Its 42 screenshots are in `dude-canvas-zoob/screenshots-v2/`.

The supporting records in `dude-canvas-zoob/` are `v1-builder-report.md`, `v1-critique-rubber-duck.md`, `v2-builder-report.md`, and `v2-rereview-rubber-duck.md`. The data snapshot was read through Canvas's own projection code on 2026-12-07; `dude-data/` holds `canvas-inventory.md` and the JSON snapshots. The reference prototype is the user's local `/Users/eg/work/Zoob/zoob-wireframes-v12.html`.

At first definition, preserve these rounds alongside round 3 as described in [Round 3: Fresh Direction](#round-3-fresh-direction). Copying a mock grants no design approval; the record below preserves the findings if the session files are lost.

### Visual language

Both rounds explore Zoob v12's warm page and surface layering, raspberry accent, 13px Segoe/system type with monospace identities, ruled panes, outline chips, a 2px selection edge, and small stroke icons. They make two accessibility corrections to the reference:

- Raise dark muted text from `#919191` to `#aaaaaa`. Zoob's original measures 4.05:1 on its elevated surface, 4.31:1 on its soft surface, and 3.33:1 on its selected surface, below WCAG AA for normal text.
- Use the accent for links. Zoob's link blue, `#0078d4`, measures 4.13:1 on the warm page.

These corrections do not establish full contrast compliance; round 2's search highlights still fail, as the re-review records below.

### Round 1: a workbench

Round 1 combines a centered title-bar finder and command palette, record tabs, breadcrumbs, a destination sidebar, a tabbed right panel, a status bar, and single-click preview in Overview. It uses real data: 104 records comprising 87 completed defined features, 6 resolved ideas, and 11 draft ideas, with Now reads for 089 and 097 and 20 catalog packs.

The Rubber Duck rejected it as approval-ready:

- Blockers: the palette traps Tab in its result categories, leaving scope controls unreachable, and caps the full list at 99 of 104 results. The header cannot reflow at 200% zoom in a 560px panel, equivalent to 280x450 CSS pixels.
- Major navigation issues: too many panes leave too little space for the host panel's main content; tabs, preview selection, and several searches compete; single-click results disappear below the visible list under 1080px.
- Other majors: every Needs you form is expanded at once; the narrow Review inspector separates geometry editing from the artifact; failure states are missing; host-following appearance is not designed; slugs truncate titles.
- Minors: raspberry carries too many meanings, and the Fluent density mapping understates the overrides needed.

### Round 2: one working context

Round 2 applies Zoob's visual language to the approved 052/062 single-context workspace, with the unapproved departures listed below. It restores 062's expandable labeled rail and limits the command bar to the rail toggle, finder, and Refresh. There is one Working on selection, one click opens Now, and Back to Overview restores scope, scroll, and row focus.

Now keeps a docked evidence column when space permits. At narrow widths, task detail opens inline under its task, takes focus, and returns focus to the task when closed. Needs you uses a list and detail view with one form at a time and drafts kept per request. Review shows a real scaled Overview artifact with a docked inspector when wide and an overlay when narrow. Settings keeps operations in the details pane.

Mock-only switches, outside the proposed product UI, compare four appearances: Dude light and dark, plus the GitHub app light and dark themes observed in 085, with a simulated host frame. They also compare Zoob compact density (13px text, 28px controls) with a Fluent comfortable target (14px text, 32px controls), today's wording with provisional 089 wording, and ten failure states.

The 089 wording switch uses 067's pre-split stage rule and round-3 classification words: 095 and 096 show "New · Code", and 097 shows "Maintenance · Code". Waiting for you appears only for exact-item requests. This switch is illustrative and approves no concepts or wording.

Requests, work-in-progress states, and Review content are illustrative. Full Now reads exist only for 089 and 097; several service actions show labeled mock notes instead of production dialogs. Builder check reports concern these mocks, not current product verification.

### Departures requiring approval

C1-C8 identify round 2's departures from current Canvas. The re-review's recommendations are not user approval.

| Departure | Re-review judgment | Reason or required change |
| --- | --- | --- |
| C1: Untitled command bar | Recommend | The host already supplies "Dude"; the VS Code panel-view convention avoids duplicate branding in a constrained panel. |
| C2: One Find work search dialog | Recommend with change | GitHub-style header search gives one search surface, but opening a result must reveal its destination, including narrow pack details. |
| C3: Proposed `/` shortcut | Recommend with change | WCAG 2.1.4 requires an off, remap, or focus-only option; text-field exceptions are insufficient. Check conflicts in the real host separately. |
| C4: Overview keeps its position | Recommend | GitHub issue-list and Outlook return-to-list conventions fit the preserved scope, scroll, and row focus. |
| C5: Needs you master-detail | Recommend | Outlook's reading-pane and Fluent list-detail conventions keep one form active, with request-bound drafts and identity. |
| C6: Neutral rail count, including advisory requests | Recommend | Follow the GitHub Counter convention and keep the accessible blocking/advisory breakdown. |
| C7: Docked Review inspector | Recommend with change | Fluent inline/overlay drawers fit, but the artifact area and tools must remain usable at narrow sizes. |
| C8: State shown beside content | Recommend with change | Fluent inline MessageBar feedback fits; apply uncertainty consistently to headlines, retained facts, and claims that no request is waiting. |

### Re-review verdict and remaining fixes

The Rubber Duck judged round 2 suitable as this idea's brainstorm-stage candidate but rejected it for design approval until these findings are fixed:

- B1: Keep a usable Review artifact area at 280x450 in both densities. The artifact currently starts below the footer, and its horizontal toolbar exceeds the available width.
- M1: Show work before help text in narrow Overview and bound the persistent selected identity. Keep the full title in Now and its accessible name.
- M2: Make search highlights and faded counts meet contrast requirements, including selected, hover, and opacity combinations.
- M3: Make headline, report, and request uncertainty agree. An unavailable read must not produce a Completed headline, and partial request coverage must not claim nothing is waiting.
- M4: Give the `/` shortcut an accessibility escape: remove the global binding, restrict it to finder focus, or provide an off/remap option.

Two minors remain: comfortable density is not yet consistently Fluent-sized in button typography and tab heights, and narrow pack-search results select a pack without revealing its details. The re-review did not check the real host or run a screen reader.

### Round 1 versus round 2

The re-review found round 1 better only for several open records and in-list preview, with no established use case for those capabilities in this side panel. Round 2 has fewer competing concepts. The recommendation is to keep round 1's ruled surfaces, monospace identities, and outline chips; retain tabs or a wide preview only if the user identifies actual cross-record comparison work. Question 4 asks about that need without deciding question 2's baseline.

### Implementation notes for definition

For later planning, comfortable density maps directly to Fluent v9 sizes. Compact needs one central set of overrides: Button and Input at 28px, Table rows at 26px, and TabList at 28px. Host-following should reuse the existing `src/extensions/dude/frontend/theme.js` adapter.

### Defects found in today's Canvas

The builder reported these separate bounded fixes. They are candidates for separate capture, not redesign scope:

1. Now's activity text drops task keys and checkbox glyphs, producing sentences such as "all 3 tasks are ." and "task settled to by autonomous Work".
2. The open-question counter counts only lines ending in "?". At the exploration snapshot, this idea showed 2 open questions instead of 3 because question 2 ends with "approval.".
3. Request owner labels cannot contain spaces, so "Spec Lead" appears as `dude-spec-lead`.

### Host-only checks still needed

Check shortcut conflicts in the GitHub app, the look and behavior inside its real host panel, and any host theme beyond the 085 observation. Complete the automated user-observable interaction checks before asking for human host validation, as the guardrail requires.

## Round 3: Fresh Direction

Round 3 is an unapproved brainstorm mock built from `round-3-concept-plan-r2.md`. The concept critique concerned r1, before the build; the built round-3 mock has not had an independent review.

The user's 2026-12-09 message calls it a step forward; round 4 builds on its colors.

### Today's visual system and the corrected purpose

Today's Canvas uses Fluent 2, Microsoft's design system, through Fluent UI React v9's stock `webLightTheme` and `webDarkTheme`, with only darker control strokes. Its only appearance choice is 085's "Follow GitHub app theme" switch. Strata and Clearline are optional packs for styling surfaces a project builds; neither styles today's Canvas. The comparison at `.dude/specs/052-dude-canvas-ui/design/now-visual-system-comparison.html` considered all three and chose Fluent because it also supplied React components.

The coordinator's r1 concept said "chat is where you tell Dude what to do". The Rubber Duck rejected that framing because it contradicted 052's accepted product direction: "It was never meant to be just a dashboard." The critique also rejected overclaims about live activity, shipping, unsupported dates, and review verdicts. The coordinator accepted every finding, two in part: retain dates explicitly recorded in logs, and retain three product themes while leaving Paper and Fluent Classic for comparison.

r2 makes Canvas the task-specific action layer over the active Dude session. Chat remains the fallback for unsupported, novel, or ambiguous work. Controls show the exact command they would send, and results use components suited to the job.

### Dude features and their proposed UI

The feature inventory found that today's Canvas covers only part of Dude. Round 3 adds or makes these areas more visible:

| Dude feature | Round-3 representation and limit |
| --- | --- |
| Work and Ship | A recorded journey, task counts, governing lane and source, distinct blocker reasons and routes, and a Next move. Ship means advancing through remaining lifecycle stages, not deployment; Completed establishes no verification, review, or release. |
| Specialists, skills, and packs | Team is one catalog: Specialists 19, Skills 38, and Packs 20, with the existing pack actions. Dude appears first as Coordinator. The roster shows availability, never assignment or live activity. |
| Memory | Team also has Memory 69: read-only guardrails, decisions, lessons, and context. "Ask Dude to change this" is a proposed command action, not an editor. |
| Specs and plans | Bounded readable excerpts in the item's artifact disclosures. These are new reads, as are agent, skill, and memory reads. |
| Review results | Recorded review statements remain attributed reports, not inferred structured verdicts. Design Review opens in focus mode; annotations and explicit approval remain separate. |
| Themes | Appearance separates the source of colors and fonts, the Dude theme, mode, text size, and density. |

Deferred from this round: Agent2Agent (A2A), lint and self-check, the routing map in 087, editing memory or agents, universal search, and record tabs. Full history, agent-to-skill relationship inference, milestone reconstruction beyond recorded log lines, a board as the default, and character-key shortcuts are also deferred.

### Navigation and the item workspace

- Work is home. The destinations are Work, Needs you with its count, and Team; Settings is behind a gear, and "+" opens Capture. A labelled tab bar when wide becomes a labelled section menu when narrow. There is no rail.
- Work starts with an attention line, then work cards grouped by Captured, Defined, In progress, and Blocked. The snapshot has 11 captured items, with Completed (87) and Closed (6) in separate collapsed sections. Number order means capture chronology only. Returning from an item restores filter, scroll, and focus; a board is optional, never the default.
- An item opens with identity and quiet recorded classification words; 089 reads "Exploration · Design". A journey strip shows dates only where logs record them, labelled "recorded". The Next move card follows, with a situation sentence and labelled actions showing exact commands, such as `@dude define dude-canvas-redesign`. Situation details and artifact disclosures follow; essential facts are not hidden in tabs.
- Needs you opens one response at a time, using question, choice, permission, and observation components as appropriate. Review focus mode gives the artifact the panel and returns to the request. Capture is a sheet with Brainstorm with Dude, Save for later, and Cancel, preserving existing meanings and the draft.

Sending commands is proposed, not available in today's Canvas. The action sheet offers Send (proposed), Copy command, and Cancel; the mock's Send never sends or invents a result. Copy command is the current bridge: it reports "Copied" only after clipboard success, and exposes selectable command text on failure. In the real-data snapshot, request coverage is unknown, so the mock cannot claim there are no requests. Busy-day requests and in-progress or blocked fixtures stay labelled illustrative.

### Appearance

The proposed precedence is:

1. Operating-system forced colors always win.
2. "Colors and fonts from: GitHub app" follows the app's full colors, fonts, and text size, preserving 085's behavior. Theme, Mode, Fonts, and Text size are disabled with a reason.
3. "Colors and fonts from: Dude theme" offers Theme (Dude, Strata, or Clearline) and Mode (Light, Dark, Match system, or Match GitHub app tone).
4. Text size offers 13, 14, or 16px; Density offers Comfortable or Compact. Fonts use the theme's faces or system faces, with unavailable faces disclosed.

Dude is the mock's proposed default: jade on cool stone, with light accent fill `#0E7A72`, light canvas `#E7EDEB`, and dark canvas `#0D1312`. The builder chose jade to differ from Fluent's gray-blue, Zoob's paper and raspberry, GitHub's blue and green, and the user's violet host. Type uses system faces at 14px with monospace numbers.

Strata uses its pigment palette, no shadows, 1px rules, and 4px control and card corners, with 8px reserved for sheets and dialogs. Clearline uses one blue focal accent and an 8-point grid. The proposal keeps Fluent v9 as the component layer and uses baked, validated Strata and Clearline copies, so core never reads an installed pack during generation or runtime. Paper (Zoob) and Fluent Classic (today's look) appear only on the comparison screen.

These are mock choices, not user decisions. Questions 7-9 ask whether Copy command is enough for the first slice, whether GitHub app should follow full colors and fonts or tone only, and which theme should be the default.

### Departures and the continuity conflict

Design notes C in `v3-builder-report.md` records these departures, with the convention and reason for each:

| ID | Departure requiring approval |
| --- | --- |
| C1 | No rail; labelled tabs or a section menu instead. |
| C2 | Work as home, grouped by stage. |
| C3 | The item workspace replaces Now. |
| C4 | Labelled actions that would send commands, a proposed capability. |
| C5 | Capture as a sheet, with Brainstorm with Dude, Save for later, and Cancel. |
| C6 | Team as a new destination. |
| C7 | A theme system instead of one switch. |
| C8 | Review in focus mode. |
| C9 | Friendlier copy with the same meanings. |

This direction departs from the Canvas continuity guardrail in `.dude/memory/guardrails.md`, which names 052's approved workspace as the baseline. Adopting it needs the user's explicit approval and an update to that guardrail. The request for a fresh direction is not approval of these departures or an exact mock. The guardrail is unchanged.

### Reported checks and remaining gaps

The coordinator matched the file hashes and viewed key screenshots. The builder reported the following results for the mock; they are not independent review or current product verification:

| Check | Builder-reported result |
| --- | --- |
| Flows | 107 of 107 checks passed, with no console errors. |
| 280x450 space budget | Work shows the attention line and two rows; an item shows its identity and the Next move sentence. |
| Overflow | 136 checks, 0 failures. |
| Large text and spacing | 60 checks, 0 failures. |
| Target size | 622 targets checked, 0 failures. |
| Focus not obscured | 36 views, 0 obscured focus stops. |
| Rendered-text contrast | 75,192 measurements across eight looks, 0 failures. |
| Forced colors | Emulated across 18 views. |

Known gaps:

- Send never sends. Agent, skill, memory, and spec/plan reads are additions to today's Canvas, not established product capabilities. Item reads exist only for 089, 094, and 097, and spec/plan excerpts only for 097.
- Inter, JetBrains Mono, Atkinson Hyperlegible, and Noto Sans Mono are not installed. Strata and Clearline use system fallbacks; their preferred-font geometry remains unverified.
- The GitHub app look uses 085's observed fixtures in a simulated host, never a live-app check. Forced colors were emulated, not checked in Windows high contrast.
- There has been no screen-reader pass; the builder used Chromium's accessibility tree. Clipboard failure was forced in the mock, and pack operations and management sections show mock notes rather than acting.

### Mockups and source records

Round-3 files remain outside the repository in `/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/dude-canvas-fresh/`. Paths below are relative to that folder; hashes are the recorded file identities.

- Mock: `dude-canvas-fresh-v3.html`, 508,600 bytes, SHA-256 `b6ff821fea0b5ac5b65671c5eaca03cec97c52375edaa21203283b8020968b47`.
- Screenshots: 44 PNGs in `screenshots/`, listed in `v3-builder-report.md`.
- Records: `round-3-concept-plan.md` (r1), `round-3-concept-plan-r2.md`, `concept-critique-rubber-duck.md`, `theme-schema.md`, and `v3-builder-report.md`.
- Data: `../dude-data/`, including `dude-feature-inventory.md`, `team-knowledge.json`, and `milestones.json` for recorded log dates.

| Theme file | SHA-256 |
| --- | --- |
| `themes/dude.json` | `7ad8c1374ecfae1b962650d05c60fdcc45961485ac80f8ed55fb461967f4fae2` |
| `themes/strata.json` | `71f48362cb35001ca4b9cea9007fdc08c09536d15a79fddb9d59cc4fe1d1f1d0` |
| `themes/clearline.json` | `491e87ec0bdae6a18d02e0d1b7ed698a950b7a8c94c70e7756fa162cbc2581fe` |
| `themes/github-app-observed.json` | `f3dce0b8c2be945ebe6587f290eaf4f138624be1347a5f6c736d565360e85c0f` |
| `themes/paper.json` | `91117303ffe4fec305e175c88bf2a8c9ab3b1e7a724a6ddf63a6ba1a954b06da` |
| `themes/fluent-classic.json` | `078d62555ea1dff3a89ee68f65c16907157b1baaaf7c159e8835cf9cec137000` |

At first definition, after the core package is published, copy the chosen round's mock, theme JSONs where present, screenshots, and builder/review records into `.dude/specs/089-dude-canvas-redesign/design/`. Keep rounds 1-3 as preserved variants with their screenshots and supporting records, including all four Zoob builder/review records and round 3's theme files, concept plans, critique, schema, and builder report. Then set `preview_path` through the design workflow. Copying grants no design approval; until then, the files remain session-local and could be lost.

## Round 4: Three-Pane Workspace

Revision 2 is preserved as history, not an approved design. A later independent Reviewer UX and 14-scenario audit rejected it with 13 shipped-capability regressions and 9 major UX findings; that audit and the Spec Lead's scenario-to-UX improvement blueprint led to round 5. The records below describe the outside-repository exploration and its reported checks, not fresh product verification.

### References and visual choices

GHCapp, the user's local UI-only Tauri and React reference at `/Users/eg/work/myGHCapp`, has a left app host, a center, and a right app host. It uses 1px dividers, hidden panes that take no width, pointer and keyboard resizing, docked-host maximize, and modal side drawers below 1080px. Its system fonts, 14px base text, 28px controls, 35px rows, 54px headers, 6/8/14px corners, tinted sidebar, and flat rows guide this round. Its light color tokens match the GitHub app colors observed in 085.

The research agent's `research-vibe-coded-ui.md` cites 21 sources, including Anthropic, OpenAI, Krebs, Desai, Impeccable, Linear, Primer, Apple HIG, Fluent 2, VS Code, and GitHub Desktop. It ends with 25 testable builder rules. Common tells include gradients, glows, glass, default web fonts, purple or dark-neon palettes, card soup, stat and icon tiles, emoji and sparkles, colored stripes, overused pills/badges/eyebrows, centered heroes, heavy shadows, fake metrics, low-contrast gray, uppercase labels, marketing copy, terminal styling, and decorative motion. The report cautions that marketing-page advice can harm a dense side panel and that bright jade on near-black falls into a flagged cluster. The brief follows GHCapp's density and corners where they differ from the research.

Round 4 keeps round 3's action-layer purpose, exact command disclosure, working Copy fallback, capture/request/Review meanings, and appearance model. Send stays proposed. It removes the work-card grid, centered dashboard islands, nested rounded containers, manufactured hierarchy, monogram avatars, decorative progress rings and dot journeys, colored stripes, repeated dashed chips, and terminal prompts. The revisions also reduce repeated process explanations and put raw execution-log text behind disclosures.

### Workspace

- Navigator: New idea, Workbench, Needs you, and Team; collapsible shortcut groups; connection and record-read time in the footer. Captured starts collapsed and keeps the user's expansion choice.
- Workbench: a keyboard tree grid of records, phases, and tasks, covering all 104 records and 443 tasks, with one filter across the full list. Board has an explicit Open work or Selected item scope; Open work says no unfinished tasks are recorded. Triage says there are no separate bug records today.
- Inspector: Details, Activity, and Package tabs. Details shows What you asked for with "You wrote on..." provenance and "Dude's note" labels, Next, Situation with recorded dates, verbatim labelled Recorded completion notes, Where this item appears, and Stored as. Tasks retain their durable key and parent context.
- Compact layout: below 1080px both side panes become modal drawers, one at a time. A mock-only alternative keeps navigation docked from 720 to 1079px. Review uses a separate full-Canvas focus mode at every width, with return to its request; generic pane maximize is not built.

The Dude theme maps jade and cool stone onto GHCapp's roles: a Navigator surface, a calm Done check in secondary text, and status color only for Waiting for you and Blocked. Dark mode lifts off near-black and uses less saturated jade. System fonts and 6/8/14px corners follow GHCapp; rows and panes cast no shadows. Strata and Clearline remain selectable, and GitHub app (observed) light looks like GHCapp.

### Workbench models and authority

The user's `/Users/eg/Downloads/proto/dude-workbench-prototype-v2.html` models Beads issues as epic -> feature -> task, plus bugs, owners, P0-P4 priority, S1-S4 severity, triage, a board, structured completion evidence, and a Dude package link per feature. It includes Where this item appears and Stored as. Epic and feature status roll up and are never stored; only Dude marks work done, and the UI shows commands without running Dude.

Round 4 keeps Repository today and the illustrative Busy day on Dude's record -> phase -> task model and 067's stage rule. Workbench v2 proposal is a separately labelled scenario, including inside the Inspector, with read-only values and disabled editing. Its rollup is explicitly different: Done when all accepted work is done, In progress when any work is done or doing, otherwise Open; Blocked is not rolled up.

Adopting v2's product model is unresolved (question 11). Human editing of tracked work conflicts with coordinator-only authority in shared rule 1; user-maintained classification conflicts with 067's Classification Stays Internal correction. The prototype's triage checklist creates no Dude gate, and File a bug opens plain capture without assigning classification or creating a bug record. Presentation inspiration grants no new state-editing authority.

### Data corrections

- Lifecycle numbers are not unique: the snapshot contains three 089 records. Records are keyed by exact `ideaPath`; numbers show capture chronology only.
- The repository read found no `depends-on:` declarations. Under 094, a dependent feature is never automatically an epic, and dependencies are not parentage. No relationship UI is inferred from numbers or related topics.
- Round 3's "done" date for 097 came from a fallback. Round 4 dates feature completion only from feature-level `close:` events; 7 of 104 records have one in the parseable format. 097 has none; its last task settled Nov 30. Task-derived stage and recorded feature-close date remain separate.
- Read labels use the mock's fixed local zone, `America/New_York`: records Dec 6; tasks, activity, and events Dec 8. Recorded event dates and original UTC timestamps stay intact. Stored as describes Description as "your request and any brainstorm notes added by Dude", not wholly user-authored text.

### Review chain and reported checks

1. `round-4-plan.md` (r1) proposed the GHCapp shell in round 3's jade. The Rubber Duck rejected it for false hierarchy and an incomplete width/maximize contract, plus Find, Inspector content, evidence claims, hidden qualifications, and keyboard transitions. The coordinator checked 094, 067's stage rule, and GHCapp's maximize behavior, accepted every finding, and made `round-4-plan-r2.md` the builder brief.
2. FluentUI built rev0. The independent Rubber Duck build review rejected compact cross-links/focus (M1), breakpoint focus (M2), read-time labels (M3), and machine-first copy (M4). Its three minors covered compact targets, narrow Review, and process repetition.
3. A different reviser, Coder, produced revision 1. A fresh Rubber Duck re-review confirmed M1, M2, M4, and the minors resolved. M3 remained partial: later reads needed Dec 8 local labels. Description authorship also needed correction.
4. Revision 2 applied both factual fixes and changed Recent activity to a single-tab-stop grid using the WAI-ARIA Authoring Practices Guide pattern. The coordinator verified the two must-fix items in rendered output. This was not a new independent full-suite review or user approval.

Final harness results reported in `v4-revision-2.md`, not rerun for this refresh:

| Check | Reported revision-2 result |
| --- | --- |
| Layout | 344 states in each density; 0 overflow or clipping failures. |
| Targets | 0 WCAG 2.5.8 failures among 11,169 targets in each density. |
| Navigation and Review | Cross-links 62/62; transitions 18/18; Review 16/16. |
| Copy and provenance | Copy 22/22; dates 15/15; Stored as 5/5. |
| Activity and interaction | Recent activity 25/25; interaction 114/114. |
| Contrast and runtime | 0 contrast failures; 0 console errors. |

The anti-vibe checks report zero gradients, backdrop filters, uppercase transforms, nonzero letter-spacing, row/pane shadows, `transition: all`, and emoji, with at most one filled accent button per view. Saturated accent stays at or below 1.10% of any pane. Low-chroma selection fill reaches 8.66% and is documented separately as a neutral selection surface exempt from the 5% accent budget. Reviewers support keeping full-row selection; this is an explicit exception, not an unconditional pass against the original selection-inclusive rule.

### Departures and open decisions

Design notes C in `v4-builder-report.md` records ten departures and their conventions and reasons:

| Note | Departure |
| --- | --- |
| 1 | Three panes replace round 3's tabs and today's rail; connection and read time move to the Navigator footer. |
| 2 | Workbench's tree grid, Board, and Triage replace Overview and round 3's Work cards. |
| 3 | The tabbed Inspector replaces Now and round 3's item workspace, with Recent activity when nothing is selected. |
| 4 | Proposed labelled actions keep exact commands and Copy, without terminal decoration. |
| 5 | New idea returns as a center destination with GHCapp's composer. |
| 6 | Team uses plain rows; Knowledge stays inside it, and Memory stays read-only. |
| 7 | Review uses full-Canvas focus at every width. |
| 8 | The Dude theme is re-tuned for the shell; the broader appearance model stays. |
| 9 | Workbench v2 appears as a separate proposed model with disabled editing. |
| 10 | Task Pending becomes Open; stages use 067's vocabulary, and unknown request coverage stays visible. |

Round 4 is closer to 052's three-column workspace, but the Canvas continuity conflict remains. These departures and the exact mock need the user's approval through the design workflow; no guardrail has changed.

Question 10 asks whether persistent navigation is worth the lost work space. Docking at 900px leaves 659px; at 760px it leaves 519px and all 11 captured rows wrap. At 900px, the v2 proposal also loses Owner and Priority. Reviewers support drawers below 900px and consider docking from 900px a defensible option, not a chosen default.

Question 11 still asks whether to pursue v2's different product model. At the end of round 4, Copy command (Q7), GitHub app colors/fonts versus tone only (Q8), and the default theme (Q9) were unanswered. Q7 now records the user's rejection of Copy; Q8 and Q9 remain open, and liking round 3's colors does not explicitly choose a default theme.

### Remaining gaps

- No screen-reader pass, Windows contrast-theme run, touch or pen testing, or live-host check. Forced colors and accessibility semantics were checked through Chromium emulation and its accessibility tree.
- GHCapp and the mock fell back to macOS system fonts; Windows font geometry is unverified. The Recent activity grid's assistive-technology behavior remains untested.
- Send is still proposed. Save for later shows an illustrative acknowledgment without inventing a record. Workspace, Team, activity, and spec/plan reads shown by the mock are not all established Canvas capabilities.
- Saved layout, Back/Forward history, F6 pane cycling, and generic maximize remain outside this round. Layout state is in memory only.

### Mockups and source records

Round-4 files remain outside the repository in `/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/dude-canvas-r4/`. Paths below are relative to that folder. SHA-256 values are recorded file identities, not recomputed during this refresh.

| Mock | Bytes | SHA-256 |
| --- | --- | --- |
| `dude-canvas-r4.html` (revision 2) | 690,127 | `4824eff7bbd49ecd2128cef715ddef80fe5ee0f43369f607a940aeea7343ca24` |
| `dude-canvas-r4-rev0.html` (preserved) | 671,884 | `a94a7bb4c469b2f196658d95125b73874995cd3cbf79b50031f198b95099a8d0` |
| `dude-canvas-r4-rev1.html` (preserved) | 686,772 | `3136aca8694583f2cf47229c0bf95468e2a39212e678f680cd00144e1c4d2497` |

- Screenshots: `screenshots/` (53, rev0), `screenshots-rev1/` (58), and `screenshots-rev2/` (46 revision-2 captures). Revision 2 reuses unchanged earlier captures, so preserve all three folders.
- References: `ref/ghcapp-user-screenshot.png`, `ref/ghcapp-1440.png`, `ref/ghcapp-1000.png`, `ref/dude-workbench-prototype-v2.html`, `ref/workbench-v2-light-1440.png`, and `ref/workbench-v2-light-600.png`.
- Plans and research: `round-4-plan.md`, `round-4-plan-r2.md`, `plan-critique-rubber-duck.md`, and `research-vibe-coded-ui.md`.
- Build and review records: `v4-builder-report.md` (rev0), `build-review-rubber-duck.md`, `v4-revision-1.md`, `rereview-rubber-duck.md`, and `v4-revision-2.md`. Theme additions are documented in `theme-schema-r4.md`.
- Harness: `harness/`, including final `verify-results.json`. Data: `../dude-data/`, including `tasks-by-feature.json`, corrected `milestones.json`, `item-events-full.json`, and `recent-activity.json`.

| Theme file | SHA-256 |
| --- | --- |
| `themes/dude.json` | `37a98ca06c8412a89d014eea2ba5a9a6a85f651e56846fb203e1da9acedf90e7` |
| `themes/strata.json` | `4b318841015875c0a4e09aab2889af86a2ff00755b578724bd1e32abc2e7114e` |
| `themes/clearline.json` | `5ced6a1758245e19e4a00d26947a74f4e605881714a0927360b34b1a55a81357` |
| `themes/github-app-observed.json` | `ed0857f5d200f5ee86992c1abe0087663ccf1c19ac075b6805073ac04dca1462` |
| `themes/paper.json` | `07d2a48537f6495d4fc47adee04529d4a05d05e02d2e8f0089ebb339848e6b75` |
| `themes/fluent-classic.json` | `a22f64280adff8939a82656c172a80a943dfde568a7c975405480c5a1b2d6fbb` |

At first definition, after the core package is published, copy the chosen round's mock, its preserved revisions, themes, screenshots, references, and review records into `.dude/specs/089-dude-canvas-redesign/design/`. Keep rounds 1-4 as preserved variants with their supporting plans, research, schemas, and verification records. Then set `preview_path` through the design workflow. Copying grants no design approval; until then, these session-local files could be lost.

## Round 5: Direct-Action Workspace, Grouping, and Visual Diagrams

Revision 8 keeps GHCapp's flat rows and ruled panes, applies the user's choices for appearance, navigation, Inbox, and Epics, and adds a top-level `Peers` Agent-to-Agent (A2A) rail section and guided pairing UI on top of revision 7's interactive Play / Pause and multi-snapshot Review and revision 6's five-tab feature workspace, in-feature Kanban board, and preserved Review floating toolbar. It retains revision 5's collapsible sidebar sections and email-client Inbox list, plus revision 4's prototyped 4-mode `New work` intake, pack mini-apps launcher, and Mermaid source disclosures. The exact mock still needs user approval.

### User directives applied

1. **Direct UI actions.** The Copy-command crutch is gone; only a collapsed Session prompt disclosure exposes command text. Capture and artifact Import already use the joined session's `session.send({ prompt, mode: 'immediate' })` bridge, implemented as `current.send` in `src/extensions/dude/lib/needs-you.mjs:1508,1660`. Inbox responses and Review feedback also have shipped paths; pack operations and updates use their own handlers, not session sends. Define, Ship, Start/Continue work, Flag, Reopen, Keep brainstorming, Track in Beads, and Save memory update extend the bridge and need bounded Canvas-owner endpoints specified during definition. The mock simulates sends, read-back, and failure branches; it adds no production capability.
2. **Inbox.** The user confirmed Inbox as the replacement for Needs you (question 12). Open is grouped into Blocking and Advisory, plus History. History covers all 10 receipt outcomes: Accepted, Applied, Permission acknowledged, Declined, Deferred, Stale context, Outside input received, Cancelled, Unavailable, and Delivery uncertain. Unknown or partial request coverage stays explicit.
3. **Logical grouping.** Workbench offers Stage, Workstreams / Dependencies through 094/088 `depends-on:`, Domain & Kind through 067, Lane & Authority, and Epics in either execution lane, with List, Board, and Map views. Dependencies are prerequisites, not parentage or automatic epics; the snapshot has no declared dependencies, so the example workstreams are illustrative. The user's request to group work "as Dude supports it" does not answer question 11 about Workbench v2's Epic/Bug/Triage/human-editing model. That comparison stays isolated in Scenario 7, with no ordinary Triage destination or new editing authority.
4. **Visual explanation.** Six information-bearing visual elements show state, relationships, and process. They use SVG connectors and glyphs with interactive HTML nodes where needed, text equivalents, and shape or hatch cues so meaning does not depend on color.

| Visual element | Information and interaction |
| --- | --- |
| Lifecycle Timeline | Recorded milestones, current state, blockers, applicable human gates, and the resolved-without-implementation branch; dates appear only where recorded. |
| Interactive Task/Phase Flow DAG | A directed acyclic graph from `tasks.md` `deps:`, with phase and parallel-task layout, working status filters, and nodes that open full canonical task instructions and evidence. |
| Shared-Outcome/Ship Prerequisite Graph | Declared prerequisites, target, dependents, and the combined check where shared-outcome intent applies; Ship distinguishes requested work, unrequested prerequisites, and completed prerequisites. |
| Contextual Process Loops | Review Rejection and Design show the active step and revision loops. Earlier revisions also showed the fixed Inbox receipt sequence; revision 3 removes that stepper. Inbox History still distinguishes receipt outcomes. |
| Segmented Progress Bars | Counts paired with solid Done, diagonal-hatched In progress, vertical-hatched Blocked, and hollow Open segments, including grayscale cues. |
| Collapsible Team Coordination Map | The 19 installed agents and their coordination boundaries; nodes open specialist details. It shows installed roles, never live assignment. |

### Workspace and scenario coverage

The center pane holds active work, Inbox forms, and long reading. The right pane holds provenance and links, or an actual-size Appearance live preview; New work and Settings no longer sit beside stale Recent activity. The Navigator has explicit Work and Team & knowledge groups with destinations and local search/filters. Find work, the Inbox chip, New work, and Refresh stay visible at every width.

The build and re-review records report all 13 shipped Canvas capabilities restored in this mock across these 7 clickable end-to-end scenarios:

| Scenario | Coverage | Main journey |
| --- | --- | --- |
| 1. First run | S1, S2 | Empty welcome, onboarding, capture, named read-back, and failure branches. |
| 2. Thinking and definition | S3, S4 | Real 089 intent and questions, Define, guardrail choices, re-definition, and a resolved-item comparison. |
| 3. Active workspace | S5, S6, S7, S8, S12 | Workstreams, Ship plan, task flow, Work stops, rejection, tracked authority, Inbox, and Review. |
| 4. Completed and closeout | S9 | Real 097 and 094 completion excerpts, evidence, and closeout context. |
| 5. Team, Memory, and maintenance | S10, S14 | Searchable catalogs, pack/source/account/update flows, scoped memory changes, and artifact Import. |
| 6. Appearance and host themes | S11 | Theme and font choices, honest fallbacks, and actual-size live preview. |
| 7. Workbench v2 comparison | S13 | The separate Epic/Bug/Triage model and its authority differences. |

These are mock journeys, not evidence that proposed Canvas endpoints exist or that the illustrated work has run.

### Review chain and reported verification

1. FluentUI built rev0 (`b0758735...`) and supplied 49 screenshots.
2. An independent Reviewer rejected rev0 with 10 findings: F1 snapshot coverage; F2 illustrative T002 contradicting its real close; F3 guardrail choices; F4 clickable sealed review history and Overall notes save/restore; F5 post-action workspace consistency; F6 delivery-uncertain parity; F7 complete pack file previews and Add source/Import continuations; F8 formatted intent and completion excerpts; F9 Flow filter wiring; and F10 the Team map's fourth connector.
3. An independent reviser, Coder, addressed F1-F10 in rev1 (`c94ddf8b...`, 777,098 bytes, 3,343 lines). `v5-revision-1.md` reports a deterministic rebuild, 183/183 flows, 154/154 post-action assertions, zero overflow, clipping, contrast, target, anti-vibe, or console errors, and 44 post-action screenshots in `screenshots-rev1/`.
4. A fresh independent Reviewer re-review returned **APPROVE as brainstorm-stage candidate only**: all F1-F10 resolved and prose passes. One nonblocking honesty nit remained in rev1: after Accept on the guardrail checkpoint, the badge still read "Proposed, not saved" above the saved receipt. This verdict is not design approval or implementation authorization.

These results come from the builder, reviser, and review records; no checks were rerun for this ledger refresh. The re-review inspected 33 PNGs and supplied verification, ran no tests, and did not independently recompute the supplied hash.

### Revision 2 (structured Inbox surface + guardrail badge fix)

`dude-canvas-r5-rev2.html` reserves Inbox space for agent-supplied structured controls, moves free text into an optional note disclosure, and fixes the guardrail-accepted badge. Coder reports 81/81 new checks, 183/183 flows, 154/154 findings, and 0 overflow, clipping, contrast, target, anti-vibe, or console errors. Rev2 has not yet been sent for an independent re-review; rev1 had Reviewer APPROVE as a brainstorm candidate only.

### Revision 3 (user choices + lane-agnostic Epics)

Revision 3 applies the appearance and drawer choices in Q8-Q10 and Q13. It removes the four-box Inbox stepper: the sequence never changes, and some steps are invisible to the user.

**Lane-agnostic Epics.** The user wants Epics to be optional in either Beads or Lightweight execution, with no Beads dependency in Lightweight. Today, [094-epic-continuity](../specs/094-epic-continuity/spec.md) expresses a shared-outcome Epic in Lightweight as an ordinary target feature with declared `depends-on:` prerequisites and no separate Epic record. Definition must settle whether Lightweight Epics use that model as it stands or need optional Lightweight Epic grouping metadata.

Coder reports 186/186 flows, 154/154 findings, 92/92 rev2/rev3 checks, and 42 Clearline/GitHub-app contrast and reflow checks, with zero overflow, clipping, target, contrast, or console errors. Revision 3 has not had a separate Reviewer pass.

### Revision 4 (clean Inbox, 4-mode New work, Pack Apps launcher, Pele research)

Revision 4 applies the user's 2026-12-10 feedback and prototypes capabilities tracked below for separate features:

- **Workbench dependencies and diagrams:** renames the directional dependency heading to `Follows` (replacing "above" when nothing sat vertically above) and adds `obsidianmd/pele` Mermaid source disclosures on visual diagrams.
- **Inbox cleanup:** removes the Why/What cards while keeping space for structured agent controls and the collapsed optional note.
- **4-mode `New work` intake:** expands the single textbox into four modes: Idea (with context attachments for notes, Markdown files, screenshots, and repo files, plus a `depends-on:` picker), visual GitHub issue browser/search, New Epic with a live dependency diagram, and Report a problem (`@dude flag` and non-GitHub bugs).
- **LaunchOS-inspired Pack `Apps` launcher:** adds a left-rail launcher icon opening a center icon grid with labels, a right-pane description and routing view, and an interactive `writing`-pack Prose Polisher drag-and-drop prototype. Naming (`Apps`, `Extensions`, or `Companions`) is open in Q14.

Coder ran 186/186 flows, 92/92 rev2/rev3 checks, and 53/53 rev4 checks across 40 view/look/viewport combinations with 0 overflow, 0 clipping, 0 targets under 24px across 1,265 targets, 0 contrast failures across 3,322 text and 250 SVG checks, 0 anti-vibe violations, and 0 console errors. Revision 4 has not had a separate Reviewer pass yet.

#### Diagram and launcher inspiration (Pele and LaunchOS)

Details captured from `research-pele-launchos.md` so implementation notes survive later splits:

- **Pele (`https://github.com/obsidianmd/pele`, `https://pele.run/#install-title`, `https://pele.run/compatibility`):** MIT-licensed npm package `pele` v1.13.0 in pure TypeScript with 0 runtime dependencies. Provides synchronous `render(source, { images: false, links: false })` and `mount()`, supports all Mermaid 12.1.0 diagram types (Flowchart, Timeline, State, Gantt, Kanban, Mindmap, Architecture, Block, Agentflow, C4, and others), and renders Dude's real `backlog.mjs flowchart` and `kanban` output directly. Themes through `--pele-*` CSS variables without re-rendering and requires `style-src 'unsafe-inline'` (already allowed in Canvas). Modular imports are about 12-17 kB gzipped per diagram type (~273 kB full bundle); pin the exact package version.
- **LaunchOS (`https://launchosapp.com`):** macOS launcher inspiration adapted flat into Clearline without liquid glass or blur. Uses live type-to-search across app name, pack, and alias; a responsive CSS icon grid; roving-tabindex 2D arrow navigation that updates the right pane; Enter to open; layered Escape; pack grouping and filters; and right-pane description and routing details.

### Revision 5 (collapsible rail sections, installed apps list, email-client Inbox)

Revision 5 applies the user's 2026-12-10 left-rail and Inbox feedback in `dude-canvas-r5-rev5.html` (889,752 bytes, 4,777 lines, SHA-256 `b9413687ff95a01dd3851b57e80f386c23d1c134c11b64c35c2d1c2e1966e8a2`), preserving `dude-canvas-r5-rev4.html` (`7754d24be28da9235c1aef7467cdcdc1bc04fa8298b17be07e63a4f3a13bb2a1`) alongside `rev3`, `rev2`, `rev1`, and `rev0`:

- **Collapsible rail sections:** adds chevron toggles to expand and collapse `Work` and `Team & knowledge` in the left rail, matching GHCapp's collapsible sidebar sections.
- **Top-level `Apps` section:** places `Apps` as an expandable section at the same level as `Work`, listing installed pack apps underneath.
- **Email-client style Inbox:** formats the Inbox list like an email client, using bold for unread notifications and regular weight for read items.

Screenshots are in `screenshots-rev5/` (4 PNGs: `r5v5-nav-sections-apps-1440.png`, `r5v5-nav-collapsed-1440.png`, `r5v5-inbox-email-list-1440.png`, and `r5v5-inbox-email-open-1440.png`).

Coder ran 187/187 flows, 92/92 rev2/rev3 checks, 53/53 rev4 checks, and 33/33 rev5 checks across 45 Clearline/GitHub-app sweep combinations at 1440/760/420 (0 overflow, 0 clipping, 0 targets <24px across 1,242 targets, 0 contrast failures across 3,261 text checks, 0 anti-vibe violations, and 0 console errors). Revision 5 has not had a separate Reviewer pass yet.

### Revision 6 (reorganized tabbed Feature workspace, in-feature Kanban board, preserved Review floating toolbar)

Revision 6 applies the user's 2026-12-11 feedback in `dude-canvas-r5-rev6.html` (933,735 bytes, 5,578 lines, SHA-256 `df32d951f275720d0002d2b00367b7f1880f917fd0a54d033dc74ab78ffb6cb3`), preserving `dude-canvas-r5-rev5.html` (`b9413687ff95a01dd3851b57e80f386c23d1c134c11b64c35c2d1c2e1966e8a2`) alongside `rev4` through `rev0`.

The prior Feature page felt disorienting for three reasons:

1. Two active milestones appeared on the lifecycle timeline at once: the amber `Design approval` gate and the blue `Execution 1/4` active node.
2. Contradictory next-step blocks stacked directly together: `Next: continue work` showed disabled buttons blaming an Inbox clarification directly above a six-field `Execution` grid saying `Stop cause: design approval of revision r4`, `Who acts: You, in Review`, and `Next: Review revision r4`.
3. Status, intent, questions, tasks, spec/plan, design variants, closeout, and activity log shared one long vertical scroll, with no feature-level Kanban board.

Revision 6 reorganizes the layout without removing any content:

- **Single-active clickable Lifecycle Timeline:** clicking any milestone jumps to its tab. While Design approval is open, `Execution` shows `Paused · design gate`.
- **Unified `Status & Next step` card:** one card states where the feature is, who acts, and the working primary action (`Review revision r4`, `Open Inbox (2)`, and `More actions ▾` on 089), replacing the redundant six-cell `Execution` block.
- **Feature sub-tabs:** splits the feature workspace into `Overview`, `Tasks` (with count), `Spec & Plan`, `Design` (with status badge), and `Activity` (with count).
- **In-feature Kanban Board:** adds a Kanban `Board` inside `Tasks` alongside `Checklist` and `Flow`, with `Open`, `In progress`, `Blocked`, and `Done` columns. Cards show task key, phase, `[P]`, and dependencies; clicking a card opens full canonical task detail.
- **Preserved shipped Review behavior:** matches `src/extensions/dude/frontend/review.jsx` with the top identity bar and `Source` popover; the action bar (`Save markup`, `Comments (n)`, `Notes and more` popover with element chooser, scroll, and Overall notes, `Send annotations`, and separated `Approve`); the floating draggable and repositionable 7-tool toolbar (`Select`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`, `Undo`, `Redo`, horizontal/vertical toggle, and 6-dot `Move tools` grip with corner menu and keyboard nudging); and the right-side `Comments and geometry` Overlay Drawer.

Screenshots are in `screenshots-rev6/` (6 PNGs: `r5v6-feature-089-overview-1440.png`, `r5v6-feature-089-kanban-1440.png`, `r5v6-feature-097-kanban-760.png`, `r5v6-feature-089-design-tab-1440.png`, `r5v6-review-floating-toolbar-1440.png`, and `r5v6-review-comments-drawer-1440.png`).

Coder reports 187/187 flows, 92/92 rev2/rev3 checks, 53/53 rev4 checks, 33/33 rev5 checks, and 50/50 rev6 checks across 81 Clearline/GitHub-app sweep views at 1440/760/420 (0 overflow, 0 clipping, 0 targets <24px across 2,862 targets, 0 contrast failures across 8,721 text and 1,098 SVG checks, 0 anti-vibe violations, and 0 console errors). Revision 6 has not had a separate Reviewer pass yet.

### Revision 7 (Play / Pause & Multi-Snapshot Review)

Revision 7 prototypes the user's Play / Pause and multi-snapshot Review decisions in preserved read-only baseline `dude-canvas-r5-rev7.html` (973,999 bytes, 6,219 lines, SHA-256 `17e70ac23a7866b678044e384d13d9f68ea53c09feabab78d0d1e073dc272ffc`, deterministic rebuild verified), preserving `dude-canvas-r5-rev6.html` (`df32d951f275720d0002d2b00367b7f1880f917fd0a54d033dc74ab78ffb6cb3`) alongside `rev5` through `rev0`:

- **Play / Pause toggle on the floating toolbar:** defaults to live interactive Play (`P` shortcut) when opening Review; clicking Pause freezes the current screen as a named snapshot and activates the floating annotation tools.
- **Interactive mockup screens in Review:** includes 5 interactive mockup screens inside Review so the user can interact live before pausing to annotate.
- **Multi-snapshot strip:** adds a slim `Snapshots (N)` strip for collecting and switching across multiple paused screens.
- **Snapshot-grouped `Comments and geometry` Overlay Drawer:** groups comments and geometry annotations by paused snapshot.
- **Combined `Send annotations` report and sealed history viewer:** sends all paused snapshots and their annotations together in one combined report and shows them in the sealed history viewer.
- **Design notes split-out table:** adds item #6 recording the decision to split this capability into its own future feature.

Reported verification covers `flows` 187/187, `rev2` 92/92, `rev4` 53/53, `rev5` 33/33, `rev6` 50/50, and `rev7` 25/25 across Clearline light/dark and GitHub app light at 1440/760/420 (0 overflow, 0 clipping, 0 targets < 24px, 0 contrast failures, and 0 anti-vibe violations), `focus` 506 stops / `forced` 0 failures, and 0 console errors, with 3 screenshots inspected in `screenshots-rev7/`. On 2026-12-11, the user accepted the rev7 mockup review as a brainstorm direction and deferred any later changes; revision 7 has not had a separate Reviewer pass or formal design-gate approval.

### Revision 8 (Peers A2A Section & Guided Pairing UI)

Revision 8 prototypes the user's top-level `Peers` Agent-to-Agent (A2A) collaboration rail section and guided pairing flow in `/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/dude-canvas-r5/dude-canvas-r5.html` (1,056,036 bytes, 7,549 lines, SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`, deterministic rebuild verified), preserving the read-only baseline `dude-canvas-r5-rev7.html` (`17e70ac23a7866b678044e384d13d9f68ea53c09feabab78d0d1e073dc272ffc`) alongside `rev6` through `rev0`:

- **Left-rail `Peers` section:** adds a top-level collapsible `Peers` section directly below `Team & knowledge`, with a `+` pairing button, `Overview`, and 3 seeded illustrative peers.
- **`Peers` overview and `Peer detail` (`r5-peers.js`):** adds a `Peers` overview (`Paired peers` and `Transcripts 3/10`) and a `Peer detail` view covering binding and scope, a nonblocking `dude_a2a_conversation` runner, and a revoke-standing-pairing action.
- **4-step `Pair with a Dude` wizard:** guides Local or LAN transport selection, `Ask` or `Serve` role configuration, mutual TLS (mTLS) fingerprint copy and pin, an external config path guard, a standing pairing toggle, a live `4,490`-byte complete proposal preview, and an honest local-root approval handoff alongside simulated enrollment.
- **Contextual right pane:** shows `A2A boundaries` on Peers views and a live `Pairing checklist` during the pairing wizard.
- **Cleanup and design notes:** fixes the `0 selected` typo in `r5-newwork.js` and adds item #7 to the Design notes split-out table.

Reported verification covers `flows` 187/187, `rev2` 92/92, `rev4` 53/53, `rev5` 33/33, `rev6` 50/50, `rev7` 25/25, and `rev8` 25/25 across Clearline light/dark and GitHub app light at 1440/760/420 (0 overflow, 0 clipping, 0 targets < 24px, 0 contrast failures, and 0 anti-vibe violations), `focus` 538 stops / `forced` 0 failures, and 0 console errors, with 3 screenshots inspected in `screenshots-rev8/`. Revision 8 has not had a separate Reviewer pass yet.

### Features to split out from 089

The prototypes below appear in Round 5 so the user can see how they fit in Canvas. Keep them out of 089's implementation scope and split each into its own feature (Pele may be a standalone feature or part of 089's technical plan, and whether Peers ships as a split-out feature or with an initial shell slot in 089 remains open to confirm):

1. **Inbox Structured Input (A2UI)** (`https://github.com/a2ui-project/a2ui`): agent-supplied controls in Inbox (checkboxes, dropdowns/combo boxes, and option selections) so users can choose options and click Send with minimal typing, while an optional free-text answer remains available. Scope boundary: 089 reserves Inbox layout space and collapses free text into an optional note disclosure; A2UI protocol and renderer integration belong to the split feature.
2. **Pack Apps / Extensions Launcher** (inspired by `https://launchosapp.com`): a LaunchOS-inspired grid of pack-deployed mini-apps that follow Dude's routing, such as a `writing`-pack Prose Polisher with drag-and-drop file review or rewriting. Scope boundary: 089 prototypes the rail entry, grid, right-pane description, and Prose Polisher interaction; pack registration, runtime hosting, and routing belong to the split feature. Name options (`Apps`, `Extensions`, `Companions`) are open in Q14.
3. **Lightweight Epics & Visual Dependency Authoring**: lane-agnostic Epics in Markdown (no Beads dependency) alongside Beads Epics, plus UI authoring for declaring Epics and `depends-on:` feature links. Scope boundary: 089 prototypes Workbench grouping and the New Epic builder; Lightweight Epic grouping semantics beyond [094-epic-continuity](../specs/094-epic-continuity/spec.md) and write-back authoring belong to the split feature.
4. **Rich New Work Intake**: visual GitHub issue retrieval and search/browser, context attachments (existing notes, Markdown files, screenshots, and repo files), and non-GitHub problem reporting (`@dude flag` and standalone bugs). Scope boundary: 089 carries base capture obligations from 057 and 067; GitHub issue queries, attachment handling, and structured bug/flag intake belong to the split feature.
5. **Pele Mermaid Diagram Engine** (`https://github.com/obsidianmd/pele`): adopting `obsidianmd/pele` in Canvas for native Mermaid diagram rendering. Scope boundary: candidate standalone feature or part of 089's technical plan during definition.
6. **Interactive Play / Pause & Multi-Snapshot Review**: default to **Play** (live interactive HTML mockup) when opening Review; clicking **Pause** freezes the current screen as a named snapshot and activates the floating annotation toolbar (`src/extensions/dude/ui/review/engine.mjs` already runs the canonical HTML in `<iframe sandbox="allow-scripts">`, so toggling `pointer-events` on the SVG overlay switches live interaction vs annotation). Support collecting multiple paused snapshots (Screen A, Screen B, ...) and sending all snapshots and their annotations together in one combined review report. Headless Chromium capture architecture note from `src/extensions/dude/lib/review/browser.mjs`: production sealed-PNG capture currently opens `${origin}${framePath}` without query/hash and restores only viewport + scroll, so multi-snapshot capture will need either replayable `?query`/`#hash` URL state or recorded-action replay inside isolated headless capture for each paused snapshot. Scope boundary: marked **split** into its own separate future feature while prototyped inside Round 5 rev7.
7. **Peers — Agent-to-Agent Collaboration UI**: a top-level `Peers` left-rail section with a `+` pairing trigger, peer overview, peer detail, and guided pairing workflow built on Dude's implemented A2A engine (`src/extensions/dude/lib/a2a.mjs`, `a2a-pairing.mjs`, `a2a-collaboration.mjs`, `a2a-transport.mjs`, and `a2a-transcript.mjs`), defined features `068-agent-to-agent-communication`, `089-feature-number-reservations`, and `095-trusted-agent-pairing`, and draft ideas `090-agent-coordination-announcements` and `092-nonblocking-agent-conversations`. Any production Peers UI must account for six realities in the implemented A2A engine:
   - **Default off and single active peer at a time:** nothing listens and no A2A runtime loads until one profile is activated; switching peers requires `dude a2a stop` first.
   - **Local loopback or private LAN over mutual TLS (mTLS):** endpoints are literal loopback (`127.0.0.1`, `::1`) or private-LAN (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`) addresses with pinned peer SHA-256 certificate fingerprints.
   - **Separate `Ask` and `Serve` roles and restricted evidence worker:** `Serve` profiles declare evidence roots, optional preapproved verification commands (commit-pin or worktree policy), and a restricted worker using either a token file or Windows saved sign-in (`existing-sign-in`), keeping the main agent unblocked.
   - **External config and digest-only standing pairings (Feature 095):** config JSON and `.pairings/<sha256(profileId)>.json` (`{"version":1,"bindingSha256":"..."}`, <= 1 KiB, zero secrets, keys, or codes) must stay outside the workspace and outside every Git checkout or worktree.
   - **Complete-proposal and local-root consent boundary (4,490-byte guard):** each owner must review the complete native proposal (`PEER`, `SHARING`, `COMMANDS`, `WORKER`, `PAIRING`, `RISKS`) and approve through local root input (`dude a2a approve <code>`); Canvas cannot silently replace owner approval without an explicit future trust-boundary change.
   - **Bounded local transcripts and untrusted peer text:** nonblocking conversations write `.dude/state/a2a/<operationId>.jsonl` (<= 1 MiB each, max 10 retained files, manual prune; never records credentials, TLS keys, approval codes, worker prompts, or model reasoning), and every peer reply remains untrusted information, never permission, a reservation, or task authority.

   Scope boundary: prototyped in Round 5 rev8; whether Peers UI ships as a split-out feature (like Apps and Play / Pause Review) or with an initial shell slot in 089 remains open to confirm with the user.

### Session artifacts and file identities

All paths below are relative to `/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/`. SHA-256 identities are recorded evidence, not recomputed during this refresh.

- Round-4 UX audit and blueprint: `dude-canvas-r4/ux-review-reviewer.md` and `dude-canvas-r4/ux-improvement-blueprint.md`.
- Round-5 files are in `dude-canvas-r5/`:

| Mock | Bytes | SHA-256 |
| --- | --- | --- |
| `dude-canvas-r5.html` (current, rev8; 7,549 lines) | 1,056,036 | `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354` |
| `dude-canvas-r5-rev7.html` (preserved; 6,219 lines) | 973,999 | `17e70ac23a7866b678044e384d13d9f68ea53c09feabab78d0d1e073dc272ffc` |
| `dude-canvas-r5-rev6.html` (preserved; 5,578 lines) | 933,735 | `df32d951f275720d0002d2b00367b7f1880f917fd0a54d033dc74ab78ffb6cb3` |
| `dude-canvas-r5-rev5.html` (preserved; 4,777 lines) | 889,752 | `b9413687ff95a01dd3851b57e80f386c23d1c134c11b64c35c2d1c2e1966e8a2` |
| `dude-canvas-r5-rev4.html` (preserved; 4,548 lines) | 873,223 | `7754d24be28da9235c1aef7467cdcdc1bc04fa8298b17be07e63a4f3a13bb2a1` |
| `dude-canvas-r5-rev3.html` (preserved; 3,429 lines) | 786,268 | `7dbfbfc0333f5400321e3e555ea15d3bc2b216603e84fdddec7e614a797f1cd9` |
| `dude-canvas-r5-rev2.html` (preserved; 3,405 lines) | 783,777 | `dd65e2168765feb0db86508ba0f4400f006146f5976e42ff7a44c14141cd3d55` |
| `dude-canvas-r5-rev1.html` (preserved) | 777,098 | `c94ddf8b24d38778b06535069d0b9526f9f8443b3d0d1e3b43f779e9bc0b34a5` |
| `dude-canvas-r5-rev0.html` (preserved) | 723,603 | `b0758735571bc963ee90be88030db7e2de6dec6489afd44bc74796185b56f66c` |

Research report in `dude-canvas-r5/`: `research-pele-launchos.md` (SHA-256 `133b1a2ea01afdcd23afd9eebdab36c328439d96e6c103951c68bc7422ebf4e2`).

Record identities supplied as SHA-256 prefixes:

| Record in `dude-canvas-r5/` | SHA-256 prefix |
| --- | --- |
| `round-5-brief.md` | `2ef71d8d0d74...` |
| `v5-builder-report.md` | `3d377fe1d9c1...` |
| `r5-review-reviewer.md` | `9c8a7a874807...` |
| `v5-revision-1.md` | `59e07613f35e...` |
| `r5-rereview-reviewer.md` | `5b17ea3eecfc...` |

Screenshots remain in `dude-canvas-r5/screenshots/` (49 rev0) and `dude-canvas-r5/screenshots-rev1/` (44 rev1). The extras snapshot is `dude-canvas-r5/../dude-data/r5-extras.json`.

Revision 2 adds 3 PNGs in `dude-canvas-r5/screenshots-rev2/`: `r5-inbox-a2ui-1440.png`, `r5-inbox-a2ui-760.png`, and `r5-guardrail-accepted-badge-1440.png`.

Revision 3 has four PNGs in `dude-canvas-r5/screenshots-rev3/`:

- `r5v3-epics-lightweight-clearline-1440.png`
- `r5v3-epics-beads-clearline-1440.png`
- `r5v3-inbox-no-stepper-clearline-1440.png`
- `r5v3-appearance-clearline-1440.png`

Revision 4 has 7 PNGs in `dude-canvas-r5/screenshots-rev4/`:

- `r5v4-epics-follows-1440.png`
- `r5v4-inbox-clean-1440.png`
- `r5v4-newwork-idea-attachments-1440.png`
- `r5v4-newwork-github-issues-1440.png`
- `r5v4-newwork-epic-builder-1440.png`
- `r5v4-apps-launcher-1440.png`
- `r5v4-apps-prose-polisher-1440.png`

Revision 5 has 4 PNGs in `dude-canvas-r5/screenshots-rev5/`:

- `r5v5-nav-sections-apps-1440.png`
- `r5v5-nav-collapsed-1440.png`
- `r5v5-inbox-email-list-1440.png`
- `r5v5-inbox-email-open-1440.png`

Revision 6 has 6 PNGs in `dude-canvas-r5/screenshots-rev6/`:

- `r5v6-feature-089-overview-1440.png`
- `r5v6-feature-089-kanban-1440.png`
- `r5v6-feature-097-kanban-760.png`
- `r5v6-feature-089-design-tab-1440.png`
- `r5v6-review-floating-toolbar-1440.png`
- `r5v6-review-comments-drawer-1440.png`

Revision 7 has 3 inspected screenshots in `dude-canvas-r5/screenshots-rev7/`.

Revision 8 has 3 inspected screenshots in `dude-canvas-r5/screenshots-rev8/`.

At first definition, after the core package is published, copy the chosen mock, preserved revisions, themes where present, screenshots, research reports, and review records into `.dude/specs/089-dude-canvas-redesign/design/`. Keep Rounds 1-5 as preserved variants with their supporting records, including the round-4 UX audit and blueprint. Set `preview_path` only through the design workflow; copying grants no approval. Until then, these session-local files could be lost.

### Remaining gaps and host checks

- No screen-reader, Windows contrast-theme, touch/pen, live-host, or separate 900-1079px check has been reported. Forced colors were emulated; the harness results do not replace those checks.
- Lifecycle session-send endpoints need Canvas-owner specification during definition. The mock's sealed-history images are labelled schematics, and its request feeds, added packs, imported agent, memory read-back, and A2A peer enrollment/conversations include labelled simulations.
- Questions 3-6, 11, and 14 remain open: first-slice scope, working with several records, which Zoob qualities to keep, default density, Workbench v2's broader product model, and the name for the pack mini-apps launcher. Whether Peers UI ships as a split-out feature or with an initial shell slot in 089 also remains open to confirm.
- The Canvas continuity guardrail conflict still requires explicit user approval of the departures and exact mock through the design workflow. No guardrail, definition package, design package, task, or implementation changed in this refresh.

## Constraints

- Follow the UI mockup approval, Canvas continuity, and Canvas work-list presentation guardrails in `.dude/memory/guardrails.md`.
- Keep the user's 2026-10-23 correction that people are never asked what kind of work they are describing, recorded in `.dude/ideas/067-work-type-presentation.md` under `## Correction: Classification Stays Internal`.

## Related

- `.dude/ideas/067-work-type-presentation.md` supplies the concepts this idea presents.
- `.dude/ideas/087-dude-canvas-routing-map.md` waits for this idea's UI direction.
- `.dude/ideas/052-dude-canvas-ui.md` records the accepted product direction: replace most routine chat interaction with a task-specific graphical layer over the active session. `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` is its approved workspace design.
- `.dude/ideas/062-dude-canvas-workspace-integration.md` combines 052's Now view with 057's working interactions in one workspace.
- `.dude/ideas/085-dude-canvas-app-theme.md` covers the optional setting that makes Canvas follow the GitHub app's theme.
- `/Users/eg/work/myGHCapp` is the user's outside-repository three-pane and visual reference.
- `/Users/eg/Downloads/proto/dude-workbench-prototype-v2.html` is the user's outside-repository Workbench reference; its product model remains a proposal.

Lifecycle numbers show capture order only, never priority, dependency, or execution order. 087's wait for this idea is a sequencing recommendation the user accepted with `split 067`, not a declared dependency.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-10-29T13:01:42Z - brainstorm: Staged the first capture of the later UI feature from the user's `split 067` reply for coordinator first-capture publication, recording the user's dissatisfaction with the current UI, the Canvas parts moving out of 067, 067's mocks as reference input, and three open questions; no definition package, mock, tasks, or implementation.
- 2026-10-29T14:47:43Z - brainstorm: Added Transfer From 067, which names byte-exact copies of 067's pre-split spec and plan under .dude/specs/067-work-type-presentation/design/ as the complete record of the moved Canvas work and restates in plain words the wording, guidance, classification, stage, report, request, capture, continuity, approval, and visual-check obligations that the six moved-part bullets left out, as obligations inherited from 067's pre-split definition that are not an approved design and that this idea's definition revisits; status stays draft with an empty spec_path, and the idea, open questions, and assumptions are unchanged.
- 2026-12-08T06:13:12Z - brainstorm: Recorded the user's Zoob v12 visual-exploration requests, two unapproved rounds kept outside the repository with their SHA-256 identities, the Rubber Duck critique and re-review, the proposed departures, the defects found in today's Canvas, and 3 new open questions. Status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-08T15:31:49Z - brainstorm: Recorded the user's rejection of round 2 and round 3's action-layer proposal, themes, file identities, reported checks, open decisions, and Canvas continuity conflict. Status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-09T13:26:09Z - brainstorm: Recorded the user's round-3 feedback and round 4's three-pane exploration, file identities, reviews and checks, unresolved model and layout choices, and continuity conflict. Status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-09T20:05:07Z - brainstorm: Recorded the Round 4 UX audit and blueprint, the user's four directives (direct session actions, logical grouping, replacing Needs you, and visual timelines/diagrams), and Round 5 rev0 (SHA-256 b0758735571bc963ee90be88030db7e2de6dec6489afd44bc74796185b56f66c) -> rev1 (SHA-256 c94ddf8b24d38778b06535069d0b9526f9f8443b3d0d1e3b43f779e9bc0b34a5) with independent Reviewer APPROVE as a brainstorm-stage candidate only; filled Q7 with the verbatim answer and added two open questions on the Inbox label and fonts. Status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-09T21:18:29Z - brainstorm: Recorded the user's confirmation of Inbox (Q12), the deferred split-out note for A2UI agent-generated structured input (https://github.com/a2ui-project/a2ui), and Round 5 rev2 (SHA-256 dd65e2168765feb0db86508ba0f4400f006146f5976e42ff7a44c14141cd3d55) reserving the structured-input surface in Inbox and fixing the guardrail-accepted badge; status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-09T22:10:45Z - brainstorm: Recorded the user's answers to Q8 (full GitHub app colors/theme), Q9 (Clearline light default), Q10 (drawer below 1080px), and Q13 (system/host fonts), removal of the redundant 4-box Inbox stepper, the lane-agnostic Epics requirement for Lightweight and Beads, and Round 5 rev3 (SHA-256 7dbfbfc0333f5400321e3e555ea15d3bc2b216603e84fdddec7e614a797f1cd9); status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-10T15:16:51Z - brainstorm: Recorded the user's feedback on the Workbench dependency heading, Inbox Why/What removal, rich 4-mode New work intake with attachments and visual GitHub issue search, LaunchOS-inspired Pack Apps launcher, obsidianmd/pele research, consolidated 5-feature split list, Q14 (launcher name), and Round 5 rev4 (SHA-256 7754d24be28da9235c1aef7467cdcdc1bc04fa8298b17be07e63a4f3a13bb2a1); status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-10T21:01:04Z - brainstorm: Recorded the user's feedback on collapsible Work, Apps (with installed pack apps listed underneath), and Team & knowledge rail sections plus the email-client style Inbox with bold unread vs read states, and Round 5 rev5 (SHA-256 b9413687ff95a01dd3851b57e80f386c23d1c134c11b64c35c2d1c2e1966e8a2); status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-11T01:41:26Z - brainstorm: Recorded the user's requirement to preserve shipped Review floating-toolbar behavior and their feature-organization review request, plus Round 5 rev6 (SHA-256 df32d951f275720d0002d2b00367b7f1880f917fd0a54d033dc74ab78ffb6cb3) reorganizing feature views into Overview/Tasks(Board+Checklist+Flow)/Spec & Plan/Design/Activity with a unified status card, clickable single-active timeline, in-feature Kanban board, and restored floating 7-tool Review; status stays draft with an empty spec_path, with no definition package, design package, tasks, or implementation.
- 2026-12-11T02:14:41Z - Brainstorm refresh (Round 5 rev7): recorded user Play/Pause multi-snapshot Review decisions (default Play, combined multi-snapshot report, split into separate future feature #6) and rev7 prototype SHA-256 17e70ac23a7866b678044e384d13d9f68ea53c09feabab78d0d1e073dc272ffc.
- 2026-12-11T03:07:09Z - Brainstorm refresh (Round 5 rev8): recorded user acceptance of rev7 Play/Pause Review, new top-level Peers A2A rail section and pairing UI grounded in Dude's implemented A2A engine (068/089-reservations/095), split-out candidate #7, and rev8 prototype SHA-256 371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354.
- 2026-12-11T12:12:14Z - define: Published first definition package .dude/specs/089-dude-canvas-redesign/{spec.md,plan.md,tasks.md} with work_type: design, design_status: proposed, and preview_path .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html; design approval remains required before any product UI implementation.
- 2026-12-11T20:25:31Z - design-approval: User explicitly approved `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (SHA-256 `09f5f27899548c92a5d4d5778d13df1aca621181f49fa27c8406398ff4a2798c`, 846,586 bytes; Tester 408/408 with 0 console errors; Reviewer APPROVE with 0 findings) and departures D1-D9 from 052's baseline via literal chat reply `approved` at 2026-12-11T20:25:02Z; set `design_status: approved` in spec.md.
- 2026-12-11T20:25:31Z - close: Marked T001@8901a4c2 done in .dude/specs/089-dude-canvas-redesign/tasks.md after independent Tester verification (408/408, 0 console errors, 0 lint failures), independent Reviewer APPROVE (0 findings), and explicit user design approval (`design_status: approved`).
- 2026-12-11T20:26:40Z - work: Claimed T002@8902b5d3 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-11T21:39:50Z - close: T002@8902b5d3 settled by autonomous Work (`ended`/`task-settled`; occurrence `587dbbec74b407696d3c25bfed467ebdcd7f9165e0ef3e40b047535c67c460c1`; unmodified `canvas-server.test.mjs` 279/279 macOS-applicable + 40/40 focused + `needs-you.test.mjs` 231/231 + `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-11T21:40:13Z - work: Claimed T003@8903c6e4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-11T22:47:31Z - close: T003@8903c6e4 settled by autonomous Work (`ended`/`task-settled`; occurrence `c5622d5f9ed346eac7d10a8c04113f1ee34c99a23b2d3b20961135dca516b18f`; `projection.test.mjs` 105/105 + `work-index.test.mjs` 249/249 applicable + full `canvas-server.test.mjs` 281/281 macOS-applicable + `build-dev.test.mjs` dev-core parity 1/1 + `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-11T22:47:46Z - work: Claimed T004@8904d7f5 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-11T23:24:25Z - close: T004@8904d7f5 settled by autonomous Work (`ended`/`task-settled`; occurrence `278908be72f702bceddc10ec3135bf64742bce697761804da48635980e41c146`; `needs-you.test.mjs` 237/237 + `projection.test.mjs` 105/105 + full `canvas-server.test.mjs` 282/282 macOS-applicable + `build-dev.test.mjs` dev-core parity 1/1 + `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-11T23:24:56Z - work: Claimed T005@8905e8a6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T01:06:05Z - close: T005@8905e8a6 settled by autonomous Work (`ended`/`task-settled`; occurrence `4e44dc7f3bccee5c0aebbbf96822e76a819f146d3e255fc9dcb25088e280080e`; `app.js` gzip 342,400/358,400 B, dev-core parity 1/1, `canvas-server.test.mjs` 17/17, Node contrast 12/12 >= 4.5:1, Chromium CDP 10/10 at 1440/768, `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-12T01:06:22Z - work: Claimed T006@8906f9b7 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T04:24:24Z - close: T006@8906f9b7 settled by autonomous Work (`ended`/`task-settled`; occurrence `a60a56e0965f050cd4c0fc307bf034b58cb08360f77e7ac3b55cbfa6a0db56b8`; `app.js` gzip 353,467/358,400 B, dev-core parity 1/1, `projection.test.mjs` 105/105, Chromium CDP live verification of Workbench/5-tab Feature/Kanban/6 SVG diagrams/direct actions/Fixes 1-4 with 0 console errors, `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-12T04:24:36Z - work: Claimed T007@8907a1c8 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T06:03:48Z - close: T007@8907a1c8 settled by autonomous Work (`ended`/`task-settled`; occurrence `7f7dd08f7a98ba59d1477f94d5b65adea32c7c3bf6f76c74450e48535ecc4584`; `app.js` gzip 357,465/358,400 B, dev-core parity 1/1, `review.test.mjs` 54/54, Chromium CDP live verification of Inbox/067 capture/Team & Memory catalogs/preserved ReviewWorkspace/Fixes 1-3 with 0 console errors, `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-12T06:04:04Z - work: Claimed T008@8908b2d9 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T13:15:30Z - close: T008@8908b2d9 settled by autonomous Work (`ended`/`task-settled`; occurrence `67a1079d4b0f02330fd369e0ac4b5cc159e903b1c864506a56e4fd1d4d927b1c`; Design Close Protocol classification: `Matches approved spec`; `app.js` 1,294,689 B raw / 357,446 B `gzip -9 -n` <= 358,400 B, SHA-256 `dc0aaf7472e9137c2c32d9d608190336df56b8359d8c5c02178466fa692d2017` matching `.github/`; `build-dev.test.mjs` 32/32, `build.test.mjs` 32/32, `canvas-server.test.mjs` 282/282 applicable, `projection.test.mjs` 105/105, `work-index.test.mjs` 249/249 applicable, `needs-you.test.mjs` 237/237, `review.test.mjs` 54/54, `browser-process.test.mjs` 17/17, `browser.test.mjs` 131/131, `t011-browser.test.mjs` 31/31, `t012-installed-host.mjs` PASS with `SC-008` verified and `leftoverProcesses: 0`, `dude-lint` 0 failures; Reviewer accepted with 0 findings).
- 2026-12-12T13:15:30Z - feature-close: Feature 089-dude-canvas-redesign completed (8/8 tasks closed via Lightweight Execution / Ship; `no ready task`; advisory Ship completion retrospective recorded in `.dude/specs/089-dude-canvas-redesign/retrospective.md`; no Git commit or push performed).
