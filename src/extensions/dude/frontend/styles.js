import { buttonClassNames, makeStyles, messageBarBodyClassNames, messageBarClassNames, radioClassNames, switchClassNames, tabClassNames,
  tokens } from '@fluentui/react-components';
export { mergeClasses } from '@fluentui/react-components';

// Hidden from view, never from assistive technology: a label that gives way to its icon keeps its name.
const VISUALLY_HIDDEN = {
  position: 'absolute', width: '1px', height: '1px', margin: '-1px', padding: 0,
  overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap',
};

// The shortest vertical palette that still works: one complete 36px tool slot
// with room for its focus ring, beside the fixed 24px grip, the 36px
// orientation switch, their two gaps, the palette padding, and its borders.
const TOOLS_COLUMN_FLOOR = `calc(40px + 24px + 36px + 4 * ${tokens.spacingHorizontalXXS} + 2 * ${tokens.strokeWidthThin})`;

// Page titles take the GitHub app's display face while Canvas follows it
// (085), at Dude's own title sizes; otherwise the --dude-* role is unset and
// they keep the body face. Inline code takes the app's relative code size.
const DISPLAY_FONT = `var(--dude-font-display, ${tokens.fontFamilyBase})`;
const INLINE_CODE_SIZE = `var(--dude-code-inline, ${tokens.fontSizeBase200})`;

// A message bar in a narrow Settings panel: at 300px or less its icon sits
// above its title so the words keep their width.
const NARROW_BAR = {
  '@container (max-width: 300px)': {
    gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateAreas: '"icon" "body" "secondaryActions"',
    paddingLeft: tokens.spacingHorizontalS,
    [`& .${messageBarClassNames.icon}`]: { marginRight: 0, marginBottom: tokens.spacingVerticalXS },
  },
};
// Its actions start at the line's start, and at 300px or less take the full row.
const NARROW_BAR_ACTIONS = {
  '@container (max-width: 479px)': { justifyContent: 'flex-start' },
  '@container (max-width: 300px)': {
    paddingRight: tokens.spacingHorizontalS,
    '& button': { width: '100%', minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' },
  },
};

// 089 work views: hairline rules, status hues that always travel with a
// shape, line style, or hatch, and native buttons reset to the app's type.
const RULE = `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`;
const HAIR = `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke3}`;
const MUTED = tokens.colorNeutralForeground2, ACCENT = tokens.colorBrandForeground1;
const DANGER = tokens.colorStatusDangerForeground1, ATTENTION = tokens.colorStatusWarningForeground1;
const SURFACE = tokens.colorNeutralBackground1, SMALL = tokens.fontSizeBase200, BOLD = tokens.fontWeightSemibold;
const RING = { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' };
const RING_IN = { ...RING, outlineOffset: '-2px' };
const FORCED = '@media (forced-colors: active)';
const STACK = { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 };
const TIGHT = { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0 };
const STAGE = { minWidth: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS };
const SUB_HEAD = { margin: 0, fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300, fontWeight: BOLD };
const NATIVE = {
  boxSizing: 'border-box', minWidth: 0, margin: 0, color: 'inherit', font: 'inherit', textAlign: 'start', cursor: 'pointer', overflowWrap: 'anywhere',
  backgroundColor: SURFACE, '&:hover': { backgroundColor: tokens.colorSubtleBackgroundHover }, '&:focus-visible': RING,
};
// The Working on row and an inspected task: a plane change plus a 3px start rule, never a shadow.
const CURRENT = {
  position: 'relative', backgroundColor: tokens.colorNeutralBackground1Selected,
  '&::before': { content: '""', position: 'absolute', insetBlock: 0, insetInlineStart: 0, width: '3px', backgroundColor: tokens.colorBrandStroke1 },
};
const TILE = { minWidth: 0, border: RULE, borderRadius: tokens.borderRadiusMedium };

// The approved workspace composition. Fluent owns color, type and spacing;
// numbers below are responsive geometry and minimum interaction sizes.
export const useCanvasStyles = makeStyles({
  // 089: the three-pane shell (D1, D3). Plane changes and 1px rules carry the
  // structure: no gradient, blur, or shadow on panes, rows, or cards. Sizes
  // follow the density's --d-* properties (theme.js), never below 24px.
  page: {
    minHeight: '100dvh', backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1, fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300,
    '@media (prefers-reduced-motion: reduce)': {
      '& *, & *::before, & *::after': { animationDuration: '0s', transitionDuration: '0s', scrollBehavior: 'auto' },
    },
  },
  app: { position: 'relative', display: 'flex', flexDirection: 'column', height: '100dvh', minWidth: 0, overflow: 'hidden' },
  title: {
    margin: 0, fontFamily: DISPLAY_FONT, fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere',
    // A page title that takes focus (navigation, Later, the old-session page) shows the approved ring, not the browser's.
    '&:focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: tokens.strokeWidthThick },
  },
  subheading: { margin: 0, fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400, fontWeight: tokens.fontWeightSemibold },
  eyebrow: { color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, overflowWrap: 'anywhere' },
  quiet: { color: tokens.colorNeutralForeground2 },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', minWidth: 0 },
  between: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalM, flexWrap: 'wrap' },
  stack: STACK,
  tight: TIGHT,
  grow: { flexGrow: 1, minWidth: 0 },
  skip: {
    position: 'absolute', insetInlineStart: tokens.spacingHorizontalS, top: '-80px', zIndex: 90,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`, color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralCardBackground, borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`,
    '&:focus': { top: tokens.spacingVerticalS, outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  // The persistent top bar: location on the left; Find work, Inbox, New work,
  // Refresh, and Context pane on the right at every width. Labels give way to
  // icons (with the same accessible names) as the window narrows.
  topbar: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, boxSizing: 'border-box', minWidth: 0,
    gap: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalSNudge}`, minHeight: 'var(--d-hdr-h, 48px)',
    padding: `${tokens.spacingVerticalSNudge} ${tokens.spacingHorizontalMNudge}`,
    backgroundColor: tokens.colorNeutralBackground1, borderBottom: RULE,
  },
  topLeft: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalSNudge, flex: '1 1 160px', minWidth: 0 },
  topTitle: {
    minWidth: 0, overflowWrap: 'anywhere', fontFamily: DISPLAY_FONT, fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400,
  },
  topRight: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: tokens.spacingHorizontalXS,
    marginInlineStart: 'auto', minWidth: 0,
  },
  topButton: { minHeight: 'var(--d-ctrl-h, 32px)', minWidth: 'var(--d-ctrl-h, 32px)', maxWidth: '100%' },
  // New work and Refresh show their words from 1080px; Find work from 600px.
  wideLabel: { '@media (max-width: 1079px)': VISUALLY_HIDDEN },
  findLabel: {
    maxWidth: '24ch', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    '@media (max-width: 599px)': VISUALLY_HIDDEN,
  },
  // The Inbox chip is a raised pill, not a bare toolbar icon.
  inboxChip: {
    gap: tokens.spacingHorizontalSNudge, whiteSpace: 'nowrap', border: RULE, backgroundColor: tokens.colorNeutralCardBackground,
    ':hover': { border: RULE }, ':hover:active,:active:focus-visible': { border: RULE },
  },
  inboxChipCurrent: { backgroundColor: tokens.colorNeutralBackground1Selected, [FORCED]: { border: '2px solid Highlight' } },
  chipDetail: { '@media (max-width: 599px)': VISUALLY_HIDDEN },
  shellBody: { position: 'relative', display: 'flex', flex: 1, minWidth: 0, minHeight: 0 },
  // The tinted left rail: brand header, the Work and Team & knowledge sections, and Settings pinned last.
  rail: {
    position: 'relative', display: 'flex', flexDirection: 'column', flexShrink: 0, boxSizing: 'border-box', width: '224px', minHeight: 0,
    backgroundColor: tokens.colorNeutralBackground2, borderRight: RULE,
  },
  railInDrawer: { width: '100%', height: '100%', borderRightWidth: 0 },
  railHead: {
    display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, flexShrink: 0,
    minHeight: 'var(--d-hdr-h, 48px)', padding: `0 ${tokens.spacingHorizontalS} 0 ${tokens.spacingHorizontalM}`,
  },
  brand: { flex: 1, minWidth: 0, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  railScroll: { flex: 1, minHeight: 0, overflowY: 'auto', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM}` },
  navGroup: { marginBottom: tokens.spacingVerticalM, minWidth: 0 },
  navToggle: {
    justifyContent: 'flex-start', minHeight: '26px', minWidth: '24px', paddingInline: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold,
    '& svg': { transitionProperty: 'transform', transitionDuration: tokens.durationFaster },
    '&[aria-expanded="false"] svg': { transform: 'rotate(-90deg)' },
  },
  navList: { width: '100%', minWidth: 0, padding: 0, rowGap: '1px', '&[hidden]': { display: 'none' } },
  navTab: {
    boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: 'var(--d-row-h, 36px)', justifyContent: 'flex-start',
    paddingTop: '4px', paddingBottom: '4px', paddingLeft: tokens.spacingHorizontalMNudge, paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    [`& .${tabClassNames.content}`]: { display: 'flex', alignItems: 'center', flex: 1, minWidth: 0, gap: tokens.spacingHorizontalS },
    '&[aria-current="page"]': { backgroundColor: tokens.colorNeutralBackground2Selected },
  },
  navLabel: { flex: 1, minWidth: 0, textAlign: 'start', overflowWrap: 'anywhere', whiteSpace: 'normal' },
  navCount: { flexShrink: 0, color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightRegular },
  // Unread is bold and ringed, never color alone.
  navUnread: {
    minWidth: '20px', boxSizing: 'border-box', textAlign: 'center', padding: `0 ${tokens.spacingHorizontalXS}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`, borderRadius: tokens.borderRadiusCircular,
    color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightBold, backgroundColor: tokens.colorNeutralBackground1,
  },
  railFoot: {
    flexShrink: 0, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderTop: HAIR,
  },
  // The contextual right pane: docked from 1080px, a right-side modal drawer below.
  side: {
    position: 'relative', display: 'flex', flexDirection: 'column', flexShrink: 0, boxSizing: 'border-box', width: '320px', minHeight: 0, minWidth: 0,
    backgroundColor: tokens.colorNeutralBackground1, borderLeft: RULE,
    containerType: 'inline-size',
  },
  sideWide: { width: '380px' },
  // A docked pane's resize handle sits over its 1px seam, so pane geometry is unchanged;
  // it shows the focus color while hovered, focused, or dragged.
  paneSplitter: {
    position: 'absolute', top: 0, bottom: 0, right: '-4px', zIndex: 4, width: '9px', cursor: 'col-resize', touchAction: 'none',
    '&::after': { content: '""', position: 'absolute', top: 0, bottom: 0, left: 'calc(50% - 1px)', width: '2px' },
    '&:hover::after, &:focus-visible::after, &[data-dragging="true"]::after': {
      backgroundColor: tokens.colorStrokeFocus2,
      [FORCED]: { forcedColorAdjust: 'none', backgroundColor: 'Highlight' },
    },
    '&:focus-visible': { ...RING_IN, [FORCED]: { outline: '2px solid Highlight', outlineOffset: '-2px' } },
  },
  paneSplitterEnd: { right: 'auto', left: '-4px' },
  paneHead: {
    display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalSNudge, flexShrink: 0,
    minHeight: 'var(--d-hdr-h, 48px)', padding: `0 ${tokens.spacingHorizontalS} 0 ${tokens.spacingHorizontalMNudge}`,
    borderBottom: HAIR,
    '& h2': { flex: 1, minWidth: 0, margin: 0, fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  },
  paneBody: {
    flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column',
    gap: '14px', padding: '12px 14px 28px', '&:focus-visible': RING_IN,
  },
  paneSection: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0, overflowWrap: 'anywhere',
    paddingBottom: '12px', borderBottom: HAIR, '&:last-child': { borderBottom: 0, paddingBottom: 0 },
    '& button': { justifyContent: 'flex-start', textAlign: 'start', maxWidth: '100%' },
    '& h3': { margin: 0, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, fontWeight: tokens.fontWeightSemibold },
    '& p': { margin: 0 },
  },
  // The one modal drawer below 1080px: a scrim and a floating panel, the only surface here with elevation.
  modalLayer: { position: 'fixed', inset: 0, zIndex: 1000001 },
  modalScrim: { position: 'absolute', inset: 0, backgroundColor: tokens.colorBackgroundOverlay },
  modalPanel: {
    position: 'absolute', insetBlock: 0, insetInlineStart: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
    width: 'min(280px, calc(100vw - 40px))', overflow: 'hidden', backgroundColor: tokens.colorNeutralBackground2,
    borderRight: RULE, boxShadow: tokens.shadow16,
  },
  modalEnd: {
    insetInlineStart: 'auto', insetInlineEnd: 0, width: 'min(340px, calc(100vw - 40px))', containerType: 'inline-size',
    backgroundColor: tokens.colorNeutralBackground1, borderRightWidth: 0,
    borderLeft: RULE,
  },
  modalWide: { width: 'min(400px, calc(100vw - 40px))' },
  // The bottom status bar: connection, last read, and honest Inbox coverage.
  statusbar: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, minWidth: 0, boxSizing: 'border-box',
    gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalL}`, minHeight: '28px',
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    backgroundColor: tokens.colorNeutralBackground2, borderTop: RULE,
    color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
    '& b': { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  },
  statusItem: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalSNudge, minWidth: 0, overflowWrap: 'anywhere' },
  // Connection uses shape as well as color: a filled dot, a hollow ring, or a diamond.
  statusDot: { flexShrink: 0, width: '8px', height: '8px', borderRadius: tokens.borderRadiusCircular, backgroundColor: tokens.colorBrandBackground },
  statusOff: { backgroundColor: 'transparent', border: `1.5px solid ${tokens.colorStatusDangerForeground1}`, boxSizing: 'border-box' },
  // Find work: a search popover over work, specialists, skills, packs, and memory.
  finder: {
    boxSizing: 'border-box', width: 'min(440px, calc(100vw - 16px))', display: 'flex', flexDirection: 'column',
    gap: tokens.spacingVerticalS, padding: tokens.spacingHorizontalS,
  },
  finderList: { listStyleType: 'none', margin: 0, padding: 0, maxHeight: 'min(320px, 50dvh)', overflowY: 'auto', minWidth: 0 },
  finderOption: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', gap: `2px ${tokens.spacingHorizontalM}`,
    minHeight: '32px', boxSizing: 'border-box', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderBottom: HAIR, cursor: 'pointer', overflowWrap: 'anywhere',
    '&:hover': { backgroundColor: tokens.colorSubtleBackgroundHover },
    '&[aria-selected="true"]': { backgroundColor: tokens.colorNeutralBackground1Selected, outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '-2px' },
  },
  finderKind: { color: tokens.colorNeutralForeground2, marginInlineEnd: tokens.spacingHorizontalS },
  // Read-only Team & knowledge lists: each entry is one button row that opens its detail.
  catalogList: { listStyleType: 'none', margin: 0, padding: 0, borderTop: HAIR, minWidth: 0 },
  // Settings > Appearance: radio cards, and the actual-size live preview beside them.
  appearanceGroup: {
    [`& .${radioClassNames.root}`]: { alignItems: 'flex-start' },
    [`& .${radioClassNames.label}`]: { overflowWrap: 'anywhere' },
  },
  optionHint: { display: 'block', color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
  fontReport: {
    display: 'grid', gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    margin: 0, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
    '& dt': { color: tokens.colorNeutralForeground2 }, '& dd': { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
    '@container (max-width: 479px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  previewCard: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0, padding: tokens.spacingHorizontalM,
    border: RULE, borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    '& h3': { margin: 0, fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground2 },
  },
  previewRow: {
    display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', alignItems: 'baseline', gap: `2px ${tokens.spacingHorizontalS}`,
    minHeight: 'var(--d-row-h, 36px)', paddingBlock: 'var(--d-row-py, 8px)', borderBottom: HAIR,
  },
  previewMeta: { gridColumn: '2', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground2 },
  previewSteps: {
    listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM,
    '& li': { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, minWidth: 0 },
  },
  stepDone: { width: '10px', height: '10px', borderRadius: tokens.borderRadiusCircular, backgroundColor: tokens.colorStatusSuccessForeground1 },
  stepNow: {
    width: '10px', height: '10px', borderRadius: tokens.borderRadiusCircular, boxSizing: 'border-box',
    border: `3px solid ${tokens.colorBrandBackground}`,
  },
  stepLater: {
    width: '10px', height: '10px', borderRadius: tokens.borderRadiusCircular, boxSizing: 'border-box',
    border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStrokeAccessible}`,
  },
  previewCode: { fontFamily: tokens.fontFamilyMonospace, fontSize: INLINE_CODE_SIZE, overflowWrap: 'anywhere' },
  product: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0, containerType: 'inline-size' },
  detail: {
    flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable',
    backgroundColor: tokens.colorNeutralBackground1, padding: '14px var(--d-pad, 20px) 36px',
    '@container (max-width: 700px)': { padding: '12px min(var(--d-pad, 20px), 14px) 28px' },
    // Workbench carries its own top padding so sticky group headers at top: 0 sit flush with the scrollport top.
    '&:has(> [data-workbench])': { paddingTop: 0 },
  },
  measure: { maxWidth: '76ch', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  settingsPanel: { padding: 0, overflow: 'hidden', scrollbarGutter: 'auto', '@container (max-width: 700px)': { padding: 0 } },
  settings: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0 },
  // One compact header row: the page title and the Settings section tabs share
  // the former Packs heading's 36px rhythm above one rule. At 479px or less the
  // tabs drop their icons and take Fluent's small-tab sides, keeping that row
  // where they fit; the four of 089 take a second 36px row below the title where
  // they do not. At 300px or less the full labels take as many equal 6.5em columns
  // as hold "Appearance" whole, in as many rows as needed.
  settingsHeader: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', flexShrink: 0, minWidth: 0,
    columnGap: tokens.spacingHorizontalL, paddingInline: tokens.spacingHorizontalL,
    borderBottom: RULE,
    '& h1': { paddingBlock: tokens.spacingVerticalXS, minWidth: 0 },
    '& h1:focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
    '@container (max-width: 479px)': { columnGap: tokens.spacingHorizontalS, paddingInline: tokens.spacingHorizontalS },
    '@container (max-width: 300px)': { '& h1': { flexBasis: '100%' } },
  },
  settingsSections: {
    minWidth: 0,
    '@container (max-width: 300px)': {
      flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 6.5em), 1fr))',
    },
  },
  // Fluent's medium tab, trimmed to the approved 36px heading rhythm. Longhands
  // replace Fluent's own padding longhands instead of competing with them. A
  // hidden icon leaves its grid column, so its gap goes with it.
  sectionTab: {
    minHeight: '36px', paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS,
    '@container (min-width: 301px) and (max-width: 479px)': {
      paddingLeft: tokens.spacingHorizontalSNudge, paddingRight: tokens.spacingHorizontalSNudge, columnGap: 0,
      [`& .${tabClassNames.icon}`]: { display: 'none' },
    },
    '@container (max-width: 300px)': {
      minWidth: 0, minHeight: '32px', columnGap: 0,
      paddingTop: tokens.spacingVerticalSNudge, paddingBottom: tokens.spacingVerticalSNudge,
      paddingLeft: tokens.spacingHorizontalXXS, paddingRight: tokens.spacingHorizontalXXS,
      [`& .${tabClassNames.icon}`]: { display: 'none' },
    },
  },
  packLayout: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', flex: 1, minHeight: 0, minWidth: 0,
    '&[hidden]': { display: 'none' },
  },
  packLayoutSelected: {
    gridTemplateColumns: 'minmax(0, 1fr) 320px',
    '@media (max-width: 1099px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  packBrowser: { display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, containerType: 'inline-size' },
  // The Packs views follow one rule by the Packs column's own width, not the
  // viewport: one row of tabs from 480px, two columns from 301px, and at 300px
  // or less a labeled View Dropdown (packView) replaces the strip. Only one of
  // the two is ever rendered by the browser, so neither leaves a hidden stop.
  packStrip: { flexShrink: 0, minWidth: 0 },
  packTabs: {
    // Four views of 140px, as the approved Packs strip draws them.
    display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', maxWidth: '560px', minWidth: 0,
    '@container (max-width: 479px)': { gridAutoFlow: 'row', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxWidth: 'none' },
    '@container (max-width: 300px)': { display: 'none' },
  },
  packView: {
    // Its inline listbox, now three options long, reaches the toolbar and paints above it.
    position: 'relative', zIndex: 3,
    display: 'none', minWidth: 0, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS}`,
    '& label': { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, fontWeight: tokens.fontWeightSemibold },
    '@container (max-width: 300px)': { display: 'block' },
  },
  packTab: {
    minWidth: 0, minHeight: '36px', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, justifyContent: 'center',
    '& > span': { minWidth: 0 },
    '@container (max-width: 300px)': { paddingInline: tokens.spacingHorizontalXXS, minHeight: '32px' },
  },
  packTabCount: { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightRegular },
  // Whole-panel scrolling: at 300px or less the toolbar, rows, and pager scroll
  // as one column at every height; at 301-479px they do so only below 560px of
  // height. Otherwise only the rows scroll and the pager stays pinned below them.
  packPanel: {
    display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0,
    // Add/import replaces the list panel without unmounting it.
    '&[hidden]': { display: 'none' },
    '@container (max-width: 300px)': { overflowY: 'auto', overscrollBehavior: 'contain' },
    '@container (max-width: 479px)': {
      '@media (max-height: 559px)': { overflowY: 'auto', overscrollBehavior: 'contain' },
    },
  },
  packToolbar: {
    // The inline Fluent listbox must paint above the sticky table header.
    position: 'relative', zIndex: 2,
    display: 'flex', gap: tokens.spacingHorizontalS, alignItems: 'center', flexShrink: 0, minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderTop: RULE,
    borderBottom: RULE,
    // Use case, Source and Clear stack as one column; Clear stays at the first row's end.
    '@container (max-width: 479px)': {
      flexDirection: 'column', alignItems: 'stretch', gap: tokens.spacingVerticalXS,
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    },
  },
  packFilterField: {
    display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', alignItems: 'center',
    columnGap: tokens.spacingHorizontalS, flex: '1 1 300px', minWidth: 0, maxWidth: '420px',
    '& label': { padding: 0, margin: 0, fontWeight: tokens.fontWeightSemibold },
    '@container (max-width: 479px)': {
      gridTemplateColumns: 'minmax(0, 1fr)', gap: tokens.spacingVerticalXS, flex: '0 0 auto', maxWidth: 'none',
      '& label': { minHeight: '32px', display: 'flex', alignItems: 'center', fontSize: tokens.fontSizeBase200 },
    },
  },
  // The first filter's label leaves room for Clear, which sits at the toolbar's top corner when stacked.
  packFilterFirst: {
    '@container (min-width: 301px) and (max-width: 479px)': { '& label': { paddingRight: '52px' } },
  },
  packFilter: {
    minWidth: 0, width: '100%',
    '& button': { minWidth: 0 },
    '@container (max-width: 300px)': { '& button': { paddingInline: tokens.spacingHorizontalXS } },
  },
  packClear: {
    flexShrink: 0, minWidth: 0,
    '@container (min-width: 301px) and (max-width: 479px)': { position: 'absolute', top: tokens.spacingVerticalXS, right: tokens.spacingHorizontalS, paddingInline: tokens.spacingHorizontalS },
    // At 300px or less Clear takes its own row below the filters.
    '@container (max-width: 300px)': { alignSelf: 'flex-end', paddingInline: tokens.spacingHorizontalS },
  },
  packScroll: {
    flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', overscrollBehavior: 'contain',
    '@container (max-width: 300px)': { flex: '0 0 auto', overflowY: 'visible' },
    '@container (max-width: 479px)': { '@media (max-height: 559px)': { flex: '0 0 auto', overflowY: 'visible' } },
  },
  packTableHeader: {
    position: 'sticky', top: 0, zIndex: 1, backgroundColor: tokens.colorNeutralBackground2,
    '& [role="columnheader"]': { paddingBlock: 0, color: tokens.colorNeutralForeground2 },
    '@container (max-width: 479px)': { position: 'absolute', clipPath: 'inset(50%)', width: '1px', height: '1px', overflow: 'hidden' },
  },
  packRow: {
    cursor: 'pointer', minHeight: '44px',
    // A focus return or Show in Installed scrolls a row into view; it must
    // land below the sticky table header (33px), which the stacked rows do not draw.
    scrollMarginTop: '33px',
    '@container (max-width: 479px)': { flexDirection: 'column', alignItems: 'stretch', paddingBlock: tokens.spacingVerticalXS, scrollMarginTop: 0 },
  },
  packCell: {
    boxSizing: 'border-box', flex: '1 1 0px', minWidth: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`, overflowWrap: 'anywhere',
    // A stacked cell wraps its value beneath its label when the value cannot sit beside it.
    '@container (max-width: 479px)': { flex: 'auto', minHeight: 0, flexWrap: 'wrap', padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}` },
  },
  packNameCell: {
    flexBasis: '30%', flexGrow: 0, color: tokens.colorBrandForeground2,
    '@container (max-width: 479px)': { flexBasis: 'auto', minHeight: '28px' },
  },
  // Installed adds the Type column, so its Name column gives that width back.
  packNameCellTyped: { flexBasis: '26%' },
  packTypeCell: {
    flex: '0 0 80px', color: tokens.colorNeutralForeground2,
    // Between 480px and 760px the cells take half the side padding so Agent and Skill stay whole.
    '@container (min-width: 480px) and (max-width: 760px)': { paddingInline: tokens.spacingHorizontalS },
    '@container (max-width: 479px)': {
      flex: 'auto', '& > span': { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
    },
  },
  packSourceCell: {
    color: MUTED,
    '@container (min-width: 480px) and (max-width: 760px)': { paddingInline: tokens.spacingHorizontalS },
    '@container (max-width: 479px)': { '& > span': { fontSize: SMALL, lineHeight: tokens.lineHeightBase200 } },
  },
  // The stacked rows label their values; a wide row has a header instead.
  packCellLabel: {
    display: 'none',
    // Never broken mid-word: a long value wraps below its label instead of squeezing it.
    '@container (max-width: 479px)': { display: 'inline', fontWeight: tokens.fontWeightSemibold, marginInlineEnd: tokens.spacingHorizontalXS, whiteSpace: 'nowrap' },
  },
  packRowNote: {
    display: 'block', color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
  },
  packReadNotice: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, margin: 0,
    padding: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere',
  },
  packPager: {
    display: 'flex', alignItems: 'center', flexShrink: 0, gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`, minWidth: 0,
    borderTop: RULE, backgroundColor: tokens.colorNeutralBackground2,
    '@container (max-width: 479px)': { paddingInline: tokens.spacingHorizontalS, gap: tokens.spacingHorizontalXS },
  },
  packMetrics: {
    flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, textAlign: 'center',
    fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, overflowWrap: 'anywhere',
  },
  packPageButton: { flexShrink: 0, '@container (max-width: 479px)': { width: '28px', minWidth: '28px', paddingInline: tokens.spacingHorizontalXXS } },
  packPageLabel: { '@container (max-width: 479px)': { display: 'none' } },
  // Sources: the Installed/Available table pattern, with Source (and its written-out
  // type), Location and ref, Status, and Scope. At 479px or less the header
  // hides and each row stacks its complete, labeled values, as the pack rows do.
  source_source: {
    flexBasis: '24%', flexGrow: 0, color: tokens.colorBrandForeground2,
    '@container (max-width: 479px)': { flexBasis: 'auto', minHeight: '28px' },
  },
  source_where: { flexBasis: '34%', flexGrow: 0, '@container (max-width: 479px)': { flexBasis: 'auto' } },
  source_status: { flexBasis: '28%', flexGrow: 0, '@container (max-width: 479px)': { flexBasis: 'auto' } },
  source_scope: { flexBasis: '14%', flexGrow: 0, '@container (max-width: 479px)': { flexBasis: 'auto' } },
  sourceStack: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  sourceWhere: {
    display: 'block', fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200, overflowWrap: 'anywhere',
    '@container (max-width: 479px)': { display: 'inline' },
  },
  sourceRef: {
    marginTop: tokens.spacingVerticalXXS,
    '@container (max-width: 479px)': { marginTop: 0, marginInlineStart: tokens.spacingHorizontalS },
  },
  // The status text is the fact; its glyph only repeats it, so no state rests on an icon or a color.
  sourceStatus: { display: 'inline-flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalXS, minWidth: 0 },
  sourceGlyph: { flexShrink: 0, width: '16px', height: '16px', marginTop: '2px', color: tokens.colorNeutralForeground2 },
  sourceGlyphWarn: { color: tokens.colorStatusWarningForeground1 },
  sourcesToolbar: { flexWrap: 'wrap' },
  sourceNote: { padding: tokens.spacingHorizontalS },
  sourceOutcome: {
    '@media (max-width: 479px)': {
      gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateAreas: '"icon" "body" "secondaryActions"',
      paddingLeft: tokens.spacingHorizontalS,
      [`& .${messageBarClassNames.icon}`]: { marginRight: 0, marginBottom: tokens.spacingVerticalXS },
    },
  },
  sourceOutcomeActions: { '@media (max-width: 479px)': { justifyContent: 'flex-start', paddingRight: tokens.spacingHorizontalS } },
  sourcesFoot: {
    flexShrink: 0, display: 'flex', justifyContent: 'center', minWidth: 0,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`,
    borderTop: RULE, backgroundColor: tokens.colorNeutralBackground2,
    '@container (max-width: 479px)': { paddingInline: tokens.spacingHorizontalS },
  },
  // 089: Settings > Accounts holds the GitHub sign-in on the approved mock's
  // surface: Background2, the decorative Stroke2 edge, a medium radius and 12px
  // padding. A 14px semibold heading, at most one outcome bar, the phase's body,
  // then its one button; text keeps the 76ch measure. Its narrow rule follows the
  // Settings width, as About's body does.
  githubSignIn: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spacingVerticalS, minWidth: 0,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM}`,
    border: RULE, borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2, overflowWrap: 'anywhere',
    '& > *': { maxWidth: '76ch' },
    '@container (max-width: 479px)': { paddingInline: tokens.spacingHorizontalS },
  },
  // About's 76ch body widened by the sign-in box's padding and border, so the words inside keep 76ch.
  accountsBody: { maxWidth: `calc(76ch + 2 * (${tokens.spacingHorizontalL} + ${tokens.spacingHorizontalM} + ${tokens.strokeWidthThin}))` },
  githubSignInTitle: SUB_HEAD,
  githubSignInBody: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0, '& > p': { margin: 0 } },
  // Each outcome bar, with narrowBar: at 300px or less its words end 8px from
  // its edge, as in the mock and packActionBar, not at the body's own 12px. That
  // 12px is a one-class reset style, which this two-class selector outranks.
  githubOutcome: {
    alignSelf: 'stretch',
    '@container (max-width: 300px)': { [`& .${messageBarBodyClassNames.root}`]: { paddingRight: tokens.spacingHorizontalS } },
  },
  // The one new text style: the code in Fluent's monospace at Base600, selected as
  // one unit by a drag or double-click, hyphen included. There is no Copy button.
  githubCode: {
    fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase600, lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold, letterSpacing: '0.06em', color: tokens.colorNeutralForeground1,
    userSelect: 'all', overflowWrap: 'anywhere',
  },
  githubProgress: { display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalSNudge, minWidth: 0, color: tokens.colorNeutralForeground2 },
  githubSpinner: { flexShrink: 0, marginTop: '2px' },
  githubAccount: {
    display: 'inline-flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalSNudge, maxWidth: '100%',
    fontWeight: tokens.fontWeightSemibold, borderRadius: tokens.borderRadiusSmall, outlineStyle: 'none',
    ':focus-visible': { outlineWidth: tokens.strokeWidthThick, outlineStyle: 'solid', outlineColor: tokens.colorStrokeFocus2, outlineOffset: tokens.strokeWidthThick },
  },
  githubAccountGlyph: { flexShrink: 0, width: '16px', height: '16px', marginTop: '2px', color: tokens.colorNeutralForeground3 },
  githubSignInActions: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0,
    '@container (max-width: 300px)': { '& button': { flex: '1 1 100%', minWidth: 0, whiteSpace: 'normal' } },
  },
  // A GitHub address keeps its last segment with the new-tab icon, as About's link
  // does, except at 300px or less, where that segment may wrap rather than overflow.
  githubLinkTail: { whiteSpace: 'nowrap', '@container (max-width: 300px)': { whiteSpace: 'normal' } },
  // The GitHub links and the Sources pointer (089): each line of the words is a
  // target the font's text height plus 12px tall, without larger text or a new
  // line height. The padding is on the inner span, not the link, so the link's
  // focus ring still outlines its text. The span takes no position, isolation,
  // opacity, or inline-block, any of which gives it a paint layer that Chromium
  // then rings instead. `position: relative` on the link keeps the whole box on
  // top of the neighbouring lines, so all of it stays clickable. Pressed keeps the
  // hover color: Fluent dark's pressed link color is below 4.5:1 on Background1 and 2.
  paddedLink: { position: 'relative', ':active': { color: tokens.colorBrandForegroundLinkHover } },
  paddedLinkTarget: { paddingTop: tokens.spacingVerticalSNudge, paddingBottom: tokens.spacingVerticalSNudge },
  // Sources names GitHub's refusal of the last Reload in the mock's note position.
  githubRateNote: {
    margin: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL} 0`,
    '@container (max-width: 479px)': { marginInline: tokens.spacingHorizontalS },
  },
  // Sources' one line where the sign-in used to be: "GitHub sign-in is managed in
  // Settings > Accounts.", in the Sources intro's color, with the notices' sides.
  sourcesAccounts: {
    maxWidth: '76ch', margin: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere',
    '@container (max-width: 479px)': { marginInline: tokens.spacingHorizontalS },
  },
  // The Add and Remove dialogs use the shared pack dialog's geometry.
  sourceDialog: { '&[open]': { maxHeight: 'calc(100dvh - 16px)' } },
  sourceDialogFooter: { display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: tokens.spacingHorizontalS },
  formNotes: {
    margin: 0, paddingInlineStart: tokens.spacingHorizontalXL, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS,
    color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, overflowWrap: 'anywhere',
  },
  shortControl: { maxWidth: '240px' },
  packDetail: {
    position: 'static', margin: 0, padding: 0, boxSizing: 'border-box', width: '320px', height: '100%', maxHeight: 'none',
    minWidth: 0, minHeight: 0, maxWidth: 'none', overflow: 'hidden', color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1, border: 0, borderLeft: RULE,
    '&[open]': { display: 'flex', flexDirection: 'column' },
    '&:modal': {
      position: 'fixed', inset: '0 0 0 auto', width: 'min(420px, calc(100vw - 16px))', height: '100dvh',
      border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`, boxShadow: tokens.shadow16,
    },
    '&::backdrop': { backgroundColor: tokens.colorBackgroundOverlay },
    '@media (max-width: 1099px)': {
      position: 'fixed', inset: '0 0 0 auto', width: 'min(420px, calc(100vw - 16px))', height: '100dvh',
    },
  },
  // The modal surface the source, pack action, and document reader dialogs share.
  packDialog: {
    padding: 0, boxSizing: 'border-box', width: 'min(560px, calc(100vw - 16px))',
    maxWidth: 'none', maxHeight: 'calc(100dvh - 16px)', overflow: 'hidden',
    color: tokens.colorNeutralForeground1, backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`,
    borderRadius: tokens.borderRadiusLarge, boxShadow: tokens.shadow16,
    '&[open]': { display: 'flex', flexDirection: 'column' },
    '&::backdrop': { backgroundColor: tokens.colorBackgroundOverlay },
  },
  packDetailHeader: {
    display: 'flex', alignItems: 'flex-start', flexShrink: 0, gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalM, borderBottom: RULE,
    '& h2': { overflowWrap: 'anywhere' },
  },
  packDetailBody: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL,
    flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: tokens.spacingHorizontalM,
    '&:focus-visible': RING_IN,
  },
  packDetailFooter: { flexShrink: 0, padding: tokens.spacingHorizontalS, borderTop: RULE },
  packMetadata: {
    margin: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: tokens.spacingVerticalXS,
    '& dt': { color: tokens.colorNeutralForeground2 },
    '& dd': { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
    '& dd + dt': { marginTop: tokens.spacingVerticalS },
  },
  packMetadataHeading: SUB_HEAD,
  packFiles: {
    '& summary': { cursor: 'pointer', minHeight: '28px', color: tokens.colorBrandForeground1 },
    '& summary:focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
    '& ul': { paddingInlineStart: tokens.spacingHorizontalXL, marginBlock: tokens.spacingVerticalS },
    '& li + li': { marginTop: tokens.spacingVerticalXS },
  },
  // Details (080): one secondary button per document, labeled with its path,
  // which wraps inside its button at any width.
  packDocuments: {
    margin: 0, padding: 0, listStyleType: 'none', minWidth: 0,
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spacingVerticalS,
    '& > li': { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' },
  },
  packDocument: { maxWidth: '100%', textAlign: 'start', overflowWrap: 'anywhere' },
  // The document reader: the shared pack dialog, widened. It stays as tall as
  // its document up to the viewport less 16px, and only its body scrolls.
  packReader: { width: 'min(880px, calc(100vw - 16px))' },
  // The pack action dialog (083): the shared pack dialog with the reader's header
  // and body and the source dialogs' footer, at the approved mock's width. These
  // add only what those lack: a container for the narrow rules, the mock's 12px
  // body gap and footer sides, the status line, the items by kind, and the
  // reason beside a disabled button. At 300px or less the parts keep their
  // words' width: less padding, message bar icons above their text, and each
  // footer button on its own row.
  packActionDialog: {
    width: 'min(480px, calc(100vw - 16px))',
    containerType: 'inline-size',
    '@container (max-width: 300px)': {
      '& > header, & > div, & > footer': { paddingInline: tokens.spacingHorizontalS },
      '& > footer button': { flex: '1 1 100%', minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' },
    },
  },
  // 12px between parts, where the details have 16px. Each part keeps its
  // height; the body scrolls instead.
  packActionBody: { gap: tokens.spacingVerticalM, '& > *': { flexShrink: 0 } },
  packActionStatus: { display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalS, minWidth: 0, overflowWrap: 'anywhere' },
  packActionItems: {
    listStyleType: 'none', margin: 0, padding: 0, minWidth: 0,
    borderTop: RULE,
    '& > li': {
      display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: tokens.spacingHorizontalM,
      minWidth: 0, paddingBlock: tokens.spacingVerticalXS, borderBottom: RULE,
    },
  },
  packActionItemName: { minWidth: 0, overflowWrap: 'anywhere' },
  // The kind stays at the end of its line when a long name wraps.
  packActionItemKind: { marginInlineStart: 'auto', color: tokens.colorNeutralForeground2 },
  // 8px above and below, and 12px at the sides, in line with the body. This is
  // the details footer's padding shorthand restated, so mergeClasses keeps only
  // this one; the 300px rule above outranks it with its child selector.
  packActionFooter: { alignItems: 'center', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}` },
  packActionNote: { flex: '1 1 14em', minWidth: 0 },
  packActionMessage: { marginTop: tokens.spacingVerticalS },
  packActionBar: {
    '@container (max-width: 300px)': {
      gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateAreas: '"icon" "body" "secondaryActions"',
      paddingLeft: tokens.spacingHorizontalS,
      [`& .${messageBarClassNames.icon}`]: { marginRight: 0, marginBottom: tokens.spacingVerticalXS },
      // The mock's 8px after the text. The body's own 12px is a one-class
      // reset style, which this two-class selector outranks in either order.
      [`& .${messageBarBodyClassNames.root}`]: { paddingRight: tokens.spacingHorizontalS },
    },
  },
  // A rendered document: Markdown as elements in the details' type and tokens,
  // with no syntax colors. Headings sit under the reader's h2 (# is h3).
  markdown: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0,
    color: tokens.colorNeutralForeground1, overflowWrap: 'anywhere',
    '& h3, & h4, & h5, & h6, & p, & ul, & ol, & blockquote, & pre, & hr': { margin: 0 },
    '& h3, & h4, & h5, & h6, & strong, & th': { fontWeight: tokens.fontWeightSemibold },
    '& h3': { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500 },
    '& h4': { fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400 },
    '& h5, & h6': { fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
    '& > h3:not(:first-child), & > h4:not(:first-child)': { marginTop: tokens.spacingVerticalM },
    '& ul, & ol': { paddingInlineStart: tokens.spacingHorizontalXXL },
    '& li + li, & li > ul, & li > ol, & li > pre, & li > blockquote, & li > div': { marginTop: tokens.spacingVerticalXS },
    '& li > p + p': { marginTop: tokens.spacingVerticalS },
    '& blockquote': {
      paddingInlineStart: tokens.spacingHorizontalM, color: tokens.colorNeutralForeground2,
      borderLeft: `${tokens.strokeWidthThicker} solid ${tokens.colorNeutralStroke1}`,
    },
    '& blockquote > :not(:first-child)': { marginTop: tokens.spacingVerticalS },
    '& hr': { border: 0, borderTop: RULE },
  },
  markdownCode: {
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, borderRadius: tokens.borderRadiusMedium,
    border: RULE, backgroundColor: tokens.colorNeutralBackground3,
    fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200,
    whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
    '& code': { fontFamily: 'inherit', fontSize: 'inherit' },
  },
  markdownCodespan: {
    padding: `0 ${tokens.spacingHorizontalXXS}`, borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground3, fontFamily: tokens.fontFamilyMonospace, fontSize: INLINE_CODE_SIZE,
  },
  // A too-wide table scrolls sideways in its own box. One that cannot fit even
  // at its narrowest keeps readable columns, 12em each including padding,
  // instead of one word per line.
  markdownTable: {
    maxWidth: '100%', overflowX: 'auto', overscrollBehaviorX: 'contain',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: tokens.strokeWidthThin },
    '& table': { borderCollapse: 'collapse' },
    '& th, & td': {
      padding: `${tokens.spacingVerticalSNudge} ${tokens.spacingHorizontalS}`, textAlign: 'start', verticalAlign: 'top', overflowWrap: 'normal',
    },
    '& th': { borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}` },
    '& td': { borderBottom: RULE },
    '& code': { whiteSpace: 'nowrap' },
    '&[data-wide] th, &[data-wide] td': { boxSizing: 'border-box', minWidth: '12em' },
  },
  settingsFooter: { maxHeight: '20dvh', overflowY: 'auto', overflowWrap: 'anywhere' },
  // About is the classic desktop sheet: one focal product name over a ruled
  // label/value list, in a panel that owns the vertical scroll. The row label
  // column and the 76ch measure are geometry; Fluent owns color and type.
  aboutPanel: { flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', overscrollBehavior: 'contain', '&:focus-visible': RING_IN },
  aboutBody: {
    // Positioned, so its visually hidden live regions stay inside the panel's scroller rather than the page's.
    position: 'relative',
    boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0,
    maxWidth: `calc(76ch + 2 * ${tokens.spacingHorizontalL})`,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXXL}`,
    '@container (max-width: 479px)': { padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalL}` },
  },
  aboutIdentity: {
    margin: 0, fontSize: tokens.fontSizeBase600, lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere',
  },
  aboutFacts: { margin: 0, borderTop: RULE },
  aboutRow: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 11.5em) minmax(0, 1fr)', alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalL, paddingBlock: tokens.spacingVerticalS,
    borderBottom: RULE,
    '& dt': { color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
    '& dd': { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
    '@container (max-width: 479px)': {
      gridTemplateColumns: 'minmax(0, 1fr)', rowGap: tokens.spacingVerticalXXS, paddingBlock: tokens.spacingVerticalSNudge,
      '& dt': { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
    },
  },
  aboutUnavailable: { color: tokens.colorNeutralForeground2 },
  aboutReading: { justifyContent: 'flex-start', gap: tokens.spacingHorizontalSNudge },
  aboutReadingLabel: { alignSelf: 'baseline' },
  // Fluent's double-underline link focus, plus the product's focus outline.
  // The same selector key lets mergeClasses replace Fluent's outline removal.
  aboutLink: {
    ':focus-visible': {
      outlineWidth: tokens.strokeWidthThick, outlineStyle: 'solid', outlineColor: tokens.colorStrokeFocus2,
      outlineOffset: tokens.strokeWidthThick, borderRadius: tokens.borderRadiusSmall,
    },
  },
  aboutLinkIcon: { marginInlineStart: tokens.spacingHorizontalXS, verticalAlign: '-2px' },
  aboutNote: { margin: 0 },
  // Add/import reuses About's scrolling panel, measure, and ruled label/value
  // rows. Its own geometry is the form, the accepted-forms list, and the request
  // status with its one MessageBar.
  importBody: {
    boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, minWidth: 0,
    maxWidth: `calc(76ch + 2 * ${tokens.spacingHorizontalL})`,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXXL}`,
    '@container (max-width: 479px)': { padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalL}` },
  },
  importForm: STACK,
  importAction: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spacingVerticalXS, minWidth: 0 },
  sourceForms: {
    display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', margin: 0,
    columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, minWidth: 0,
    '& dt': { color: tokens.colorNeutralForeground3 },
    '& dd': { margin: 0, minWidth: 0, fontFamily: tokens.fontFamilyMonospace, color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
    '@container (max-width: 479px)': {
      gridTemplateColumns: 'minmax(0, 1fr)', rowGap: 0,
      '& dd + dt': { marginTop: tokens.spacingVerticalXS },
    },
  },
  importRequest: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0, paddingTop: tokens.spacingVerticalL,
    borderTop: RULE,
  },
  // At 300px or less the status icon sits above its title so the words keep
  // their width, and the Open Needs you action takes the full row.
  importStatusActions: NARROW_BAR_ACTIONS,
  // Settings > Appearance (085) reuses About's panel and sheet. Its one bar or
  // note follows the same narrow rule as Add/import's status.
  narrowBar: NARROW_BAR,
  // Retry keeps Fluent's medium button, as wide as its word.
  narrowBarActions: { ...NARROW_BAR_ACTIONS, '& button': { minWidth: 0 } },
  appearancePending: { justifyContent: 'flex-start', minHeight: '20px', overflowWrap: 'anywhere' },
  // At 300px or less the label sits above its track, with Fluent's
  // labelPosition="above" geometry, so its words stay whole and the hit area
  // spans the field: a column root, a track with no top margin, and the input
  // over the track's row.
  followSwitch: {
    // The switch hugs its track and label, as Fluent draws it outside a Field, so its focus ring does too.
    justifySelf: 'start', maxWidth: '100%',
    [`& .${switchClassNames.label}`]: { minWidth: 0, overflowWrap: 'anywhere' },
    '@container (max-width: 300px)': {
      flexDirection: 'column', width: '100%',
      [`& .${switchClassNames.label}`]: {
        order: -1, boxSizing: 'border-box', width: '100%', overflowWrap: 'break-word',
        paddingTop: tokens.spacingVerticalXS, paddingBottom: tokens.spacingVerticalXS,
        paddingLeft: tokens.spacingHorizontalS, paddingRight: tokens.spacingHorizontalS,
      },
      [`& .${switchClassNames.indicator}`]: { marginTop: 0 },
      [`& .${switchClassNames.input}`]: {
        top: 'auto', bottom: 0, left: 0, width: '100%', height: `calc(20px + ${tokens.spacingVerticalS})`,
      },
    },
  },
  pathList: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0 },
  // 072: updates. Existing tokens only: Needs you's MessageBar, About's rows and
  // measure, 085's switch and pending line, and 083's dialog with Needs you's
  // Checkbox. The notice joins the Needs you column as the title's next item.
  noticeSlot: { display: 'contents' },
  // The notice's buttons wrap under its words; at 300px or less each takes the row (narrowBarActions).
  noticeActions: { flexWrap: 'wrap', rowGap: tokens.spacingVerticalS, '& button': { minWidth: 0 } },
  // About's Updates section, after the recorded rows and their note.
  aboutUpdates: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0, marginTop: tokens.spacingVerticalM },
  updateStatus: {
    display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalS, minWidth: 0,
    // At 300px or less the icon moves above its words, as message bars do there.
    '@container (max-width: 300px)': { flexDirection: 'column', gap: tokens.spacingVerticalXS },
  },
  updateStatusIcon: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto', width: '20px', height: '20px',
    color: tokens.colorNeutralForeground3,
  },
  updateStatusAvailable: { color: tokens.colorBrandForeground1 },
  updateStatusCurrent: { color: tokens.colorStatusSuccessForeground1 },
  updateStatusWarning: { color: tokens.colorStatusWarningForeground3 },
  updateStatusText: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0, overflowWrap: 'anywhere',
    '& p': { margin: 0 },
  },
  updateActions: { paddingTop: 0, '& button': { maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' } },
  updateLinkIcon: { marginInlineStart: tokens.spacingHorizontalXXS, verticalAlign: '-2px' },
  // The update dialog: 083's surface, header, scrolling body, and footer.
  updateVersion: {
    margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`,
    minWidth: 0, fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400,
    '@container (max-width: 300px)': { fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  },
  updateFrom: { color: tokens.colorNeutralForeground2 },
  updateTo: { fontWeight: tokens.fontWeightSemibold },
  updateArrow: { flexShrink: 0, color: tokens.colorNeutralForeground2 },
  updateVersionLink: { fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  updatePacks: { alignSelf: 'flex-start', maxWidth: '100%', '& label': { minWidth: 0, overflowWrap: 'anywhere' } },
  updateLine: { margin: 0, overflowWrap: 'anywhere' },
  updateSection: TIGHT,
  updateCounts: {
    margin: 0, display: 'grid', gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)', minWidth: 0,
    gap: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`,
    '& dt': { color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
    '& dd': { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
    '@container (max-width: 300px)': { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: 0, '& dd + dt': { marginTop: tokens.spacingVerticalXS } },
  },
  updatePaths: { marginBlock: tokens.spacingVerticalXXS },
  // The kept folders (072): each path over its reason, 8px apart.
  updateKept: { gap: tokens.spacingVerticalS, '& > li': { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0 } },
  // Show files keeps 083's disclosure; its rows are an operation column and a wrapping path.
  updateFiles: { '& ul': { paddingInlineStart: 0, marginBlock: `${tokens.spacingVerticalXS} 0` }, '& li + li': { marginTop: 0 } },
  updateFilesGroup: {
    margin: `${tokens.spacingVerticalS} 0 0`, fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  updateFileList: {
    listStyleType: 'none', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0,
    '& > li': {
      display: 'grid', gridTemplateColumns: '5.5em minmax(0, 1fr)', columnGap: tokens.spacingHorizontalS, alignItems: 'baseline', minWidth: 0,
    },
    '@container (max-width: 300px)': { '& > li': { gridTemplateColumns: 'minmax(0, 1fr)' } },
  },
  updateOp: { color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
  updateFilePath: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`, minWidth: 0,
    '& code': { minWidth: 0 },
  },
  pill: {
    display: 'inline-flex', alignItems: 'center', flex: '0 0 auto', minHeight: '20px', padding: `0 ${tokens.spacingHorizontalSNudge}`,
    border: RULE, borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3, color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200, whiteSpace: 'nowrap',
  },
  // The old-session page: what the old Canvas shows once an update started writing. Words only, no control.
  handoff: {
    boxSizing: 'border-box', minHeight: '100dvh', minWidth: 0, padding: tokens.spacingHorizontalXXL,
    backgroundColor: tokens.colorNeutralBackground1, color: tokens.colorNeutralForeground1,
    '@media (max-width: 479px)': { padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalS}` },
  },
  handoffBody: { maxWidth: '76ch', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0, overflowWrap: 'anywhere',
    '& p': { margin: 0 } },
  handoffText: STACK,
  // A path list takes the sheet's full width so a path usually stays on one line.
  pathsRow: { gridTemplateColumns: 'minmax(0, 1fr)', rowGap: tokens.spacingVerticalXS },
  nowrap: { whiteSpace: 'nowrap' },
  overviewIntro: { margin: 0, maxWidth: '85ch', color: tokens.colorNeutralForeground2, overflowWrap: 'anywhere' },
  searchField: { flex: 1, minWidth: 0 },
  // Selection is a plane change plus a 3px start rule, never a shadow.
  workSelected: {
    ...CURRENT,
    '&:hover': { backgroundColor: tokens.colorNeutralBackground1Selected },
  },
  workItem: {
    minHeight: '48px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderBottom: RULE,
    '&:last-child': { borderBottomWidth: 0 },
  },
  prose: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  // 089 shared work vocabulary: line icons, the stage word, quiet classification, and capture numbers.
  ico: {
    width: '16px', height: '16px', flexShrink: 0, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
    strokeLinejoin: 'round', '& [data-f]': { fill: 'currentColor', stroke: 'none' },
  },
  stagePill: {
    display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, whiteSpace: 'nowrap', color: MUTED,
    '&[data-stage="progress"]': { color: ACCENT }, '&[data-stage="blocked"]': { color: DANGER }, '&[data-stage="warn"]': { color: ATTENTION },
  },
  words: { color: MUTED, fontSize: SMALL, fontWeight: tokens.fontWeightRegular },
  // Capture numbers are quiet tabular figures; accent color stays for current state and links.
  num: { fontFamily: tokens.fontFamilyMonospace, fontWeight: tokens.fontWeightRegular, color: MUTED, fontVariantNumeric: 'tabular-nums' },
  meta: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`, minWidth: 0,
    margin: 0, fontSize: SMALL, color: MUTED,
  },
  // Diagram glyphs: each state has its own outline (ring, octagon, diamond, dashed circle) as well as its hue.
  glyph: {
    width: '20px', height: '20px', flexShrink: 0, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
    color: tokens.colorNeutralStrokeAccessible,
    '& path': { fill: 'none', stroke: 'currentColor' },
    '& [data-m="s"], & [data-m="d"]': { fill: SURFACE },
    '& [data-m="f"]': { fill: 'currentColor', stroke: 'none' },
    '& [data-m="k"]': { stroke: SURFACE },
    '& [data-m="d"]': { strokeWidth: 1.5, strokeDasharray: '3 2.4' },
    '&[data-k="done"], &[data-k="res"], &[data-k="paused"]': { color: MUTED },
    '&[data-k="cur"]': { color: ACCENT }, '&[data-k="blk"]': { color: DANGER }, '&[data-k="gate"], &[data-k="wait"]': { color: ATTENTION },
    [FORCED]: { color: 'CanvasText', '& [data-m="s"], & [data-m="d"]': { fill: 'Canvas' }, '& [data-m="k"]': { stroke: 'Canvas' } },
  },
  // Segmented progress: Done solid, In progress diagonal hatch, Blocked vertical hatch, Open hollow.
  defs: {
    position: 'absolute', overflow: 'hidden',
    '& [data-p="bg"]': { fill: SURFACE }, '& [data-p="prog"]': { fill: ACCENT }, '& [data-p="blk"]': { fill: DANGER },
    [FORCED]: { '& [data-p="bg"]': { fill: 'Canvas' }, '& [data-p="prog"], & [data-p="blk"]': { fill: 'CanvasText' } },
  },
  prog: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: `0 ${tokens.spacingHorizontalS}`, minWidth: 0, fontVariantNumeric: 'tabular-nums' },
  pbar: {
    flexShrink: 0, overflow: 'visible',
    '& [data-s="done"]': { fill: MUTED }, '& [data-s="open"]': { fill: SURFACE, stroke: tokens.colorNeutralStrokeAccessible },
    [FORCED]: { '& [data-s="done"]': { fill: 'CanvasText' }, '& [data-s="open"]': { fill: 'Canvas', stroke: 'CanvasText' } },
  },
  legend: {
    display: 'flex', flexWrap: 'wrap', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`, margin: 0, fontSize: SMALL, color: MUTED,
    '& > span': { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  },
  disclosure: {
    minWidth: 0,
    '& > summary': { width: 'fit-content', minHeight: '24px', cursor: 'pointer', fontSize: SMALL, fontWeight: BOLD, '&:focus-visible': RING },
    '& > summary ~ *': { marginTop: tokens.spacingVerticalS },
    '& ul': { margin: 0, paddingInlineStart: tokens.spacingHorizontalL },
  },
  // Lifecycle Timeline: a horizontal milestone strip that stacks vertically in a narrow column.
  timeline: {
    ...TILE, margin: 0, padding: tokens.spacingHorizontalS,
    '& ol': { listStyleType: 'none', margin: 0, padding: 0, display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)' },
    '& li': { position: 'relative', minWidth: 0 },
    '& li:not(:last-child)::after': {
      content: '""', position: 'absolute', top: '13px', left: '26px', right: 0, borderTop: `2px solid ${tokens.colorNeutralStroke1}`, borderLeftWidth: 0,
    },
    '& li[data-next="up"]::after, & li[data-next="paused"]::after': { borderTopStyle: 'dashed', borderLeftStyle: 'dashed' },
    '& button': {
      ...NATIVE, position: 'relative', zIndex: 1, display: 'grid', gridTemplateRows: '20px auto', gap: tokens.spacingVerticalXS,
      width: '100%', minHeight: '36px', padding: tokens.spacingHorizontalXS, border: 0, borderRadius: tokens.borderRadiusMedium,
      backgroundColor: 'transparent',
    },
    '& b': { display: 'block', fontSize: SMALL, fontWeight: BOLD, overflowWrap: 'anywhere' },
    '& b + span': { display: 'block', fontSize: SMALL, color: MUTED, overflowWrap: 'anywhere' },
    '& figcaption': { marginTop: tokens.spacingVerticalXS, fontSize: SMALL, color: MUTED },
    '@container (max-width: 560px)': {
      '& ol': { gridAutoFlow: 'row' },
      '& li:not(:last-child)::after': { top: '26px', bottom: 0, left: '13px', right: 'auto', borderTopWidth: 0, borderLeft: `2px solid ${tokens.colorNeutralStroke1}` },
      '& li[data-next="up"]::after, & li[data-next="paused"]::after': { borderLeftStyle: 'dashed' },
      '& button': { gridTemplateColumns: '20px minmax(0, 1fr)', gridTemplateRows: 'auto', gap: tokens.spacingHorizontalS },
    },
  },
  // Directed diagrams: HTML nodes over one measured SVG of arrows.
  figure: { ...TILE, margin: 0, padding: tokens.spacingHorizontalM, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  dag: { position: 'relative', minWidth: 0, padding: '4px 2px' },
  dagCols: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '18px 30px', alignItems: 'start' },
  dagFlow: { display: 'flex', flexWrap: 'wrap', gap: '16px 28px', paddingBottom: '44px', '& > [data-n]': { flex: '1 1 120px', maxWidth: '200px' } },
  dagCol: { display: 'grid', gap: tokens.spacingVerticalS, alignContent: 'start', minWidth: 0 },
  dagHead: { display: 'grid', gap: '4px', margin: 0, paddingBottom: '4px', borderBottom: RULE, fontSize: SMALL, fontWeight: BOLD, overflowWrap: 'anywhere' },
  dagEdges: {
    position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible',
    '& path': { fill: 'none', stroke: tokens.colorNeutralStrokeAccessible, strokeWidth: 1.5 },
    '& [data-e~="done"]': { stroke: MUTED }, '& [data-e~="warn"]': { stroke: ATTENTION },
    '& [data-e~="loop"], & [data-e~="dash"]': { strokeDasharray: '5 4' },
    '& [data-e~="strong"]': { stroke: tokens.colorNeutralForeground1, strokeWidth: 2 },
    '& [data-mk]': { stroke: 'none', fill: tokens.colorNeutralForeground2 },
    '& text': { fill: MUTED, fontSize: '12px', paintOrder: 'stroke', stroke: SURFACE, strokeWidth: '4px', strokeLinejoin: 'round' },
    [FORCED]: { '& path, & [data-e]': { stroke: 'CanvasText' }, '& [data-mk]': { fill: 'CanvasText' }, '& text': { fill: 'CanvasText', stroke: 'Canvas' } },
  },
  dagNode: {
    ...NATIVE, cursor: 'default', position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: '18px minmax(0, 1fr)', gap: '2px 6px',
    alignItems: 'start', padding: '6px 8px', fontSize: SMALL, border: `1.5px dashed ${tokens.colorNeutralStrokeAccessible}`,
    borderRadius: tokens.borderRadiusMedium,
    '& > svg': { width: '18px', height: '18px' },
    '&:is(button)': { cursor: 'pointer', '&:hover': { backgroundColor: tokens.colorSubtleBackgroundHover } },
    '&[data-k="done"], &[data-k="res"], &[data-k=""]': { border: `1.5px solid ${MUTED}` },
    '&[data-k="cur"]': { border: `3px double ${ACCENT}`, padding: '5px 7px' },
    '&[data-k="blk"]': { border: `2px solid ${DANGER}` }, '&[data-k="gate"]': { border: `2px solid ${ATTENTION}` },
    '&[aria-current="true"]': { backgroundColor: tokens.colorNeutralBackground1Selected, outline: `2px solid ${tokens.colorBrandStroke1}` },
  },
  dagLabel: { fontWeight: BOLD, overflowWrap: 'anywhere' },
  dagSub: { gridColumn: '2', color: MUTED, overflowWrap: 'anywhere' },
  teamTop: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '12px 40px', marginBottom: '30px' },
  teamBands: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '14px', alignItems: 'start' },
  band: {
    ...TILE, position: 'relative', zIndex: 1, display: 'grid', gap: '6px', padding: tokens.spacingHorizontalS, backgroundColor: SURFACE,
    '& > p': { margin: 0, fontSize: SMALL, fontWeight: BOLD },
  },
  // The work item: header, the unified Status & Next step card, and its sections.
  tabs: { flexWrap: 'wrap', borderBottom: RULE },
  // A tab or choice count is a hairline pill.
  count: {
    display: 'inline-block', marginInlineStart: tokens.spacingHorizontalXS, padding: '0 6px', border: RULE,
    borderRadius: tokens.borderRadiusCircular, fontSize: SMALL, lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular, color: MUTED, fontVariantNumeric: 'tabular-nums',
  },
  section: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0,
    '& h2, & h3, & h4': { margin: 0, fontWeight: BOLD, overflowWrap: 'anywhere' },
    '& h2': { fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400 },
    '& h3': { fontSize: tokens.fontSizeBase300 }, '& h4': { fontSize: SMALL },
    '& p': { margin: 0, maxWidth: '85ch' },
  },
  statusCard: {
    ...TILE, display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px 14px', backgroundColor: tokens.colorNeutralCardBackground,
    borderLeft: `${tokens.strokeWidthThicker} solid ${tokens.colorBrandStroke1}`, '& p': { margin: 0 },
    '& h2': { margin: 0, flex: '1 1 240px', fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400, fontWeight: BOLD },
  },
  why: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalXS, margin: 0, '& > svg': { color: ATTENTION } },
  confirm: {
    ...TILE, maxWidth: 'min(480px, calc(100vw - 32px))', padding: tokens.spacingHorizontalXL, color: tokens.colorNeutralForeground1, backgroundColor: SURFACE,
    '&[open]': { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM }, '& h2, & p': { margin: 0 }, '& h2': { fontSize: tokens.fontSizeBase500 },
    // A flat scrim, no blur, in Fluent's overlay color.
    '&::backdrop': { backgroundColor: tokens.colorBackgroundOverlay },
  },
  // Toolbars and segmented choices: a flat raised track; the pressed choice is bold on the selected plane.
  seg: {
    display: 'inline-flex', flexWrap: 'wrap', gap: 0, minWidth: 0, padding: '2px', border: RULE, borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralCardBackground,
    '& button[aria-pressed="true"]': {
      backgroundColor: tokens.colorNeutralBackground1Selected, color: tokens.colorNeutralForeground1, fontWeight: BOLD,
      [FORCED]: {
        forcedColorAdjust: 'none', backgroundColor: 'Highlight', color: 'HighlightText', border: '1px solid Highlight',
        '& span': { color: 'HighlightText', border: '1px solid HighlightText' },
      },
    },
  },
  // Tasks: the four-column read-only board, checklist rows, and the full task detail.
  kanban: {
    display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: tokens.spacingHorizontalS, alignItems: 'start',
    '@container (max-width: 780px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    '@container (max-width: 460px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  column: {
    ...TILE, backgroundColor: tokens.colorNeutralBackground2,
    '& h3': { display: 'flex', alignItems: 'center', gap: '6px', margin: 0, padding: '8px 10px', fontSize: SMALL, fontWeight: BOLD, borderBottom: RULE },
    '& h3 > :last-child': { marginInlineStart: 'auto' },
    '& ul': { listStyleType: 'none', margin: 0, padding: '6px', display: 'grid', gap: '6px' },
  },
  card: {
    ...NATIVE, display: 'grid', gap: '6px', width: '100%', minHeight: '44px', padding: '8px 10px', fontSize: SMALL, ...TILE,
    '&[aria-current="true"]': { ...CURRENT, border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke1}` },
  },
  plain: { listStyleType: 'none', margin: 0, padding: 0, minWidth: 0 },
  taskRow: {
    ...NATIVE, display: 'grid', gridTemplateColumns: '5ch minmax(0, 1fr) auto', alignItems: 'start', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    width: '100%', minHeight: '36px', padding: `6px ${tokens.spacingHorizontalS}`, border: 0, borderBottom: HAIR,
    '&[aria-current="true"]': CURRENT,
    '@container (max-width: 619px)': { gridTemplateColumns: '5ch minmax(0, 1fr)', '& > :last-child': { gridColumn: '2' } },
  },
  taskDetail: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0, padding: tokens.spacingHorizontalM,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStrokeAccessible}`, borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2, '&:focus-visible': RING, '& h3, & h4': { margin: 0 },
  },
  // Activity: a ruled list of recorded events, each a kind and date over its words.
  events: {
    listStyleType: 'none', margin: 0, padding: 0, borderTop: HAIR,
    '& li': { display: 'flex', flexDirection: 'column', gap: '4px', paddingBlock: '8px', borderBottom: HAIR, overflowWrap: 'anywhere' },
    '& time': { color: MUTED, fontSize: SMALL },
  },
  // Captured intent: the user's quoted words, the line saying when, and Dude's own paragraphs.
  intentBlocks: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, maxWidth: '75ch' },
  intentQuote: {
    margin: 0, padding: '8px 12px', borderLeft: `${tokens.strokeWidthThicker} solid ${tokens.colorNeutralStrokeAccessible}`,
    backgroundColor: tokens.colorNeutralBackground3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  },
  intentProv: {
    margin: 0, fontSize: SMALL, lineHeight: tokens.lineHeightBase200, color: MUTED,
    whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  },
  // Workbench: controls, collapsible groups of rows that wrap below 620px, board columns, and the map.
  // Top padding lives here instead of on the scroll container so sticky group headers at top: 0 pin flush
  // to the scrollport top with no gap above them and no clipping at any width; rows scrolled into view keep clear.
  workbench: {
    display: 'flex', flexDirection: 'column', gap: 'var(--d-gap, 12px)', minWidth: 0, containerType: 'inline-size',
    paddingTop: '14px', '@container (max-width: 700px)': { paddingTop: '12px' }, '& > p': { margin: 0 },
    '& > :first-child': { position: 'relative', zIndex: 3 },
    '& h3:has(> button)': { position: 'sticky', top: 0, zIndex: 2, backgroundColor: SURFACE },
  },
  filter: { flex: '1 1 200px', minWidth: 0, maxWidth: '360px' },
  groupHead: {
    ...NATIVE, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`,
    width: '100%', minHeight: 'var(--d-row-h, 36px)', padding: '4px 8px 4px 4px', border: 0, borderBottom: RULE, fontWeight: BOLD,
    '&[aria-expanded="false"] > svg:first-child': { transform: 'rotate(-90deg)' },
    '&:focus-visible': RING_IN,
  },
  workRow: {
    ...NATIVE, display: 'grid', gridTemplateColumns: '3.5ch minmax(0, 1fr) auto', alignItems: 'center', gap: '2px 10px',
    width: '100%', minHeight: 'var(--d-row-h, 36px)', padding: 'var(--d-row-py, 5px) 8px', border: 0, borderBottom: HAIR,
    scrollMarginTop: '48px',
    '&[aria-current="true"]': CURRENT,
    '@container (max-width: 619px)': { gridTemplateColumns: '3.5ch minmax(0, 1fr)', '& > :last-child': { gridColumn: '2' } },
  },
  waitFlag: { display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: BOLD, color: tokens.colorNeutralForeground1 },
  board: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: tokens.spacingHorizontalM, alignItems: 'start' },
  propertySection: {
    minWidth: 0,
    '& > summary': {
      cursor: 'pointer', minHeight: '32px', paddingBlock: tokens.spacingVerticalXS,
      fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere',
    },
    '& > summary:focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
    '& > summary + *': { marginTop: tokens.spacingVerticalS },
  },
  empty: { padding: tokens.spacingHorizontalL, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  // Like an editor's status strip, focused Review keeps one line available by
  // keyboard/scroll instead of letting wrapped status text consume its stage.
  focusedFooter: {
    flexWrap: 'nowrap', whiteSpace: 'nowrap', overflowX: 'auto', overflowY: 'hidden',
    boxSizing: 'border-box', height: '25px', minHeight: '25px',
    '& > span': { flexShrink: 0 },
    '&:focus-visible': RING_IN,
  },
  back: { alignSelf: 'flex-start', flexShrink: 0 },
  control: { minWidth: 0, width: '100%' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, paddingTop: tokens.spacingVerticalS },
  code: {
    fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0,
    // Code inside running text, not a path list's item or a value block.
    ':is(code):not(li > *)': { fontSize: INLINE_CODE_SIZE },
  },
  scope: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS,
    borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorBrandStroke1}`,
    padding: tokens.spacingHorizontalM, backgroundColor: tokens.colorNeutralBackground2,
    overflowWrap: 'anywhere',
  },
  // Needs you keeps every control and target inside its column at the narrowest
  // width: 8px panel sides and button sides (the shared detail padding is not
  // touched), a label that still does not fit wraps inside its button, and the
  // long owner-written targets give back the width their boxes and numbers used.
  needsPanel: {
    '@container (max-width: 300px)': {
      // Griffel emits container rules by ascending width, so the shared 700px detail
      // padding would follow and beat an equal-specificity rule here. The attribute
      // raises this one's specificity instead of touching that shared rule.
      '&[role="tabpanel"]': { paddingInline: tokens.spacingHorizontalS },
      [`& .${buttonClassNames.root}`]: { maxWidth: '100%', paddingInline: tokens.spacingHorizontalS, overflowWrap: 'anywhere' },
    },
  },
  needsScope: {
    '@container (max-width: 300px)': {
      padding: tokens.spacingHorizontalS,
      '& ol': { paddingInlineStart: 0, listStylePosition: 'inside' },
      '& li > p': { display: 'inline' },
    },
  },
  consent: { maxWidth: '100%' },
  notice: {
    minWidth: 0, overflowWrap: 'anywhere', flexShrink: 0,
    '&[tabindex="-1"]:focus': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  // Inbox (FR-023): email-client rows. Unread is bold, dotted, and spoken; read rows sit on the second plane in regular weight.
  mail: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', paddingInlineEnd: '4px',
    borderBottom: HAIR, backgroundColor: SURFACE, '&:not([data-unread])': { backgroundColor: tokens.colorNeutralBackground2 },
  },
  requestOption: {
    ...NATIVE, display: 'grid', gridTemplateColumns: '8px minmax(0, 1fr)', alignItems: 'start', gap: tokens.spacingHorizontalS, width: '100%',
    minHeight: '48px', padding: `var(--d-row-py, 8px) ${tokens.spacingHorizontalS}`, border: 0, backgroundColor: 'transparent',
    '&:focus-visible': RING_IN,
  },
  mailDot: {
    width: '8px', height: '8px', marginTop: '6px', borderRadius: tokens.borderRadiusCircular, backgroundColor: tokens.colorBrandBackground,
    [FORCED]: { forcedColorAdjust: 'none', backgroundColor: 'Highlight' },
  },
  mailLine: { display: 'flex', flexWrap: 'wrap', gap: `0 ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightRegular },
  mailBold: { fontWeight: BOLD, '& > span:nth-child(2)': { fontWeight: tokens.fontWeightBold } },
  mailFrom: { minWidth: '9ch' },
  // The primary response space: the owner's choices, or a dashed reserved region where none were supplied.
  response: {
    ...TILE, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: tokens.spacingHorizontalM,
    '& > h2': { margin: 0, fontSize: SMALL, fontWeight: BOLD },
  },
  reserved: { border: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStrokeAccessible}`, backgroundColor: tokens.colorNeutralBackground2 },
  catalogRow: {
    ...NATIVE, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, width: '100%', minHeight: 'var(--d-row-h, 36px)',
    padding: `var(--d-row-py, 8px) ${tokens.spacingHorizontalS}`, border: 0, borderBottom: HAIR,
  },
  hidden: { display: 'none' },
  // The frozen mock can pan inside the stage; chrome stays outside its scroller.
  review: { flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', containerType: 'inline-size' },
  reviewBar: {
    flexShrink: 0, display: 'flex', alignItems: 'center', minWidth: 0,
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: RULE,
  },
  // Keep complete request identity readable without letting changed browsing
  // labels or wrapping resize the already pinned review frame.
  reviewIdentity: {
    minWidth: 0, flexGrow: 1, height: `calc(${tokens.lineHeightBase200} + ${tokens.lineHeightBase300})`,
    lineHeight: tokens.lineHeightBase200, overflowY: 'auto', overscrollBehavior: 'contain', '&:focus-visible': RING_IN,
  },
  reviewPrompt: {
    margin: 0, minWidth: 0, overflowWrap: 'anywhere',
    fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300, fontWeight: tokens.fontWeightSemibold,
  },
  reviewBarItem: { flexShrink: 0 },
  // Exact path and revision stay one click away in an overlay, so revealing
  // them cannot resize the admitted frame or push the mock down the panel.
  // Like Notes and more, the surface scrolls itself once Fluent caps it at the
  // room left in a short panel: a page scrollbar would still narrow the frame.
  // It takes focus on open, so keyboard scrolling shows where focus is.
  sourceSurface: { boxSizing: 'border-box', overflowY: 'auto', overscrollBehavior: 'contain', '&:focus-visible': RING_IN },
  sourceDetails: { maxWidth: '480px', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  // The stage fills the actual remaining pane, not an estimated dvh band.
  // Notices and forms live in a popover; their arrival, wrapping, or disclosure
  // cannot resize an annotated iframe. The status strip has a stable height.
  workspace: {
    flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column',
    gap: tokens.spacingVerticalXS, padding: tokens.spacingHorizontalXS,
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  canvasBand: { position: 'relative', flex: 1, minHeight: 0, minWidth: 0, display: 'flex' },
  toolsMenuDismiss: { position: 'absolute', inset: 0, zIndex: 1 },
  engineHost: {
    flex: 1, minHeight: 0, minWidth: 0, display: 'flex',
    // The unannotated frame fills the stage. The engine pins its validated
    // size on first annotation and scrolls inside this host, below the palette.
    '& .dude-review-engine': { minHeight: 0 },
    '& .dude-review-frame': { minHeight: 0 },
  },
  // Both placements float over the stable stage. Horizontal leaves the entire
  // vertical lane clear, even at 360px: a target covered by one is exposed by
  // the other, including the bottom-left corner.
  drawingToolbar: {
    position: 'absolute', zIndex: 1, display: 'flex', boxSizing: 'border-box',
    transform: 'translate(0px, 0px)', willChange: 'transform',
    alignItems: 'center', minHeight: 0, minWidth: 0, gap: tokens.spacingHorizontalXXS,
    padding: tokens.spacingHorizontalXXS,
    backgroundColor: tokens.colorNeutralBackground1,
    border: RULE,
    borderRadius: tokens.borderRadiusMedium, boxShadow: tokens.shadow16,
  },
  // A short stage would otherwise spend its entire budget on the grip and the
  // orientation switch, leaving the scroller under one tool slot, where no
  // scroll offset can wholly reveal a tool. Keep the 8px float inset while it
  // fits, then trade the bottom inset for that slot, and never the stage.
  drawingToolbarVertical: {
    insetInlineStart: tokens.spacingHorizontalS, top: tokens.spacingVerticalS,
    flexDirection: 'column', alignItems: 'flex-start', width: '60px',
    maxHeight: `clamp(calc(100% - 16px), ${TOOLS_COLUMN_FLOOR}, calc(100% - 8px))`,
  },
  drawingToolbarHorizontal: {
    insetInlineEnd: tokens.spacingHorizontalS, bottom: tokens.spacingVerticalS,
    width: 'max-content', maxWidth: 'calc(100% - 88px)',
  },
  // Vertical stays a single column: native wheel and Fluent arrow-key focus
  // reveal tools inside the palette, without moving the mock. Horizontal rows
  // wrap within their painted width. The orientation button never scrolls.
  drawingTools: {
    flex: '1 1 auto', padding: 0, minWidth: 0, minHeight: 0, flexWrap: 'nowrap',
    gap: tokens.spacingHorizontalXXS, overscrollBehavior: 'contain',
  },
  drawingToolsVertical: {
    // Leave room beside the buttons for either classic or overlay scrollbars.
    width: '100%', alignItems: 'flex-start', overflowY: 'auto', overflowX: 'hidden', scrollbarGutter: 'stable',
  },
  drawingToolsHorizontal: { flexWrap: 'wrap' },
  toolButton: { flexShrink: 0, width: '36px', height: '36px', minWidth: '36px', minHeight: '36px' },
  // A grab strip, never a tool slot. It sits outside the scroller beside the
  // orientation switch, so parked tools can always be moved back. Fluent's
  // icon-only maximum would otherwise cap this strip at 32px.
  toolGrip: {
    flexShrink: 0, padding: 0, minWidth: '24px', minHeight: '24px', maxWidth: 'none', maxHeight: 'none',
    touchAction: 'none', userSelect: 'none', cursor: 'grab',
    '&:active': { cursor: 'grabbing' },
  },
  toolGripVertical: { width: '100%', height: '24px' },
  toolGripHorizontal: { width: '24px', alignSelf: 'stretch' },
  visuallyHidden: VISUALLY_HIDDEN,
  // Fixed rows keep counts and disabled/saving states from changing the stage.
  reviewActions: {
    position: 'relative',
    flexShrink: 0, display: 'grid', gridTemplateColumns: 'auto auto auto minmax(0, 1fr)', gridAutoRows: '28px', minWidth: 0,
    gap: tokens.spacingHorizontalXS, padding: `0 ${tokens.spacingHorizontalXXS}`,
    '@container (max-width: 600px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  },
  sendAction: { justifySelf: 'end', '@container (max-width: 600px)': { justifySelf: 'stretch' } },
  reviewFeedback: {
    position: 'absolute', zIndex: 2, insetInlineEnd: 0, top: `calc(100% + ${tokens.spacingVerticalXS})`,
    width: '480px', maxWidth: '100%', maxHeight: '50dvh', overflowY: 'auto', overflowWrap: 'anywhere',
  },
  reviewFeedbackBody: {
    display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalXS,
    '& > div': { flex: 1, minWidth: 0 },
  },
  reviewStatus: {
    height: '28px', flexShrink: 0, minWidth: 0, display: 'flex', alignItems: 'center',
    paddingInline: tokens.spacingHorizontalXS, gap: tokens.spacingHorizontalXS,
  },
  statusText: { minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' },
  reviewNotice: { flex: '1 1 auto', minWidth: 0, maxWidth: '100%', justifyContent: 'flex-start' },
  reviewDetails: {
    boxSizing: 'border-box', width: 'min(600px, calc(100vw - 32px))',
    overflowY: 'auto', overscrollBehavior: 'contain',
  },
  stage: STAGE,
  picker: { display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  pickerField: { flex: '1 1 100%', minWidth: 0 },
  drawer: { width: 'min(440px, 100vw)', maxWidth: '100vw' },
  drawerBody: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, paddingBottom: tokens.spacingVerticalXL, overflowWrap: 'anywhere' },
  // Finishing and the capture answer stay out of the scroller, so a short
  // panel keeps both visible without changing what the drawer body holds.
  drawerFooter: {
    flexShrink: 0, flexWrap: 'wrap', alignItems: 'center',
    paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalM,
    columnGap: tokens.spacingHorizontalS, rowGap: tokens.spacingVerticalXS,
  },
  // Master-detail, the way a mail list, a file list, or a layers panel does it:
  // the list keeps its own bounded scrollport so revealing the marked row never
  // moves the editor below it, and a long list cannot bury that editor. This
  // lives inside the drawer overlay, so it cannot resize the reviewed frame.
  annotationList: {
    flexShrink: 0, maxHeight: 'min(320px, 40dvh)', overflowY: 'auto', overscrollBehavior: 'contain',
    scrollbarGutter: 'stable', minWidth: 0,
  },
  annotationItem: {
    position: 'relative',
    '&:hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
    '&:active': { backgroundColor: tokens.colorNeutralBackground1Pressed },
  },
  // Fluent's own NavItem selection marker: a rounded brand bar on the leading
  // edge, over the selected surface fill. The bar is a shape that only the
  // selected row has, so the state does not rest on color alone, and Fluent's
  // separate focus outline stays readable as the other state.
  annotationItemSelected: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    '&:hover': { backgroundColor: tokens.colorNeutralBackground1Selected },
    '&::after': {
      content: '""', position: 'absolute', insetInlineStart: tokens.spacingHorizontalXS,
      top: '50%', transform: 'translateY(-50%)',
      width: '4px', height: '20px', borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorCompoundBrandForeground1,
      [FORCED]: { backgroundColor: 'Highlight', forcedColorAdjust: 'none' },
    },
  },
  // The selected fill is lighter than the surface it sits on, so brand text
  // needs the ramp step Fluent reserves for text, not the one it uses for the
  // marker and the selected icon. `colorNeutralForeground2BrandSelected` is
  // Fluent's selected-*icon* token in NavItem, and on the dark selected fill it
  // clears the 3:1 graphics bar but not the 4.5:1 text bar.
  // `colorBrandForeground2` is what Fluent's own Tab uses for selected label
  // text on a tinted selected surface, one ramp step further from the fill.
  annotationSelectedLabel: { color: tokens.colorBrandForeground2 },
  commentEditor: STAGE,
  // The selected element's context summary is the mock's literal `textContent`,
  // so it carries the source markup's own newlines and indentation. Rendered
  // with the shared `prose` rule, that authoring whitespace paints as hundreds
  // of empty pixels between a few words. Collapse it here the way a browser
  // renders ordinary body copy: only this paragraph's display changes, the
  // stored annotation text stays literal, and wrapping with `overflowWrap`
  // from `prose` still carries long unbroken strings at any panel width.
  contextText: { whiteSpace: 'normal' },
  // The heading and its pending marker share one row, so naming the unsent
  // state costs a short panel no height at all.
  selectionHeading: {
    display: 'flex', alignItems: 'center', flexWrap: 'wrap',
    gap: tokens.spacingHorizontalXS, minWidth: 0,
  },
  selectionState: { flexShrink: 0 },
  // One reserved line beside the finish action, so wording changes never move
  // that target. Fluent tokens carry the light and dark contrast.
  commentStatus: {
    display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS,
    flex: '1 1 0px', minWidth: 0, minHeight: tokens.lineHeightBase200,
  },
  commentStatusMark: { flexShrink: 0, fontSize: '16px', color: tokens.colorStatusSuccessForeground1 },
  geometry: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, '& > *': { flex: '1 1 80px', minWidth: 0 } },
  historyImage: { display: 'block', width: '100%', height: 'auto', border: RULE },
});
