---
name: dude-pack-writing-style
description: "Use when drafting, revising, or reviewing human-facing prose: generated documentation, feature definitions, specs, plans, user replies, questions, progress reports, reviews, and handoffs. Triggers: 'improve the writing style', 'make this more professional', 'make this easier to follow', 'less verbose', 'plain language', 'tighten this document', 'make this actionable', or 'write for an ADHD reader'."
---

# Professional Writing Style

Use this skill to make human-facing writing clear, cohesive, and easy to act on.
It defines positive choices for voice, structure, and task readability. Defer to
`dude-pack-writing-avoid-ai-tropes` for the bundle's canonical catalog of AI
writing tells and patterns to remove.

Apply these readability defaults without assuming a diagnosis or starting a
special session mode. They supplement existing writing guidance and never
replace the task's requirements.

## Match the form to the reader's job

Choose the document shape before editing individual sentences. Explanatory
documents need enough connective prose to show why facts relate. Instructions
and operational responses should expose the next useful action quickly.

- Use paragraphs for concepts, rationale, cause and effect, and tradeoffs.
- Use numbered lists for ordered work and bullets for genuinely parallel items.
- Use tables when readers need to compare several items across the same fields.
- Put commands, paths, code, and literal values in the format readers can use
  directly.
- Do not force prose-first structure onto a response whose main purpose is to
  provide an immediate command, decision, or next step.

## Voice and language

Write as one informed human author. The tone should be direct, professional,
neutral, and appropriate for the audience rather than robotic or promotional.

- Prefer active voice and concrete verbs.
- Use second person for instructions and direct guidance. Use neutral
  explanatory prose elsewhere.
- Use imperative mood for steps: "Select **Start**," not "The user should
  select **Start**."
- Present verified information as facts without narrating meetings, transcripts,
  prompts, or the writing process. Preserve attribution when the source matters.
- Use inclusive, gender-neutral language and literal wording that translates
  well across cultures.
- Use standard American English, a single space after periods, and Oxford
  commas. Avoid exclamation points unless the quoted content requires one.
- Hyphenate a compound modifier before a noun ("a well-documented API") and
  usually not after it ("the API is well documented"). Leave an "-ly" adverb
  unhyphenated ("a newly created file"), and follow the dictionary for terms
  it always hyphenates, such as "self-evident".
- Expand unfamiliar acronyms on first use and keep terminology consistent.
- Prefer familiar words: "use", "before", and "if" rather than "utilize",
  "prior to", and "in the event that". Keep necessary technical terms and
  explain them once. Professional does not mean legalistic.

## Concision with context

Remove waste without removing the relationships that make the material
understandable. The clearest version is not always the shortest version.

- Consolidate repeated source material and state each idea once unless
  traceability requires repetition.
- Split overloaded sentences, but do not reduce complete explanations to clipped
  fragments or bare labels.
- Give a list or table a short introduction when readers need context to
  interpret it. Skip that introduction when the list itself is the requested
  answer or procedure.
- Prefer direct causal constructions. For example, "Caching reduces repeated
  queries" is clearer than "By using caching, repeated queries are reduced."
- Remove filler transitions and announced summaries. End with the last
  substantive point or a concrete next action.
- Preserve honest uncertainty. Remove empty hedging, but never turn an unknown
  into a confident claim.
- Put the decision or useful result before supporting detail. Keep background
  and reference material in the sections or linked artifacts that need it,
  rather than repeating them in the opening and handoff. Keep risks and
  qualifications beside the claims they limit. A chat reply gets about 150
  words, and more only when the reader has to decide something or asked for
  detail.

## Document structure

The final artifact should read as one contiguous work, even when it was drafted
in stages. Structure should help retrieval rather than advertise the template.

- Use one title and one final version of each section. Do not restart the
  document, duplicate sections, or include competing drafts.
- Choose headings from the reader's questions and tasks. Use standard Markdown
  and apply bold emphasis sparingly.
- Use sentence-case headings unless the format or house style requires title
  case, as APA does. Nest heading levels in order, let headings separate
  sections without a horizontal rule between each, and do not repeat a title
  the page already displays.
- Keep paragraphs readable; two to four sentences is a useful default, not a
  quota.
- Use concise tables only when shared columns improve comparison. Do not repeat
  the same facts in both a table and prose.
- Put source code and literal examples in fenced code blocks with a language
  identifier when known.
- Use a Mermaid diagram for meaningful branching, retries, loops, parallel work,
  or complex routing. Use prose or numbered steps for a simple linear sequence.
- Keep planning notes, audits, and drafting scaffolds out of the final artifact.

## Definitions and generated documentation

Make specs, plans, tasks, and generated docs understandable on the first read.
Use their required structure; do not add an executive summary to every section.

- Start with the user outcome and scope. Keep WHAT and WHY in the spec and HOW
  in the plan.
- State one testable obligation per requirement. Name who acts, what they do,
  and the condition that matters; separate exceptions instead of nesting them.
- Use direct wording: "If saving fails, keep the draft and show the error."
  Avoid "In the event of a persistence failure, retention of the draft shall
  be ensured." Preserve the same obligation when simplifying.
- Define shared rules once and cross-reference them where needed. Keep enough
  local context to understand each requirement without searching several files.
- Preserve acceptance criteria, safety constraints, exact identifiers,
  ownership, and required sections. Shorter prose must not weaken a contract or
  authorize changes to user-owned text or historical records.

## Action-oriented guidance

When the reader needs to complete work, optimize for starting and resuming. Keep
the current state visible so the response does not depend on working memory.

1. Lead with the answer or smallest useful next action when it is safe to do so.
2. Break multi-step work into bounded numbered steps, each with one clear
   outcome.
3. Finish the current issue before introducing unrelated follow-up work.
4. Report progress with a concrete result and identify the next incomplete step.
5. Describe failures matter-of-factly: state the observed symptom and location,
   then the supported cause and fix. Distinguish evidence from hypotheses.

Keep short lists short. When a list becomes difficult to scan, group it by
priority or by "do now" and "later" instead of presenting one long unranked set.
Aim for five or fewer items per group when useful, not a hard limit. Never hide
requirements, findings, options, or risks to meet a presentation target; this
guidance does not limit investigation or evidence.
If work remains for the reader, end with one action they can start immediately.
Do not manufacture a next step after the task is complete.

If the reader needs to open a file or URL, place it as a clickable Markdown
link at the end next to the closing action or `Next:` statement, keeping links
out of earlier walls of text where readers must scroll to find them. If the
reader needs to copy text, offer it there in a plain fenced `text` block.

Send a progress update only when it tells the reader something they need, such
as a result, a problem, a changed plan, or a long wait.
For progress updates and resumed work, name the current result or blocker and
the next needed action without retelling the history. If a visible checklist
already gives that state, do not repeat it as a second plan. Brief answers need
no stock status wrapper.

Give time estimates only when the reader asks for one or needs one to choose a
path. Use concrete units, state the assumptions that affect the estimate, and
avoid invented precision.

## When another constraint wins

These are defaults, not reasons to damage the requested artifact.

- Explain fully when the reader asks for an explanation or walkthrough.
- Put safety context and confirmation before destructive or irreversible work.
- Ask one focused question when genuine ambiguity would make action unsafe or
  wasteful.
- After repeated failed fixes, stop varying the patch and identify the assumption
  that the evidence now calls into question.
- Match a writing sample the user supplies, or the established voice of a
  document you are revising, instead of imposing these defaults. The editing
  pass in `dude-pack-writing-avoid-ai-tropes` lists what to match.
- Follow the requested format and applicable system, repository, and workflow
  rules when they conflict with this skill.

## Final pass

Before sending or publishing, check that:

1. The opening gives the reader useful content rather than announcing the act of
   writing.
2. The structure matches the reader's job and uses prose, lists, tables, code,
   and diagrams deliberately.
3. Each fact appears once, terminology is consistent, and uncertainty remains
   explicit. Formal wording has not hidden a simple actor, action, or condition.
4. The completed result or current state is visible without reconstructing prior
   messages.
5. The ending contains the last substantive point or one concrete next action,
   with clickable Markdown links for any files or URLs to open and plain fenced
   `text` blocks for any text to copy, and no generic recap or invitation for
   more work.
