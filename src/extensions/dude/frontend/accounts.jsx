import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { LiveAnnouncerProvider } from './components/ui/live-announcer.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { checkedTime } from './about.jsx';

/*
 * Settings > Accounts (089 / 099): the session's optional GitHub sign-in.
 * It discloses Dude's OAuth App (`Ov23liG1pVFOML0vKqsF`) and classic `repo`
 * scope before Sign in starts anything, shows GitHub's own code with its
 * expiry as a time of day, names the account in use, and links to GitHub's
 * Authorized OAuth Apps settings for revocation. Its words depend only on the
 * sign-in session. GitHub's two pages are fixed addresses, never sent by data.
 */
const GITHUB_DEVICE = 'https://github.com/login/device';
const GITHUB_APPS = 'https://github.com/settings/applications';
const SIGN_IN_WHY = [
  "Optional. Without sign-in, Canvas reads public github.com repositories anonymously: 60 requests an hour, shared with everything else on your network address. Sign in to browse open issues in public and private repositories you can access, and to use your own GitHub allowance for public pack reads.",
  "Sign-in uses Dude's GitHub OAuth App (Ov23liG1pVFOML0vKqsF) with the repo scope. GitHub's classic repo scope also allows repository writes, because GitHub offers no read-only scope for private repositories; Canvas itself only reads open issues and packs. You approve on github.com with a short code; Dude never sees your password.",
];
const READS = 'public pack reads and open-issue browsing';
const STILL_OUT = `You're still signed out, so ${READS} stay anonymous.`;
const SIGN_IN_OUTCOMES = {
  cancelled: { intent: 'info', title: 'Sign-in cancelled', text: () => `${STILL_OUT} If you approve the code on GitHub now, Dude won't use it.` },
  denied: { intent: 'info', title: 'Sign-in declined on GitHub', text: () => `The request was declined on GitHub. ${STILL_OUT}` },
  expired: { intent: 'warning', title: 'Code expired', text: () => `The code expired before it was approved. ${STILL_OUT} Choose Sign in for a new code.` },
  unreachable: { intent: 'error', title: "Couldn't reach GitHub",
    text: () => `Sign-in didn't finish because Dude couldn't connect to GitHub. ${STILL_OUT} Check your connection, then choose Sign in to try again.` },
  unavailable: { intent: 'warning', title: 'Sign-in unavailable',
    text: () => `Dude's OAuth App registration isn't set up for device sign-in, so sign-in can't start. Dude's maintainers need to set it up. ${READS[0].toUpperCase()}${READS.slice(1)} stay anonymous, and local folders work as before.` },
  failed: { intent: 'error', title: "Sign-in didn't finish",
    text: () => `GitHub's answer couldn't be used, so Dude kept no access. ${STILL_OUT} Choose Sign in to try again.` },
  signed_out: { intent: 'info', title: 'Signed out', text: () => <>Dude forgot the access, so {READS} are anonymous again. Local sign-out does
    not revoke GitHub&apos;s authorization; revoke it in GitHub&apos;s Applications settings at <GitHubLink url={GITHUB_APPS} data-github-revoke="" />,
    under Authorized OAuth Apps.</> },
  rejected: { intent: 'warning', title: 'Signed out: GitHub rejected the access',
    text: () => `GitHub no longer accepts the access Dude was using, for example because it was revoked on GitHub. Dude forgot it, so ${READS} are anonymous again.` },
};
// What the polite status, or the alert, says as each outcome arrives.
const SIGN_IN_SAID = {
  cancelled: { text: "Sign-in cancelled. You're still signed out." },
  denied: { text: "Sign-in declined on GitHub. You're still signed out." },
  expired: { text: "Code expired. You're still signed out.", alert: true },
  unreachable: { text: "Couldn't reach GitHub. You're still signed out.", alert: true },
  unavailable: { text: "Sign-in unavailable. You're still signed out.", alert: true },
  failed: { text: "Sign-in didn't finish. You're still signed out.", alert: true },
  signed_out: { text: `Signed out. ${READS[0].toUpperCase()}${READS.slice(1)} are anonymous again.` },
  rejected: { text: `Signed out: GitHub rejected the access. ${READS[0].toUpperCase()}${READS.slice(1)} are anonymous again.`, alert: true },
};
/** What a sign-in state shows, as one comparable value. */
const sessionKey = view => [view.state, view.outcome, view.userCode, view.login].join('|');
// The outcome bar's words are announced from the shell (see githubSessionSaid), not again as it mounts.
const SILENT = Object.freeze({ announce: () => {} });

/**
 * What a change of the session's GitHub sign-in says, or null. The shell
 * announces it outside Settings > Accounts, so a result is heard from any view.
 * A tab's first read says nothing; this tab's own action says its result even
 * when nothing changed, as Sign in does again while sign-in is unavailable.
 * @param {any} before @param {any} after @param {boolean} acted
 * @returns {{ text: string, alert?: boolean } | null}
 */
export function githubSessionSaid(before, after, acted) {
  if (!before || !after || (!acted && sessionKey(before) === sessionKey(after))) return null;
  if (after.state === 'requesting') return { text: 'Getting a code from GitHub.' };
  if (after.state === 'waiting') {
    return { text: `Your code is ${[...after.userCode].join(' ')}. Go to github.com/login/device and enter it to approve. Waiting for your approval.` };
  }
  if (after.state === 'signed_in') return { text: `Signed in as @${after.login}.` };
  return SIGN_IN_SAID[after.outcome] ?? null;
}

/**
 * A fixed GitHub page in a new tab, as About's repository link: its address is
 * the visible, selectable text. Each line of it is a target at least 24px tall
 * while the focus ring stays on the text (see `.dude-padded-link` in styles.css).
 */
export function GitHubLink({ url, className, ...rest }) {
  const parts = url.replace(/^https:\/\//, '').split(/(?<=\/)/), last = parts.pop();
  return <a href={url} target="_blank" rel="noopener noreferrer"
    className={className ? `dude-link dude-padded-link ${className}` : 'dude-link dude-padded-link'}
    aria-label={`${url} (opens in a new tab)`} {...rest}>
    <span className="dude-padded-link-target">https://{parts.map((part, index) => <React.Fragment key={index}><wbr />{part}</React.Fragment>)}<wbr />
      <span className="dude-github-link-tail">{last}<ExternalLink className="dude-link-icon size-4" aria-hidden="true" /></span></span>
  </a>;
}

function Progress({ children }) {
  return <div className="dude-github-progress" data-github-progress="">
    <Spinner size="sm" className="shrink-0 mt-0.5" aria-hidden="true" /><span>{children}</span></div>;
}

/**
 * The one GitHub sign-in of the session. Every panel shows the sign-in the
 * server holds, from the page's safe state alone. Its one button is Sign in,
 * Cancel, or Sign out, and stays the same element, so focus stays on it as the
 * phase changes. A result that arrives while focus is in the section moves
 * focus to that result: the outcome bar, or the account once signed in; Cancel
 * keeps it on Sign in. A result never moves focus from anywhere else: not after
 * Tab or a click elsewhere, even on words that take no focus, and not while
 * Accounts is hidden. The one exception keeps focus from being lost: when the
 * focused control itself goes with the change, such as the verification link
 * once GitHub approves, its result takes focus. Nothing here reads packs.
 */
function GitHubSignIn({ view, acted, onAction }) {
  const ids = useId();
  const section = useRef(null), action = useRef(null), bar = useRef(null), account = useRef(null);
  // Focus is in the section, or was until rendering removed the control that had it.
  const inside = useRef(false);
  const seen = useRef({ view, acted });
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { view, acted };
    if (before.acted === acted && sessionKey(before.view) === sessionKey(view)) return;
    const at = document.activeElement;
    if (!section.current?.contains(at) && !(inside.current && (!at || at === document.body))) return;
    const result = view.state === 'signed_in' ? account.current
      : view.state === 'signed_out' && view.outcome && view.outcome !== 'cancelled' ? bar.current : action.current;
    if (result && result !== document.activeElement) result.focus();
  }, [view, acted]);
  const outcome = view.state === 'signed_out' ? SIGN_IN_OUTCOMES[view.outcome] : null;
  const [label, op] = view.state === 'signed_out' ? ['Sign in', 'start'] : view.state === 'signed_in' ? ['Sign out', 'sign-out'] : ['Cancel', 'cancel'];
  const why = <>
    {SIGN_IN_WHY.map(text => <p key={text}>{text}</p>)}
    <p>Credentials live in memory for this session only, are never saved to disk, and are never sent on raw pack downloads or to non-GitHub
      hosts. Local Sign out forgets the access in Dude without revoking GitHub&apos;s authorization; revoke it in GitHub&apos;s Applications
      settings at <GitHubLink url={GITHUB_APPS} data-github-revoke="" />, under Authorized OAuth Apps.</p>
  </>;
  return <section ref={section} className="dude-github-sign-in" aria-labelledby={`${ids}-title`} data-github-signin={view.state}
    onFocus={() => { inside.current = true; }}
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      // Focus went to another control outside: the person moved it.
      if (event.relatedTarget) { inside.current = false; return; }
      // Focus went nowhere: a click on words that take no focus, leaving the
      // page, or a blur call, unless rendering removed the focused control,
      // which is gone from the page once this task's rendering is over.
      const node = event.target;
      queueMicrotask(() => { if (node.isConnected) inside.current = false; });
    }}>
    <h2 id={`${ids}-title`} className="dude-pack-metadata-heading">GitHub sign-in</h2>
    {outcome && <LiveAnnouncerProvider value={SILENT}>
      <Notice focusRef={bar} role="group" intent={outcome.intent} narrow className="self-stretch"
        title={outcome.title} titleId={`${ids}-outcome`}
        aria-labelledby={`${ids}-outcome`} aria-describedby={`${ids}-outcome-text`} data-github-outcome={view.outcome}>
        <div id={`${ids}-outcome-text`}>{outcome.text()}</div>
      </Notice>
    </LiveAnnouncerProvider>}
    <div className="dude-github-sign-in-body" data-github-body="">
      {view.state === 'signed_out' && why}
      {view.state === 'requesting' && <>{why}<Progress>Getting a code from GitHub...</Progress></>}
      {view.state === 'waiting' && <>
        <p>Go to <GitHubLink url={GITHUB_DEVICE} data-github-device="" /> and enter this code:</p>
        <p className="dude-github-code" data-github-code="">{view.userCode}</p>
        <p>It expires at <time dateTime={view.expiresAt} data-github-expiry="">{checkedTime(view.expiresAt)}</time>. Approving grants
          session-only <code>repo</code> scope so Canvas can read open issues in public and private repositories and use your allowance for pack
          reads.</p>
        <Progress>Waiting for your approval on GitHub. This updates on its own a few seconds after you approve.</Progress>
      </>}
      {view.state === 'signed_in' && <>
        <p ref={account} tabIndex={-1} className="dude-github-account" data-github-account="">
          <CheckCircle2 className="dude-github-account-glyph" aria-hidden="true" /><span>Signed in as @{view.login}</span></p>
        <p>Open-issue reads (public and private) and pack reads on github.com use this account&apos;s allowance (<code>repo</code> scope) until
          this session ends. Credentials stay in memory only and are never saved to disk.</p>
        <p>Local Sign out makes Dude forget this access without revoking GitHub&apos;s authorization. Revoke it in GitHub&apos;s Applications
          settings at <GitHubLink url={GITHUB_APPS} data-github-revoke="" />, under Authorized OAuth Apps.</p>
      </>}
    </div>
    <div className="dude-github-sign-in-actions">
      <Button ref={action} className="font-semibold" aria-label={op === 'cancel' ? 'Cancel sign-in' : undefined} data-github-action={op}
        onClick={() => onAction(op)}>{label}</Button>
    </div>
  </section>;
}

/**
 * The Accounts section panel: About's scrolling sheet, widened by the sign-in
 * box's padding and border so its words keep the 76ch measure. It renders only
 * while shown, from the session state the hook already holds, so opening it
 * reads nothing and starts nothing. Until this tab has read the session's
 * sign-in once, it says so instead of guessing a state. It is a focus stop only
 * while it has something to scroll.
 */
export function AccountsPanel({ id, labelledBy, shown, data }) {
  const ids = useId(), panel = useRef(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!shown) return;
    const measure = () => setScrolls(node.scrollHeight > node.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [shown]);
  const view = data.githubSession;
  return <div ref={panel} role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={!shown}
    tabIndex={shown && scrolls ? 0 : undefined} className="dude-about-panel" data-accounts-panel="">
    {shown && <div className="dude-about-body dude-accounts-body">
      {view ? <GitHubSignIn view={view} acted={data.githubActed} onAction={data.githubAction} />
        : <section className="dude-github-sign-in" aria-labelledby={`${ids}-title`} aria-busy="true" data-github-signin="unknown">
          <h2 id={`${ids}-title`} className="dude-pack-metadata-heading">GitHub sign-in</h2>
          <Spinner size="xs" label="Reading…" className="dude-appearance-pending" />
        </section>}
    </div>}
  </div>;
}
