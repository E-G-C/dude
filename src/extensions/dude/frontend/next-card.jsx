import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Check, CircleArrowRight, CircleDot, Coffee, CornerDownRight, Hourglass, Inbox, Info, MessageCircleQuestionMark, MessageSquare, MousePointerClick, Pencil,
  Plus, ScanEye, ShieldAlert, Sparkles, Split, Trash2,
} from 'lucide-react';
import { resolveRequestDisplay } from '../lib/request-display.mjs';
import { Button } from './components/ui/button.jsx';
import { Field, FieldLabel } from './components/ui/field.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Ico, Track } from './diagrams.jsx';
import { Markdown } from './markdown.jsx';
import { OUTDATED } from './use-canvas-data.js';

/*
 * 113: Dude's next step, or a request that Dude waits for, as a card at the top of a page. The word, the icon, and the part
 * between the text and the buttons show what Dude intends. The main button answers, or opens the place that Canvas already has for it.
 */

// What the user does, its icon, and its tone: `quiet` needs nothing from the user, `act` does, and `care` is a risky step.
const DECIDE = ['Decide', Split, 'act'], TRY = ['Try it out', MousePointerClick, 'act'], QUESTION = ['Answer a question', MessageCircleQuestionMark, 'act'];
const KINDS = {
  nothing: ['Nothing to do now', Coffee, 'quiet'], know: ['Good to know', Info, 'quiet'],
  decision: DECIDE, new_work: ['Start new work', Plus, 'act'], open_questions: ['Answer questions', MessageCircleQuestionMark, 'act'],
  next_stage: ['Next stage', CircleArrowRight, 'act'], try: TRY,
  // The classes of requests.
  onboarding: QUESTION, fact: QUESTION, preview: ['Review a mockup', ScanEye, 'act'], manual_observation: TRY,
  permission: ['Allow', ShieldAlert, 'care'], scope_choice: DECIDE,
};
/** The word for a kind of next step or a class of requests, everywhere in Canvas. */
export const kindWord = kind => KINDS[kind][0];

// The three ways in New work, with its words and icons. `go` is their `mode` there.
const WAYS = [{ label: 'Describe work', icon: 'defined', go: 'describe', way: true }, { label: 'GitHub issue', icon: CircleDot, go: 'github', way: true },
  { label: 'Report a problem', icon: 'flag', go: 'problem', way: true }];
const TRACKS = { nothing: 'What happens now and next', decision: 'Where it stands', next_stage: 'Stages' };
// What happens to every entry of a list: its sign, and the same in words for a screen reader.
const EFFECTS = { add: [Plus, 'To add'], change: [Pencil, 'To change'], delete: [Trash2, 'To delete'] };

/**
 * The card for Dude's next step. `stages` says where its work item stands, and `ship` whether that item's page offers `Ship`.
 * A button with `go` opens that place, one with `ask` opens the text field, and all others answer. `main` is the main way on.
 */
export function stepCard(step, stages, ship) {
  const { kind, steps } = step, note = kind === 'note', stage = kind === 'next_stage', suggested = step.answers.some(answer => answer.suggested);
  return {
    ...step, kind: !note ? kind : steps ? 'nothing' : 'know', own: !note && kind !== 'new_work', steps: kind === 'try' && steps,
    track: stage ? stages : kind !== 'try' && steps?.map((text, i) => ({ label: <Markdown text={text} />, ...(i ? { k: 'up' } : { k: 'cur', word: 'Now' }) })),
    answers: [
      ...(note ? [{ label: 'Got it', close: true }] : kind === 'new_work' ? WAYS : []),
      ...(kind === 'open_questions' ? [{ label: 'Answer the questions', go: 'questions', main: true }] : []),
      ...step.answers.map((answer, i) => ({ ...answer, main: answer.suggested || (stage && !suggested && !i), icon: answer.label === 'Define' && 'defined' })),
      ...(step.a2ui ? [{ label: 'Choose in a form', icon: Inbox, go: 'form', main: !step.answers.length }] : []),
      ...(stage && ship ? [{ label: 'Ship', icon: 'play', go: 'ship' }] : []),
    ],
  };
}

const OPEN = { permission: 'Open the permission', manual_observation: 'Report the result', preview: 'Open in Inbox' };
/**
 * The card for a request. Dude waits for it, and its button opens the place where the user answers: `review` for a mockup, or else Inbox.
 * A mockup is approved in Inbox, too. So once the user has looked at it (`reviewed`), that comes first.
 */
export function requestCard({ requestHandle: id, request }, review, reviewed) {
  const { class: kind, fields } = request, { title, body } = resolveRequestDisplay(request);
  // The server has a picture if one of the mockup's files is a PNG with the same name.
  const png = review && fields.artifact.path.replace(/^.*(\/.*)\..*$/, '$1.png');
  const look = review && { label: 'Open in Review', icon: MessageSquare, go: 'review', main: !reviewed };
  const answer = (!review || reviewed) && { label: review ? 'Approve in Inbox' : OPEN[kind] ?? 'Open the question', icon: Inbox, go: 'request', main: true };
  return {
    id, kind, title, waiting: true, why: kind === 'permission' ? fields.consequences : body ?? request.whyHuman,
    steps: fields.steps, targets: fields.targets, effect: fields.effect, picture: png && fields.assets.some(({ path }) => path.endsWith(png)) && `/api/needs-you/picture?requestHandle=${id}`,
    answers: [answer, look].filter(Boolean),
  };
}

/** Canvas's own icon by its name, or one from Lucide. */
const icon = (Icon, at) => Icon && (typeof Icon === 'string' ? <Ico n={Icon} data-icon={at} /> : <Icon data-icon={at} aria-hidden="true" />);

const split = title => { const parts = title.split('`'); return parts.length % 2 ? parts : [title]; };
/** A title is plain text, but code in backticks looks like code. */
export const Coded = ({ title }) => split(title).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
/** The same title for a screen reader, without the backticks. */
export const plain = title => split(title).join('');

/** How a card and the page of its message start: what the user does, for which work item, and whether Dude waits. Then the title. */
export function Sign({ card: { kind, title, waiting }, row, onItem, as: Title = 'h1', titleId }) {
  const [word, Icon] = KINDS[kind];
  return <>
    <div className="dude-next-sign">
      <span className="dude-next-icon"><Icon aria-hidden="true" /></span>
      <p className="dude-next-kind">
        <span className="dude-next-word">{word}</span>
        {row && <Button variant="link" size="xs" className="dude-next-item" onClick={() => onItem(row.context)}>{row.number} {row.title}</Button>}
        {waiting && <span className="dude-wait-flag"><Hourglass aria-hidden="true" className="size-3.5 shrink-0" />Dude is waiting for this</span>}
      </p>
    </div>
    <Title id={titleId} tabIndex={-1} className="dude-title dude-next-title"><Coded title={title} /></Title>
  </>;
}

/** What it is about, entry by entry: things, open questions with Dude's recommendations, or names. */
function List({ items, questions, targets, effect }) {
  const [Icon, words] = EFFECTS[effect] ?? [], sign = Icon ? <Icon aria-hidden="true" /> : <i />;
  // Names never break while there is room, so the columns are as wide as the longest one.
  return <ul role="list" className="dude-next-list" aria-label={words} data-list={questions ? 'questions' : targets ? 'names' : undefined}
    style={targets && { '--longest': Math.max(...targets.map(({ target }) => target.length)) }}>
    {items?.map(({ text, detail }, i) => <li key={i}>{sign}<Markdown text={detail ? `**${text}${/[.:?!]$/.test(text) ? '' : ':'}** ${detail}` : text} /></li>)}
    {questions?.map(({ number, prompt, recommendation }) => <li key={number}><span className="dude-rqa-qnum">Q{number}</span><div>
      <div className="dude-next-question"><Markdown text={prompt} /></div>
      {recommendation && <div className="dude-next-recommended"><Sparkles aria-hidden="true" /><div><Markdown text={`**Recommended:** ${recommendation}`} /></div></div>}
    </div></li>)}
    {targets?.map(({ target }) => <li key={target}>{sign}<code>{target}</code></li>)}
  </ul>;
}

/** What to do, in this order. Without the role, Safari doesn't say that a list with its own numbers is one. */
export const Steps = ({ steps }) => <ol role="list" className="dude-next-steps">{steps.map((step, i) => <li key={i}><Markdown text={step} /></li>)}</ol>;

/** The mockup itself, small. It has its space from the start, so that nothing moves when it arrives. If there is no picture, it's gone. */
function Picture({ src, onClick }) {
  const [missing, setMissing] = useState(false);
  return <button type="button" className="dude-next-picture" hidden={missing} aria-label="Picture of the mockup. Open in Review." onClick={onClick}>
    <img src={src} alt="" onError={() => setMissing(true)} />
  </button>;
}

const focusOn = node => {
  if (node.localName === 'h1') node.tabIndex = -1;
  node.focus({ preventScroll: true });
};

/**
 * Sends an answer, and says why if nothing was sent, or if Dude has asked something else by now (`outdated`). `place` is what takes the place
 * of the pressed button: the line that says what Dude got, or that reason. Without either, it's the page's `heading`. The focus moves there
 * if its button is gone or disabled. On the page of a `form`, the reason also has to come into view, with the pressed button if both fit.
 */
export function useAnswer({ card, outdated, form, onAnswer, heading }) {
  const place = useRef(null), [result, setResult] = useState(null), replaced = form && outdated;
  useLayoutEffect(() => {
    const node = (result || replaced) && (place.current ?? heading()), at = document.activeElement;
    if (!node) return;
    if (at.matches(':disabled') || (result && at.contains(node))) focusOn(node);
    if (form) for (const part of [at, node]) part.scrollIntoView({ block: 'nearest' });
  }, [result, replaced]);
  const send = async body => {
    setResult(null);
    const problem = await onAnswer(body);
    if (problem !== undefined) setResult({ card, problem });
  };
  return { place, send, clear: () => setResult(null), problem: result?.problem ? <Notice intent="warning" focusRef={place}
    title={result.card.id !== card?.id && <Coded title={result.card.title} />}>{' '}{result.problem}</Notice> : outdated && <Notice intent="warning" focusRef={place}>{OUTDATED}</Notice> };
}

/**
 * `writing` is the open text field: `{ from, label, answer, text }`. While it is open, its card stays, even if it is `outdated`. `onGo(place)` opens a
 * place, and `onAnswer(body)` returns why nothing was sent. Without a card, only that reason is left to say.
 */
export function NextCard(props) {
  const { card, row, page, outdated, writing, onWriting, onGo, onItem, heading } = props;
  const id = useId(), field = useRef(null), back = useRef(null), { place, send, clear, problem } = useAnswer(props);
  // To the field that has just opened, or back to the button that opened it. If its question is outdated, to what comes next.
  useLayoutEffect(() => {
    if (back.current) focusOn(field.current ?? document.getElementById(back.current) ?? heading());
    back.current = null;
  }, [writing?.from]);
  if (!card) return problem || null;
  const { sent, track, picture, steps } = card;
  if (sent) return <section className="dude-next" data-sent="" aria-label="Your answer">
    <p ref={problem ? undefined : place} tabIndex={-1} role="status" className="dude-next-sent">
      <Check aria-hidden="true" className="size-4 shrink-0" />
      <span className="dude-next-said">Sent to Dude: <b>{sent.map(({ value }) => value).join(sent[0].label === 'Answer' ? ': ' : '; ')}</b></span>
      <span className="dude-quiet">Dude is working on it.</span>
    </p>
    {problem}
  </section>;
  const leave = (to, writing) => { clear(); back.current = `${id}-${to}`; onWriting(writing); };
  const write = (from, label, answer) => leave(from, { from, label, answer, text: '' });
  const press = ({ label, go, ask, close }, at) => {
    if (go) onGo(go);
    else if (ask) write(at, ask, label);
    else void send(close ? {} : { answer: label });
  };
  // The keys change with the card, so that a key press meant for the old card can't answer the new one.
  const buttons = (which, className, content) => card.answers.map((answer, at) => which(answer) && <Button key={`${card.id}-${at}`} id={`${id}-${at}`}
    variant={answer.main ? 'default' : 'secondary'} className={className} data-way={answer.way && ''} data-review-entry={answer.go === 'review' ? card.id : undefined}
    aria-description={answer.suggested && !answer.detail ? 'Suggested' : undefined} onClick={() => press(answer, at)}>{content(answer)}</Button>);
  const ways = card.answers[0]?.way, tiles = card.answers.some(({ detail }) => detail), ready = !outdated && writing?.text.trim();
  return <section className="dude-next" data-tone={KINDS[card.kind][2]} aria-labelledby={`${id}-t`}>
    <Sign card={card} row={row} onItem={onItem} as={page ? 'h1' : 'h2'} titleId={`${id}-t`} />
    {card.why && <Markdown text={card.why} />}
    {track && <Track label={TRACKS[card.kind]} steps={track} />}
    {(card.items || card.questions || card.targets) && <List {...card} />}
    {picture && <Picture key={picture} src={picture} onClick={() => onGo('review')} />}
    {steps && <Steps steps={steps} />}
    {writing ? <div className="dude-next-field">
      <Field>
        <FieldLabel htmlFor={`${id}-f`}>{writing.label}</FieldLabel>
        <Textarea ref={field} id={`${id}-f`} rows={3} value={writing.text} onChange={event => onWriting({ ...writing, text: event.target.value })} />
      </Field>
      {problem}
      <div className="dude-next-answers">
        <Button variant="default" disabled={!ready} focusableWhenDisabled onClick={() => ready && void send({ answer: writing.answer, text: writing.text })}>Send</Button>
        <Button onClick={() => leave(outdated ? 't' : writing.from, null)}>Cancel</Button>
      </div>
    </div> : <>
      {problem}
      {ways && <div className="dude-next-tiles">{buttons(({ way }) => way, 'dude-next-tile', way => <>{icon(way.icon)}<b>{way.label}</b></>)}</div>}
      {tiles && <div className="dude-next-tiles">{buttons(({ detail }) => detail, 'dude-next-tile', ({ label, detail, suggested }) => <>
        <span className="dude-next-tile-head"><b>{label}</b>{suggested && <span>Suggested</span>}</span>
        <span className="dude-next-then"><CornerDownRight aria-hidden="true" /><Markdown text={detail} allowLinks={false} /></span>
      </>)}</div>}
      <div className="dude-next-answers">
        {buttons(({ way, detail }) => !way && !detail, undefined, answer => <>{icon(answer.icon, 'inline-start')}{answer.label}</>)}
        {card.own && <Button id={`${id}-own`} variant="ghost" className="dude-next-own" onClick={() => write('own', 'Your answer')}>Write my own answer</Button>}
      </div>
    </>}
  </section>;
}
