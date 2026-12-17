import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowUpRight, CheckCircle2, Circle, FileText, GripHorizontal, GripVertical,
  Highlighter, Info, MessageSquare, Minus, MousePointer2, PanelBottom, PanelLeft, Redo2, Save, Square, Undo2, X,
} from 'lucide-react';
import { resolveRequestDisplay } from '../lib/request-display.mjs';
import { Badge } from './components/ui/badge.jsx';
import { Button } from './components/ui/button.jsx';
import {
  Drawer, DrawerBody, DrawerClose, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle,
} from './components/ui/dialog.jsx';
import { Field, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Menu, MenuContent, MenuGroup, MenuItem, MenuSeparator, MenuTrigger } from './components/ui/menu.jsx';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './components/ui/popover.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggleButton } from './components/ui/toolbar.jsx';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './components/ui/tooltip.jsx';
import { cn } from './lib/utils.js';
import { Notice, ResponseStatus, ScopeIdentity, scopeLabel } from './needs-you.jsx';
import { requestKey } from './use-canvas-data.js';

export function loadReviewEngine() {
  // This fixed same-origin expression stays a runtime import in the single
  // esbuild bundle. The nine adopted static files remain separately shipped.
  const entry = '/review/engine.mjs';
  return import(entry);
}

const READINESS_ERRORS = new Set(['review_frame_unresponsive', 'review_not_ready', 'review_view_unsettled']);

export const REVIEW_TOOLS = [
  ['select', 'Select', MousePointer2, 'V'], ['comment', 'Comment', MessageSquare, 'C'],
  ['box', 'Box', Square, 'B'], ['circle', 'Circle', Circle, 'O'],
  ['arrow', 'Arrow', ArrowUpRight, 'A'], ['line', 'Line', Minus, 'L'],
  ['highlight', 'Highlight', Highlighter, 'H'],
];
const TOOLS = REVIEW_TOOLS;

// Where the palette is parked, as an offset from the current placement's home
// corner. Presentation only, for this open workspace: nothing is stored, and a
// transform keeps the palette out of flow, so parking it never reflows the stage.
export const TOOLS_HOME = Object.freeze({ x: 0, y: 0 });
export const TOOLS_HOME_SPOT = 'Tools at the default spot.';
export const TOOLS_STEP = 16;
export const TOOLS_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export const TOOLS_CORNERS = [
  ['Top left', 'minX', 'minY'], ['Top right', 'maxX', 'minY'],
  ['Bottom left', 'minX', 'maxY'], ['Bottom right', 'maxX', 'maxY'],
];

/**
 * Keep the palette wholly inside its stage. `offsetLeft`/`offsetTop` are layout
 * positions inside that stage, so the home box stays exact while a move is in
 * flight, and the range always contains zero, so a palette parked over the
 * element being marked can always be brought back.
 */
export function toolsLimits(palette, band) {
  if (!palette || !band) return null;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = palette;
  const room = { width: band.clientWidth, height: band.clientHeight };
  if (!offsetWidth || !offsetHeight || !room.width || !room.height) return null;
  return {
    minX: Math.ceil(Math.min(-offsetLeft, 0)), maxX: Math.floor(Math.max(room.width - offsetLeft - offsetWidth, 0)),
    minY: Math.ceil(Math.min(-offsetTop, 0)), maxY: Math.floor(Math.max(room.height - offsetTop - offsetHeight, 0)),
  };
}

export function clampToolsOffset(offset, limits) {
  if (!limits) return { ...offset, limits };
  return {
    x: Math.min(Math.max(Math.round(offset.x), limits.minX), limits.maxX),
    y: Math.min(Math.max(Math.round(offset.y), limits.minY), limits.maxY),
    limits,
  };
}

/** Say where the palette landed, and which edge stopped it. */
export function describeToolsSpot({ x, y, limits }) {
  const distance = [];
  if (x) distance.push(`${Math.abs(x)} px ${x > 0 ? 'right' : 'left'}`);
  if (y) distance.push(`${Math.abs(y)} px ${y > 0 ? 'down' : 'up'}`);
  const edges = [];
  if (limits) {
    if (y === limits.minY) edges.push('top');
    if (x === limits.maxX) edges.push('right');
    if (y === limits.maxY) edges.push('bottom');
    if (x === limits.minX) edges.push('left');
  }
  const spot = distance.length ? `Tools ${distance.join(' and ')} from the default spot.` : TOOLS_HOME_SPOT;
  return edges.length ? `${spot} At the ${edges.join(' and ')} edge${edges.length > 1 ? 's' : ''}.` : spot;
}

/**
 * Shared floating-palette state, ResizeObserver clamping, pointer dragging, and
 * keyboard arrow/Home/corner parking used by both ReviewWorkspace and
 * AttachmentEditor with zero duplicated palette math in app.js.
 */
export function useToolsPalette(band, palette, ready = true, offsetKey = 'reviewToolsOffset') {
  const [toolsVertical, setToolsVertical] = useState(true);
  const [toolsSpot, setToolsSpot] = useState(TOOLS_HOME_SPOT);
  const [toolsMenu, setToolsMenu] = useState(false);
  const toolsParked = useRef(TOOLS_HOME);
  const toolsAt = useRef(TOOLS_HOME), toolsDrag = useRef(null), toolsDragged = useRef(false);
  const toolsFrame = useRef(null);

  const paintTools = next => {
    toolsAt.current = { x: next.x, y: next.y };
    if (!palette.current) return;
    // The drag owns just this transform. No inherited CSS variables, React
    // renders, layout reads, or live-region text changes on pointer movement.
    palette.current.style.transform = `translate(${next.x}px, ${next.y}px)`;
    palette.current.dataset[offsetKey] = `${next.x},${next.y}`;
  };
  const commitTools = next => {
    toolsParked.current = { x: next.x, y: next.y };
    paintTools(next);
    setToolsSpot(describeToolsSpot(next));
  };
  const parkTools = desired => commitTools(clampToolsOffset(desired, toolsLimits(palette.current, band.current)));
  const parkToolsAtCorner = (x, y) => {
    const limits = toolsLimits(palette.current, band.current);
    if (limits) parkTools({ x: limits[x], y: limits[y] });
  };
  const startToolsMove = event => {
    if (event.button !== 0 || !event.isPrimary || !palette.current || !band.current) return;
    toolsDragged.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    toolsDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      origin: toolsAt.current, desired: toolsAt.current, limits: toolsLimits(palette.current, band.current), moved: false };
  };
  const continueToolsMove = event => {
    const drag = toolsDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved && toolsMenu) setToolsMenu(false);
    drag.moved = true;
    drag.desired = { x: drag.origin.x + dx, y: drag.origin.y + dy };
    if (toolsFrame.current === null) toolsFrame.current = requestAnimationFrame(() => {
      toolsFrame.current = null;
      if (toolsDrag.current) paintTools(clampToolsOffset(toolsDrag.current.desired, toolsDrag.current.limits));
    });
  };
  const endToolsMove = event => {
    const drag = toolsDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    cancelAnimationFrame(toolsFrame.current); toolsFrame.current = null;
    if (drag.moved) commitTools(clampToolsOffset(drag.desired, drag.limits));
    toolsDrag.current = null;
    toolsDragged.current = drag.moved;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const moveToolsByKey = event => {
    const step = TOOLS_KEYS[event.key];
    const reset = ['Home', 'Enter', ' '].includes(event.key);
    if (!step && !reset) return;
    event.preventDefault();
    event.stopPropagation();
    event.preventBaseUIHandler?.();
    const scale = event.shiftKey ? TOOLS_STEP * 3 : TOOLS_STEP;
    parkTools(step ? { x: toolsAt.current.x + step[0] * scale, y: toolsAt.current.y + step[1] * scale } : TOOLS_HOME);
  };

  useEffect(() => {
    const stage = band.current;
    if (!stage) return undefined;
    const observer = new ResizeObserver(() => {
      const limits = toolsLimits(palette.current, stage);
      const drag = toolsDrag.current;
      if (drag) drag.limits = limits;
      if (!limits) return;
      const next = clampToolsOffset(drag ? toolsAt.current : toolsParked.current, limits);
      const current = toolsAt.current;
      if (next.x === current.x && next.y === current.y) return;
      paintTools(next);
      setToolsSpot(describeToolsSpot(next));
    });
    observer.observe(stage);
    return () => { observer.disconnect(); cancelAnimationFrame(toolsFrame.current); };
  }, [ready, offsetKey]);

  useLayoutEffect(() => {
    if (!ready) return;
    const limits = toolsLimits(palette.current, band.current);
    if (!limits) return;
    const next = clampToolsOffset(toolsParked.current, limits);
    if (next.x !== toolsAt.current.x || next.y !== toolsAt.current.y) {
      paintTools(next);
      setToolsSpot(describeToolsSpot(next));
    }
  }, [toolsVertical, ready]);

  return {
    toolsVertical, setToolsVertical, toolsSpot, toolsMenu, setToolsMenu, toolsDragged,
    commitTools, parkTools, parkToolsAtCorner, startToolsMove, continueToolsMove, endToolsMove, moveToolsByKey,
  };
}

/**
 * Shared floating annotation palette chrome used by both ReviewWorkspace and
 * AttachmentEditor. Keeps Review's exact `data-review-tools*` attributes when
 * `attrPrefix="review"` and isolates AttachmentEditor under `attrPrefix="att"`.
 */
export function FloatingPalette({
  paletteRef, sectionRef, active, paletteState, tools, selectedTool, busy, disabledReason,
  focusableWhenDisabled = false, canUndo, canRedo, undoFocusable = false, redoFocusable = false,
  describedBy, onTool, onUndo, onRedo, attrPrefix = 'review',
}) {
  const moveHint = useId(), firstToolMenuItem = useRef(null);
  const {
    toolsVertical, setToolsVertical, toolsSpot, toolsMenu, setToolsMenu, toolsDragged,
    commitTools, parkTools, parkToolsAtCorner, startToolsMove, continueToolsMove, endToolsMove, moveToolsByKey,
  } = paletteState;
  const dismissAttr = `data-${attrPrefix}-tools-dismiss`;
  const attrs = {
    [`data-${attrPrefix}-tools`]: '',
    [`data-${attrPrefix}-tools-offset`]: '0,0',
  };
  return <>
    {toolsMenu && active && <div className="dude-tools-menu-dismiss" {...{ [dismissAttr]: '' }} aria-hidden="true"
      onPointerDown={event => event.preventDefault()} onClick={() => setToolsMenu(false)} />}
    <div ref={paletteRef} {...attrs}
      className={cn('dude-drawing-toolbar', toolsVertical ? 'dude-drawing-toolbar-vertical' : 'dude-drawing-toolbar-horizontal')}>
      <Menu modal={false} open={toolsMenu && active} onOpenChange={(nextOpen, details) => {
        if (details?.event?.defaultPrevented
          || (!nextOpen && details?.event?.type === 'pointerdown'
            && details?.event?.target?.hasAttribute?.(dismissAttr))) {
          details?.cancel?.();
          return;
        }
        if (nextOpen && toolsDragged.current) {
          toolsDragged.current = false;
          details?.cancel?.();
          return;
        }
        setToolsMenu(nextOpen);
      }}>
        <MenuTrigger render={
          <Button variant="subtle" size="sm" {...{ [`data-${attrPrefix}-tools-grip`]: '' }}
            className={cn('dude-tool-grip', toolsVertical ? 'dude-tool-grip-vertical' : 'dude-tool-grip-horizontal')}
            aria-label="Move tools" aria-describedby={moveHint}
            title="Move tools. Click for positions, drag, or use arrow keys. Hold Shift for a longer step. Enter, Space, or Home resets."
            onMouseDown={event => event.preventBaseUIHandler?.()}
            onPointerDown={startToolsMove} onPointerMove={continueToolsMove}
            onPointerUp={endToolsMove} onPointerCancel={endToolsMove} onLostPointerCapture={endToolsMove}
            onKeyDown={moveToolsByKey}
            onClick={event => {
              if (toolsDragged.current) {
                toolsDragged.current = false;
                event.preventDefault();
                event.preventBaseUIHandler?.();
                return;
              }
              event.preventBaseUIHandler?.();
              setToolsMenu(open => !open);
            }} />
        }>
          {toolsVertical ? <GripHorizontal aria-hidden="true" /> : <GripVertical aria-hidden="true" />}
        </MenuTrigger>
        <MenuContent container={sectionRef} positionMethod="fixed" side="right" align="start"
          {...{ [`data-${attrPrefix}-tools-menu`]: '' }} initialFocus={firstToolMenuItem}
          onKeyDown={event => event.stopPropagation()}
          onClick={event => event.stopPropagation()}>
          <MenuGroup>
            {TOOLS_CORNERS.map(([label, x, y], index) => <MenuItem key={label}
              ref={index === 0 ? firstToolMenuItem : undefined}
              onClick={() => parkToolsAtCorner(x, y)}>{label}</MenuItem>)}
          </MenuGroup>
          <MenuSeparator />
          <MenuGroup>
            <MenuItem onClick={() => parkTools(TOOLS_HOME)}>Reset to default spot</MenuItem>
          </MenuGroup>
        </MenuContent>
      </Menu>
      <Toolbar orientation={toolsVertical ? 'vertical' : 'horizontal'} aria-label="Annotation tools"
        className={cn('dude-drawing-tools', toolsVertical ? 'dude-drawing-tools-vertical' : 'dude-drawing-tools-horizontal')}>
        {tools.map(([tool, label, Icon, shortcut]) => <ToolbarToggleButton key={tool}
          className="dude-tool-button" pressed={selectedTool === tool}
          disabled={busy} focusableWhenDisabled={focusableWhenDisabled}
          aria-label={`${label} (${shortcut})`} aria-keyshortcuts={shortcut}
          title={busy && disabledReason ? disabledReason : `${label} (${shortcut})`}
          aria-describedby={busy ? describedBy : undefined}
          onClick={() => onTool(tool)}>
          <Icon aria-hidden="true" />
        </ToolbarToggleButton>)}
        <ToolbarSeparator />
        <ToolbarButton className="dude-tool-button" aria-label="Undo annotation" disabled={busy || !canUndo}
          focusableWhenDisabled={undoFocusable} onClick={onUndo}>
          <Undo2 aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton className="dude-tool-button" aria-label="Redo annotation" disabled={busy || !canRedo}
          focusableWhenDisabled={redoFocusable} onClick={onRedo}>
          <Redo2 aria-hidden="true" />
        </ToolbarButton>
      </Toolbar>
      <Button variant="subtle" className="dude-tool-button"
        aria-label={toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}
        title={toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}
        onClick={() => {
          setToolsMenu(false);
          setToolsVertical(value => !value);
          commitTools(TOOLS_HOME);
        }}>
        {toolsVertical ? <PanelBottom aria-hidden="true" /> : <PanelLeft aria-hidden="true" />}
      </Button>
      <span id={moveHint} className="dude-visually-hidden">
        Click or tap to choose a corner or reset the tools. Drag to park them elsewhere.
        Arrow keys move 16 px; hold Shift for 48 px. Enter, Space, or Home returns them to the default spot.
      </span>
      <span role="status" className="dude-visually-hidden">{toolsSpot}</span>
    </div>
  </>;
}

function captureUnavailableReason(capture) {
  if (capture.reason === 'review_browser_missing') return 'No supported browser was found for image capture.';
  const stages = {
    launch: 'A browser was found, but it could not be launched for capture.',
    pipe_read: 'The capture browser response pipe failed.',
    pipe_write: 'The capture browser command pipe failed.',
    protocol: 'The capture browser returned an invalid or failed protocol response.',
    child_exit: 'The capture browser exited before the operation completed.',
    command_timeout: 'The capture browser did not answer a command before its deadline.',
    cleanup: 'Cleanup of the capture browser or its temporary profile could not be confirmed.',
  };
  const stage = capture.detail?.stage;
  const reason = Object.hasOwn(stages, stage) ? stages[stage]
    : capture.reason === 'review_capture_timeout' ? 'Image capture timed out; the failure stage is unknown.'
    : 'Image capture is unavailable; the failure stage is unknown.';
  return capture.detail?.cleanupUncertain === true && stage !== 'cleanup'
    ? `${reason} ${stages.cleanup}` : reason;
}

export function ReviewHistory({ record, onReturn, scopeTitle, browsingLabel }) {
  return <section className="dude-detail flex flex-col gap-3 min-w-0" aria-label="Sealed review history">
    <Button className="self-start shrink-0" onClick={onReturn}>
      <ArrowLeft data-icon="inline-start" aria-hidden="true" />
      Back
    </Button>
    <div className="dude-measure">
      <h1 className="dude-title">Sealed review history</h1>
      <Notice title="Recorded feedback only">
        This report and image belong to the recorded source revision. They do not show the current mock,
        restore a waiting request, or grant permission to send or approve.
      </Notice>
      <section className="dude-scope" aria-label="Recorded review scope">
        <ScopeIdentity scope={record.scope} title={scopeTitle} browsingLabel={browsingLabel} />
        <span className="dude-code">Recorded request: {record.provenance.requestRef} · Revision: {record.provenance.requestRevision}</span>
      </section>
      <span className="dude-code">{record.preview.artifact.path}{'\n'}{record.preview.artifact.revision}</span>
      <span className="dude-code">Submission: {record.submissionId}</span>
      <img className="dude-history-image" alt={`Annotated mock from sealed submission ${record.submissionId}`}
        src={`data:image/png;base64,${record.image.base64}`} width={record.image.width} height={record.image.height} />
      <h2 className="dude-subheading">Recorded report</h2>
      <pre className="dude-prose">{record.report}</pre>
      <span className="dude-code">Report: {record.provenance.reportRevision}{'\n'}Image: {record.provenance.imageRevision}</span>
    </div>
  </section>;
}

/**
 * Owned Base UI chrome around T010's single imperative state/history owner. Back
 * hides this workspace; only replacement/root disposal ends the engine lifetime.
 * review/open is performed by the explicit entry handler, never by this effect.
 */
export function ReviewWorkspace({ entry, active, theme, data, onReturn, onReviewed, onHistory, onRestore, scopeTitle, browsingLabel }) {
  const host = useRef(null), section = useRef(null), engine = useRef(null);
  const sourceSurface = useRef(null), detailsSurface = useRef(null);
  const lastInputKind = useRef('keyboard');
  const [state, setState] = useState(null);
  const [inspector, setInspector] = useState(false);
  const [drawerReturnFocus, setDrawerReturnFocus] = useState(true);
  const [source, setSource] = useState(false);
  const [sourceReturnFocus, setSourceReturnFocus] = useState(true);
  const [details, setDetails] = useState(false);
  const [detailsReturnFocus, setDetailsReturnFocus] = useState(true);
  const [detailsTip, setDetailsTip] = useState(false);
  // Presentation only, for this open workspace. Nothing is stored, and the
  // palette is out of flow, so neither placement changes the frame geometry.
  const band = useRef(null), palette = useRef(null);
  const paletteState = useToolsPalette(band, palette);
  const { setToolsMenu } = paletteState;
  const reviewHint = useId(), saveHint = useId(), detailsHint = useId(), sendHint = useId(), fieldIds = useId();
  const reviewTone = theme === 'dark' ? 'dark' : 'light';
  const [message, setMessage] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [savedEvidence, setSavedEvidence] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const restoring = useRef(false);
  const sending = useRef(false);
  const commentFields = useRef({});
  const pendingCaret = useRef(null);
  const openFocusField = useRef(null);
  const commentIntent = useRef(false);
  const annotationList = useRef(null), closeComments = useRef(null), commentsAction = useRef(null);
  const retainedFocus = useRef(null);
  const restoredEntryFocus = useRef(false);
  const callbacks = useRef({ onReviewed });
  callbacks.current = { onReviewed };
  const record = data.needs?.requests.find(item => requestKey(data.needs, item) === entry.key);
  const current = record?.phase === 'pending' && !data.issues.needs && data.needs.coverage.state !== 'unavailable';
  const delivered = record?.responseAction === 'annotations' && record.receipt?.current
    && ['awaiting_acknowledgment', 'accepted', 'applied'].includes(record.phase);
  const actionable = Boolean(state?.ready && state.editable && !state.stale && !state.sealing && current && !recovering);
  const restored = entry.restoreRequested && actionable;
  const busy = !actionable || state.busy;
  const saveBlocked = !current || !state?.canSave || state.busy || state.saving || recovering;
  const selected = state?.annotations.find(item => item.id === state.selectedId);
  const currentMessage = message?.error && message.code ? state?.error : message;
  const showMessage = Boolean(currentMessage && (currentMessage.error || state?.error || (!delivered && !data.attempts[entry.key])));
  const messageError = Boolean(currentMessage && (currentMessage.error || state?.error));
  const captureBlocked = Boolean(state?.capture && !state.capture.available);
  const authorityNotice = delivered ? record.phase === 'applied' ? 'Feedback applied' : record.phase === 'accepted'
    ? 'Feedback accepted' : 'Feedback sent; awaiting acknowledgment' : 'This review has no current response authority';
  const noticeTitle = state?.stale ? 'Markup retained' : showMessage && messageError ? 'Review needs attention' : !current ? authorityNotice
    : captureBlocked ? 'Image capture unavailable' : showMessage ? 'Review update' : restored ? 'Recorded view restored' : null;
  const disabledReason = state?.stale ? 'This view changed. Markup is retained; restore the recorded view to check whether editing can resume.'
    : !current ? 'This request is no longer current. Return to the owner context.'
      : state?.sealing ? 'Report and image capture is in progress.'
        : !state?.ready ? 'The exact mock is still loading.' : 'Finish the current annotation or scroll.';
  const saveStatus = state?.saving ? 'Saving working markup…'
    : state?.dirty ? 'Working changes are retained in this tab.' : state?.ready
      ? 'Working markup matches the saved revision.' : 'Waiting for the exact mock.';
  // Office's enhanced ScreenTip: one tip per command that names what the command
  // does and, when it cannot run, says why. The reason has to reach a reviewer
  // who never touches a mouse, so it is tooltip content rather than a native
  // `title`, which Chromium shows on hover only.
  const saveInactive = saveBlocked || !state?.dirty;
  const saveReason = saveBlocked ? disabledReason
    : !state?.dirty ? 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.'
      : 'Save markup with its original view. This does not send feedback.';
  const detailsContents = 'Overall review notes, choosing an element to comment on, '
    + "scrolling the mock, the drawing shortcuts, and this request's status.";
  // What this drawer can honestly confirm, split the way review tools split it.
  // GitHub and Gerrit mark each unsent review comment "Pending" beside the
  // comment; Google Docs keeps one save status in persistent chrome. Both facts
  // are true here and neither is "sent": every keystroke commits the text onto
  // the annotation, and the same autosave that Save markup forces writes the
  // working file. The workspace save strip sits behind this drawer's overlay,
  // so a reviewer typing a comment cannot read it. This is that missing answer.
  const selectedNumber = selected ? state.annotations.findIndex(item => item.id === selected.id) + 1 : 0;
  const commentKept = Boolean(selected && actionable && selected.comment.trim());
  const commentStatus = !selected ? ''
    : !actionable ? 'Editing is paused. Your markup is retained.'
      : !commentKept ? `Annotation ${selectedNumber} has no comment.`
        : state.dirty ? `Comment kept on annotation ${selectedNumber}. Markup not saved yet.`
          : `Comment kept on annotation ${selectedNumber}. Markup saved.`;
  const hiddenIds = state?.hiddenIds || [];
  const blockers = (state?.annotations || []).flatMap((annotation, index) =>
    hiddenIds.includes(annotation.id)
      ? [{ id: annotation.id, number: index + 1 }] : []);
  const sendingNow = submission?.phase === 'capturing' || submission?.phase === 'sending';
  const annotationBlocked = submission?.code === 'review_outside_viewport';
  const attempt = data.attempts[entry.key];
  const actionError = messageError ? currentMessage : submission?.phase === 'failed' && !annotationBlocked
    ? { message: attempt?.message || submission.message } : null;
  const submissionError = submission?.phase === 'failed' && (
    !messageError || (
      Boolean(message?.duringSend)
      && currentMessage.code === (submission.code ?? 'review_unavailable')
      && currentMessage.message === submission.message
    )
  );
  // Local delivery is a past fact; the current receipt still owns its outcome.
  const receiptOutcome = record?.receipt?.acknowledgment?.outcome;
  const sentStale = state?.stale || record?.phase === 'source_changed' || record?.receipt?.freshness === 'stale';
  const sentUnavailable = !record || data.issues.needs || data.needs?.coverage.state === 'unavailable'
    || record?.receipt?.current === false || record?.phase === 'unavailable';
  // Form validation: explain the failed action beside it, identify the current
  // invalid entries, and link to their existing editor. Never freeze row numbers
  // in an error string; correcting or deleting a mark changes this answer.
  const feedback = sendingNow ? {
    title: submission.phase === 'capturing' ? 'Preparing annotations' : 'Sending annotations',
    text: submission.phase === 'capturing' ? 'Checking the view and capturing the annotated image…'
      : 'Delivering the report and image to the waiting owner…',
  } : submission?.phase === 'sent' ? {
    title: sentStale ? 'Feedback sent; context changed' : sentUnavailable ? 'Feedback sent; current authority unavailable'
      : receiptOutcome === 'declined' ? 'Feedback sent; declined' : receiptOutcome === 'deferred' ? 'Feedback sent; deferred'
        : delivered ? authorityNotice : 'Feedback sent; awaiting acknowledgment',
    text: [
      'The report and image were delivered. Sending feedback did not approve the design.',
      sentStale ? `${state?.stale ? state.staleReason : 'The source changed.'} Your markup and sealed evidence are retained; return to the owner context.`
        : sentUnavailable ? `${receiptOutcome === 'unavailable' ? 'The owner reported this response as unavailable. ' : ''}Your markup and sealed evidence are retained. Return to the owner context to check the request; nothing will be resent automatically.`
          : receiptOutcome === 'declined' ? 'The owner declined this response. Your markup and sealed evidence are retained. A fresh request is needed before responding again.'
            : receiptOutcome === 'deferred' ? 'The owner recorded a source-backed deferral. It remains discoverable in the recorded context. Your markup and sealed evidence are retained.'
              : null,
    ].filter(Boolean).join(' '),
    error: sentStale || sentUnavailable || receiptOutcome === 'declined',
  } : state?.stale ? {
    title: 'Send unavailable', text: state.staleReason, error: true,
  } : !current && !delivered ? {
    title: 'Send unavailable',
    text: 'This request is no longer waiting. Your markup is retained; return to the owner context.', error: true,
  } : actionError && actionError.code !== 'review_outside_viewport' ? {
    title: actionError.code === 'review_drawing_outside' ? 'Drawing needs more room'
      : submissionError
        ? (!submission.code ? 'Delivery not confirmed' : 'Annotations not sent')
        : READINESS_ERRORS.has(actionError.code) ? 'Review not ready' : 'Review needs attention',
    text: actionError.message, error: true,
  } : annotationBlocked && blockers.length ? {
    title: 'Send blocked',
    text: `Annotation${blockers.length === 1 ? '' : 's'} ${blockers.map(item => item.number).join(', ')} ${blockers.length === 1 ? 'is' : 'are'} not fully visible and cannot be captured. Edit their coordinates or delete them in Comments.`,
    error: true, inspect: true,
  } : captureBlocked ? {
    title: 'Annotations not sent',
    text: `${captureUnavailableReason(state.capture)} The report requires an annotated image. Your markup is retained.`, error: true,
  } : null;

  // One way in to the comment editor, shared by everything that reveals an
  // annotation there: a new comment marker, the engine's double-press and Enter
  // gesture, and Inspect annotations. The existing caret effects then focus the
  // selected annotation's field and bring its row into view. Only the explicit
  // "open this comment" gesture names the comment field itself, because that is
  // what it asked for; every other way in returns to the remembered field.
  const revealComments = (forComment = false) => {
    if (forComment) commentIntent.current = true;
    setDetailsReturnFocus(false);
    setDetails(false);
    setDrawerReturnFocus(true);
    setInspector(true);
  };

  useLayoutEffect(() => {
    setMessage(null);
    setSubmission(null);
    restoredEntryFocus.current = false;
    const mounted = entry.module.mountReview(host.current, {
      review: entry.review, requestHandle: entry.record.requestHandle,
      revision: entry.record.request.revision, theme,
      onChange: value => {
        setState(value);
        callbacks.current.onReviewed(entry.key, Boolean(value.ready && !value.stale && value.editable));
      },
      onMessage: value => {
        setMessage(value?.error ? { ...value, duringSend: sending.current } : value);
        // The engine has already selected the annotation it names, so opening
        // this list is the whole answer for both codes. Only the gesture that
        // asked for a comment claims the comment field.
        if (['review_comment_added', 'review_comment_open'].includes(value.code)) {
          revealComments(value.code === 'review_comment_open');
        }
      },
    });
    engine.current = mounted;
    return () => { restoring.current = false; mounted.dispose(); engine.current = null; };
  }, [entry]);

  useEffect(() => {
    engine.current?.update({
      active, theme, unavailable: !current,
      requestHandle: record?.requestHandle || entry.record.requestHandle,
      revision: record?.request.revision || entry.record.request.revision,
      preview: record?.request.fields || entry.record.request.fields,
    });
    if (!current) callbacks.current.onReviewed(entry.key, false);
  }, [active, theme, current, record?.requestHandle, record?.request.revision, record?.request.fields, entry]);

  useEffect(() => {
    if (!active) {
      restoredEntryFocus.current = false;
      restoring.current = false; setRecovering(false);
      return;
    }
    if (!state?.ready || restoredEntryFocus.current) return;
    restoredEntryFocus.current = true;
    if (inspector) return;
    const node = retainedFocus.current;
    if (node?.isConnected && !node.disabled) {
      node.focus({ preventScroll: true });
      if (selected && node instanceof HTMLTextAreaElement) {
        entry.module.restoreCaret(node, state.caret, selected.id, state.caret?.field);
      }
    } else section.current?.querySelector('[data-review-return]')?.focus({ preventScroll: true });
    // Restore on explicit return to Review, not after each annotation render.
  }, [active, Boolean(state?.ready)]);

  useEffect(() => {
    if (!active || actionable) return;
    const focused = document.activeElement;
    if (section.current?.contains(focused) && focused?.disabled) {
      section.current.querySelector('[data-review-return]')?.focus({ preventScroll: true });
    }
  }, [active, actionable]);

  useEffect(() => {
    if (!inspector || !active) { pendingCaret.current = null; openFocusField.current = null; commentIntent.current = false; return; }
    // Record the intent when the drawer opens, from the engine's canonical
    // caret. Selecting or deleting through the annotation list must keep
    // keyboard focus on that list, so nothing re-arms while it stays open.
    // A caret left in a suggested replacement or style field belongs to that
    // field on every ordinary reopen, but never to the gesture that asked for
    // this annotation's comment. Its stored range still applies in place.
    const comment = commentIntent.current;
    commentIntent.current = false;
    const nextPending = selected
      ? { id: selected.id, caret: state.caret,
        field: !comment && state.caret?.id === selected.id ? state.caret.field : 'comment' }
      : null;
    pendingCaret.current = nextPending;
    openFocusField.current = nextPending?.field ?? null;
  }, [inspector, active, entry]);

  const flushPendingCaret = () => {
    const pending = pendingCaret.current;
    if (!pending || !inspector || !active) return;
    if (pending.id !== selected?.id) { pendingCaret.current = null; return; }
    const node = commentFields.current[pending.field];
    if (!node?.isConnected) return;
    // A reopened workspace re-reads its source, so the drawer can mount this exact
    // field disabled before the engine reports ready again. A range needs no
    // editable field, so restore it as soon as the field exists and keep the
    // intent until that field can take focus, instead of timing the drawer.
    entry.module.restoreCaret(node, pending.caret, pending.id, pending.field);
    if (node.disabled) return;
    pendingCaret.current = null;
    node.focus({ preventScroll: true });
  };

  useEffect(() => {
    flushPendingCaret();
  }, [inspector, active, actionable, selected?.id]);

  // Keep the marked row in view, the way a mail list or a layers panel reveals
  // the item its detail pane is describing. The list owns its own scrollport,
  // so this never moves the editor, and `nearest` leaves a visible row alone.
  useEffect(() => {
    if (!inspector || !active || !selected) return;
    annotationList.current?.querySelector(`[data-annotation-id="${selected.id}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [inspector, active, selected?.id]);

  const command = async action => {
    try { return await engine.current.command(action); }
    catch (error) { setMessage({ error: true, message: error.message, code: error.code }); return null; }
  };
  const inspectBlockers = async () => {
    const issue = blockers.find(item => item.id === state.selectedId) || blockers[0];
    // Leave an already-selected issue and its caret alone. Opening Comments
    // then follows the same focus restoration as its ordinary toolbar action.
    if (issue && issue.id !== state.selectedId) await command({ type: 'select', id: issue.id });
    revealComments();
  };

  const remember = (element, id, field) => {
    if (!actionable) return;
    // A field that mounts before its pending restore reports the browser's own
    // empty range; that must never replace the remembered caret.
    const pending = pendingCaret.current;
    if (pending?.id === id && pending.field === field) return;
    void command({ type: 'caret', caret: entry.module.rememberCaret(element, id, field) });
  };
  const returnToWork = () => {
    retainedFocus.current = document.activeElement;
    setToolsMenu(false);
    setDrawerReturnFocus(false);
    setInspector(false);
    setSourceReturnFocus(false);
    setSource(false);
    setDetailsReturnFocus(false);
    setDetails(false);
    engine.current.update({ active: false });
    onReturn();
  };
  // Finishing with the comment list is not a commit: the text is already on
  // the annotation. Base UI returns focus to commentsAction via finalFocus,
  // and claiming it on the next frame guarantees it even if opened from canvas.
  const finishComments = () => {
    setDrawerReturnFocus(true);
    setInspector(false);
    requestAnimationFrame(() => commentsAction.current?.focus({ preventScroll: true }));
  };
  const restoreRecordedView = async () => {
    if (restoring.current || !current || !state?.stale || state.busy || state.sealing) return;
    const intent = {};
    restoring.current = intent; setRecovering(true);
    try {
      // Save the original state, including its viewport and scroll bases, before
      // the guarded opening can replace this engine. Failure keeps this tab.
      await engine.current.command({ type: 'save' });
      if (restoring.current !== intent) return;
      await onRestore(record);
    } catch (error) {
      if (restoring.current !== intent) return;
      setMessage({ error: true, message: `${error.message} The recorded view was not restored. Your markup remains in this tab.` });
      setDetailsReturnFocus(true);
      setDetails(true);
    } finally {
      if (restoring.current === intent) { restoring.current = false; setRecovering(false); }
    }
  };
  const send = async () => {
    if (sending.current || busy || !state.capture?.available || !state.annotations.length) return;
    sending.current = true;
    setMessage(null);
    setSubmission({ phase: 'capturing' });
    try {
      // seal returns the exact adapter-validated response; never manufacture
      // annotations from the prototype schema or call the owner's ack tool.
      const sealed = await engine.current.command({ type: 'seal' });
      setSavedEvidence(sealed.submissionId);
      setSubmission({ phase: 'sending' });
      const result = await data.respond(entry.record, sealed.response);
      setSubmission(result?.receipt ? { phase: 'sent' } : {
        phase: 'failed', message: 'Delivery was not confirmed. Return to the owner context to check the request. Nothing will be resent automatically.',
      });
    } catch (error) {
      setSubmission({ phase: 'failed', code: error.code, message: error.message });
    } finally {
      sending.current = false;
      data.reconcile();
    }
  };
  const commentField = (field, label) => {
    const controlId = `${fieldIds}-${selected.id}-${field}`;
    return <Field key={`${selected.id}-${field}`} disabled={!actionable || undefined} data-disabled={!actionable ? '' : undefined}>
      <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
      <Textarea id={controlId} ref={node => {
        commentFields.current[field] = node;
        if (node && pendingCaret.current?.field === field) queueMicrotask(flushPendingCaret);
      }} className="min-w-0 w-full" rows={field === 'comment' ? 4 : 2}
        value={selected[field]} disabled={!actionable}
        onChange={event => void command({ type: 'edit', id: selected.id, changes: { [field]: event.target.value } })}
        onSelect={event => remember(event.target, selected.id, field)}
        onBlur={event => remember(event.target, selected.id, field)}
        onFocus={event => entry.module.restoreCaret(event.target, state.caret, selected.id, field)} />
    </Field>;
  };

  const targets = state?.targets || [];
  const targetItems = [{ value: null, label: 'Choose an option' },
    ...targets.map(target => ({ value: target.selector, label: target.label || target.selector }))];
  const requestDisplay = resolveRequestDisplay(entry.record.request, data?.needs?.limits?.titleChars ?? 60);

  return <TooltipProvider>
    <section ref={section} className={cn('dude-review', !active && 'hidden')}
      aria-label="Review workspace" data-review-workspace="" data-review-tone={reviewTone}
      onPointerDownCapture={() => { lastInputKind.current = 'pointer'; }}
      onKeyDownCapture={() => { lastInputKind.current = 'keyboard'; }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.target?.closest?.('[data-slot="popover-content"], [data-slot="sheet-content"], [role="dialog"]')) return;
        engine.current?.handleKeyDown(event);
      }}>
      <header className="dude-review-bar">
        <Button data-review-return="" className="shrink-0" onClick={returnToWork}>
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back
        </Button>
        <div className="dude-review-identity" tabIndex={0} role="group" aria-label="Review request identity, scrollable">
          <span className="dude-eyebrow">Reviewing · {scopeTitle || scopeLabel(entry.record.request.scope)}</span>
          <h1 className="dude-review-prompt">{requestDisplay.title}</h1>
        </div>
        <Badge className="shrink-0" variant={state?.stale ? 'warning' : 'info'}>
          {state?.stale ? 'Stale source' : savedEvidence || state?.status === 'sealed' ? 'Sealed evidence' : state?.ready ? 'Review' : 'Loading mock'}
        </Badge>
        <Popover open={source} modal={false} onOpenChange={nextOpen => {
          if (nextOpen) setSourceReturnFocus(true);
          setSource(nextOpen);
        }}>
          <PopoverTrigger render={<Button variant="subtle" className="shrink-0" />}>
            <FileText data-icon="inline-start" aria-hidden="true" />
            Source
          </PopoverTrigger>
          {/* Sized like Notes and more: a long identity scrolls inside the room
              left in the panel rather than adding a page scrollbar. Focusing the
              surface on open lets the keyboard scroll it, and Escape hands focus
              back to Source. */}
          <PopoverContent ref={sourceSurface} container={section} positionMethod="fixed" side="bottom" align="end"
            className="dude-source-surface" tabIndex={-1} initialFocus={sourceSurface}
            finalFocus={sourceReturnFocus}
            aria-label="Source">
            <div className="dude-source-details">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="font-semibold">{requestDisplay.body !== null ? 'Request description' : 'Request scope'}</span>
                <PopoverClose render={<Button variant="subtle" size="icon-xs" aria-label="Close source" title="Close source" />}>
                  <X aria-hidden="true" />
                </PopoverClose>
              </div>
              {requestDisplay.body !== null && <>
                <p className="dude-prose">{requestDisplay.body}</p>
                <span className="font-semibold">Request scope</span>
              </>}
              <ScopeIdentity scope={entry.record.request.scope} title={scopeTitle} browsingLabel={browsingLabel} />
              <span className="dude-code">Request: {entry.record.request.requestRef} · Revision: {entry.record.request.revision}</span>
              <span className="font-semibold">Reviewed source</span>
              <span className="dude-code">{entry.review.preview.artifact.path}{'\n'}{entry.review.preview.artifact.revision}</span>
            </div>
          </PopoverContent>
        </Popover>
      </header>
      <div className="dude-review-workspace">
        <div className="dude-review-actions">
          {/* The reason travels with the command, not with the status strip, so a
              notice occupying that strip cannot displace it. Keeping a visually
              hidden span with id={saveHint} guarantees aria-describedby resolves
              whether or not the tooltip popup is currently open. */}
          <Tooltip>
            <TooltipTrigger render={
              <Button size="sm" disabled={saveInactive} focusableWhenDisabled aria-describedby={saveHint}
                onClick={() => void command({ type: 'save' })} />
            }>
              <Save data-icon="inline-start" aria-hidden="true" />
              Save markup
            </TooltipTrigger>
            <TooltipContent container={section} positionMethod="fixed" side="bottom" role="tooltip">
              {saveReason}
            </TooltipContent>
          </Tooltip>
          <span id={saveHint} className="dude-visually-hidden">{saveReason}</span>
          <Button size="sm" ref={commentsAction} onClick={() => { setDrawerReturnFocus(true); setInspector(true); }}>
            <MessageSquare data-icon="inline-start" aria-hidden="true" />
            Comments ({state?.annotations.length || 0})
          </Button>
          <Popover open={details && active} modal={false} onOpenChange={(nextOpen, eventDetails) => {
            if (!nextOpen && eventDetails?.reason === 'focus-out' && lastInputKind.current === 'keyboard') return;
            if (nextOpen) setDetailsReturnFocus(true);
            setDetailsTip(false);
            setDetails(nextOpen);
          }}>
            {/* Named after the one thing kept here that exists nowhere else, plus
                the overflow wording Edge uses for "Settings and more". The tip
                lists the rest, which costs this popover no height: growing it
                pushes the element picker out of a short panel. Same enhanced
                ScreenTip treatment as Save, so the contents preview reaches a
                keyboard reviewer too. */}
            <Tooltip open={active && !details && detailsTip} onOpenChange={nextOpen => setDetailsTip(nextOpen)}>
              <PopoverTrigger render={
                <TooltipTrigger render={<Button size="sm" aria-describedby={detailsHint} />} />
              }>
                Notes and more
              </PopoverTrigger>
              <TooltipContent container={section} positionMethod="fixed" side="bottom" role="tooltip">
                {detailsContents}
              </TooltipContent>
            </Tooltip>
            <PopoverContent ref={detailsSurface} container={section} positionMethod="fixed" side="bottom" align="start"
              collisionAvoidance={{ side: 'none', align: 'shift' }}
              className="dude-review-details" tabIndex={-1} initialFocus={detailsSurface}
              finalFocus={detailsReturnFocus}
              aria-label="Notes and more">
              <div className="flex flex-col gap-2 min-w-0">
                {state?.stale && <Notice intent="warning" title="Review changed">
                  {state.staleReason} Markers are hidden. Your markup and notes are retained with their original view;
                  nothing was moved or sent. Restore the recorded view to check whether editing can resume.
                  Your work is saved first, in the same submission. The original source, theme, display scale, and anchors must still match.
                </Notice>}
                {showMessage && <Notice intent={messageError ? 'warning' : 'info'}
                  title={messageError ? 'Review needs attention' : 'Review update'}>{currentMessage.message}</Notice>}
                {restored && <Notice title="Recorded view restored">
                  Your annotations match their recorded viewport, source, and anchors. You can edit this same submission again.
                  Nothing was sent or approved.
                </Notice>}
                {!current && <Notice intent={delivered ? record.phase === 'applied' ? 'success' : 'info' : 'warning'}
                  title={authorityNotice}>
                  {delivered ? 'The original owner received this sealed submission. Its receipt is below. The evidence is read-only; sending feedback did not approve the design.'
                    : 'The request was consumed, changed, or became unavailable. Your markup remains here; it will not be retargeted or resent.'}
                </Notice>}
                {captureBlocked && <Notice intent="warning" title="Image capture unavailable">
                  {captureUnavailableReason(state.capture)}{' '}
                  Review cannot send report-only feedback. Working annotations are retained.
                </Notice>}
                <div className="dude-picker">
                  <div className="dude-picker-field">
                    {/* Only a Review that cannot act disables the chooser; the engine
                        queues the element command behind a brief source reread. */}
                    <Field disabled={!actionable || undefined} data-disabled={!actionable ? '' : undefined}>
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <FieldLabel id={`${fieldIds}-el-label`} htmlFor={`${fieldIds}-el-trigger`}>Choose an element</FieldLabel>
                        <PopoverClose render={<Button variant="subtle" size="icon-xs" aria-label="Close Notes and more" title="Close Notes and more" />}>
                          <X aria-hidden="true" />
                        </PopoverClose>
                      </div>
                      <Select items={targetItems} value={state?.target?.selector || null} disabled={!actionable}
                        onValueChange={selector => { if (selector != null) void command({ type: 'element', selector }); }}>
                        <SelectTrigger id={`${fieldIds}-el-trigger`} aria-labelledby={`${fieldIds}-el-label`} className="min-w-0 w-full">
                          <SelectValue placeholder="Choose an option" />
                        </SelectTrigger>
                        <SelectContent container={section} positionMethod="fixed">
                          <SelectGroup>
                            {targets.map(target => <SelectItem key={target.selector} value={target.selector}
                              label={target.label || target.selector} data-option-value={target.selector}>
                              {target.label || target.selector}
                            </SelectItem>)}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                  <Button disabled={busy || !state?.target} onClick={async () => {
                    const result = await command({ type: 'addComment' });
                    if (result) revealComments();
                  }}>Add comment</Button>
                  <Button disabled={busy || !['box', 'circle', 'arrow', 'line', 'highlight'].includes(state?.tool)}
                    onClick={() => void command({ type: 'addAtCenter' })}>Add at center</Button>
                  <Button disabled={busy || !state?.view || state.view.viewport.scrollY === 0}
                    onClick={() => void command({ type: 'scroll', x: state.view.viewport.scrollX,
                      y: Math.max(0, state.view.viewport.scrollY - state.view.viewport.height * 0.8) })}>Scroll mock up</Button>
                  <Button disabled={busy || !state?.view
                    || state.view.viewport.scrollY + state.view.viewport.height >= state.view.viewport.documentHeight}
                    onClick={() => void command({ type: 'scroll', x: state.view.viewport.scrollX,
                      y: state.view.viewport.scrollY + state.view.viewport.height * 0.8 })}>Scroll mock down</Button>
                </div>
                <span className="dude-eyebrow">{saveStatus}</span>
                <span className="dude-eyebrow">Draw on the mock, or choose an element and add a comment. Comments holds keyboard-editable geometry.
                  With Select, double-click an annotation or its number to write its comment; with one selected, Enter on the mock does the same.
                  With a drawing tool armed, the selected shape keeps working: drag a handle to resize it, drag its border or stroke to move it,
                  press its border twice to write its comment, and draw anywhere else, including inside it.
                  With Comment armed, a pin you already placed answers the same way: click it to select it, drag it to move it,
                  click it twice to write its comment, and click anywhere else to place another pin.
                  V select · C comment · B box · O circle · A arrow · L line · H highlight · Ctrl/⌘ Z undo.</span>
                <span className="dude-eyebrow">The Move tools grip parks the palette clear of the element you are marking.
                  Drag it, click it to choose a corner, or focus it and press the arrow keys.</span>
                <span className="dude-eyebrow">The mock keeps its size after the first annotation.
                  In a smaller panel, focus Review viewport and use arrow keys to pan.
                  Scrolling on the mock still scrolls its content.</span>
                <Field disabled={!actionable || undefined} data-disabled={!actionable ? '' : undefined}>
                  <FieldLabel htmlFor={`${fieldIds}-notes`}>Overall review notes</FieldLabel>
                  <Textarea id={`${fieldIds}-notes`} value={state?.notes || ''} className="min-w-0 w-full" rows={3} disabled={!actionable}
                    onChange={event => void command({ type: 'notes', text: event.target.value })} />
                </Field>
                {record && <ResponseStatus record={record} attempt={data.attempts[entry.key]} />}
                {(savedEvidence || state?.status === 'sealed') && <div className="flex flex-col gap-3 min-w-0">
                  <Notice title="Immutable feedback evidence">
                    Sealing alone is not delivery or approval. The request receipt above records delivery and the owner&apos;s acknowledgment.
                  </Notice>
                  <Button className="self-start shrink-0" data-history-entry={savedEvidence || entry.review.submissionId}
                    onClick={() => {
                      setDetailsReturnFocus(false);
                      setDetails(false);
                      onHistory(entry.record.request.scope, savedEvidence || entry.review.submissionId);
                    }}>
                    View sealed feedback
                  </Button>
                </div>}
              </div>
            </PopoverContent>
          </Popover>
          <span id={detailsHint} className="dude-visually-hidden">{detailsContents}</span>
          <Button variant="default" size="sm" className="dude-send-action"
            disabled={busy || sendingNow || !state?.capture?.available || !state?.annotations.length}
            title={busy ? disabledReason : !state?.capture?.available ? 'Image capture is unavailable. Markup is retained.'
              : !state?.annotations.length ? 'Add an annotation before sending.' : 'Send the checked report and annotated image. This does not approve the design.'}
            aria-describedby={`${reviewHint} ${sendHint}`}
            onClick={() => void send()}>Send annotations</Button>
          {/* Out of flow, so an error or progress update never changes the
              reviewed viewport. This live region stays mounted at the action. */}
          <div className="dude-review-feedback" id={sendHint} data-review-feedback="" role="status" aria-atomic="true">
            {feedback && <Notice intent={feedback.error ? 'warning' : 'info'} title={feedback.title} role="group">
              <div className="dude-review-feedback-body">
                <div className="flex flex-col gap-1 min-w-0">
                  <span>{feedback.text}</span>
                  {feedback.inspect && <Button size="sm" className="self-start shrink-0" onClick={() => void inspectBlockers()}>
                    Inspect annotations
                  </Button>}
                </div>
                {!sendingNow && (actionable || submission?.phase === 'sent') && <Button
                  variant="subtle" size="icon-xs" aria-label="Dismiss message"
                  onClick={() => {
                    setMessage(null); setSubmission(null);
                    (actionable ? host.current?.querySelector('.dude-review-overlay') : commentsAction.current)
                      ?.focus({ preventScroll: true });
                  }}>
                  <X aria-hidden="true" />
                </Button>}
              </div>
            </Notice>}
          </div>
        </div>
        <div ref={band} className="dude-canvas-band">
          <div ref={host} className="dude-engine-host" data-review-engine-host="" />
          <FloatingPalette paletteRef={palette} sectionRef={section} active={active}
            paletteState={paletteState} tools={TOOLS} selectedTool={state?.tool || 'select'}
            busy={busy} disabledReason={disabledReason}
            focusableWhenDisabled={Boolean(actionable && state?.busy)}
            canUndo={Boolean(state?.canUndo)} canRedo={Boolean(state?.canRedo)}
            undoFocusable={Boolean(actionable && state?.busy && state?.canUndo)}
            redoFocusable={Boolean(actionable && state?.busy && state?.canRedo)}
            describedBy={reviewHint}
            onTool={tool => void command({ type: 'tool', tool })}
            onUndo={() => void command({ type: 'undo' })}
            onRedo={() => void command({ type: 'redo' })} />
        </div>
        <div className="dude-review-status" role="status" id={reviewHint}>
          {noticeTitle ? <Button size="sm" variant="subtle" className="dude-review-notice"
            aria-label={`Read review notice: ${noticeTitle}`} onClick={() => { setDetailsReturnFocus(true); setDetails(true); }}>
            {state?.stale || captureBlocked || (showMessage && messageError) || (!current && !delivered)
              ? <AlertTriangle data-icon="inline-start" aria-hidden="true" />
              : <Info data-icon="inline-start" aria-hidden="true" />}
            <span className="dude-status-text">{state?.stale ? noticeTitle : `${noticeTitle}. Read notice`}</span>
          </Button> : <span className="dude-eyebrow dude-status-text">{saveStatus}</span>}
          {state?.stale && current && <Button size="sm" className="self-start shrink-0"
            disabled={recovering || state.busy || state.sealing}
            title="Save the original markup, then restore and check its recorded view in the same submission. Nothing is sent."
            onClick={() => void restoreRecordedView()}>{recovering ? 'Restoring…' : 'Restore recorded view'}</Button>}
        </div>
      </div>
      <Drawer open={inspector && active} onOpenChange={nextOpen => setInspector(nextOpen)}>
        <DrawerContent side="right" size="wide" container={section}
          initialFocus={() => (openFocusField.current && commentFields.current[openFocusField.current])
            || commentFields.current[pendingCaret.current?.field] || closeComments.current || true}
          finalFocus={drawerReturnFocus ? commentsAction : false} className="dude-review-drawer">
          <DrawerHeader className="items-center">
            <DrawerTitle>Comments and geometry</DrawerTitle>
            <DrawerClose render={<Button ref={closeComments} variant="subtle" size="icon-sm"
              aria-label="Close comments" title="Close this list. Your comments stay on their annotations." />}>
              <X aria-hidden="true" />
            </DrawerClose>
          </DrawerHeader>
          <DrawerBody className="gap-4 pb-6 break-words">
            <span>Each annotation can be selected and edited here without dragging a small handle.
              Comments are kept as you type. Sending them is a separate action.</span>
            <div role="list" ref={node => {
              annotationList.current = node;
              if (node && inspector && active && selected) {
                node.querySelector(`[data-annotation-id="${selected.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }
            }} className="dude-annotation-list" aria-label="Annotations">
              {(state?.annotations || []).map((annotation, index) => {
                const marked = annotation.id === selected?.id;
                const hidden = hiddenIds.includes(annotation.id);
                return <div key={annotation.id} role="listitem" tabIndex={0}
                  className={cn('dude-annotation-item', marked && 'dude-annotation-item-selected')}
                  data-annotation-id={annotation.id} aria-current={marked ? 'true' : undefined}
                  onClick={actionable ? () => void command({ type: 'select', id: annotation.id }) : undefined}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      if (actionable) void command({ type: 'select', id: annotation.id });
                      return;
                    }
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
                      event.preventDefault();
                      const items = [...(annotationList.current?.querySelectorAll('[data-annotation-id]') ?? [])];
                      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
                        : Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
                      items[next]?.focus();
                    }
                  }}
                  aria-label={`Annotation ${index + 1}: ${annotation.tool}${annotation.comment ? `. ${annotation.comment}` : ''}${hidden ? '. Outside view; blocks Send' : ''}`}>
                  <span className="flex flex-col gap-1 min-w-0">
                    <span className={cn('font-semibold', marked && 'dude-annotation-selected-label')}>
                      {index + 1}. {annotation.tool}</span>
                    <span className="dude-prose">{annotation.comment || 'No comment'}</span>
                    {hidden && <span>Outside view; blocks Send</span>}
                  </span>
                </div>;
              })}
            </div>
            {selected ? <div className="flex flex-col gap-2 min-w-0" key={selected.id}>
              {/* The pending marker review tools put beside the comment itself.
                  It names the fact that "saved" alone could be misread as: this is
                  held here and has gone nowhere. It shares the existing heading
                  row, so it adds no line to a short panel. */}
              <div className="dude-selection-heading">
                <span className="font-semibold">Selected annotation</span>
                {actionable && <Badge className="shrink-0" variant="info">Not sent</Badge>}
              </div>
              {hiddenIds.includes(selected.id) && <span>
                This annotation cannot be captured in this view. Edit its coordinates below or delete it.
              </span>}
              {commentField('comment', 'Comment (optional)')}
              {selected.element && <>
                <span className="dude-code">{selected.element.selector}</span>
                <p className="dude-prose dude-context-text">{selected.element.text}</p>
                {commentField('replacement', 'Suggested replacement text')}
                {commentField('styleNote', 'Suggested style change')}
              </>}
              <div className="dude-geometry">
                {['x1', 'y1', ...(selected.tool === 'comment' ? [] : ['x2', 'y2'])].map(field => {
                  const coordId = `${fieldIds}-${selected.id}-${field}`;
                  return <Field key={field} disabled={!actionable || undefined} data-disabled={!actionable ? '' : undefined}>
                    <FieldLabel htmlFor={coordId}>{field.toUpperCase()}</FieldLabel>
                    <Input id={coordId} className="min-w-0 w-full" key={`${selected.id}-${field}-${selected[field]}`} type="number" min={0} step={1}
                      defaultValue={String(selected[field])} disabled={!actionable}
                      onBlur={event => {
                        if (event.target.value !== '' && Number(event.target.value) !== selected[field]) {
                          void command({ type: 'edit', id: selected.id, changes: { [field]: Number(event.target.value) } });
                        }
                      }} />
                  </Field>;
                })}
              </div>
              <Button disabled={busy} onClick={async () => {
                await command({ type: 'delete', id: selected.id });
                requestAnimationFrame(() => {
                  const target = annotationList.current?.querySelector('[data-annotation-id]') || closeComments.current;
                  target?.focus({ preventScroll: true });
                });
              }}>Delete annotation</Button>
            </div> : <span>Choose an annotation, or add one on the mock.</span>}
          </DrawerBody>
          {/* Out of the scroller, so a short panel can never bury the answer or the
              way out. The dismiss stays in the header for a quick exit. */}
          <DrawerFooter className="justify-start gap-x-2 gap-y-1 pt-2 pb-3">
            <Button variant="default" data-review-comments-done=""
              title="Close this list. Comments stay on their annotations. Sending them is a separate action."
              onClick={finishComments}>Done</Button>
            {/* Mounted for the whole drawer, so its wording changes in place and a
                screen reader hears the answer instead of an inserted region. */}
            <div className="dude-comment-status" role="status" data-review-comment-status="">
              {commentKept && <CheckCircle2 className="dude-comment-status-mark" aria-hidden="true" />}
              <span className="dude-eyebrow">{commentStatus}</span>
            </div>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </section>
  </TooltipProvider>;
}
