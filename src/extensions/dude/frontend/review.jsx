import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowUpRight, ChevronDown, ChevronUp, Circle, Ellipsis, FileText, GripHorizontal, GripVertical,
  Highlighter, Lock, MessageSquare, Minus, MousePointer2, NotebookText, PanelBottom, PanelLeft, Pause, Pencil, Play, Redo2,
  RefreshCw, Save, Send, Square, Trash2, Undo2, X,
} from 'lucide-react';
import { resolveRequestDisplay } from '../lib/request-display.mjs';
import { Button } from './components/ui/button.jsx';
import {
  Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle,
  Drawer, DrawerBody, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle,
} from './components/ui/dialog.jsx';
import { Field, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { useAnnounce } from './components/ui/live-announcer.jsx';
import { Menu, MenuContent, MenuGroup, MenuItem, MenuSeparator, MenuTrigger } from './components/ui/menu.jsx';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './components/ui/popover.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarToggleButton } from './components/ui/toolbar.jsx';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './components/ui/tooltip.jsx';
import { plural } from './diagrams.jsx';
import { cn } from './lib/utils.js';
import { Notice, ResponseStatus, ScopeIdentity, scopeLabel } from './needs-you.jsx';
import { Coded } from './next-card.jsx';
import { requestKey } from './use-canvas-data.js';

export function loadReviewEngine() {
  // This fixed same-origin expression stays a runtime import in the single
  // esbuild bundle. The nine adopted static files remain separately shipped.
  const entry = '/review/engine.mjs';
  return import(entry);
}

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
 *
 * Only Review has a `modeControl` beside the grip. There, Enter and Space open
 * the grip's menu, a tool pressed while `playing` pauses first, and a busy tool
 * still answers a press, because only the engine can say why it does nothing.
 */
export function FloatingPalette({
  paletteRef, sectionRef, active, paletteState, tools, selectedTool, busy, disabledReason,
  focusableWhenDisabled = false, canUndo, canRedo, undoFocusable = false, redoFocusable = false,
  onTool, onUndo, onRedo, attrPrefix = 'review', modeControl = null, playing = false,
}) {
  const moveHint = useId(), firstToolMenuItem = useRef(null);
  const {
    toolsVertical, setToolsVertical, toolsSpot, toolsMenu, setToolsMenu, toolsDragged,
    commitTools, parkTools, parkToolsAtCorner, startToolsMove, continueToolsMove, endToolsMove, moveToolsByKey,
  } = paletteState;
  const dismissAttr = `data-${attrPrefix}-tools-dismiss`, edited = modeControl ? 'on this screen' : 'annotation';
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
            title={`Move tools. Click for positions, drag, or use arrow keys. Hold Shift for a longer step. ${modeControl ? 'Home' : 'Enter, Space, or Home'} resets.`}
            onMouseDown={event => event.preventBaseUIHandler?.()}
            onPointerDown={startToolsMove} onPointerMove={continueToolsMove}
            onPointerUp={endToolsMove} onPointerCancel={endToolsMove} onLostPointerCapture={endToolsMove}
            onKeyDown={event => { if (!modeControl || !['Enter', ' '].includes(event.key)) moveToolsByKey(event); }}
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
      {modeControl}
      <Toolbar orientation={toolsVertical ? 'vertical' : 'horizontal'} aria-label="Annotation tools" data-off={busy ? '' : undefined}
        className={cn('dude-drawing-tools', toolsVertical ? 'dude-drawing-tools-vertical' : 'dude-drawing-tools-horizontal')}>
        {tools.map(([tool, label, Icon, shortcut]) => <ToolbarToggleButton key={tool}
          className="dude-tool-button" pressed={selectedTool === tool}
          disabled={busy && !modeControl} aria-disabled={busy || undefined} focusableWhenDisabled={focusableWhenDisabled}
          aria-label={playing ? `${label}, pauses first` : `${label} (${shortcut})`} aria-keyshortcuts={playing ? undefined : shortcut}
          title={busy && disabledReason ? disabledReason : playing ? `Pause, then ${label}` : `${label} (${shortcut})`}
          onClick={() => onTool(tool)}>
          <Icon aria-hidden="true" />
        </ToolbarToggleButton>)}
        <ToolbarSeparator />
        <ToolbarButton className="dude-tool-button" aria-label={`Undo ${edited}`} title={`Undo ${edited} (Ctrl or Cmd+Z)`} disabled={busy || !canUndo}
          focusableWhenDisabled={undoFocusable} onClick={onUndo}>
          <Undo2 aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton className="dude-tool-button" aria-label={`Redo ${edited}`} title={`Redo ${edited} (Ctrl or Cmd+Shift+Z)`} disabled={busy || !canRedo}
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
        Arrow keys move 16 px; hold Shift for 48 px. {modeControl ? 'Home' : 'Enter, Space, or Home'} returns them to the default spot.
      </span>
      <span role="status" className="dude-visually-hidden">{toolsSpot}</span>
    </div>
  </>;
}

const stepsText = trace => (!trace ? 'Not recorded in this earlier format' : !trace.steps ? 'No steps: the opening view'
  : `${plural(trace.steps, 'step')}: ${[[trace.clicks, 'click'], [trace.edits, 'edit'], [trace.keys, 'key']]
    .filter(([count]) => count).map(([count, word]) => plural(count, word)).join(', ')}`);

/** One sealed submission, in the order its reader received it: what it was about, each screen, then the report. */
export function ReviewHistory({ record, onReturn, scopeTitle, browsingLabel }) {
  const { provenance, preview, scope } = record, [unread, setUnread] = useState([]);
  const imageOf = snapshotId => `/api/needs-you/review/history/image?${new URLSearchParams({ ideaPath: scope.ideaPath,
    specPath: scope.specPath, submissionId: record.submissionId, snapshotId, provenanceRevision: record.provenanceRevision })}`;
  return <section className="dude-detail flex flex-col gap-3 min-w-0" aria-label="Sealed review history">
    <Button className="self-start shrink-0" onClick={onReturn}>
      <ArrowLeft data-icon="inline-start" aria-hidden="true" />
      Back
    </Button>
    <div className="dude-measure">
      <h1 className="dude-title">Sealed review history</h1>
      <Notice title="Recorded feedback only">
        {' '}This report and its images belong to the recorded source revision. They do not show the current mock,
        restore a waiting request, or grant permission to send or approve.
      </Notice>
      <section className="dude-scope" aria-label="Recorded review scope">
        <ScopeIdentity scope={scope} title={scopeTitle} browsingLabel={browsingLabel} />
        <span className="dude-code">Recorded request: {provenance.requestRef} · Revision: {provenance.requestRevision}</span>
      </section>
      <span className="dude-code">{preview.artifact.path}{'\n'}{preview.artifact.revision}</span>
      <span className="dude-code">Submission: {record.submissionId}</span>
      <h2 className="dude-subheading">{record.snapshots[0].label === null ? 'Recorded image' : 'Screens in report order'}</h2>
      <ol className="dude-history-cards">
        {record.snapshots.map(({ id, label, filename, marks, imageRevision, width, height, traceSummary, traceRevision }) => <li key={id} className="dude-history-card">
          <h3>{id} · {label ?? 'label not recorded (earlier single-screen review)'}</h3>
          {unread.includes(id) ? <Notice intent="error" title="Image not shown">{' '}It could not be read, or it is not the image that was sealed.</Notice>
            : <img className="dude-history-image" src={imageOf(id)} width={width} height={height} onError={() => setUnread(ids => [...ids, id])}
              alt={`${id}, ${label ?? 'label not recorded'}: annotated image, ${width} by ${height}, ${plural(marks, 'mark')}`} />}
          <dl className="dude-kv">
            <dt>Image</dt><dd>{filename} · {width} × {height}</dd>
            <dt>Fingerprint</dt><dd className="dude-code">{imageRevision}</dd>
            <dt>Trace</dt><dd>{stepsText(traceSummary)}{traceRevision && ` · ${traceRevision}`}</dd>
            <dt>Marks</dt><dd>{plural(marks, 'mark')}{marks > 0 && `: ${id}-1${marks > 1 ? ` to ${id}-${marks}` : ''}`}</dd>
          </dl>
        </li>)}
      </ol>
      <h2 className="dude-subheading">Recorded report</h2>
      <pre className="dude-prose dude-history-report" tabIndex={0} role="region" aria-label="Recorded report">{record.report}</pre>
      <span className="dude-code">Report: {provenance.reportRevision}</span>
    </div>
  </section>;
}

/** A small button whose tooltip, for a keyboard and a screen reader too, says what it does or why it is off. */
function HintButton({ section, label, hint, off = false, side = 'bottom', ...props }) {
  const id = useId();
  return <>
    <Tooltip disabled={!hint && !label}>
      <TooltipTrigger render={<Button size="sm" aria-label={label} aria-disabled={off || undefined} aria-describedby={hint ? id : undefined} />} {...props} />
      <TooltipContent container={section} positionMethod="fixed" side={side}>{hint || label}</TooltipContent>
    </Tooltip>
    {hint && <span id={id} hidden>{hint}</span>}
  </>;
}

/** A screen's name, edited in place. Leaving the field keeps a good name and drops a refused one. */
function RenameField({ screen, inputRef, command, onDone }) {
  const hint = useId(), settled = useRef(false), [refusal, setRefusal] = useState('');
  const save = async (label, leaving = false) => {
    if (settled.current) return;
    settled.current = leaving;
    try { await command({ type: 'rename', id: screen.id, label }); settled.current = true; onDone(!leaving); }
    catch (error) { if (leaving) onDone(false); else setRefusal(error.message); }
  };
  // The one-line field would silently turn a pasted line break into a space.
  const oneLine = (event, transfer) => {
    const text = transfer.getData('text/plain');
    if (/[\p{Cc}\u2028\u2029]/u.test(text)) { event.preventDefault(); void save(text); }
  };
  return <span className="dude-screen-rename">
    <Input ref={inputRef} className="min-h-7" defaultValue={screen.label} aria-label={`Name for screen ${screen.number}`} autoComplete="off" spellCheck={false}
      aria-invalid={refusal ? 'true' : undefined} aria-describedby={hint}
      onFocus={event => event.target.select()} onChange={() => setRefusal('')}
      onPaste={event => oneLine(event, event.clipboardData)} onDrop={event => oneLine(event, event.dataTransfer)}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Enter') void save(event.target.value);
        if (event.key === 'Escape') { settled.current = true; onDone(true); }
      }}
      onBlur={event => void save(event.target.value, true)} />
    <span id={hint} className={refusal ? 'dude-screen-refusal' : 'dude-visually-hidden'}>
      {refusal ? <><AlertTriangle aria-hidden="true" />{refusal}</> : 'Enter saves, Escape cancels. Up to 80 bytes. Leave it blank to use a default name.'}
    </span>
  </span>;
}

/** The locked screens in the order they are sent: one line of names, or cards that add the recorded steps. */
function ScreenStrip({ state, section, notes, renaming, onRename, onSelect, onRemove, onRetake, command, children }) {
  const [open, setOpen] = useState(false), field = useRef(null), { snapshots, pause } = state;
  const retakeOff = state.mode === 'pause' ? 'Play to the view you want, then Retake.' : pause.code === 'review_screen_limit' ? '' : pause.reason;
  return <div className={cn('dude-screens', open && 'dude-screens-open')} role="region" aria-label="Locked screens" data-review-snapshots=""
    // These keys would otherwise delete the selected mark.
    onKeyDown={event => { if (['Delete', 'Backspace'].includes(event.key)) event.stopPropagation(); }}>
    <div className="dude-screens-head">
      <Button variant="subtle" size="icon-sm" aria-expanded={open} aria-label={open ? 'Collapse screen strip' : 'Expand screen strip'}
        title={open ? 'Hide recorded steps' : 'Show recorded steps'} onClick={() => setOpen(value => !value)}>
        {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      </Button>
      <span className="dude-eyebrow font-semibold">Screens {snapshots.length} of 8</span>
    </div>
    {snapshots.length ? <ol className="dude-screens-list" aria-label="Locked screens in send order">
      {snapshots.map(screen => {
        const current = screen.id === state.activeId, marks = plural(screen.annotations.length, 'mark'), editing = renaming === screen.id;
        return <li key={screen.id} className={cn('dude-screen', current && 'dude-screen-current')} data-snapshot-id={screen.id}>
          {editing ? <RenameField screen={screen} inputRef={field} command={command} onDone={back => onRename(null, back && screen.id)} />
            : <Button variant="subtle" size="sm" className="dude-screen-name" aria-current={current ? 'true' : undefined} aria-disabled={Boolean(state.off || state.stale) || undefined}
              aria-label={`${screen.number}. ${screen.label}, ${marks}${current ? ', paused here' : ''}`} onClick={() => onSelect(screen.id)}>
              <span className="dude-eyebrow">{screen.number}</span>{screen.label}{!open && <span className="dude-eyebrow">{marks}</span>}
            </Button>}
          {!state.off && <>
            <Menu>
              <MenuTrigger render={<Button variant="subtle" size="icon-sm" hidden={editing} aria-label={`Rename or Retake ${screen.name}`} title="Rename or Retake" />}>
                <Ellipsis aria-hidden="true" />
              </MenuTrigger>
              <MenuContent container={section} positionMethod="fixed" finalFocus={() => field.current ?? true}>
                <MenuGroup>
                  <MenuItem disabled={!state.editable} onClick={() => onRename(screen.id)}><Pencil aria-hidden="true" />Rename</MenuItem>
                  <MenuItem disabled={Boolean(retakeOff)} onClick={() => onRetake(screen)}><RefreshCw aria-hidden="true" />Retake with the current view</MenuItem>
                </MenuGroup>
                {retakeOff && <p className="dude-eyebrow dude-menu-note">{retakeOff}</p>}
              </MenuContent>
            </Menu>
            <Button variant="subtle" size="icon-sm" hidden={editing} aria-label={`Remove ${screen.name}`} title="Remove"
              aria-disabled={!state.canRemove || undefined} onClick={() => onRemove(screen)}>
              <X aria-hidden="true" />
            </Button>
          </>}
          {open && <p className="dude-eyebrow dude-screen-steps">{marks} · {stepsText(screen.trace)}</p>}
        </li>;
      })}
    </ol> : <span className="dude-screens-list dude-eyebrow">No screens yet.</span>}
    {children}
    {notes && <p className="dude-eyebrow dude-screens-notes"><b>Overall notes</b> {notes}</p>}
  </div>;
}

/** The chosen mark, edited where it stands in the list. A suggestion needs a target or text of its own, and never goes while it is edited. */
function MarkEditor({ mark, number, caret, editable, fields, engine, run, onDelete }) {
  const id = useId(), kept = useRef(new Set());
  const writing = (name, label) => {
    if (name === 'comment' || mark.element || mark[name]) kept.current.add(name);
    const remember = event => { if (editable) void run({ type: 'caret', caret: engine.rememberCaret(event.target, mark.id, name) }); };
    return kept.current.has(name) && <Field disabled={!editable || undefined} data-disabled={editable ? undefined : ''}>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Textarea id={`${id}-${name}`} ref={node => { fields.current[name] = node; }} rows={name === 'comment' ? 3 : 2} value={mark[name]} disabled={!editable}
        onChange={event => void run({ type: 'edit', id: mark.id, changes: { [name]: event.target.value } })}
        onSelect={remember} onBlur={remember}
        onFocus={({ target }) => {
          if (!engine.restoreCaret(target, caret, mark.id, name)) target.setSelectionRange(target.value.length, target.value.length);
          target.scrollIntoView({ block: 'nearest' });
        }} />
    </Field>;
  };
  return <div className="dude-mark-editor">
    {writing('comment', 'Comment (optional)')}
    {writing('replacement', 'Suggested replacement text')}
    {writing('styleNote', 'Suggested style change')}
    <div className="dude-geometry" role="group" aria-label={`Geometry of mark ${number}, in screen pixels`}>
      {['x1', 'y1', ...(mark.tool === 'comment' ? [] : ['x2', 'y2'])].map(name => <Field key={name} disabled={!editable || undefined}>
        <FieldLabel htmlFor={`${id}-${name}`}>{name.toUpperCase()}</FieldLabel>
        <Input id={`${id}-${name}`} key={mark[name]} type="number" min={0} step={1} defaultValue={Math.round(mark[name])} disabled={!editable}
          onBlur={async ({ target }) => {
            if (target.value === '' || Number(target.value) === Math.round(mark[name])) return;
            await run({ type: 'edit', id: mark.id, changes: { [name]: Number(target.value) } });
            // A refused place leaves the mark where it was. An accepted one brings a new field.
            target.value = Math.round(mark[name]);
          }} />
      </Field>)}
    </div>
    <Button size="sm" variant="subtle" className="self-start" disabled={!editable} onClick={onDelete}>
      <Trash2 data-icon="inline-start" aria-hidden="true" />
      Delete mark
    </Button>
  </div>;
}

/** What the workspace shows until the engine has reported for the first time. */
const OPENING = { mode: 'play', off: { code: 'review_not_ready', reason: 'The mock is still loading.' }, pause: {}, snapshots: [],
  annotations: [], targets: [], blockers: [], totals: { screens: 0, marks: 0, marked: 0 }, notes: '' };
/** The heading of a refusal, by the command that failed, or else by its code. The engine words the rest. */
const NOT_LOCKED = 'This screen cannot be locked', NOT_OPENED = 'The screen was not opened';
const FAILURES = { pause: NOT_LOCKED, tool: NOT_LOCKED, retake: NOT_LOCKED, snapshot: NOT_OPENED, select: NOT_OPENED, remove: NOT_OPENED,
  save: 'Not saved', seal: 'Annotations not sent', review_restarted: 'Play started again', review_not_ready: 'Review not ready', review_frame_unresponsive: 'Review not ready' };
/** What the owner answered to feedback that arrived. */
const OUTCOMES = { applied: ['Feedback applied'], accepted: ['Feedback accepted'], deferred: ['Feedback sent; deferred'],
  declined: ['Feedback sent; declined', ' A fresh request is needed before responding again.'],
  unavailable: ['Feedback sent; current authority unavailable', ' Nothing will be resent automatically.'] };
function placeOf({ tool, ...mark }) {
  const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map(name => Math.round(mark[name]));
  return tool === 'comment' ? `x ${x1}, y ${y1}` : ['arrow', 'line'].includes(tool) ? `${x1}, ${y1} to ${x2}, ${y2}`
    : `x ${Math.min(x1, x2)}, y ${Math.min(y1, y2)}, ${Math.abs(x2 - x1)} × ${Math.abs(y2 - y1)}`;
}

/**
 * Owned Base UI chrome around the engine, the single owner of the draft, its
 * screens, and its marks. Back hides this workspace; only replacement/root
 * disposal ends the engine lifetime. review/open is performed by the explicit
 * entry handler, never by this effect.
 */
export function ReviewWorkspace({ entry, active, theme, data, onReturn, onReviewed, onHistory, onRestore, scopeTitle, browsingLabel }) {
  const host = useRef(null), section = useRef(null), engine = useRef(null), band = useRef(null), palette = useRef(null);
  const sourceSurface = useRef(null), notesField = useRef(null), modeButton = useRef(null), commentsAction = useRef(null);
  const closeComments = useRef(null), list = useRef(null), fields = useRef({});
  const lastInputKind = useRef('keyboard'), askedForComment = useRef(false), removed = useRef(null), sending = useRef(null), retainedFocus = useRef(null);
  const [state, setState] = useState(OPENING);
  const [inspector, setInspector] = useState(false), [popup, setPopup] = useState(null);
  const [dialog, setDialog] = useState(null), [renaming, setRenaming] = useState(null);
  /** What the line under the actions may still say: 'error' for the engine's last refusal, 'reopened', or a notice of its own. */
  const [note, setNote] = useState(null);
  /** This tab's Send: capturing, sending, sent, or uncertain. */
  const [phase, setPhase] = useState(null);
  const paletteState = useToolsPalette(band, palette), { setToolsMenu, toolsVertical } = paletteState;
  const ids = useId(), { announce } = useAnnounce();
  const { snapshots, totals, pending, pause } = state;
  const savedAt = useMemo(() => new Date(), [state.workingRevision]);

  const record = data.needs?.requests.find(item => requestKey(data.needs, item) === entry.key);
  const current = record?.phase === 'pending' && !data.issues.needs && data.needs.coverage.state !== 'unavailable';
  const delivered = record?.responseAction === 'annotations' && record.receipt?.current
    && ['awaiting_acknowledgment', 'accepted', 'applied'].includes(record.phase);
  const sent = phase === 'sent' || delivered;
  const uncertain = !sent && (phase === 'uncertain' || record?.phase === 'uncertain' || (state.status === 'sealed' && !phase));
  const playing = state.mode !== 'pause', off = state.off?.reason ?? '';
  const shown = snapshots.find(screen => screen.id === state.activeId), back = snapshots.find(screen => screen.id === pause.returnsTo);
  const selected = state.annotations.find(item => item.id === state.selectedId);
  const marksEditable = Boolean(state.editable && !off && !state.drifted && !pending);
  const conflict = [state.saveError?.code, state.error?.code].includes('review_conflict'), captureOff = Boolean(state.capture && !state.capture.available);
  const beside = inspector && active && !playing;

  /** Refusals reach the reviewer through `onMessage`, so nobody has to catch them. */
  const run = async action => { try { return await engine.current.command(action); } catch { return null; } };
  const nameOf = id => snapshots.find(screen => screen.id === id)?.name;
  const doing = state.off?.code === 'review_not_ready' ? 'Opening the mockup…' : !pending || pending.action === 'play' ? ''
    : pending.action === 'select' ? `Recreating ${nameOf(pending.snapshotId)}…` : pending.action === 'retake' ? `Retaking ${nameOf(pending.snapshotId)}…`
      : pending.tool ? `Locking this screen, then ${pending.tool}…` : 'Locking this screen…';
  const modeOff = off || (playing && !pending && !pause.available ? pause.reason : '');
  const toolsOff = Boolean(modeOff || pending || state.stale || state.drifted);
  const modeLabel = !playing ? 'Play the mockup' : back ? `Pause: return to ${back.name}` : 'Pause & capture this screen';
  const saveOff = !state.canSave || state.saving || !state.dirty;
  const saveHint = !state.canSave ? off || state.staleReason : !state.dirty ? 'Markup is already saved. Your work is kept as you go, so there is nothing waiting to save.'
    : 'Save the whole draft now. This does not send feedback.';
  const sendOff = off || (state.stale ? state.staleReason : captureOff ? 'Image capture is unavailable, so Review cannot send.'
    : conflict ? 'Load the newer draft first. Canvas sends only a saved draft.' : totals.marks ? '' : 'Mark at least one screen to send.');
  const saved = state.saving ? 'Saving…' : state.saveError ? 'Not saved' : state.dirty ? 'Unsaved changes' : !totals.screens && !state.notes ? 'Nothing to save yet'
    : state.workingRevision === entry.review.workingRevision ? 'Saved' : `Saved ${savedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;

  /** The notice can disappear with the button that was pressed in it, so these say where the focus goes on. */
  const visit = async action => { if (await run(action)) host.current.querySelector('.dude-review-overlay')?.focus({ preventScroll: true }); };
  const restart = { label: 'Start again', run: () => { void run({ type: 'restart' }); modeButton.current?.focus(); } };
  const feedback = { label: 'View sealed feedback', run: () => {
    retainedFocus.current = document.activeElement;
    onHistory(entry.record.request.scope, entry.review.submissionId);
  } };
  /** The one line under the actions: what happened last, or what keeps something off. The first that applies wins. */
  const line = () => {
    if (phase === 'capturing') return { title: 'Preparing screens', text: 'Recreating and checking each marked screen. Nothing is delivered until every screen passes.' };
    if (phase === 'sending') return { title: 'Sending annotations', text: 'Delivering the report and its images to the waiting owner.' };
    if (uncertain) return { intent: 'warning', title: 'Delivery not confirmed', action: feedback,
      text: 'Canvas could not confirm that Dude received your review. It will not send again. Your draft and the sealed images stay here, read-only; ask Dude in chat whether they arrived.' };
    const [answer, advice = ''] = OUTCOMES[record?.receipt?.acknowledgment?.outcome] ?? ['Feedback sent; awaiting acknowledgment'];
    if (sent) return { intent: advice ? 'warning' : 'success', title: answer, action: feedback,
      text: `The original owner received this sealed submission. The evidence is read-only; sending feedback did not approve the design.${advice}` };
    if (state.staleCode === 'source' || record?.phase === 'source_changed') return { intent: 'error', title: 'The mockup changed',
      text: 'This review no longer matches its source. Your draft is kept here, but it can no longer be edited or sent. Ask Dude for a new review.' };
    if (!current) return { intent: 'warning', title: 'This review has no current response authority',
      text: 'The request was consumed, changed, or became unavailable. Your markup remains here; it will not be retargeted or resent.' };
    if (state.stale) return { intent: 'warning', title: 'The display settings changed', text: state.staleReason };
    if (state.drifted) return { intent: 'warning', title: `${shown.name} changed by itself`, text: 'Its marks are kept, but hidden until the screen is recreated.',
      action: { label: 'Show the screen', run: () => void visit({ type: 'snapshot', id: shown.id }) } };
    if (note?.title) return { intent: 'error', ...note, close: true };
    const { error, blockers: [blocker] } = state;
    if (note === 'error' && error && error.action !== 'save' && !(error.action === 'seal' && (blocker || conflict))) {
      return { intent: 'error', title: FAILURES[error.action] ?? FAILURES[error.code] ?? 'Review needs attention', text: error.message, close: true,
        // Another press cannot help here, except where a place is missing: then the reviewer has to free one.
        action: playing && !off && FAILURES[error.action] === NOT_LOCKED && error.code !== 'review_screen_limit' && restart };
    }
    if (conflict) return { intent: 'warning', title: 'A newer draft exists', text: 'Canvas kept the newer saved draft instead of overwriting it with your latest change.',
      action: { label: 'Load the newer draft', run: () => setDialog({ kind: 'load' }) } };
    if (['review_transient_unsupported', 'review_capture_mismatch'].includes(pause.code)) return { intent: 'warning', title: NOT_LOCKED, text: pause.reason, action: restart };
    if (blocker) {
      const screen = snapshots.find(item => item.id === blocker.snapshotId), mark = screen.annotations.findIndex(item => item.id === blocker.annotationId) + 1;
      return { intent: 'error', title: `Nothing was sent: check ${screen.name}${mark ? `, mark ${mark}` : ''}`, text: `${blocker.message} Your draft is unchanged.`,
        code: blocker.code,
        action: { label: mark ? 'Show the mark' : 'Show the screen',
          run: () => void visit(mark ? { type: 'select', id: blocker.annotationId } : { type: 'snapshot', id: screen.id }) } };
    }
    if (state.saveError) return { intent: 'warning', title: 'Not saved', text: state.saveError.message };
    if (captureOff) return { intent: 'warning', title: 'Image capture unavailable', text: `${state.capture.message} Review cannot send report-only feedback. Working annotations are retained.` };
    if (note === 'reopened') return { title: entry.restoreRequested ? 'Newer draft loaded' : 'Saved draft reopened', text: 'Select a screen to recreate it and keep marking.', close: true };
    return null;
  };
  const notice = line();

  const revealComments = (forComment = false) => { askedForComment.current = forComment; setPopup(null); setInspector(true); };
  /** Where writing goes on: in the field that had the caret, or in the comment, which "write its comment" always means. */
  const writing = () => fields.current[!askedForComment.current && state.caret?.id === selected?.id ? state.caret?.field : 'comment'] ?? null;

  useLayoutEffect(() => {
    let ended = false;
    setNote(entry.review.working.snapshots.length ? 'reopened' : null);
    setPhase(null);
    const mounted = entry.module.mountReview(host.current, {
      review: entry.review, requestHandle: entry.record.requestHandle, revision: entry.record.request.revision, theme,
      onChange: value => {
        if (ended) return;
        setState(value);
        onReviewed(entry.key, Boolean(value.ready && !value.stale && value.editable && !value.sealing));
      },
      onMessage: ({ message, error, code }) => {
        if (ended) return;
        // The engine has already selected the mark, so opening Comments is the whole answer to both.
        if (code === 'review_comment_added' || code === 'review_comment_open') revealComments(code === 'review_comment_open');
        // A refused name is explained beside its field, and a notice announces itself.
        else if (!error || code === 'review_label_invalid') announce(message);
        if (code !== 'review_label_invalid') setNote(error ? 'error' : null);
      },
    });
    engine.current = mounted;
    return () => {
      ended = true; engine.current = null;
      // Another review can take this place during a Send or a save. The engine ends after them, because its end would cancel both.
      if (sending.current || mounted.getState().saving) void Promise.allSettled([sending.current, mounted.command({ type: 'save' })]).then(mounted.dispose);
      else mounted.dispose();
    };
  }, [entry]);

  useEffect(() => {
    engine.current?.update({
      active, theme, unavailable: !current,
      requestHandle: record?.requestHandle || entry.record.requestHandle,
      revision: record?.request.revision || entry.record.request.revision,
      preview: record?.request.fields || entry.record.request.fields,
    });
    if (!current) onReviewed(entry.key, false);
  }, [active, theme, current, record?.requestHandle, record?.request.revision, record?.request.fields, entry]);

  // On entry and on return, not after each change.
  useEffect(() => {
    if (!active) return;
    const node = retainedFocus.current;
    (node?.isConnected ? node : section.current.querySelector('[data-review-return]')).focus({ preventScroll: true });
    retainedFocus.current = null;
  }, [active, entry]);

  useEffect(() => { if (active && doing) announce(doing); }, [doing]);

  // Comments covers a part of the screen, so the engine pans the chosen mark out from under it, and lets go when it closes.
  useEffect(() => {
    if (!beside) return undefined;
    writing()?.focus({ preventScroll: true });
    const observer = new ResizeObserver(() => {
      const sheet = closeComments.current?.closest('[role="dialog"]');
      if (sheet) void run({ type: 'reveal', right: Math.max(0, host.current.getBoundingClientRect().right - sheet.getBoundingClientRect().left) });
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [beside, state.selectedId]);
  useEffect(() => { if (beside) return () => void run({ type: 'reveal', right: 0 }); }, [beside]);

  /**
   * A screen's own button, in Comments while that is open, or else Play or Pause. It takes the focus before the control
   * that was pressed goes away, because an open drawer would take a lost focus to itself.
   */
  const screenButton = id => (id && (list.current ?? section.current).querySelector(`[data-snapshot-id="${id}"] button`)) || modeButton.current;
  const neighbor = screen => (snapshots[screen.number] ?? snapshots[screen.number - 2])?.id;
  const remove = screen => {
    void run({ type: 'remove', id: screen.id });
    if (snapshots.length === 1) setInspector(false);
  };
  const askRemove = screen => {
    if (!state.canRemove) return;
    if (screen.annotations.length) setDialog({ kind: 'remove', screen });
    else { screenButton(neighbor(screen)).focus(); remove(screen); }
  };
  const askRetake = screen => {
    if (screen.annotations.length) setDialog({ kind: 'retake', screen }); else void run({ type: 'retake', id: screen.id });
  };
  const returnToWork = async () => {
    retainedFocus.current = document.activeElement;
    setToolsMenu(false); setPopup(null);
    // A hidden mock cannot answer, so a mark whose place is still being checked would be lost. That takes a moment at most.
    const placing = () => { const now = engine.current?.getState(); return now?.busy && !now.pending; };
    while (placing()) await new Promise(resolve => setTimeout(resolve, 50));
    engine.current?.update({ active: false });
    onReturn(sending.current);
  };
  const loadNewer = async () => {
    try { await onRestore(record); }
    catch (error) { setNote({ title: 'The newer draft was not loaded', text: `${error.message} Your markup remains in this tab.` }); }
  };
  const send = async () => {
    setNote(null); setPhase('capturing');
    // seal returns the exact adapter-validated response; never manufacture
    // annotations here or call the owner's ack tool.
    const sealed = await run({ type: 'seal' });
    if (sealed) {
      setPhase('sending');
      const result = await data.respond(entry.record, sealed.response);
      setPhase(result?.receipt ? 'sent' : 'uncertain');
    } else setPhase(null);
    data.reconcile();
  };

  const targetItems = [{ value: null, label: 'Choose an option' },
    ...state.targets.map(target => ({ value: target.selector, label: target.label || target.selector }))];
  const requestDisplay = resolveRequestDisplay(entry.record.request, data?.needs?.limits?.titleChars ?? 60);
  const popover = name => ({ open: popup === name && active, modal: false, onOpenChange: (open, details) => {
    // Opening a list inside with the keyboard is not leaving.
    if (!open && details?.reason === 'focus-out' && lastInputKind.current === 'keyboard') return;
    setPopup(open ? name : null);
  } });
  const modeProps = { section, off: Boolean(modeOff || pending), hint: modeOff, onClick: () => void run({ type: playing ? 'pause' : 'play' }) };
  const modeIcon = pending ? <Spinner size="xs" aria-hidden="true" /> : playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />;
  const counts = totals.marks ? `${plural(totals.marks, 'mark')} on ${plural(totals.marked, 'screen')}` : '';

  const asked = dialog?.screen, askedMarks = asked && plural(asked.annotations.length, 'mark');
  const question = dialog && {
    remove: () => ({ title: `Remove ${asked.name}?`, confirm: 'Remove screen', run: () => { removed.current = { next: neighbor(asked) }; remove(asked); },
      body: <p>{asked.name} has {askedMarks}. Removing it deletes the screen and its marks from this draft.</p> }),
    retake: () => ({ title: `Retake ${asked.name} with the current view?`, confirm: 'Retake screen', run: () => void run({ type: 'retake', id: asked.id }),
      body: <p>Its {askedMarks} will be cleared. {asked.name} keeps its name and place in the strip.</p> }),
    load: () => ({ title: 'Load the newer draft?', confirm: 'Load newer draft', run: () => void loadNewer(),
      body: <><p>The newer saved draft replaces what you see here.{state.unsaved.length > 0 && ' Your unsaved changes will be discarded:'}</p>
        <ul className="dude-send-list">{state.unsaved.map(text => <li key={text}>{text}</li>)}</ul></> }),
    send: () => ({ title: 'Send annotations?', confirm: 'Send annotations', run: () => { sending.current ??= send().finally(() => { sending.current = null; }); }, body: <>
      <p>Dude receives one report and {plural(totals.marked, 'labeled image')}, in strip order:</p>
      <ol className="dude-send-list">{snapshots.filter(screen => screen.annotations.length).map(screen => <li key={screen.id}>
        {screen.number}. {screen.label}: {plural(screen.annotations.length, 'mark')}</li>)}</ol>
      {totals.marked < totals.screens && <p className="dude-eyebrow">{plural(totals.screens - totals.marked, 'screen')} without marks {totals.screens - totals.marked === 1 ? 'stays' : 'stay'} in the draft.</p>}
      <p className="dude-eyebrow">{state.notes.trim() && 'Overall notes are included once. '}Sending does not approve this revision.</p>
    </> }),
  }[dialog.kind]();

  return <TooltipProvider>
    <section ref={section} className={cn('dude-review', !active && 'hidden')} aria-label="Review workspace" data-review-workspace=""
      data-review-mode={state.mode} data-review-tone={theme === 'dark' ? 'dark' : 'light'}
      onPointerDownCapture={() => { lastInputKind.current = 'pointer'; }}
      onKeyDownCapture={() => { lastInputKind.current = 'keyboard'; }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.target?.closest?.('[data-slot="popover-content"], [data-slot="sheet-content"], [role="dialog"], [role="alertdialog"]')) return;
        engine.current?.handleKeyDown(event);
      }}>
      <a className="dude-skip" href="#dude-review-mockup">Skip to the mockup</a>
      <header className="dude-review-bar">
        <Button data-review-return="" className="shrink-0" onClick={() => void returnToWork()}>
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back
        </Button>
        <div className="dude-review-identity" tabIndex={0} role="group" aria-label="Review request identity, scrollable">
          <span className="dude-eyebrow">Reviewing · {scopeTitle || scopeLabel(entry.record.request.scope)}</span>
          <h1 className="dude-review-prompt"><Coded title={requestDisplay.title} /></h1>
        </div>
        <span className="dude-review-mode" data-review-mode-tag="">
          {doing ? <Spinner size="xs" label={doing} /> : shown ? <><Lock aria-hidden="true" />Paused on {shown.name}</> : <><Play aria-hidden="true" />Playing</>}
        </span>
        <Popover {...popover('source')}>
          <PopoverTrigger render={<Button variant="subtle" className="shrink-0" />}>
            <FileText data-icon="inline-start" aria-hidden="true" />
            Source
          </PopoverTrigger>
          {/* A long identity scrolls inside the room left in the panel rather than
              adding a page scrollbar. Focusing the surface on open lets the
              keyboard scroll it, and Escape hands focus back to Source. */}
          <PopoverContent ref={sourceSurface} container={section} positionMethod="fixed" side="bottom" align="end"
            className="dude-source-surface" tabIndex={-1} initialFocus={sourceSurface} aria-label="Source">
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
      <div className="dude-review-actions">
        <HintButton section={section} off={saveOff} hint={saveHint} onClick={() => { if (!saveOff) void run({ type: 'save' }); }}>
          <Save data-icon="inline-start" aria-hidden="true" />
          Save markup
        </HintButton>
        <Button size="sm" ref={commentsAction} onClick={() => revealComments()}>
          <MessageSquare data-icon="inline-start" aria-hidden="true" />
          Comments ({totals.marks})
        </Button>
        <Popover {...popover('notes')}>
          <PopoverTrigger render={<Button size="sm" />}>
            <NotebookText data-icon="inline-start" aria-hidden="true" />
            Notes and more
          </PopoverTrigger>
          <PopoverContent container={section} positionMethod="fixed" side="bottom" align="start" className="dude-review-details"
            initialFocus={() => { const node = notesField.current; node.setSelectionRange(node.value.length, node.value.length); return node; }} aria-label="Notes and more">
            <div className="flex flex-col gap-3 min-w-0">
              <Field>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <FieldLabel htmlFor={`${ids}-notes`}>Overall notes</FieldLabel>
                  <PopoverClose render={<Button variant="subtle" size="icon-xs" aria-label="Close Notes and more" title="Close Notes and more" />}>
                    <X aria-hidden="true" />
                  </PopoverClose>
                </div>
                <Textarea ref={notesField} id={`${ids}-notes`} rows={3} value={state.notes} readOnly={Boolean(off) || !state.editable}
                  aria-describedby={`${ids}-notes-hint`} onChange={event => void run({ type: 'notes', text: event.target.value })} />
                <span className="dude-eyebrow" id={`${ids}-notes-hint`}>Sent once with the review and not tied to a screen. Notes alone cannot be sent as annotations.</span>
              </Field>
              {!playing && !off && <div className="dude-picker">
                <Field className="dude-picker-field">
                  <FieldLabel id={`${ids}-el-label`} htmlFor={`${ids}-el-trigger`}>Choose an element</FieldLabel>
                  <Select items={targetItems} value={state.target?.selector || null}
                    onValueChange={selector => { if (selector != null) void run({ type: 'element', selector }); }}>
                    <SelectTrigger id={`${ids}-el-trigger`} aria-labelledby={`${ids}-el-label`} className="min-w-0 w-full">
                      <SelectValue placeholder="Choose an option" />
                    </SelectTrigger>
                    <SelectContent container={section} positionMethod="fixed">
                      <SelectGroup>
                        {state.targets.map(target => <SelectItem key={target.selector} value={target.selector}
                          label={target.label || target.selector} data-option-value={target.selector}>
                          {target.label || target.selector}
                        </SelectItem>)}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Button size="sm" disabled={state.busy || !state.target} onClick={() => void run({ type: 'addComment' })}>Add comment</Button>
                <Button size="sm" disabled={state.busy || ['select', 'comment'].includes(state.tool)} onClick={() => void run({ type: 'addAtCenter' })}>Add at center</Button>
              </div>}
              <details className="dude-disclosure">
                <summary>Keyboard shortcuts</summary>
                <dl className="dude-kv">
                  <dt>P</dt><dd>Play or Pause</dd>
                  <dt>V C B O A L H</dt><dd>Select, Comment, Box, Circle, Arrow, Line, Highlight (paused)</dd>
                  <dt>Enter</dt><dd>Open the selected mark&apos;s comment</dd>
                  <dt>Arrows</dt><dd>Move the selected mark; Shift resizes a box, circle, or highlight</dd>
                  <dt>Delete</dt><dd>Delete the selected mark</dd>
                  <dt>Ctrl or Cmd+Z</dt><dd>Undo on this screen; add Shift to redo</dd>
                </dl>
              </details>
              {record && <ResponseStatus record={record} attempt={data.attempts[entry.key]} />}
            </div>
          </PopoverContent>
        </Popover>
        <HintButton section={section} variant="default" className="dude-send-action" off={Boolean(sendOff)} hint={sendOff}
          onClick={() => { if (!sendOff) setDialog({ kind: 'send' }); }}>
          <Send data-icon="inline-start" aria-hidden="true" />
          Send annotations
        </HintButton>
      </div>
      {notice && <Notice intent={notice.intent} title={notice.title} className="dude-review-notice" data-review-feedback=""
        actions={(notice.action || notice.close) && <>
          {notice.action && <Button size="sm" onClick={notice.action.run}>{notice.action.label}</Button>}
          {notice.close && <Button variant="subtle" size="icon-sm" aria-label="Dismiss message" onClick={() => { setNote(null); modeButton.current?.focus(); }}>
            <X aria-hidden="true" />
          </Button>}
        </>}>
        {' '}{notice.text}
        {notice.code && <details className="dude-disclosure"><summary>Technical details</summary><code>{notice.code}</code></details>}
      </Notice>}
      <ScreenStrip state={state} section={section} notes={note === 'reopened' && state.notes.trim().slice(0, 160)} command={action => engine.current.command(action)}
        renaming={renaming} onRename={(id, returnTo) => { setRenaming(id); if (returnTo) requestAnimationFrame(() => screenButton(returnTo).focus()); }}
        onSelect={id => void run({ type: 'snapshot', id })} onRemove={askRemove} onRetake={askRetake}>
        <HintButton {...modeProps} className="dude-screens-capture">{modeIcon}{modeLabel}</HintButton>
      </ScreenStrip>
      <div ref={band} id="dude-review-mockup" tabIndex={-1} role="region" aria-label="Mockup area" className={cn('dude-canvas-band', toolsVertical ? 'dude-lane-start' : 'dude-lane-top')}>
        <div ref={host} className="dude-engine-host" data-review-engine-host="" />
        {/* A press inside the live mock never reaches this page, so it could not close what is open. */}
        {popup && <div className="dude-tools-menu-dismiss" aria-hidden="true" onClick={() => setPopup(null)} />}
        <FloatingPalette paletteRef={palette} sectionRef={section} active={active} paletteState={paletteState} tools={TOOLS}
          selectedTool={playing || toolsOff ? null : state.tool} playing={playing} busy={toolsOff}
          disabledReason={modeOff || doing} undoFocusable redoFocusable
          canUndo={Boolean(state.canUndo)} canRedo={Boolean(state.canRedo)}
          modeControl={<HintButton {...modeProps} ref={modeButton} className="dude-tool-mode" label={`${playing ? modeLabel : 'Play: use the mockup'} (P)`} aria-keyshortcuts="P" side={toolsVertical ? 'right' : 'bottom'}>
            {modeIcon}{!toolsVertical && (playing ? 'Pause' : 'Play')}
          </HintButton>}
          onTool={tool => { if (!pending) void run({ type: 'tool', tool }); }} onUndo={() => void run({ type: 'undo' })} onRedo={() => void run({ type: 'redo' })} />
      </div>
      <footer className="dude-statusbar dude-review-footer">
        <span className="dude-status-item"><span className={cn('dude-status-dot', ['Not saved', 'Unsaved changes'].includes(saved) && 'dude-status-off')} aria-hidden="true" />{saved}</span>
        <span>{off || doing ? '' : playing ? 'Clicks, typing, and scrolling go to the mockup. Pause to lock this screen and mark it.'
          : `Locked at ${shown.width} × ${shown.height}. Scroll the mockup area to pan; the screen itself does not move.`}</span>
        <span>{counts || 'No marks yet'}{state.notes.trim() && ' · Overall notes added'}</span>
      </footer>
      <Drawer open={inspector && active} onOpenChange={setInspector}>
        <DrawerContent side="right" size="wide" container={section} className="dude-review-drawer"
          initialFocus={() => writing() ?? closeComments.current ?? true} finalFocus={() => (snapshots.length ? commentsAction : modeButton).current}>
          <DrawerHeader className="items-center">
            <DrawerTitle>Comments <span className="dude-eyebrow font-normal">{counts}</span></DrawerTitle>
            {doing && <Spinner size="xs" label={doing} />}
            <DrawerClose render={<Button ref={closeComments} variant="subtle" size="icon-sm" aria-label="Close comments" />}>
              <X aria-hidden="true" />
            </DrawerClose>
          </DrawerHeader>
          <DrawerBody ref={list} className="gap-0 p-0">
            {snapshots.map(screen => {
              const here = screen.id === state.activeId;
              return <section key={screen.id} className={cn('dude-screen-group', here && 'dude-screen-group-current')} data-snapshot-id={screen.id} aria-label={screen.name}>
                <div className="flex flex-wrap items-center gap-x-2 min-w-0">
                  <Button variant="subtle" size="sm" className="dude-screen-name font-semibold" aria-current={here ? 'true' : undefined}
                    aria-disabled={Boolean(off || state.stale) || undefined} onClick={() => void run({ type: 'snapshot', id: screen.id })}>
                    <span className="dude-eyebrow">{screen.number}</span>{screen.label}
                  </Button>
                  <span className="dude-eyebrow">{plural(screen.annotations.length, 'mark')}{here && ' · paused here'}</span>
                  {!off && <Button variant="subtle" size="sm" aria-label={`Remove ${screen.name}`} aria-disabled={!state.canRemove || undefined} onClick={() => askRemove(screen)}>Remove</Button>}
                </div>
                <span className="dude-eyebrow">{stepsText(screen.trace)}</span>
                {screen.annotations.length ? <ol className="dude-marks">
                  {screen.annotations.map((mark, index) => {
                    const chosen = here && mark.id === selected?.id;
                    const target = mark.element && (mark.element.text.replace(/\s+/g, ' ').trim().slice(0, 60) || mark.element.selector);
                    return <li key={mark.id} data-annotation-id={mark.id}>
                      <Button variant="subtle" className={cn('dude-mark', chosen && 'dude-mark-chosen')} aria-current={chosen ? 'true' : undefined}
                        aria-disabled={Boolean(off || state.stale) || undefined} aria-label={`${screen.name}, Mark ${index + 1}, ${mark.tool} at ${placeOf(mark)}${target ? ` on ${target}` : ''}${mark.comment ? `: ${mark.comment.slice(0, 80)}` : ', no comment'}`}
                        onClick={() => void run({ type: 'select', id: mark.id })}>
                        <span className="dude-mark-number">{index + 1}</span>
                        <span className="dude-mark-text">
                          {!(chosen && marksEditable) && <span className="dude-prose">{mark.comment || <i>No comment yet</i>}</span>}
                          <span className="dude-code">{mark.tool[0].toUpperCase()}{mark.tool.slice(1)} · {placeOf(mark)}{target && ` · ${target}`}</span>
                        </span>
                      </Button>
                      {chosen && <MarkEditor mark={mark} number={index + 1} caret={state.caret} editable={marksEditable} fields={fields} engine={entry.module} run={run}
                        onDelete={() => { screenButton(screen.id).focus(); void run({ type: 'delete', id: mark.id }); }} />}
                    </li>;
                  })}
                </ol> : <span className="dude-eyebrow">No marks. This screen stays in the draft and is not sent.</span>}
              </section>;
            })}
            {!snapshots.length && <div className="dude-screen-group dude-quiet">
              <p>No comments yet.</p>
              <p>Locked screens appear here with their marks. Each screen numbers its marks from 1.</p>
            </div>}
          </DrawerBody>
        </DrawerContent>
      </Drawer>
      <Dialog open={Boolean(question) && active} onOpenChange={() => setDialog(null)}>
        <DialogContent container={section} role="alertdialog" className="dude-question"
          finalFocus={() => { const gone = removed.current; removed.current = null; return gone ? screenButton(gone.next) : true; }}>
          {question && <>
            <DialogHeader><DialogTitle>{question.title}</DialogTitle></DialogHeader>
            <DialogBody>{question.body}</DialogBody>
            <DialogFooter>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button variant={dialog.kind === 'remove' || dialog.kind === 'retake' ? 'destructive' : 'default'} onClick={() => { setDialog(null); question.run(); }}>{question.confirm}</Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </section>
  </TooltipProvider>;
}
