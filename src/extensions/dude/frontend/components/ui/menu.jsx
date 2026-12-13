import React from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Check, ChevronRight, Circle } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function Menu(props) {
  return <BaseMenu.Root data-slot="menu" {...props} />;
}

export function MenuTrigger({ render, ...props }) {
  return <BaseMenu.Trigger data-slot="menu-trigger" render={render} {...props} />;
}

export function MenuContent({
  side = 'bottom',
  align = 'start',
  sideOffset = 4,
  alignOffset = 0,
  collisionPadding = 8,
  positionMethod,
  container,
  positionerClassName,
  className,
  children,
  ref,
  ...props
}) {
  return (
    <BaseMenu.Portal container={container}>
      <BaseMenu.Positioner
        data-slot="menu-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        positionMethod={positionMethod}
        className={cn('z-50 outline-none', positionerClassName)}
      >
        <BaseMenu.Popup
          ref={ref}
          data-slot="menu-content"
          className={cn(
            'min-w-44 max-w-[calc(100vw-16px)] max-h-[var(--available-height,calc(100dvh-24px))] overflow-y-auto overscroll-contain',
            'rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-overlay outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export function MenuGroup({ className, ref, ...props }) {
  return <BaseMenu.Group ref={ref} data-slot="menu-group" className={cn('flex flex-col', className)} {...props} />;
}

export function MenuLabel({ className, inset = false, ref, ...props }) {
  return (
    <BaseMenu.GroupLabel
      ref={ref}
      data-slot="menu-label"
      className={cn(
        'px-2 py-1 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] font-semibold text-muted-foreground',
        inset && 'ps-7',
        className,
      )}
      {...props}
    />
  );
}

export function MenuItem({ variant = 'default', inset = false, className, ref, ...props }) {
  return (
    <BaseMenu.Item
      ref={ref}
      data-slot="menu-item"
      data-variant={variant}
      className={cn(
        'relative flex min-h-8 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-start',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        variant === 'destructive' && 'text-danger data-[highlighted]:not-data-[disabled]:bg-danger-subtle',
        inset && 'ps-7',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export function MenuCheckboxItem({ className, children, ref, ...props }) {
  return (
    <BaseMenu.CheckboxItem
      ref={ref}
      data-slot="menu-checkbox-item"
      className={cn(
        'relative flex min-h-8 w-full items-center gap-2 rounded-sm py-1.5 ps-7 pe-2 text-start',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover data-[checked]:font-semibold',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    >
      <BaseMenu.CheckboxItemIndicator
        data-slot="menu-checkbox-indicator"
        className="absolute start-2 inline-flex size-4 items-center justify-center text-brand"
      >
        <Check aria-hidden="true" className="size-3.5" />
      </BaseMenu.CheckboxItemIndicator>
      {children}
    </BaseMenu.CheckboxItem>
  );
}

export function MenuRadioGroup(props) {
  return <BaseMenu.RadioGroup data-slot="menu-radio-group" {...props} />;
}

export function MenuRadioItem({ className, children, ref, ...props }) {
  return (
    <BaseMenu.RadioItem
      ref={ref}
      data-slot="menu-radio-item"
      className={cn(
        'relative flex min-h-8 w-full items-center gap-2 rounded-sm py-1.5 ps-7 pe-2 text-start',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover data-[checked]:font-semibold',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    >
      <BaseMenu.RadioItemIndicator
        data-slot="menu-radio-indicator"
        className="absolute start-2 inline-flex size-4 items-center justify-center text-brand"
      >
        <Circle aria-hidden="true" className="size-2 fill-current" />
      </BaseMenu.RadioItemIndicator>
      {children}
    </BaseMenu.RadioItem>
  );
}

export function MenuSeparator({ className, ref, ...props }) {
  return (
    <BaseMenu.Separator
      ref={ref}
      data-slot="menu-separator"
      className={cn('my-1 h-px bg-border-muted', className)}
      {...props}
    />
  );
}

export function MenuSub(props) {
  return <BaseMenu.SubmenuRoot data-slot="menu-sub" {...props} />;
}

export function MenuSubTrigger({ className, inset = false, children, ref, ...props }) {
  return (
    <BaseMenu.SubmenuTrigger
      ref={ref}
      data-slot="menu-sub-trigger"
      className={cn(
        'relative flex min-h-8 w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-start',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'cursor-pointer select-none transition-colors',
        'data-[highlighted]:not-data-[disabled]:bg-hover data-[popup-open]:not-data-[disabled]:bg-hover',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        inset && 'ps-7',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </BaseMenu.SubmenuTrigger>
  );
}

export function MenuSubContent({ side = 'right', align = 'start', sideOffset = 2, ...props }) {
  return <MenuContent side={side} align={align} sideOffset={sideOffset} {...props} />;
}
