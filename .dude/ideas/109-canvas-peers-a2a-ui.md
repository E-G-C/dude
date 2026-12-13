---
title: Peers A2A Collaboration UI
slug: canvas-peers-a2a-ui
status: draft
spec_path:
depends-on: dude-canvas-redesign, trusted-agent-pairing
work_intent: create
work_domain: code
---

# Idea: Peers A2A Collaboration UI

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds a top-level collapsible `Peers` Agent-to-Agent (A2A) collaboration section directly below `Team & knowledge` in Canvas's left rail, with a `+` button to pair with another Dude locally or over a private LAN, showing paired peers, peer details, nonblocking conversations, bounded `.dude/state/a2a/` transcripts, and a guided pairing wizard built over Dude's implemented A2A engine (`068`, `089-feature-number-reservations`, and `095`, with optional later integration of drafts `090` and `092`).

At 2026-12-11T02:35:03Z (`2026-12-10T21:35:03.318-05:00`), attaching an annotated screenshot showing `Peers >` directly under `Team & knowledge >` on the left rail, the user wrote:

> - Add another top level section on the left rail dedicated for agent to agent collaboration. This section we can call it peers. I have provided a screenshot annotated. There you're going to probably want to add a plus sign somehow to indicate that you would like to peer with another dude to share or work or collaborate with that other dude through the network or locally and that will expand the agent to agent collaboration features that we have in the future so we're representing now the ui where it's going to be how it's going to start looking up take a look to the agent to agent collaboration features already implemented see if there are things that we should take into consideration, for example, how to pair another dude with another dude, and probably the UI that needs to happen for that, so we can start materializing and giving shape to that feature.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should the first `Peers` UI keep local-root `dude a2a approve <code>` as an explicit handoff step in the pairing wizard (preserving Feature `068` and `095`'s trust boundary), or request a separate trust-boundary amendment for in-Canvas owner approval?
   Answer:
2. Which external-config and standing-pairing actions (writing profile JSON outside Git, checking external path safety, activating or stopping the active peer, and deleting `.pairings/` records to revoke) should Canvas run directly versus present as guided commands?
   Answer:
3. When a user opens a conversation on an inactive paired peer while another peer is active, should Canvas prompt to run `dude a2a stop` first so the single-active-peer rule stays explicit?
   Answer:
4. Should the initial scope target only implemented A2A features (`068`, `089-feature-number-reservations`, and `095`) and leave `090-agent-coordination-announcements` and `092-nonblocking-agent-conversations` as later extensions once defined?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 7, and `Revision 8 (Peers A2A Section & Guided Pairing UI)`).

### Implemented A2A Engine Realities

Production Peers UI builds on `src/extensions/dude/lib/a2a.mjs`, `a2a-pairing.mjs`, `a2a-collaboration.mjs`, `a2a-transport.mjs`, and `a2a-transcript.mjs`, plus defined features `068-agent-to-agent-communication`, `089-feature-number-reservations`, and `095-trusted-agent-pairing` (with optional later integration for draft ideas `090-agent-coordination-announcements` and `092-nonblocking-agent-conversations`). Any production UI must account for six realities in the implemented engine:

1. **Default off and single active peer at a time:** Nothing listens and no A2A runtime loads until one profile is activated; switching peers requires `dude a2a stop` first.
2. **Loopback or private-LAN mutual TLS (mTLS) with pinned SHA-256 fingerprint:** Endpoints must be literal loopback (`127.0.0.1`, `::1`) or private-LAN (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`) addresses with pinned peer SHA-256 certificate fingerprints.
3. **`Ask` and `Serve` roles and restricted evidence worker:** `Serve` profiles declare evidence roots, optional preapproved verification commands (commit-pin or worktree policy), and a restricted worker using either a token file or Windows saved sign-in (`existing-sign-in`), keeping the main agent unblocked.
4. **External config and digest-only `.pairings/` outside Git (Feature 095):** Profile config JSON and `.pairings/<sha256(profileId)>.json` (`{"version":1,"bindingSha256":"..."}`, at most 1 KiB, zero secrets, keys, or codes) must stay outside the workspace and outside every Git checkout or worktree.
5. **4,490-byte complete-proposal and local-root consent boundary:** Each owner must review the complete native proposal (`PEER`, `SHARING`, `COMMANDS`, `WORKER`, `PAIRING`, `RISKS`) within the 4,490-byte cap and approve through local root input (`dude a2a approve <code>`); Canvas cannot silently replace owner approval without an explicit future trust-boundary change.
6. **Bounded `.dude/state/a2a/` transcripts and untrusted peer text:** Nonblocking conversations write `.dude/state/a2a/<operationId>.jsonl` (at most 1 MiB per file, maximum 10 retained files, manual prune; excludes credentials, TLS keys, approval codes, worker prompts, and model reasoning), and peer replies remain untrusted information, never permission, a reservation, or task authority.

### Preserved Prototype References

- Preserved Round 5 `rev8` prototype (`Peers` left-rail section with `+` pairing button, `Peers` overview, `Peer detail`, and 4-step `Pair with a Dude` wizard): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-peers.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev8/r5v8-peers-overview-1440.png`, `rev8/r5v8-peers-detail-transcript-1440.png`, and `rev8/r5v8-peers-pair-wizard-1440.png`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
