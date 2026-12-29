import React, { useId, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  CircleDot,
  CircleQuestionMark,
  Clock,
  CreditCard,
  Download,
  Ellipsis,
  EllipsisVertical,
  Eye,
  EyeOff,
  FastForward,
  FileText,
  Folder,
  Heart,
  House,
  Image,
  Inbox,
  Info,
  LayoutGrid,
  Lock,
  LockOpen,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Palette,
  Paperclip,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  Printer,
  Puzzle,
  RefreshCw,
  Rewind,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  ShoppingCart,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Star,
  StarHalf,
  Trash2,
  Upload,
  User,
  Users,
  Volume,
  Volume1,
  Volume2,
  VolumeOff,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/button.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog.jsx';
import { Field, FieldLabel, FieldLegend, FieldSet } from '../components/ui/field.jsx';
import { Input } from '../components/ui/input.jsx';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group.jsx';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.jsx';
import { Textarea } from '../components/ui/textarea.jsx';
import { Markdown } from '../markdown.jsx';
import { cn } from '../lib/utils.js';
import {
  A2UI_EXCLUDED_COMPONENTS,
  a2uiText,
  createA2uiRegistry,
  getA2uiPath,
  getPointer,
  resolveLabel,
} from '../../lib/a2ui.mjs';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

/**
 * Closed allowlist of bundled lucide-react icons (zero remote fetches): Canvas's own names and all 59
 * official ones, in lower case. `styles.css` fills `favorite`, `star`, and `starHalf`, because
 * `favoriteOff` and `starOff` are the same shapes without a filling.
 */
export const A2UI_ICON_ALLOWLIST = Object.freeze({
  info: Info,
  warn: AlertTriangle,
  warning: AlertTriangle,
  alert: AlertTriangle,
  error: AlertCircle,
  danger: AlertCircle,
  check: CheckCircle2,
  success: CheckCircle2,
  done: CheckCircle2,
  shield: Shield,
  lock: Lock,
  security: Shield,
  sliders: SlidersHorizontal,
  settings: Settings,
  options: SlidersHorizontal,
  calendar: Calendar,
  date: Calendar,
  clock: Clock,
  time: Clock,
  layers: LayoutGrid,
  grid: LayoutGrid,
  doc: FileText,
  document: FileText,
  file: FileText,
  book: BookOpen,
  filter: Search,
  search: Search,
  inbox: Inbox,
  mail: Mail,
  message: MessageSquare,
  comment: MessageSquare,
  user: User,
  users: Users,
  palette: Palette,
  puzzle: Puzzle,
  refresh: RefreshCw,
  plus: Plus,
  add: Plus,
  close: X,
  back: ArrowLeft,
  forward: ArrowRight,
  accountcircle: User,
  arrowback: ArrowLeft,
  arrowforward: ArrowRight,
  attachfile: Paperclip,
  calendartoday: Calendar,
  call: Phone,
  camera: Camera,
  delete: Trash2,
  download: Download,
  edit: Pencil,
  event: Calendar,
  fastforward: FastForward,
  favorite: Heart,
  favoriteoff: Heart,
  folder: Folder,
  help: CircleQuestionMark,
  home: House,
  locationon: MapPin,
  lockopen: LockOpen,
  menu: Menu,
  morehoriz: Ellipsis,
  morevert: EllipsisVertical,
  notifications: Bell,
  notificationsoff: BellOff,
  pause: Pause,
  payment: CreditCard,
  person: User,
  phone: Phone,
  photo: Image,
  play: Play,
  print: Printer,
  rewind: Rewind,
  send: Send,
  share: Share2,
  shoppingcart: ShoppingCart,
  skipnext: SkipForward,
  skipprevious: SkipBack,
  star: Star,
  starhalf: StarHalf,
  staroff: Star,
  stop: Square,
  upload: Upload,
  visibility: Eye,
  visibilityoff: EyeOff,
  volumedown: Volume1,
  volumemute: Volume,
  volumeoff: VolumeOff,
  volumeup: Volume2,
});

function isMultiChoice(node) {
  if (typeof node.maxAllowedSelections === 'number') {
    return node.maxAllowedSelections > 1;
  }
  return node.variant === 'checkboxes' || node.variant === 'chips';
}

export function mapButtonVariant(variant) {
  switch (variant) {
    case 'primary': return 'default';
    case 'borderless':
    case 'quiet': return 'ghost';
    case 'danger': return 'destructive';
    default: return 'secondary';
  }
}

const describedBy = (...ids) => ids.filter(Boolean).join(' ') || undefined;

/**
 * What a screen reader calls a control: its explicit label, else the visible one, else its placeholder, else its ID.
 * @param {string} visible
 */
export function spokenName({ node, surface, dataModel, protocolRegistry, spoken, resolve }, visible) {
  return spoken['aria-label'] ?? (visible ? undefined
    : a2uiText(resolve(node.placeholder)).trim() || resolveLabel(node, dataModel, protocolRegistry, surface.catalogId));
}

/**
 * What all inputs share: their texts, and the attributes of the control and of the element around it.
 * An explicit name or description replaces the visible one for a screen reader. Without a label, a browser
 * names a text field by its `placeholder`.
 */
function useField(props, placeholder) {
  const { node, root, spoken, disabled, errors, resolve } = props;
  const id = useId();
  const label = a2uiText(resolve(node.label)).trim();
  const hint = a2uiText(resolve(node.hint));
  const hasError = errors.length > 0;
  const name = spokenName(props, label || placeholder);
  return {
    id,
    label,
    hint: hint && <span id={`${id}-hint`} data-slot="field-description" className="dude-a2ui-caption block">{hint}</span>,
    messages: <FieldErrors id={`${id}-error`} errors={errors} />,
    naming: {
      'aria-label': name,
      'aria-labelledby': label && !name ? `${id}-label` : undefined,
      'aria-describedby': describedBy(spoken['aria-describedby'] ?? (hint && `${id}-hint`), hasError && `${id}-error`),
    },
    invalid: hasError ? 'true' : undefined,
    frame: {
      ...root,
      'data-a2ui-invalid': hasError ? 'true' : undefined,
      'data-invalid': hasError ? '' : undefined,
      'data-disabled': disabled ? '' : undefined,
      disabled,
    },
  };
}

function FieldErrors({ id, errors }) {
  if (errors.length === 0) return null;
  return (
    <div id={id} data-slot="field-error" role="alert" className="dude-a2ui-err">
      {errors.map((message) => (
        <span key={message} className="dude-a2ui-err-row">
          <AlertCircle aria-hidden="true" className="dude-a2ui-err-icon" />
          <span className="min-w-0 flex-1 break-words">{message}</span>
        </span>
      ))}
    </div>
  );
}

/** The calm note in place of a part that Canvas leaves out. */
export function DegradedNote({ root, reason, detail }) {
  return (
    <div role="note" {...root} className="dude-a2ui-degraded" data-a2ui-degraded="true">
      <Info aria-hidden="true" className="dude-a2ui-degraded-icon" />
      <span className="min-w-0 flex-1 break-words">
        {reason}
        {detail ? ` (${detail})` : ''}
      </span>
    </div>
  );
}

/** Whether a field below component `id` shows a message. A blocked button is no mistake of the user. */
function hasSubtreeErrors({ surface, errorsByComponentId, protocolRegistry }, id) {
  const node = surface.componentsById[id];
  if (!node || node.degraded === true) return false;
  if (node.component !== 'Button' && errorsByComponentId[id]) return true;
  const catalog = protocolRegistry.catalogs[node['@catalogId'] ?? surface.catalogId];
  const { getChildren } = catalog?.components?.[node.component] ?? protocolRegistry.components[node.component] ?? {};
  const children = getChildren?.(node)
    ?? [node.children, node.child, node.trigger, node.content, node.tabItems?.map((tab) => tab.child)].flat();
  return children.some((child) => typeof child === 'string' && hasSubtreeErrors({ surface, errorsByComponentId, protocolRegistry }, child));
}

function FilterBar({ id, label, value, onChange, disabled }) {
  return (
    <div className="dude-a2ui-filter-row">
      <div className="dude-a2ui-filter-box">
        <Search aria-hidden="true" className="dude-a2ui-filter-icon" />
        <Input
          id={`${id}-filter`}
          type="search"
          value={value}
          disabled={disabled}
          placeholder="Filter options…"
          aria-label={label ? `Filter ${label}` : 'Filter options'}
          className="dude-a2ui-filter-in"
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {value && (
        <Button
          variant="ghost"
          size="xs"
          disabled={disabled}
          aria-label="Clear filter"
          className="dude-a2ui-filter-clear"
          onClick={() => onChange('')}
        >
          <X data-icon="inline-start" aria-hidden="true" />
          Clear
        </Button>
      )}
    </div>
  );
}

function EmptyFilter({ query, onClear, disabled }) {
  return (
    <div className="dude-a2ui-filter-empty" role="status">
      <span>No options match “{query}”.</span>
      <Button variant="secondary" size="xs" disabled={disabled} onClick={onClear}>
        Clear filter
      </Button>
    </div>
  );
}

function ChoicePickerRenderer(props) {
  const { node, surface, disabled, resolve, getValue, setValue } = props;
  const field = useField(props);
  const { id, label, naming, invalid } = field;
  const [filterText, setFilterText] = useState('');
  const placeholder = a2uiText(resolve(node.placeholder)) || 'Choose an option';

  const options = node.options.map((opt) => ({
    value: opt.value,
    label: a2uiText(resolve(opt.label)) || opt.value,
    description: a2uiText(resolve(opt.description)),
  }));
  const query = node.filterable ? filterText.trim().toLocaleLowerCase() : '';
  const visibleOptions = options.filter((opt) => (
    [opt.label, opt.description, opt.value].some((text) => text.toLocaleLowerCase().includes(query))
  ));

  const multi = isMultiChoice(node);
  const valuePath = getA2uiPath(node.value);
  const raw = getValue(node.value);
  const initialRaw = valuePath ? getPointer(surface.initialDataModel, valuePath) : undefined;
  const preferArrayForSingle = multi || Array.isArray(raw) || Array.isArray(initialRaw);

  const selectedSingle = typeof raw === 'string'
    ? raw
    : (Array.isArray(raw) && typeof raw[0] === 'string' ? raw[0] : '');
  const selectedList = Array.isArray(raw)
    ? raw.filter((item) => typeof item === 'string')
    : (typeof raw === 'string' && raw ? [raw] : []);

  const writeSingle = (nextVal) => {
    if (!valuePath) return;
    if (preferArrayForSingle) {
      setValue(node.value, nextVal ? [nextVal] : []);
    } else {
      setValue(node.value, nextVal || '');
    }
  };

  const toggleMulti = (optValue, checked) => {
    if (!valuePath) return;
    if (!multi) {
      writeSingle(checked ? optValue : '');
      return;
    }
    const exists = selectedList.includes(optValue);
    if (checked) {
      if (exists) return;
      if (typeof node.maxAllowedSelections === 'number' && selectedList.length >= node.maxAllowedSelections) {
        return;
      }
      setValue(node.value, [...selectedList, optValue]);
    } else if (exists) {
      setValue(node.value, selectedList.filter((item) => item !== optValue));
    }
  };

  if (node.variant === 'select') {
    const selectedOpt = selectedSingle ? options.find((opt) => opt.value === selectedSingle) : null;
    const selectItems = [{ value: null, label: placeholder }];
    const itemSeen = new Set();
    for (const opt of visibleOptions) {
      selectItems.push({ value: opt.value, label: opt.label });
      itemSeen.add(opt.value);
    }
    if (selectedOpt && !itemSeen.has(selectedOpt.value)) {
      selectItems.push({ value: selectedOpt.value, label: selectedOpt.label });
    }
    return (
      <Field {...field.frame}>
        {label && <FieldLabel id={`${id}-label`} htmlFor={`${id}-in`}>{label}</FieldLabel>}
        {field.hint}
        {node.filterable && (
          <FilterBar
            id={id}
            label={label}
            value={filterText}
            onChange={setFilterText}
            disabled={disabled}
          />
        )}
        {node.filterable && visibleOptions.length === 0 ? (
          <EmptyFilter query={filterText.trim()} onClear={() => setFilterText('')} disabled={disabled} />
        ) : (
          <Select
            items={selectItems}
            value={selectedSingle || null}
            disabled={disabled}
            onValueChange={(next) => writeSingle(next == null ? '' : String(next))}
          >
            <SelectTrigger
              id={`${id}-in`}
              {...naming}
              aria-invalid={invalid}
              className="dude-a2ui-select-trigger"
            >
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={null} label={placeholder}>
                  {placeholder}
                </SelectItem>
                {visibleOptions.map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    label={opt.label}
                    data-option-value={opt.value}
                  >
                    <span>{opt.label}</span>
                    {opt.description && <span className="dude-a2ui-od">{opt.description}</span>}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {field.messages}
      </Field>
    );
  }

  const atLimit = multi
    && typeof node.maxAllowedSelections === 'number'
    && selectedList.length >= node.maxAllowedSelections;

  const renderOptionBody = (opt) => (
    <span className="dude-a2ui-opt-body">
      <span>{opt.label}</span>
      {opt.description && <span className="dude-a2ui-od">{opt.description}</span>}
    </span>
  );

  let groupContent;
  if (visibleOptions.length === 0) {
    groupContent = <EmptyFilter query={filterText.trim()} onClear={() => setFilterText('')} disabled={disabled} />;
  } else if (node.variant === 'radio') {
    groupContent = (
      <RadioGroup
        value={selectedSingle}
        disabled={disabled}
        {...naming}
        aria-invalid={invalid}
        className="dude-a2ui-opts gap-1"
        onValueChange={(next) => writeSingle(String(next ?? ''))}
      >
        {visibleOptions.map((opt) => (
          <label
            key={opt.value}
            className="dude-a2ui-opt"
            data-checked={selectedSingle === opt.value ? '' : undefined}
            data-disabled={disabled ? '' : undefined}
          >
            <RadioGroupItem value={opt.value} />
            {renderOptionBody(opt)}
          </label>
        ))}
      </RadioGroup>
    );
  } else if (node.variant === 'checkboxes') {
    groupContent = (
      <div
        className="dude-a2ui-opts dude-a2ui-opts-cols"
        role="group"
        {...naming}
      >
        {visibleOptions.map((opt, index) => {
          const checked = multi ? selectedList.includes(opt.value) : selectedSingle === opt.value;
          const optDisabled = disabled || (!checked && atLimit);
          const optId = `${id}-cb-${index}`;
          return (
            <label
              key={opt.value}
              htmlFor={optId}
              className="dude-a2ui-opt"
              data-checked={checked ? '' : undefined}
              data-disabled={optDisabled ? '' : undefined}
            >
              <Checkbox
                id={optId}
                checked={checked}
                disabled={optDisabled}
                aria-invalid={invalid}
                onCheckedChange={(next) => toggleMulti(opt.value, next === true)}
              />
              {renderOptionBody(opt)}
            </label>
          );
        })}
      </div>
    );
  } else {
    groupContent = (
      <div
        className="dude-a2ui-chips"
        role="group"
        {...naming}
      >
        {visibleOptions.map((opt) => {
          const pressed = multi ? selectedList.includes(opt.value) : selectedSingle === opt.value;
          const optDisabled = disabled || (!pressed && atLimit);
          return (
            <button
              key={opt.value}
              type="button"
              className="dude-a2ui-chip"
              data-chip-value={opt.value}
              aria-pressed={pressed ? 'true' : 'false'}
              disabled={optDisabled}
              onClick={() => toggleMulti(opt.value, !pressed)}
            >
              {/* Round like a radio button for one choice, square like a checkbox for several. */}
              <span className={cn('dude-a2ui-chip-mark', !multi && 'rounded-full')} aria-hidden="true">
                {pressed && <Check className="size-3.5" />}
              </span>
              <span className="min-w-0 break-words">{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <FieldSet className="dude-a2ui-ansf" {...field.frame} {...naming}>
      {label && <FieldLegend variant="label" id={`${id}-label`}>{label}</FieldLegend>}
      {field.hint}
      {node.filterable && (
        <FilterBar id={id} label={label} value={filterText} onChange={setFilterText} disabled={disabled} />
      )}
      {groupContent}
      {field.messages}
    </FieldSet>
  );
}

function CheckBoxRenderer(props) {
  const { node, disabled, getValue, setValue } = props;
  const { id, label, hint, naming, invalid, messages, frame } = useField(props);
  return (
    <Field {...frame}>
      <label htmlFor={`${id}-in`} className="dude-a2ui-check" data-disabled={disabled ? '' : undefined}>
        <Checkbox
          id={`${id}-in`}
          checked={Boolean(getValue(node.value))}
          disabled={disabled}
          {...naming}
          aria-invalid={invalid}
          onCheckedChange={(next) => setValue(node.value, next === true)}
        />
        <span className="dude-a2ui-opt-body">
          <span id={`${id}-label`}>{label}</span>
          {hint}
        </span>
      </label>
      {messages}
    </Field>
  );
}

const INPUT_TYPES = Object.freeze({ number: 'number', email: 'email', obscured: 'password' });

function TextFieldRenderer(props) {
  const { node, disabled, resolve, getValue, setValue } = props;
  const placeholder = a2uiText(resolve(node.placeholder)).trim();
  const { id, label, hint, naming, invalid, messages, frame } = useField(props, placeholder);
  const { variant } = node;
  const control = {
    id: `${id}-in`,
    value: a2uiText(getValue(node.value)),
    placeholder: placeholder || undefined,
    disabled,
    ...naming,
    'aria-invalid': invalid,
    className: 'dude-a2ui-control',
    onChange: (event) => setValue(node.value, event.target.value),
  };

  return (
    <Field {...frame} className="dude-a2ui-fill">
      {label && <FieldLabel id={`${id}-label`} htmlFor={`${id}-in`}>{label}</FieldLabel>}
      {variant === 'longText' ? <Textarea rows={3} {...control} /> : (
        <Input
          type={INPUT_TYPES[variant] ?? 'text'}
          step={variant === 'number' ? 'any' : undefined}
          inputMode={variant === 'number' ? 'decimal' : undefined}
          autoComplete={variant === 'obscured' ? 'off' : undefined}
          {...control}
        />
      )}
      {hint}
      {messages}
    </Field>
  );
}

function SliderRenderer(props) {
  const { node, disabled, getValue, setValue } = props;
  const { id, label, hint, naming, invalid, messages, frame } = useField(props);
  const raw = getValue(node.value);
  const current = typeof raw === 'number' && Number.isFinite(raw) ? raw : node.min;
  const amount = (value) => `${NUMBER_FORMAT.format(value)}${node.unit ? ` ${node.unit}` : ''}`;
  return (
    <Field {...frame} className="dude-a2ui-fill">
      <div className="dude-a2ui-slider-head">
        {label && <FieldLabel id={`${id}-label`} htmlFor={`${id}-in`}>{label}</FieldLabel>}
        <output htmlFor={`${id}-in`} className="dude-a2ui-slider-val">{amount(current)}</output>
      </div>
      <input
        id={`${id}-in`}
        type="range"
        className="dude-a2ui-range"
        min={node.min}
        max={node.max}
        step={node.step}
        value={current}
        disabled={disabled}
        {...naming}
        aria-invalid={invalid}
        onChange={(event) => setValue(node.value, Number(event.target.value))}
      />
      <div className="dude-a2ui-slider-scale" aria-hidden="true">
        <span>{amount(node.min)}</span>
        <span>{amount(node.max)}</span>
      </div>
      {hint}
      {messages}
    </Field>
  );
}

function normalizeDateTimeInputValue(raw, enableDate, enableTime) {
  if (typeof raw !== 'string') return '';
  if (enableDate && enableTime) {
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(raw.trim());
    return match ? match[1] : raw;
  }
  return raw;
}

function DateTimeInputRenderer(props) {
  const { node, disabled, getValue, setValue } = props;
  const { id, label, hint, naming, invalid, messages, frame } = useField(props);
  const { enableDate, enableTime } = node;
  const shorten = (value) => normalizeDateTimeInputValue(value, enableDate, enableTime);

  return (
    <Field {...frame} className="dude-a2ui-fill">
      {label && <FieldLabel id={`${id}-label`} htmlFor={`${id}-in`}>{label}</FieldLabel>}
      <input
        id={`${id}-in`}
        type={enableDate && enableTime ? 'datetime-local' : enableDate ? 'date' : 'time'}
        value={shorten(getValue(node.value))}
        min={shorten(node.min) || undefined}
        max={shorten(node.max) || undefined}
        disabled={disabled}
        {...naming}
        aria-invalid={invalid}
        className="dude-a2ui-datetime dude-a2ui-control"
        onChange={(event) => setValue(node.value, event.target.value)}
      />
      {hint}
      {messages}
    </Field>
  );
}

function TabsRenderer(props) {
  const { node, root, spoken, resolve, renderChild } = props;
  const { tabItems } = node;
  const [active, setActive] = useState('0');

  return (
    <Tabs
      {...root}
      value={Number(active) < tabItems.length ? active : '0'}
      onValueChange={(next) => { if (next != null) setActive(String(next)); }}
      className="dude-a2ui-tabs dude-a2ui-fill"
    >
      <TabsList {...spoken} className="dude-a2ui-tabs-list">
        {tabItems.map((item, index) => {
          const tabHasError = hasSubtreeErrors(props, item.child);
          return (
            <TabsTrigger
              key={`${item.child}-${index}`}
              value={String(index)}
              data-a2ui-tab-has-error={tabHasError ? 'true' : undefined}
              className="dude-a2ui-tab-trigger"
            >
              <span className="min-w-0 break-words">{a2uiText(resolve(item.title)) || `Tab ${index + 1}`}</span>
              {tabHasError && (
                <>
                  <AlertCircle aria-hidden="true" className="dude-a2ui-tab-err-icon" />
                  <span className="dude-visually-hidden"> (needs attention)</span>
                </>
              )}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {tabItems.map((item, index) => (
        <TabsContent key={`${item.child}-${index}`} value={String(index)} className="dude-a2ui-tab-panel">
          {renderChild(item.child, index)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** What a screen reader gets from a part inside a button, or nothing for a bare icon. */
function plainText(id, props) {
  const node = props.surface.componentsById[id];
  if (!node) return '';
  if (node.degraded === true) return node.detail || node.reason;
  if (props.describe(node).root.inert) return '';
  const own = [node.accessibility?.label, node.text, node.label].map((expr) => a2uiText(props.resolve(expr)).trim()).find(Boolean);
  return own ?? [node.children ?? node.child].flat().map((child) => plainText(child, props)).join(' ').trim();
}

/**
 * Phrasing-safe renderer for children mounted inside `<button>` (`Button` and
 * `Modal` triggers), preventing block `<div>`/`<p>` inside interactive buttons
 * and preserving inherited button foreground contrast.
 */
function renderButtonContent(childId, props, key) {
  const { surface, describe, resolve, renderChild } = props;
  const child = surface.componentsById[childId];
  const { root, spoken: { 'aria-label': label } } = describe(child);
  // As an image, a part is read by its label instead of its text.
  const part = { ...root, ...(label && { role: 'img', 'aria-label': label }) };
  if (child.degraded === true) return <span key={key} {...part}>{plainText(childId, props)}</span>;
  if (child.component === 'Text') return <span key={key} {...part}>{a2uiText(resolve(child.text))}</span>;
  if (child.component === 'Row') {
    return (
      <span key={key} {...part} className={layout('dude-a2ui-row dude-a2ui-btn-row', { node: child, surface })}>
        {child.children.map((cid, index) => renderButtonContent(cid, props, index))}
      </span>
    );
  }
  if (child.component === 'Button') {
    return child.child
      ? renderButtonContent(child.child, props, key)
      : <span key={key}>{a2uiText(resolve(child.label)) || 'Open details'}</span>;
  }
  return renderChild(childId, key);
}

/**
 * A button of the form, or the one that opens a dialog. While its own rules fail, it can't be pressed. It stays
 * in the tab order then, and the reason is visible text that also describes it, so nobody needs a mouse or a
 * tooltip to learn what is missing. Pressing it counts as an attempt, which makes the fields show their messages.
 */
function FormButton({ node, root, spoken, name, disabled, errors, onBlocked, children, ...control }) {
  const reasonId = useId();
  const blocked = !disabled && errors.length > 0;
  const attempt = blocked ? onBlocked : undefined;
  const button = (
    <Button
      {...(node.checks ? undefined : root)}
      type="button"
      variant={mapButtonVariant(node.variant)}
      disabled={disabled || blocked}
      focusableWhenDisabled={blocked}
      aria-label={name}
      aria-describedby={describedBy(spoken['aria-describedby'], blocked && reasonId)}
      className="dude-a2ui-btn"
      {...control}
    >
      {children}
    </Button>
  );
  if (!node.checks) return button;
  return (
    <div
      {...root}
      className="dude-a2ui-ruled"
      onClick={attempt}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') attempt?.(); }}
    >
      {button}
      {blocked && (
        <p id={reasonId} className="dude-a2ui-reason">
          <Info aria-hidden="true" className="dude-a2ui-err-icon" />
          <span className="min-w-0">{errors.map((reason) => <span key={reason} className="block">{reason}</span>)}</span>
        </p>
      )}
    </div>
  );
}

function ButtonRenderer(props) {
  const { node, root, spoken, disabled, errors, surfaceContext, resolve, onAction, onBlocked } = props;
  const eventName = node.action.event?.name;
  const fnCall = node.action.functionCall;
  const text = node.child ? plainText(node.child, props) : a2uiText(resolve(node.label)).trim() || 'Action';
  const handleClick = (event) => {
    const isTrusted = Boolean(event?.nativeEvent?.isTrusted === true || event?.isTrusted === true);
    const meta = {
      kind: eventName ? 'event' : 'functionCall',
      isTrusted,
      event,
    };
    if (eventName) onAction?.(eventName, resolve(node.action.event.context), node.id, meta);
    else onAction?.(fnCall.call, { result: resolve(fnCall) }, node.id, meta);
  };

  return (
    <FormButton
      node={node}
      root={root}
      spoken={spoken}
      name={spokenName(props, text)}
      disabled={Boolean(disabled || surfaceContext?.stale)}
      errors={errors}
      onBlocked={onBlocked}
      data-a2ui-action={eventName || fnCall.call}
      onClick={handleClick}
    >
      {node.child ? renderButtonContent(node.child, props) : text}
    </FormButton>
  );
}

/** The layout classes of a `Row`, `Column`, or `List`. `stretch` is the official default. */
function layout(name, { node, surface }) {
  const { align = 'stretch', justify, children } = node;
  // The copies of one component are the entries of a list.
  const [first, second] = children.map((id) => surface.componentsById[id]);
  return cn(
    name,
    `dude-a2ui-align-${align}`,
    justify && `dude-a2ui-justify-${justify}`,
    first?.component === 'Column' && first.sourceId && first.sourceId === second?.sourceId && 'dude-a2ui-entries',
  );
}

/** A name for a part that has none of its own, such as a group of other parts. */
const grouped = (spoken) => ({ role: spoken['aria-label'] && 'group', ...spoken });

function ColumnRenderer(props) {
  const { node, root, spoken, renderChild } = props;
  return <div {...root} {...grouped(spoken)} className={layout('dude-a2ui-col', props)}>{node.children.map(renderChild)}</div>;
}

function RowRenderer(props) {
  const { node, root, spoken, renderChild } = props;
  return <div {...root} {...grouped(spoken)} className={layout('dude-a2ui-row', props)}>{node.children.map(renderChild)}</div>;
}

function ListRenderer(props) {
  const { node, root, spoken, renderChild } = props;
  return (
    <ul
      {...root}
      {...spoken}
      className={layout(cn('dude-a2ui-list', node.direction === 'horizontal' && 'dude-a2ui-list-h'), props)}
    >
      {node.children.map((cid, index) => (
        <li key={`${cid}-${index}`} className="dude-a2ui-list-item">
          {renderChild(cid, index)}
        </li>
      ))}
    </ul>
  );
}

function CardRenderer({ node, root, spoken, resolve, renderChild }) {
  const title = a2uiText(resolve(node.title));
  return (
    <section {...root} aria-label={title || undefined} {...spoken} className="dude-a2ui-card">
      {title && <h3 className="dude-a2ui-card-h">{title}</h3>}
      {renderChild(node.child)}
    </section>
  );
}

function DividerRenderer({ node, root, spoken }) {
  const vertical = node.axis === 'vertical';
  return (
    <hr
      {...root}
      {...spoken}
      className={cn('dude-a2ui-divider', vertical && 'dude-a2ui-divider-v')}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
    />
  );
}

const HEADINGS = Object.freeze({ h1: 'h3', h2: 'h3', h3: 'h3', h4: 'h4', h5: 'h5' });

function TextRenderer({ node, root, spoken, resolve }) {
  const value = a2uiText(resolve(node.text));
  const Heading = HEADINGS[node.variant];
  if (Heading) return <Heading {...root} {...spoken} className={`dude-a2ui-${Heading}`}>{value}</Heading>;
  // Plain text can't have a name of its own. As an image, it is read by its label alone; a live text has to stay text.
  const role = spoken['aria-label'] && (root['aria-live'] ? 'group' : 'img');
  if (node.variant === 'caption') return <p role={role} {...root} {...spoken} className="dude-a2ui-caption">{value}</p>;
  return (
    <div role={role} {...root} {...spoken} className="dude-a2ui-text">
      <Markdown text={value} allowLinks={false} />
    </div>
  );
}

function IconRenderer({ node, root, spoken, resolve }) {
  const rawName = a2uiText(resolve(node.name)).trim().toLowerCase();
  const known = Object.hasOwn(A2UI_ICON_ALLOWLIST, rawName);
  const IconComp = known ? A2UI_ICON_ALLOWLIST[rawName] : CircleDot;
  return (
    <IconComp
      {...root}
      {...(spoken['aria-label'] ? { role: 'img', ...spoken } : { 'aria-hidden': 'true' })}
      className={cn('dude-a2ui-icon', !known && 'dude-a2ui-icon-fallback')}
      data-a2ui-icon={known ? rawName : undefined}
      data-a2ui-icon-fallback={known ? undefined : rawName || 'unknown'}
    />
  );
}

function ModalRenderer(props) {
  const { node, root, spoken, surface, disabled, errorsByComponentId, describe, resolve, renderChild, onBlocked } = props;
  const trigger = surface.componentsById[node.trigger];
  if (trigger.degraded === true) return renderChild(node.trigger);
  const text = plainText(node.trigger, props);
  const own = describe(trigger);

  return (
    <Dialog>
      <DialogTrigger
        render={(
          <FormButton
            node={trigger}
            root={{ ...root, ...own.root }}
            spoken={own.spoken}
            name={spokenName({ ...props, node: trigger, spoken: own.spoken }, text)}
            disabled={disabled}
            errors={errorsByComponentId[trigger.id] ?? []}
            onBlocked={onBlocked}
            data-a2ui-modal-trigger={node.id}
          />
        )}
      >
        {renderButtonContent(node.trigger, props)}
      </DialogTrigger>
      {own.note}
      <DialogContent {...spoken} showCloseButton className="dude-a2ui-modal">
        <DialogHeader className="pe-11">
          <DialogTitle>{a2uiText(resolve(node.title)) || text || 'Details'}</DialogTitle>
        </DialogHeader>
        <DialogBody>{renderChild(node.content)}</DialogBody>
        <DialogFooter>
          <DialogClose render={<Button variant="secondary" />}>Close</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const DEFAULT_COMPONENT_RENDERERS = Object.freeze({
  ChoicePicker: ChoicePickerRenderer,
  CheckBox: CheckBoxRenderer,
  TextField: TextFieldRenderer,
  Slider: SliderRenderer,
  DateTimeInput: DateTimeInputRenderer,
  Tabs: TabsRenderer,
  Button: ButtonRenderer,
  Column: ColumnRenderer,
  Row: RowRenderer,
  List: ListRenderer,
  Card: CardRenderer,
  Divider: DividerRenderer,
  Text: TextRenderer,
  Icon: IconRenderer,
  Modal: ModalRenderer,
});

export const A2UI_SUPPORTED_COMPONENTS = Object.freeze(Object.keys(DEFAULT_COMPONENT_RENDERERS));

/**
 * Build an extensible internal Canvas A2UI v1.0 renderer registry backed by
 * owned shadcn/ui Base UI primitives and CSS variables.
 *
 * Accepts optional `{ components?, catalogs?, protocolRegistry?, protocolComponents?, functions?, catalogId? }`.
 * Offline-policy excluded components (`Image`, `Video`, `AudioPlayer`) cannot be registered.
 */
export function createDefaultA2uiRendererRegistry(extensions = {}) {
  const ext = extensions && typeof extensions === 'object' ? extensions : {};
  const mergedComponents = { ...DEFAULT_COMPONENT_RENDERERS };
  /** @type {Record<string, Record<string, unknown>>} */
  const inferredProtocolComponents = {};

  if (ext.components && typeof ext.components === 'object') {
    for (const key of Object.getOwnPropertyNames(ext.components)) {
      if (UNSAFE_KEYS.has(key)) {
        throw new Error(`Forbidden A2UI renderer component key "${key}".`);
      }
      if (Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, key)) {
        throw new Error(`A2UI component "${key}" is excluded under Canvas offline policy.`);
      }
      const renderer = ext.components[key];
      if (typeof renderer !== 'function') {
        throw new Error(`A2UI renderer for "${key}" must be a React component function.`);
      }
      mergedComponents[key] = renderer;
      if (!Object.hasOwn(DEFAULT_COMPONENT_RENDERERS, key)) {
        inferredProtocolComponents[key] = { kind: 'interactive' };
      }
    }
  }

  /** @type {Record<string, Readonly<{ components: Readonly<Record<string, Function>> }>>} */
  const mergedCatalogs = {};
  /** @type {Record<string, { components?: Record<string, Record<string, unknown>>, functions?: Record<string, Function> }>} */
  const protocolCatalogs = {};

  if (ext.catalogs && typeof ext.catalogs === 'object') {
    for (const cid of Object.getOwnPropertyNames(ext.catalogs)) {
      if (UNSAFE_KEYS.has(cid)) {
        throw new Error(`Forbidden A2UI catalog key "${cid}".`);
      }
      const rawCat = ext.catalogs[cid];
      if (!rawCat || typeof rawCat !== 'object') {
        throw new Error(`A2UI catalog "${cid}" definition must be an object.`);
      }
      /** @type {Record<string, Function>} */
      const catRenderers = {};
      /** @type {Record<string, Record<string, unknown>>} */
      const inferredCatProtocol = {};
      if (rawCat.components && typeof rawCat.components === 'object') {
        for (const compKey of Object.getOwnPropertyNames(rawCat.components)) {
          if (UNSAFE_KEYS.has(compKey)) {
            throw new Error(`Forbidden A2UI renderer component key "${compKey}".`);
          }
          if (Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, compKey)) {
            throw new Error(`A2UI component "${compKey}" is excluded under Canvas offline policy.`);
          }
          const renderer = rawCat.components[compKey];
          if (typeof renderer !== 'function') {
            throw new Error(`A2UI renderer for "${cid}:${compKey}" must be a React component function.`);
          }
          catRenderers[compKey] = renderer;
          inferredCatProtocol[compKey] = { kind: 'interactive' };
        }
      }
      mergedCatalogs[cid] = Object.freeze({
        components: Object.freeze(catRenderers),
      });
      protocolCatalogs[cid] = {
        components: { ...inferredCatProtocol, ...(rawCat.protocolComponents || {}) },
        ...(rawCat.functions ? { functions: rawCat.functions } : {}),
      };
    }
  }

  let protocolRegistry = ext.protocolRegistry;
  if (!protocolRegistry) {
    const hasCustomProtocol = ext.catalogId !== undefined
      || ext.functions !== undefined
      || ext.protocolComponents !== undefined
      || Object.keys(inferredProtocolComponents).length > 0
      || Object.keys(protocolCatalogs).length > 0;
    protocolRegistry = hasCustomProtocol
      ? createA2uiRegistry({
        ...(ext.catalogId !== undefined ? { catalogId: ext.catalogId } : {}),
        ...(ext.functions !== undefined ? { functions: ext.functions } : {}),
        components: { ...inferredProtocolComponents, ...(ext.protocolComponents || {}) },
        ...(Object.keys(protocolCatalogs).length > 0 ? { catalogs: protocolCatalogs } : {}),
      })
      : createA2uiRegistry();
  }

  return Object.freeze({
    components: Object.freeze(mergedComponents),
    catalogs: Object.freeze(mergedCatalogs),
    protocolRegistry,
  });
}

export const DEFAULT_A2UI_RENDERER_REGISTRY = createDefaultA2uiRendererRegistry();
