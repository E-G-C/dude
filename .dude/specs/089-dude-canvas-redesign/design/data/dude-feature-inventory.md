Agent is idle (waiting for messages). agent_id: ff3c2e0d-23ed-46fe-8513-8236d6e755ad, agent_type: explore, status: idle, description: Inventory all Dude features, elapsed: 47s, total_turns: 1

[Turn 0]
## 1. Feature catalog

**Touch-frequency key:** High = recurring during ordinary project work; medium = occasional setup, planning, or oversight; low = optional or specialist workflow. “Canvas” below means represented in the current Canvas unless otherwise stated. The command list and workflow docs describe a broader product than the Canvas itself. Sources: [`docs/commands.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/commands.md), [`docs/workflow.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/workflow.md), [`docs/reference.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/reference.md).

- **Capture and intake**
  - **Brainstorm** — capture/refine an idea conversationally without creating a spec package; serves early exploration. High; `@dude brainstorm <idea>` (also GitHub issue input); reads project context, writes `.dude/ideas/<NNN>-<slug>.md`, including intent, questions, assumptions, constraints, and coordinator log. Lifecycle includes `status: draft`; Canvas: partial.
  - **GitHub issue intake** — decide what an issue represents and whether to capture, define, or execute existing work; serves triage and avoids blindly turning issues into features. Medium; `@dude brainstorm <owner/repo#n>` or `@dude ship issue <n>`; reads issue and project feature state, may write an idea or advance an existing feature. Canvas: partial.
  - **Ship** — move one target through only the lifecycle stages it still needs, stopping at an existing Work stop; serves “take this through delivery.” High; `@dude ship [<target>]`; reads idea/spec/tasks and may create or update them. Canvas: partial.
  - **Needs You capture** — return a request to the human for a decision, information, or other action; serves handoffs that cannot safely be decided by the agent. Medium; conversational and Canvas; request records and response/capture receipts. Exact request categories and phases are in §2. Canvas: full for the current Needs You workflows.

- **Definition**
  - **Define** — turn an idea into a reusable feature package; serves converting intent into actionable, validated work. Medium; `@dude define <slug>`; reads the idea and writes `.dude/specs/<feature>/` (spec, plan, tasks, supporting artifacts, metadata). Idea becomes `defined`; Canvas: partial.
  - **Spec, plan, tasks, phases** — establish requirements, implementation approach, and ordered/dependent work; serves reproducible execution and ownership. Medium; definition workflow, often specialist-owned; reads/writes package files, including `tasks.md`, phase/dependency structure, and `spec_path`. Canvas: partial.
  - **Guardrail/spec checkpoint and clarifications** — stop when requirements are missing or unsafe to assume, ask questions, and record resolutions rather than patching around gaps; serves correctness before implementation. Medium; automatic within `define`/`ship`, or `@dude flag`; reads/writes idea and package questions, assumptions, constraints, and definition checklist. Canvas: partial.
  - **Objective registry and reconciliation** — maintain canonical feature identity and reconcile definition or execution facts; serves cross-feature continuity and consistency. Low; automatic during definition/execution; reads project state and package metadata. Canvas: none/partial.

- **Execution**
  - **Execution lanes** — Definition Only, Lightweight Execution, and optional Tracked Execution (Beads). Selects the work authority appropriate to a feature; serves solo or board-tracked delivery. Medium; automatic/`@dude track`; reads feature package, `tasks.md`, or Beads board. Lightweight tasks use `[ ]`, `[~]`, `[!]`, `[x]`; tracked board is authoritative after import, with `tasks.md` a mirror. Canvas: partial.
  - **Work and routing** — select ready tasks, assign the right specialist/skills, execute and verify; serves implementation without user micromanaging every step. High; `@dude work [<feature>] [--max …] [--until blocked] [--recover-on-block] [--recovery-cycles …] [--policy guarded|autonomous]`; reads task state, agent roster, skills and memory; writes code and task state. Canvas: partial.
  - **Ship multi-stage / prerequisites** — resolve declared prerequisites before execution and advance through remaining stages. Medium; `@dude ship`; reads feature links/dependencies and package; Canvas: partial. Multi-feature ship is a **draft** idea, not established current functionality.
  - **Recovery, blockers, and verification** — stop on blocks, reconcile outcomes, optionally recover under Work authority, and verify before claiming completion. Medium; automatic or `@dude flag <type>: …`; reads/writes task blocker and verification evidence. Canvas: partial.
  - **Independent review and revision** — separate read-only reviewer evaluates requirements, consistency, approval/rejection, and readiness; rejection routes revision to the responsible owner. Medium; automatic specialist dispatch; reads artifacts/code and produces verdict/findings. Canvas: none/partial.
  - **Close and completion closeout** — close completed work only with evidence, report what changed, and optionally run a retrospective. Medium; `@dude ship` or completion conversation; reads tasks, verification, diff; writes closeout/log and possibly memory/learning. Canvas: partial.
  - **Beads sync** — import/resume a defined feature in Beads and refresh the non-authoritative Markdown mirror. Low; `@dude track`, `@dude sync Beads to tasks.md`; reads package and board; writes Beads and `tasks.md`. Canvas: partial.

- **Human-in-the-loop**
  - **Needs You requests** — surface decisions/action requiring the user, with response, explicit capture, deferral, and receipts; prevents silent agent assumptions. Medium; conversation or Canvas; reads/writes request and receipt state. Canvas: full for supported request kinds.
  - **Permissions and acknowledgments** — require explicit confirmation for destructive/apply operations, imports, upgrades, pack operations, and A2A approvals. Low–medium; conversational confirmation or Canvas action; reads preview/freshness and writes result records. Canvas: partial.
  - **Design review/approval and annotations** — inspect mockups and provide review feedback; approval gates applying the visual spec. Low; design workflow/Canvas review surface; reads mock and design state, writes review/annotation evidence. Canvas: partial.

- **Design workflow**
  - **Mock loop and design status** — optional design lane produces visual proposals/mockups, iterates feedback, and gates implementation on approval. Low; design pack and conversation; reads/writes mock artifacts and `design_status`. Canvas: partial. Pack describes this as an overlay on task/verification lifecycle; see [`packs/design/pack.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/packs/design/pack.md).

- **Team**
  - **Roster and routing** — inspect, add, modify, remove, and route to specialists by scope; serves matching work to expertise while preserving coordinator ownership. Medium; `@dude list the team`, `@dude show roster`, `@dude hire a <role>`, `@dude modify <role>`, `@dude remove <role>`; reads/writes `.github/agents/` and pack/profile metadata. Canvas: partial.
  - **Skills and specialist visibility** — agent instructions and reusable skills shape task dispatch; skills are named at dispatch, and specialist records carry scope/model class. Medium; automatic; reads `.github/skills/`, agent metadata and installed profile. Canvas: partial.

- **Knowledge**
  - **Memory ledger** — save durable decisions, guardrails, preferences, lessons, and project facts in `.dude/memory/`; serves continuity between sessions. Medium; `@dude remember: <fact>` or automatic; reads/writes memory ledgers. Canvas: none/partial.
  - **Learning promotion and skill authoring** — identify reusable learning and promote it to a skill when warranted; author project-local reusable workflows. Low; automatic/conversational; reads memory and writes `.github/skills/dude-local-*/SKILL.md`. Canvas: none.
  - **Retrospective** — optional read-only reflection after successful feature/Ship completion (rubber-duck pack); serves learning without changing authoritative work. Low; automatic/optional; reads delivery evidence. Canvas: none/partial.

- **Extensibility**
  - **Packs** — optional capability bundles with agents, skills, prompts, instructions and sometimes runtime/tooling; list, install, remove, refresh, verify. Medium; `@dude list packs`, `@dude add pack <name>`, `@dude remove pack <name>`; reads catalog/source and `.dude/metadata` profile/map; writes generated `.github` pack files. Canvas: full for pack discovery/actions.
  - **Pack sources** — distinguish local library, bundle upstream, added sources, and unlisted/unknown origins. Low; Canvas and Compose; reads source records and pack map. Canvas: full in pack view.
  - **Import and portability** — guarded import of external agent/skill/artifact directory, with adaptation preview, consent, lint and dependency report; portability saves/deploys a Dude bundle. Low; `@dude import …` or Canvas request; reads source and writes project agent/skill files. Canvas: partial for import requests.
  - **Bundle upgrade** — preview and apply core update, optionally refreshing eligible packs; preserves `.dude` project state and local/project-owned files. Low; `@dude upgrade [--dry-run] [--all …] [--ref …] [--source …]`; reads manifest/source and writes core files plus upgrade metadata/log. Canvas: partial (update state/action supported).
  - **Lint** — validate bundle/workspace hygiene, identities, references, memory limits, profiles and generated structure; serves maintenance. Low; lint workflow/automatic gates; read-only. Canvas: none.

- **Collaboration**
  - **Agent-to-agent (A2A)** — optional, scoped and consent-gated exchange between two Dudes: questions/answers, bounded evidence excerpts, named approved commands, collaboration profiles, pairing and transcripts. Low; A2A commands/pack; reads config, certificates, evidence roots and command catalog; writes activation/run/transcript records. Answers are not verification or approval. Canvas: none. See [`docs/agent-to-agent-communication.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/agent-to-agent-communication.md).
  - **Number advice, pairing, conversations** — A2A supports single or standing approval, status/stop, and optional two-Dude collaboration profiles; optional `a2a` pack is guidance/catalog, not itself proof of a qualified live exchange. Low; A2A workflow; Canvas: none.

- **Read-only insight**
  - **Status** — report current lane, live artifact, next step and blockers; `@dude status`; reads idea/spec/task/board state; Canvas: partial.
  - **Diff** — summarize coordinator-owned writes since prior message; `@dude diff`; reads change/log state; Canvas: partial.
  - **Self-check** — check Dude’s own banner/fences/log and task-state discipline; `@dude self-check`; read-only; Canvas: none.
  - **Backlog views** — lifecycle groups, Kanban, feature flowchart/progress/ship plan; engine helper commands, optionally tracked views; reads ideas/specs/tasks. Canvas: partial; dedicated Backlog Canvas is a draft idea.

- **Canvas destinations today** — current panel includes workspace projection/status, Needs You, packs and sources, bundle update, preferences/about, and freshness/refresh. Server also exposes work-index and import-request capabilities. It is not a full front end for all chat workflows, task execution, memory, roster, A2A or retrospective.

## 2. Lifecycle and state vocabularies

- **Idea status:** `draft`, `defined`, `resolved`. A `draft` has empty `spec_path`; `defined` is consumed by a package; `resolved` is terminal and package-less.
- **Design:** `design_status` is used by the design workflow; exact complete value vocabulary is not established by the sources inspected here. Do not infer values.
- **Task glyphs:** `[ ]` not started, `[~]` in progress, `[!]` blocked, `[x]` done. `blocked-by:` summarizes a blocker when `[!]`.
- **Status report stages:** `Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`.
- **Work outcomes/stops:** Work’s command options include `--until blocked`, `--recover-on-block`, bounded/unlimited recovery, and `guarded|autonomous` policy. A complete canonical set of Work outcome/stop-reason words is not enumerated in the command reference; avoid treating these options as that vocabulary.
- **Needs You:** request phases/classes are implemented by the provider but their full canonical enumeration is not specified in the cited command-reference material; Canvas supports respond, capture, receipt capture, and review open/save/seal.
- **Blockers:** typed `@dude flag` prefixes include `spec-gap`; plain-language blocker input is accepted. `blocked-by:` stores task blocker summary. Other blocker types are not exhaustively established here.
- **Pack states:** available, installed, and source classifications (`Local library`, `Bundle upstream`, added-source `owner/repo` or `folder`, `Unlisted`, `Unknown`, `This project`); exact complete Compose state enumeration not asserted.
- **Upgrade results:** `Nothing changed`, `Files restored`, `Restoration unconfirmed`; see [`docs/upgrading.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/upgrading.md).

## 3. Entities and relationships

- **Idea** is one flat collaboration ledger; may resolve package-less or become a **feature package**. A feature package lives under `.dude/specs/<feature>/` and contains definition artifacts and tasks.
- **Feature package** has one task list; tasks can be grouped into phases and linked by prerequisites/dependencies. In tracked mode, Beads becomes authoritative and `tasks.md` is a one-way mirror.
- **Task** belongs to a feature, has state glyph, owner/routing, and optional blocker/dependency; task-to-phase cardinality is not stated as a strict schema rule.
- **Request** is a user-facing Needs You handoff associated with work/capture/review; may have response/capture receipts. Exact multiplicity is not fixed in the docs.
- **Agent** has a scope and routes work; agents can use skills. A **pack** provides one or more agents/skills/prompts/instructions; installed-pack projection is represented in metadata.
- **Memory entry** belongs to one of four ledgers (decisions, guardrails, lessons, context); promoted reusable learning may instead become a skill.
- **Coordinator log event** is appended to idea/feature history and records lifecycle actions; log is not the task board.
- **Review** is an independent verdict/findings over requirements or implementation; rejection routes revision, approval does not itself replace task completion evidence.
- **Mock** is a design artifact associated with a feature’s design workflow; review/annotations and approval gate are related. Exact cardinalities are not specified.
- **Canvas projection** reads workspace state; it is not authoritative for all lifecycle records.

## 4. Events

Coordinator logs use prefixed entries, including `brainstorm:`, `define:`, `work:`, `close:`, `route:`, and `execution-reconciliation:`. Representative examples: brainstorm capture/refinement; definition package creation; task execution/verification; completion closeout; specialist routing; reconciliation of a Work outcome with task state. Logs also include human clarifications and definition resolutions. The precise full event schema is not a closed list; see example ledger/log format in [`docs/walkthrough.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/walkthrough.md) and lifecycle rules in [`docs/reference.md`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/docs/reference.md).

## 5. Roster facts

- **Core agents: 3** — `Dude` (coordinator, routing, memory, definition and execution), `Spec Lead` (idea intake, specifications, plans and definition consistency), `Reviewer` (independent read-only review and readiness).
- **Generated `.github/agents/` has 19 agent files in this checkout**, of which 16 are pack agents and 3 core. Names: pack-authoring `agent-smith`, `pack-smith`, `prompt-smith`, `skill-smith`, `instruction-smith`; pack-coding `architect`, `coder`, `tester`, `reviewer`; `release-manager`; `strata-stylist`; `fluent-ui-specialist`; `shadcn-specialist`; `a2a-javascript-specialist`; `clearline-stylist`; `rubber-duck-retrospective`. Plus core `dude`, `dude-spec-lead`, `dude-reviewer`. Names are generated from installed pack contents, not a guarantee every project has these packs.
- One-line scopes: authoring agents create bundle artifacts; coding agents architect/implement/test/review; release manager handles release engineering; visual-system and UI specialists apply their named systems; A2A specialist covers JavaScript A2A; retrospective agent performs read-only reflection. Agent records and pack manifests are in [`src/agents/`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/src/agents), [`packs/`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/packs), and generated [`.github/agents/`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/.github/agents).

## 6. Canvas server capability envelope

The server routes in [`src/extensions/dude/lib/canvas-server.mjs`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/src/extensions/dude/lib/canvas-server.mjs) include:

- `GET /events` — server-sent events for live refresh.
- `GET /api/projection` — current Canvas workspace projection.
- `GET /api/work-index` — work index when input reader is available.
- `GET /api/freshness`; `POST /api/refresh` — inspect projection freshness and refresh it.
- `POST /api/viewport` — report viewport state.
- `GET|POST /api/canvas-preferences` — read/update Canvas preferences.
- `GET /api/packs` and `GET /api/packs?discover=1` — installed/available packs and discovery.
- `POST /api/packs/sources` — add/manage pack sources.
- `POST /api/packs/action` — pack operation.
- `GET /api/updates`; `POST /api/updates/action` — read update state and perform one update action.
- `GET|POST /api/github-session` — inspect/update session state.
- `GET /api/about` — about/version information.
- `GET /api/needs-you` — current Needs You state.
- `POST /api/needs-you/respond`, `/capture-receipt`, `/capture` — submit response, receipt, or capture.
- `POST /api/needs-you/review/open`, `/review/save`, `/review/seal`; `GET /api/needs-you/review/history` — review lifecycle/history.
- `POST /api/imports/request` — request artifact import.
- `GET /review-source/<id>/<path>` — read a bounded review resource for the review surface.
- Static UI/review assets are served separately. Routes can be gated by server capabilities; this list describes the server’s exposed paths, not a claim that every route is always enabled.

## 7. Gaps: important product areas not represented fully in Canvas

Canvas is not the complete Dude product. Current command/chat workflows for brainstorm and definition, task execution and lane selection, Beads tracking/sync, flags/recovery, independent review, closeout/retrospective, team roster editing/routing, memory and learning promotion, lint/self-check, portability, and A2A collaboration are absent or only indirectly projected. Backlog, mock persistence, skill customization, pack authoring, bundle upgrade improvements, routing map, and broader work handoffs appear as ideas rather than established Canvas capabilities.

## 8. Draft roadmap ideas

There are many historical and current idea ledgers, and **draft status does not mean committed roadmap**. The requested examples include these draft concepts (titles as recorded): **Agent orchestration metadata** (028), **Conversational brainstorm intake** (033), **GitHub issue work intake** (034), **Persistent design mockups** (044), **Backlog Canvas** (048), **Dude Canvas UI** (052), **Design-stage critique** (053), **Mockup opens in review** (054), **Canvas Needs You** (057), **Annotation direct manipulation** (059), **Dude Canvas workspace integration** (062), **Canvas settings** (063), **Canvas without Beads** (066), **Canvas skill customization** (070), **Canvas pack authoring** (071), **Canvas bundle upgrade** (072), **Canvas artifact import** (073), **Canvas routing map** (087), **Multi-feature ship** (088), **Agent coordination announcements** (090), **Nonblocking agent conversations** (092), and **Durable agent supervision** (093). Also present among draft ideas are cross-machine feature reservations (091) and trusted agent pairing (095). See [`.dude/ideas/`](/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram/.dude/ideas); these are intent signals, not delivered features.