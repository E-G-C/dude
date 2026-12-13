import React from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export const useComboboxFilter = BaseCombobox.useFilter;

export function Combobox(props) {
  return <BaseCombobox.Root data-slot="combobox" {...props} />;
}

export function ComboboxValue(props) {
  return <BaseCombobox.Value data-slot="combobox-value" {...props} />;
}

export function ComboboxInputGroup({ className, ref, ...props }) {
  return (
    <BaseCombobox.InputGroup
      ref={ref}
      data-slot="combobox-input-group"
      className={cn(
        'flex w-full min-w-0 min-h-[var(--d-ctrl-h,32px)] items-center gap-1 rounded-md border border-input bg-raised px-2',
        'hover:not-data-[disabled]:border-border-control-hover',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
        'data-[invalid]:border-danger data-[disabled]:border-dashed data-[disabled]:border-border-disabled data-[disabled]:bg-disabled-surface',
        className,
      )}
      {...props}
    />
  );
}

export function ComboboxInput({ className, standalone = false, ref, ...props }) {
  return (
    <BaseCombobox.Input
      ref={ref}
      data-slot="combobox-input"
      className={cn(
        'w-full min-w-0 bg-transparent text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'placeholder:text-muted-foreground placeholder:opacity-100',
        'disabled:cursor-default disabled:text-disabled-foreground',
        standalone
          ? 'min-h-[var(--d-ctrl-h,32px)] rounded-md border border-input bg-raised px-2.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
          : 'min-h-[calc(var(--d-ctrl-h,32px)-2px)] py-1 outline-none',
        className,
      )}
      {...props}
    />
  );
}

export function ComboboxTrigger({ className, children, ref, ...props }) {
  return (
    <BaseCombobox.Trigger
      ref={ref}
      data-slot="combobox-trigger"
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground cursor-pointer',
        'hover:bg-hover hover:text-foreground',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
        className,
      )}
      {...props}
    >
      {children ?? <ChevronDown aria-hidden="true" className="size-4" />}
    </BaseCombobox.Trigger>
  );
}

export function ComboboxClear({ className, children, ref, ...props }) {
  return (
    <BaseCombobox.Clear
      ref={ref}
      data-slot="combobox-clear"
      aria-label="Clear"
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground cursor-pointer',
        'hover:bg-hover hover:text-foreground',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
        className,
      )}
      {...props}
    >
      {children ?? <X aria-hidden="true" className="size-3.5" />}
    </BaseCombobox.Clear>
  );
}

export function ComboboxContent({
  side = 'bottom',
  align = 'start',
  sideOffset = 4,
  alignOffset = 0,
  collisionPadding = 8,
  anchor,
  container,
  positionerClassName,
  className,
  children,
  ref,
  ...props
}) {
  return (
    <BaseCombobox.Portal container={container}>
      <BaseCombobox.Positioner
        data-slot="combobox-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        anchor={anchor}
        className={cn('z-50 outline-none', positionerClassName)}
      >
        <BaseCombobox.Popup
          ref={ref}
          data-slot="combobox-content"
          className={cn(
            'min-w-[var(--anchor-width,16rem)] max-w-[calc(100vw-16px)] max-h-[var(--available-height,min(320px,50dvh))] overflow-y-auto overscroll-contain',
            'rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-overlay outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BaseCombobox.Popup>
      </BaseCombobox.Positioner>
    </BaseCombobox.Portal>
  );
}

export function ComboboxList({ className, ref, ...props }) {
  return (
    <BaseCombobox.List
      ref={ref}
      data-slot="combobox-list"
      className={cn('flex flex-col min-w-0', className)}
      {...props}
    />
  );
}

export function ComboboxEmpty({ className, ref, ...props }) {
  return (
    <BaseCombobox.Empty
      ref={ref}
      data-slot="combobox-empty"
      className={cn(
        'px-2.5 py-3 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground empty:p-0',
        className,
      )}
      {...props}
    />
  );
}

export function ComboboxGroup({ className, ref, ...props }) {
  return (
    <BaseCombobox.Group
      ref={ref}
      data-slot="combobox-group"
      className={cn('flex flex-col min-w-0', className)}
      {...props}
    />
  );
}

export function ComboboxLabel({ className, ref, ...props }) {
  return (
    <BaseCombobox.GroupLabel
      ref={ref}
      data-slot="combobox-label"
      className={cn(
        'px-2 py-1 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] font-semibold text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function ComboboxItem({ className, showIndicator = true, children, ref, ...props }) {
  return (
    <BaseCombobox.Item
      ref={ref}
      data-slot="combobox-item"
      className={cn(
        'relative flex min-h-8 w-full items-center gap-2 rounded-sm py-1.5 pe-2 text-start',
        showIndicator ? 'ps-7' : 'ps-2',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none outline-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover data-[selected]:bg-selected data-[selected]:font-semibold',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    >
      {showIndicator && (
        <BaseCombobox.ItemIndicator
          data-slot="combobox-item-indicator"
          className="absolute start-2 inline-flex size-4 items-center justify-center text-brand"
        >
          <Check aria-hidden="true" className="size-3.5" />
        </BaseCombobox.ItemIndicator>
      )}
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </BaseCombobox.Item>
  );
}

export function ComboboxSeparator({ className, ref, ...props }) {
  return (
    <BaseCombobox.Separator
      ref={ref}
      data-slot="combobox-separator"
      className={cn('my-1 h-px bg-border-muted', className)}
      {...props}
    />
  );
}
