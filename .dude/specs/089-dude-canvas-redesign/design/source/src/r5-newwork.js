/* =====================================================================
   New work: 089 base capture form (FR-015)
   Single description field, Submit / Save / Cancel, neutral wording,
   zero classification prompts or controls, deterministic blocker priority,
   confirmed canonical read-back, and uncertain-delivery non-replay.
   ===================================================================== */
function nextNumber() { const ns = world().recs.map((r) => Number(r.n)).filter((n) => !Number.isNaN(n)); return String((ns.length ? Math.max(...ns) : 0) + 1).padStart(3, '0'); }
function deriveTitle(t) {
  if (/sign.?in/i.test(t) && /email|link|password/i.test(t)) return 'Email sign-in';
  const m = /([\w.-]+\/[\w.-]+)#(\d+)/.exec(t); if (m) return `Issue ${m[1]}#${m[2]}`;
  const w = firstSentence(t).replace(/[.!?]$/, '').split(/\s+/).slice(0, 6).join(' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/* Deterministic plain-language disabling reason priority order (FR-015):
   1. No connection -> 2. Unfinished import -> 3. Pending Inbox request
   -> 4. Unconfirmed earlier capture -> 5. Busy session */
function captureWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Your draft stays here; nothing is sent until the connection returns.";
  if (S.imp && S.imp.reqOn && !S.imp.done) return 'Finish the active artifact import in Inbox before sending new work. Your draft stays here.';
  if (openRequests().length > 0) return 'Finish the pending request in Inbox before sending new work. Your draft stays here.';
  if (S.cap.phase === 'uncertain') return "Delivery of your earlier capture could not be confirmed. Check in chat before sending again; your draft stays here.";
  if (M.state === 'busy') return 'Dude is busy finishing another turn in chat. Your draft stays here; try again once the session is idle.';
  if (S.cap.phase === 'sending' || S.cap.phase === 'working') return 'Sending to your Dude session.';
  if (!S.cap.text.trim()) return 'Describe the work first.';
  return '';
}

function sendCapture(mode) {
  if (captureWhy()) return;
  S.cap.phase = 'sending'; S.cap.mode = mode; render(); announce('Sending to Dude session');
  go(() => {
    if (M.state === 'uncertain') { S.cap.phase = 'uncertain'; render(); announce("Delivery couldn't be confirmed. Your draft stays here; Canvas will not resend."); return; }
    S.cap.phase = 'working'; render();
    go(() => {
      const n = nextNumber(), title = deriveTitle(S.cap.text), slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `work-${n}`;
      const key = `.dude/ideas/${n}-${slug}.md`;
      S.created.push({ key, n, title, slug, text: S.cap.text });
      S.cap.saved = { key, n, title, mode, literal: S.cap.text };
      S.cap.phase = 'done'; bumpWorld(); S.focusKey = 'cap-open'; render(); announce(`Saved: ${n} — ${title}`);
    });
  });
}

function newWorkCenter() {
  const c = S.cap, why = captureWhy(), done = c.phase === 'done';
  const result = done && c.saved
    ? `<div class="note" role="status">${ic('check')}<span><b>Saved: ${esc(c.saved.n)} — ${esc(c.saved.title)}</b><br>Dude's note: ${esc(c.saved.mode === 'save' ? 'saved for later; nothing else started.' : 'saved; brainstorming continues in your chat session.')}<span class="row-actions" style="margin-top:6px"><button type="button" class="btn primary" data-act="open-created" data-key="${esc(c.saved.key)}" data-fkey="cap-open">Open saved work</button><button type="button" class="btn" data-act="cap-another" data-fkey="cap-another">Describe more work</button></span></span></div>`
    : c.phase === 'uncertain'
      ? `<div class="note err" role="status">${ic('warn')}<span><b>Delivery uncertain.</b> Canvas could not confirm that Dude received your description and will not resend it. Your draft stays in the field above. Check in chat whether it was saved.</span></div>`
      : c.phase
        ? `<div role="status">${handoffStepper(c.phase)}</div>`
        : '';
  const promptText = c.mode === 'save'
    ? `@dude capture ${c.text || '<your description>'}`
    : `@dude brainstorm ${c.text || '<your description>'}`;
  const pendingLink = why && /pending request in Inbox/i.test(why)
    ? ` <button type="button" class="link" data-act="nav" data-v="inbox" data-fkey="cap-to-inbox">Open Inbox</button>`
    : '';
  return `<div class="cv"><div class="decide" data-base-capture>
    <div class="field">
      <label class="lab" for="cap" style="font-size:var(--t-h2)">Describe the work</label>
      <textarea class="input" id="cap" rows="5" data-bind="cap" data-fkey="cap" aria-describedby="cap-hint${why ? ' cap-why' : ''}" placeholder="Describe what you want to build, fix, or change in your own words."${done ? ' readonly' : ''}>${esc(c.text)}</textarea>
      <span id="cap-hint" class="hint">Your exact text is carried unchanged to Dude.</span>
    </div>
    ${done ? '' : `<div class="row-actions" style="margin-top:0">
      <button type="button" class="btn primary" data-act="cap-send" data-v="submit" data-fkey="cap-submit"${why ? ' aria-disabled="true" aria-describedby="cap-why"' : ''}>${ic('send')}Submit</button>
      <button type="button" class="btn" data-act="cap-send" data-v="save" data-fkey="cap-save"${why ? ' aria-disabled="true" aria-describedby="cap-why"' : ''}>${ic('save')}Save</button>
      <button type="button" class="btn quiet" data-act="cap-cancel" data-fkey="cap-cancel">Cancel</button>
    </div>`}
    ${why && !done ? `<p class="why-dis" id="cap-why" role="status">${esc(why)}${pendingLink}</p>` : ''}
    ${result}
    <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><p class="hint">Canvas sends your exact description to the active Copilot session.</p><pre>${esc(promptText)}</pre></div></details>
  </div></div>`;
}

function newWorkRight() {
  return `<div class="rhead"><h2>About New work</h2></div><div class="rbody">
    <div class="rsec"><h3>Submit</h3><p class="hint">Saves your description and continues brainstorming with Dude in chat.</p></div>
    <div class="rsec"><h3>Save</h3><p class="hint">Keeps your description as captured work for later without starting anything else.</p></div>
    <div class="rsec"><h3>Cancel</h3><p class="hint">Returns to your previous view or Inbox and keeps your draft in this field.</p></div>
    <div class="rsec"><h3>Read-back</h3><p class="hint">Canvas reports Saved only after Dude confirms the capture and Canvas reads the saved record back. An uncertain send is never replayed automatically.</p></div>
  </div>`;
}
