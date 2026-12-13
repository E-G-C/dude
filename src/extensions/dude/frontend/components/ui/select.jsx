import React, { createContext, useCallback, useContext, useRef } from 'react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/utils.js';

const SelectTriggerContext = createContext(null);

export function Select(props) {
  const triggerRef = useRef(null);
  return (
    <SelectTriggerContext.Provider value={triggerRef}>
      <BaseSelect.Root data-slot="select" {...props} />
    </SelectTriggerContext.Provider>
  );
}

export function SelectGroup(props) {
  return <BaseSelect.Group data-slot="select-group" {...props} />;
}

export function SelectValue({ className, ref, ...props }) {
  return (
    <BaseSelect.Value
      ref={ref}
      data-slot="select-value"
      className={cn('min-w-0 flex-1 truncate text-start data-[placeholder]:text-muted-foreground', className)}
      {...props}
    />
  );
}

export function SelectTrigger({ className, children, ref, ...props }) {
  const triggerRef = useContext(SelectTriggerContext);
  const setTriggerRef = useCallback((node) => {
    if (triggerRef) triggerRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref, triggerRef]);
  return (
    <BaseSelect.Trigger
      ref={setTriggerRef}
      data-slot="select-trigger"
      className={cn(
        'flex w-full min-w-0 min-h-[var(--d-ctrl-h,32px)] items-center justify-between gap-2 rounded-md border border-input bg-raised px-2.5 py-1',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'hover:not-data-[disabled]:border-border-control-hover',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'aria-[invalid=true]:border-danger data-[invalid]:border-danger',
        'data-[disabled]:cursor-default data-[disabled]:border-dashed data-[disabled]:border-border-disabled data-[disabled]:bg-disabled-surface data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    >
      {children}
      <BaseSelect.Icon data-slot="select-icon" className="shrink-0 text-muted-foreground">
        <ChevronDown aria-hidden="true" className="size-4" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

export function SelectScrollUpArrow({ className, ref, ...props }) {
  return (
    <BaseSelect.ScrollUpArrow
      ref={ref}
      data-slot="select-scroll-up-arrow"
      className={cn('absolute inset-x-0 top-0 z-10 flex h-6 items-center justify-center bg-popover text-muted-foreground', className)}
      {...props}
    >
      <ChevronUp aria-hidden="true" className="size-4" />
    </BaseSelect.ScrollUpArrow>
  );
}

export function SelectScrollDownArrow({ className, ref, ...props }) {
  return (
    <BaseSelect.ScrollDownArrow
      ref={ref}
      data-slot="select-scroll-down-arrow"
      className={cn('absolute inset-x-0 bottom-0 z-10 flex h-6 items-center justify-center bg-popover text-muted-foreground', className)}
      {...props}
    >
      <ChevronDown aria-hidden="true" className="size-4" />
    </BaseSelect.ScrollDownArrow>
  );
}

export function SelectContent({
  side = 'bottom',
  align = 'start',
  sideOffset = 4,
  alignOffset = 0,
  collisionPadding = 8,
  alignItemWithTrigger = false,
  positionMethod,
  container,
  positionerClassName,
  className,
  children,
  ref,
  ...props
}) {
  // Base UI defers moving focus to the highlighted option via requestAnimationFrame,
  // which drops rapid same-frame keyboard sequences (e.g., Enter -> ArrowDown -> Enter).
  // Sync DOM focus in a microtask whenever an open popup highlights an option, and
  // return focus synchronously to the trigger as soon as the popup closes.
  const triggerRef = useContext(SelectTriggerContext);
  const setPopupRef = useCallback((node) => {
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
    if (!node) return undefined;
    const syncHighlight = () => {
      if (!node.isConnected) return;
      if (node.hasAttribute('data-closed')) {
        if (node.contains(document.activeElement) && triggerRef?.current instanceof HTMLElement) {
          triggerRef.current.focus({ preventScroll: true });
        }
        return;
      }
      if (node.closest('[inert]') || !node.getClientRects().length) return;
      const highlighted = node.querySelector('[data-slot="select-item"][data-highlighted]');
      if (highlighted instanceof HTMLElement && highlighted !== document.activeElement) {
        highlighted.focus({ preventScroll: true });
      }
    };
    const observer = new MutationObserver(syncHighlight);
    observer.observe(node, { subtree: true, attributes: true, attributeFilter: ['data-highlighted', 'data-closed'] });
    syncHighlight();
    return () => observer.disconnect();
  }, [ref, triggerRef]);

  return (
    <BaseSelect.Portal container={container}>
      <BaseSelect.Positioner
        data-slot="select-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        alignItemWithTrigger={alignItemWithTrigger}
        positionMethod={positionMethod}
        className={cn('z-50 outline-none', positionerClassName)}
      >
        <BaseSelect.Popup
          ref={setPopupRef}
          data-slot="select-content"
          className={cn(
            'relative min-w-[var(--anchor-width,10rem)] max-w-[calc(100vw-16px)] overflow-hidden',
            'rounded-md border border-border bg-popover p-0 text-popover-foreground shadow-overlay outline-none data-[closed]:hidden',
            className,
          )}
          {...props}
        >
          <BaseSelect.List
            data-slot="select-list"
            className="flex flex-col max-h-[var(--available-height,18rem)] overflow-y-auto overscroll-contain p-1"
          >
            {children}
          </BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

export function SelectLabel({ className, ref, ...props }) {
  return (
    <BaseSelect.GroupLabel
      ref={ref}
      data-slot="select-label"
      className={cn(
        'px-2 py-1 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] font-semibold text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function SelectItem({ className, children, ref, ...props }) {
  return (
    <BaseSelect.Item
      ref={ref}
      data-slot="select-item"
      className={cn(
        'relative flex min-h-8 w-full items-center gap-2 rounded-sm py-1.5 ps-7 pe-2 text-start',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover data-[selected]:bg-selected data-[selected]:font-semibold',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    >
      <BaseSelect.ItemIndicator
        data-slot="select-item-indicator"
        className="absolute start-2 inline-flex size-4 items-center justify-center text-brand"
      >
        <Check aria-hidden="true" className="size-3.5" />
      </BaseSelect.ItemIndicator>
      <BaseSelect.ItemText data-slot="select-item-text" className="min-w-0 flex-1 break-words">
        {children}
      </BaseSelect.ItemText>
    </BaseSelect.Item>
  );
}

export function SelectSeparator({ className, ref, ...props }) {
  return (
    <BaseSelect.Separator
      ref={ref}
      data-slot="select-separator"
      className={cn('my-1 h-px bg-border-muted', className)}
      {...props}
    />
  );
}
