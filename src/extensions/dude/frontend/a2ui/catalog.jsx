import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  CircleDot,
  Clock,
  FileText,
  Inbox,
  Info,
  LayoutGrid,
  Lock,
  Mail,
  MessageSquare,
  Palette,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  User,
  Users,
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '../components/ui/field.jsx';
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
  A2UI_EXCLUDED_FUNCTIONS,
  createA2uiRegistry,
  getA2uiPath,
  getPointer,
} from '../../lib/a2ui.mjs';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

/** Closed allowlist of bundled lucide-react icons (zero remote fetches). */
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
});

function asText(value, fallback = '') {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function isMultiChoice(node) {
  if (typeof node.maxAllowedSelections === 'number') {
    return node.maxAllowedSelections > 1;
  }
  return node.variant === 'checkboxes' || node.variant === 'chips';
}

function mapButtonVariant(variant) {
  switch (variant) {
    case 'primary': return 'default';
    case 'borderless':
    case 'quiet': return 'ghost';
    case 'danger': return 'destructive';
    case 'secondary':
    case 'default':
    default: return 'secondary';
  }
}

function describedByIds(...ids) {
  const present = ids.filter(Boolean);
  return present.length ? present.join(' ') : undefined;
}

function FieldErrors({ id, errors, inField = true }) {
  if (!errors || errors.length === 0) return null;
  const content = errors.map((message, index) => (
    <span key={index} className="dude-a2ui-err-row">
      <AlertCircle aria-hidden="true" className="dude-a2ui-err-icon" />
      <span className="min-w-0 flex-1 break-words">{message}</span>
    </span>
  ));
  if (!inField) {
    return (
      <div id={id} data-slot="field-error" role="alert" className="dude-a2ui-err">
        {content}
      </div>
    );
  }
  return (
    <FieldError id={id} className="dude-a2ui-err">
      {content}
    </FieldError>
  );
}

function DegradedInline({ id, reason, detail }) {
  return (
    <div
      className="dude-a2ui-degraded"
      data-a2ui-degraded="true"
      data-a2ui-component-id={id}
      role="note"
    >
      <Info aria-hidden="true" className="dude-a2ui-degraded-icon" />
      <span className="min-w-0 flex-1 break-words">
        {reason}
        {detail ? ` (${detail})` : ''}
      </span>
    </div>
  );
}

function hasSubtreeErrors(surface, startId, errorsByComponentId, protocolRegistry) {
  if (!errorsByComponentId || !startId) return false;
  const visited = new Set();
  const stack = [startId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || visited.has(id)) continue;
    visited.add(id);
    if (Object.hasOwn(errorsByComponentId, id) && errorsByComponentId[id]?.length > 0) {
      return true;
    }
    const node = Object.hasOwn(surface.componentsById, id) ? surface.componentsById[id] : null;
    if (!node || node.degraded === true) continue;
    const explicitCid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
    let desc = null;
    if (explicitCid && explicitCid !== protocolRegistry?.catalogId) {
      const cat = protocolRegistry?.catalogs && Object.hasOwn(protocolRegistry.catalogs, explicitCid)
        ? protocolRegistry.catalogs[explicitCid]
        : null;
      desc = cat?.components && Object.hasOwn(cat.components, node.component) ? cat.components[node.component] : null;
    } else if (
      surface.catalogId
      && protocolRegistry?.catalogs
      && Object.hasOwn(protocolRegistry.catalogs, surface.catalogId)
      && Object.hasOwn(protocolRegistry.catalogs[surface.catalogId].components, node.component)
    ) {
      desc = protocolRegistry.catalogs[surface.catalogId].components[node.component];
    } else if (protocolRegistry?.components && Object.hasOwn(protocolRegistry.components, node.component)) {
      desc = protocolRegistry.components[node.component];
    }
    if (desc && typeof desc.getChildren === 'function') {
      for (const cid of desc.getChildren(node)) {
        if (typeof cid === 'string') stack.push(cid);
      }
      continue;
    }
    if (Array.isArray(node.children)) {
      for (const cid of node.children) stack.push(cid);
    }
    if (typeof node.child === 'string') stack.push(node.child);
    if (Array.isArray(node.tabItems)) {
      for (const tab of node.tabItems) {
        if (tab && typeof tab.child === 'string') stack.push(tab.child);
      }
    }
    if (node.component === 'Modal' && (!explicitCid || explicitCid === protocolRegistry?.catalogId)) {
      if (typeof node.trigger === 'string') stack.push(node.trigger);
      if (typeof node.content === 'string') stack.push(node.content);
    }
  }
  return false;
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

function ChoicePickerRenderer({ node, surface, disabled, errors, resolve, getValue, setValue }) {
  const id = useId();
  const [filterText, setFilterText] = useState('');
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const placeholder = node.placeholder !== undefined ? asText(resolve(node.placeholder), 'Choose an option') : 'Choose an option';
  const hasError = errors.length > 0;
  const labelId = label ? `${id}-label` : undefined;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = hasError ? `${id}-error` : undefined;
  const describedBy = describedByIds(hintId, errorId);

  const options = useMemo(
    () => (node.options || []).map((opt) => ({
      value: opt.value,
      label: asText(resolve(opt.label), opt.value),
      description: opt.description !== undefined ? asText(resolve(opt.description)) : '',
    })),
    [node.options, resolve],
  );

  const query = node.filterable ? filterText.trim().toLocaleLowerCase() : '';
  const visibleOptions = useMemo(() => {
    if (!query) return options;
    return options.filter((opt) => (
      opt.label.toLocaleLowerCase().includes(query)
      || opt.description.toLocaleLowerCase().includes(query)
      || opt.value.toLocaleLowerCase().includes(query)
    ));
  }, [options, query]);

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
      <Field
        data-a2ui-component-id={node.id}
        data-a2ui-invalid={hasError ? 'true' : undefined}
        invalid={hasError || undefined}
        data-invalid={hasError ? '' : undefined}
        disabled={disabled || undefined}
        data-disabled={disabled ? '' : undefined}
      >
        {label && <FieldLabel id={labelId} htmlFor={`${id}-trigger`}>{label}</FieldLabel>}
        {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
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
              id={`${id}-trigger`}
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              aria-invalid={hasError ? 'true' : undefined}
              data-invalid={hasError ? '' : undefined}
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
        <FieldErrors id={errorId} errors={errors} />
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
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={hasError ? 'true' : undefined}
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
        aria-labelledby={labelId}
        aria-describedby={describedBy}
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
                aria-invalid={hasError ? 'true' : undefined}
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
        aria-labelledby={labelId}
        aria-describedby={describedBy}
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
              <span className="dude-a2ui-chip-mark" aria-hidden="true">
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
    <FieldSet
      className="dude-a2ui-ansf"
      data-a2ui-component-id={node.id}
      data-a2ui-invalid={hasError ? 'true' : undefined}
      data-invalid={hasError ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
      disabled={disabled}
    >
      {label && <FieldLegend variant="label" id={labelId}>{label}</FieldLegend>}
      {hint && <p id={hintId} data-slot="field-description" className="dude-a2ui-caption">{hint}</p>}
      {node.filterable && (
        <FilterBar id={id} label={label} value={filterText} onChange={setFilterText} disabled={disabled} />
      )}
      {groupContent}
      <FieldErrors id={errorId} errors={errors} inField={false} />
    </FieldSet>
  );
}

function CheckBoxRenderer({ node, disabled, errors, resolve, getValue, setValue }) {
  const id = useId();
  const label = asText(resolve(node.label), node.id);
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const hasError = errors.length > 0;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = hasError ? `${id}-error` : undefined;
  const checked = Boolean(getValue(node.value));
  return (
    <Field
      data-a2ui-component-id={node.id}
      data-a2ui-invalid={hasError ? 'true' : undefined}
      invalid={hasError || undefined}
      data-invalid={hasError ? '' : undefined}
      disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
    >
      <label htmlFor={`${id}-cb`} className="dude-a2ui-check" data-disabled={disabled ? '' : undefined}>
        <Checkbox
          id={`${id}-cb`}
          checked={checked}
          disabled={disabled}
          aria-invalid={hasError ? 'true' : undefined}
          aria-describedby={describedByIds(hintId, errorId)}
          onCheckedChange={(next) => setValue(node.value, next === true)}
        />
        <span className="dude-a2ui-opt-body">
          <span>{label}</span>
          {hint && <span id={hintId} className="dude-a2ui-od">{hint}</span>}
        </span>
      </label>
      <FieldErrors id={errorId} errors={errors} />
    </Field>
  );
}

function TextFieldRenderer({ node, disabled, errors, resolve, getValue, setValue }) {
  const id = useId();
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const placeholder = node.placeholder !== undefined ? asText(resolve(node.placeholder)) : undefined;
  const hasError = errors.length > 0;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = hasError ? `${id}-error` : undefined;
  const describedBy = describedByIds(hintId, errorId);
  const raw = getValue(node.value);
  const strVal = raw === undefined || raw === null ? '' : String(raw);
  const variant = node.variant || 'shortText';

  const handleChange = (event) => {
    setValue(node.value, event.target.value);
  };

  const inputType = variant === 'number'
    ? 'number'
    : variant === 'email'
      ? 'email'
      : variant === 'obscured'
        ? 'password'
        : 'text';

  return (
    <Field
      data-a2ui-component-id={node.id}
      data-a2ui-invalid={hasError ? 'true' : undefined}
      invalid={hasError || undefined}
      data-invalid={hasError ? '' : undefined}
      disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
    >
      {label && <FieldLabel htmlFor={`${id}-input`}>{label}</FieldLabel>}
      {variant === 'longText' ? (
        <Textarea
          id={`${id}-input`}
          rows={3}
          value={strVal}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={hasError ? 'true' : undefined}
          aria-describedby={describedBy}
          className="dude-a2ui-control"
          onChange={handleChange}
        />
      ) : (
        <Input
          id={`${id}-input`}
          type={inputType}
          step={variant === 'number' ? 'any' : undefined}
          inputMode={variant === 'number' ? 'decimal' : undefined}
          autoComplete={variant === 'obscured' ? 'off' : undefined}
          value={strVal}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={hasError ? 'true' : undefined}
          aria-describedby={describedBy}
          className="dude-a2ui-control"
          onChange={handleChange}
        />
      )}
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      <FieldErrors id={errorId} errors={errors} />
    </Field>
  );
}

function SliderRenderer({ node, disabled, errors, resolve, getValue, setValue }) {
  const id = useId();
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const hasError = errors.length > 0;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = hasError ? `${id}-error` : undefined;
  const describedBy = describedByIds(hintId, errorId);
  const raw = getValue(node.value);
  const current = typeof raw === 'number' && Number.isFinite(raw) ? raw : node.min;
  const unitSuffix = typeof node.unit === 'string' && node.unit ? ` ${node.unit}` : '';
  return (
    <Field
      data-a2ui-component-id={node.id}
      data-a2ui-invalid={hasError ? 'true' : undefined}
      invalid={hasError || undefined}
      data-invalid={hasError ? '' : undefined}
      disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
    >
      <div className="dude-a2ui-slider-head">
        {label && <FieldLabel htmlFor={`${id}-range`}>{label}</FieldLabel>}
        <output htmlFor={`${id}-range`} className="dude-a2ui-slider-val">
          {`${NUMBER_FORMAT.format(current)}${unitSuffix}`}
        </output>
      </div>
      <input
        id={`${id}-range`}
        type="range"
        className="dude-a2ui-range"
        min={node.min}
        max={node.max}
        step={node.step ?? 1}
        value={current}
        disabled={disabled}
        aria-invalid={hasError ? 'true' : undefined}
        aria-describedby={describedBy}
        onChange={(event) => setValue(node.value, Number(event.target.value))}
      />
      <div className="dude-a2ui-slider-scale" aria-hidden="true">
        <span>{`${NUMBER_FORMAT.format(node.min)}${unitSuffix}`}</span>
        <span>{`${NUMBER_FORMAT.format(node.max)}${unitSuffix}`}</span>
      </div>
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      <FieldErrors id={errorId} errors={errors} />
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

function DateTimeInputRenderer({ node, disabled, errors, resolve, getValue, setValue }) {
  const id = useId();
  const label = node.label !== undefined ? asText(resolve(node.label)) : '';
  const hint = node.hint !== undefined ? asText(resolve(node.hint)) : '';
  const hasError = errors.length > 0;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = hasError ? `${id}-error` : undefined;
  const describedBy = describedByIds(hintId, errorId);
  const enableDate = Boolean(node.enableDate);
  const enableTime = Boolean(node.enableTime);
  const inputType = enableDate && enableTime ? 'datetime-local' : enableDate ? 'date' : 'time';
  const raw = getValue(node.value);
  const value = normalizeDateTimeInputValue(raw, enableDate, enableTime);

  return (
    <Field
      data-a2ui-component-id={node.id}
      data-a2ui-invalid={hasError ? 'true' : undefined}
      invalid={hasError || undefined}
      data-invalid={hasError ? '' : undefined}
      disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
    >
      {label && <FieldLabel htmlFor={`${id}-dt`}>{label}</FieldLabel>}
      <input
        id={`${id}-dt`}
        type={inputType}
        value={value}
        min={typeof node.min === 'string' ? normalizeDateTimeInputValue(node.min, enableDate, enableTime) : undefined}
        max={typeof node.max === 'string' ? normalizeDateTimeInputValue(node.max, enableDate, enableTime) : undefined}
        disabled={disabled}
        aria-invalid={hasError ? 'true' : undefined}
        aria-describedby={describedBy}
        data-invalid={hasError ? '' : undefined}
        className="dude-a2ui-datetime dude-a2ui-control"
        onChange={(event) => setValue(node.value, event.target.value)}
      />
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      <FieldErrors id={errorId} errors={errors} />
    </Field>
  );
}

function TabsRenderer({ node, surface, errorsByComponentId, protocolRegistry, resolve, renderChild }) {
  const [active, setActive] = useState('0');
  const tabItems = node.tabItems || [];
  const safeActive = Number(active) < tabItems.length ? active : '0';

  return (
    <Tabs
      value={safeActive}
      onValueChange={(next) => { if (next != null) setActive(String(next)); }}
      className="dude-a2ui-tabs"
      data-a2ui-component-id={node.id}
    >
      <TabsList className="dude-a2ui-tabs-list">
        {tabItems.map((item, index) => {
          const title = asText(resolve(item.title), `Tab ${index + 1}`);
          const tabHasError = hasSubtreeErrors(surface, item.child, errorsByComponentId, protocolRegistry);
          return (
            <TabsTrigger
              key={`${item.child || 'tab'}-${index}`}
              value={String(index)}
              data-a2ui-tab-has-error={tabHasError ? 'true' : undefined}
              className="dude-a2ui-tab-trigger"
            >
              <span className="min-w-0 break-words">{title}</span>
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
        <TabsContent key={`${item.child || 'tab'}-${index}`} value={String(index)} className="dude-a2ui-tab-panel">
          {renderChild(item.child, index)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

/**
 * Phrasing-safe renderer for children mounted inside `<button>` (`Button` and
 * `Modal` triggers), preventing block `<div>`/`<p>` inside interactive buttons
 * and preserving inherited button foreground contrast.
 */
function renderButtonContent(childId, ctx, ancestors = new Set(), key) {
  const { surface, resolve, renderChild } = ctx;
  if (typeof childId !== 'string' || ancestors.has(childId) || !Object.hasOwn(surface.componentsById, childId)) {
    return null;
  }
  const child = surface.componentsById[childId];
  if (!child) return null;
  const nodeKey = key !== undefined ? key : childId;
  if (child.degraded === true || Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, child.component)) {
    const label = typeof child.detail === 'string' && child.detail
      ? child.detail
      : (typeof child.reason === 'string' && child.reason ? child.reason : 'Unsupported item');
    return <span key={nodeKey} data-a2ui-component-id={child.id}>{label}</span>;
  }
  if (child.component === 'Text') {
    return <span key={nodeKey} data-a2ui-component-id={child.id}>{asText(resolve(child.text))}</span>;
  }
  if (child.component === 'Icon') {
    return <IconRenderer key={nodeKey} node={child} resolve={resolve} />;
  }
  if (child.component === 'Row') {
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(childId);
    return (
      <span
        key={nodeKey}
        className={cn('dude-a2ui-btn-row', child.align && `dude-a2ui-align-${child.align}`)}
        data-a2ui-component-id={child.id}
      >
        {(child.children || []).map((cid, index) => (
          renderButtonContent(cid, ctx, nextAncestors, `${cid}:${index}`)
        ))}
      </span>
    );
  }
  if (child.component === 'Button') {
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(childId);
    if (child.child) return renderButtonContent(child.child, ctx, nextAncestors, nodeKey);
    return <span key={nodeKey}>{asText(resolve(child.label), 'Open details')}</span>;
  }
  return renderChild(childId, key);
}

function ButtonRenderer({ node, surface, disabled, surfaceContext, resolve, renderChild, onAction }) {
  const eventName = node.action?.event?.name;
  const fnCall = node.action?.functionCall;
  const fnCallName = typeof fnCall?.['@call'] === 'string'
    ? fnCall['@call']
    : (typeof fnCall?.call === 'string' ? fnCall.call : undefined);
  if (
    (eventName && Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, eventName))
    || (fnCallName && Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, fnCallName))
  ) {
    return (
      <DegradedInline
        id={node.id}
        reason={A2UI_EXCLUDED_FUNCTIONS.openUrl.reason}
        detail={node.label !== undefined ? asText(resolve(node.label)) : undefined}
      />
    );
  }

  const isDisabled = Boolean(disabled || surfaceContext?.stale);
  const label = node.label !== undefined ? asText(resolve(node.label), 'Action') : 'Action';
  const handleClick = (event) => {
    if (isDisabled) return;
    const isTrusted = Boolean(event?.nativeEvent?.isTrusted === true || event?.isTrusted === true);
    const meta = {
      kind: eventName ? 'event' : 'functionCall',
      isTrusted,
      event,
    };
    if (eventName) {
      const ctx = node.action.event.context !== undefined ? resolve(node.action.event.context) : undefined;
      onAction?.(eventName, ctx, node.id, meta);
    } else if (fnCallName) {
      const result = resolve(fnCall);
      onAction?.(fnCallName, { result }, node.id, meta);
    }
  };

  return (
    <Button
      type="button"
      variant={mapButtonVariant(node.variant)}
      disabled={isDisabled}
      data-a2ui-component-id={node.id}
      data-a2ui-action={eventName || fnCallName || undefined}
      className="dude-a2ui-btn self-start"
      onClick={handleClick}
    >
      {node.child ? renderButtonContent(node.child, { surface, resolve, renderChild }) : label}
    </Button>
  );
}

function ColumnRenderer({ node, renderChild }) {
  return (
    <div className="dude-a2ui-col" data-a2ui-component-id={node.id}>
      {(node.children || []).map((cid, index) => renderChild(cid, index))}
    </div>
  );
}

function RowRenderer({ node, renderChild }) {
  return (
    <div
      className={cn('dude-a2ui-row', node.align && `dude-a2ui-align-${node.align}`)}
      data-a2ui-component-id={node.id}
    >
      {(node.children || []).map((cid, index) => renderChild(cid, index))}
    </div>
  );
}

function ListRenderer({ node, renderChild }) {
  return (
    <ul
      className={cn(
        'dude-a2ui-list',
        node.direction === 'horizontal' && 'dude-a2ui-list-h',
        node.align && `dude-a2ui-align-${node.align}`,
      )}
      data-a2ui-component-id={node.id}
    >
      {(node.children || []).map((cid, index) => (
        <li key={`${cid}-${index}`} className="dude-a2ui-list-item">
          {renderChild(cid, index)}
        </li>
      ))}
    </ul>
  );
}

function CardRenderer({ node, resolve, renderChild }) {
  const title = node.title !== undefined ? asText(resolve(node.title)) : '';
  return (
    <section className="dude-a2ui-card" aria-label={title || undefined} data-a2ui-component-id={node.id}>
      {title && <h3 className="dude-a2ui-card-h">{title}</h3>}
      {renderChild(node.child)}
    </section>
  );
}

function DividerRenderer({ node }) {
  const vertical = node.axis === 'vertical';
  return (
    <hr
      className={cn('dude-a2ui-divider', vertical && 'dude-a2ui-divider-v')}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      data-a2ui-component-id={node.id}
    />
  );
}

function TextRenderer({ node, resolve }) {
  const value = asText(resolve(node.text));
  const variant = node.variant || 'body';
  if (variant === 'h1' || variant === 'h2' || variant === 'h3') {
    return <h3 className="dude-a2ui-h3" data-a2ui-component-id={node.id}>{value}</h3>;
  }
  if (variant === 'h4') {
    return <h4 className="dude-a2ui-h4" data-a2ui-component-id={node.id}>{value}</h4>;
  }
  if (variant === 'h5') {
    return <h5 className="dude-a2ui-h5" data-a2ui-component-id={node.id}>{value}</h5>;
  }
  if (variant === 'caption') {
    return <p className="dude-a2ui-caption" data-a2ui-component-id={node.id}>{value}</p>;
  }
  return (
    <div className="dude-a2ui-text" data-a2ui-component-id={node.id}>
      <Markdown text={value} allowLinks={false} />
    </div>
  );
}

function IconRenderer({ node, resolve }) {
  const rawName = asText(resolve(node.name)).trim().toLowerCase();
  const IconComp = Object.hasOwn(A2UI_ICON_ALLOWLIST, rawName) ? A2UI_ICON_ALLOWLIST[rawName] : null;
  if (!IconComp) {
    return (
      <CircleDot
        aria-hidden="true"
        className="dude-a2ui-icon dude-a2ui-icon-fallback"
        data-a2ui-component-id={node.id}
        data-a2ui-icon-fallback={rawName || 'unknown'}
      />
    );
  }
  return (
    <IconComp
      aria-hidden="true"
      className="dude-a2ui-icon"
      data-a2ui-component-id={node.id}
      data-a2ui-icon={rawName}
    />
  );
}

function ModalRenderer({ node, surface, disabled, resolve, renderChild }) {
  const triggerNode = Object.hasOwn(surface.componentsById, node.trigger)
    ? surface.componentsById[node.trigger]
    : null;
  if (
    !triggerNode
    || triggerNode.degraded === true
    || Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, triggerNode.component)
  ) {
    return renderChild(node.trigger);
  }
  const triggerVariant = triggerNode.component === 'Button'
    ? mapButtonVariant(triggerNode.variant)
    : 'secondary';
  const btnCtx = { surface, resolve, renderChild };
  let triggerContent;
  let fallbackTitle = '';
  if (triggerNode.component === 'Text') {
    fallbackTitle = asText(resolve(triggerNode.text), 'Open details');
    triggerContent = renderButtonContent(node.trigger, btnCtx);
  } else if (triggerNode.component === 'Button') {
    const btnLabel = triggerNode.label !== undefined ? asText(resolve(triggerNode.label), 'Open details') : 'Open details';
    if (triggerNode.child) {
      const childNode = Object.hasOwn(surface.componentsById, triggerNode.child)
        ? surface.componentsById[triggerNode.child]
        : null;
      fallbackTitle = childNode?.component === 'Text' ? asText(resolve(childNode.text), btnLabel) : btnLabel;
      triggerContent = renderButtonContent(triggerNode.child, btnCtx);
    } else {
      fallbackTitle = btnLabel;
      triggerContent = btnLabel;
    }
  } else {
    triggerContent = renderButtonContent(node.trigger, btnCtx);
  }

  const title = node.title !== undefined
    ? asText(resolve(node.title), 'Details')
    : (fallbackTitle.trim() || 'Details');

  return (
    <Dialog data-a2ui-component-id={node.id}>
      <DialogTrigger
        render={
          <Button
            variant={triggerVariant}
            disabled={disabled}
            data-a2ui-modal-trigger={node.id}
            className="dude-a2ui-btn self-start"
          />
        }
      >
        {triggerContent}
      </DialogTrigger>
      <DialogContent showCloseButton className="dude-a2ui-modal">
        <DialogHeader className="pe-11">
          <DialogTitle>{title}</DialogTitle>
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
