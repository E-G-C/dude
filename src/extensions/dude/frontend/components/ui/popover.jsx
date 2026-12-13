import React from 'react';
import { Popover as BasePopover } from '@base-ui/react/popover';
import { cn } from '../../lib/utils.js';

export function Popover(props) {
  return <BasePopover.Root data-slot="popover" {...props} />;
}

export function PopoverTrigger({ render, ...props }) {
  return <BasePopover.Trigger data-slot="popover-trigger" render={render} {...props} />;
}

export function PopoverClose({ render, ...props }) {
  return <BasePopover.Close data-slot="popover-close" render={render} {...props} />;
}

export function PopoverContent({
  side = 'bottom',
  align = 'start',
  sideOffset = 6,
  alignOffset = 0,
  collisionPadding = 8,
  collisionAvoidance,
  positionMethod,
  anchor,
  container,
  positionerClassName,
  className,
  children,
  ref,
  ...props
}) {
  return (
    <BasePopover.Portal container={container}>
      <BasePopover.Positioner
        data-slot="popover-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        collisionAvoidance={collisionAvoidance}
        positionMethod={positionMethod}
        anchor={anchor}
        className={cn('z-50 outline-none', positionerClassName)}
      >
        <BasePopover.Popup
          ref={ref}
          data-slot="popover-content"
          className={cn(
            'max-w-[calc(100vw-16px)] max-h-[var(--available-height,calc(100dvh-24px))] overflow-y-auto overscroll-contain',
            'rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-overlay',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-[closed]:hidden',
            className,
          )}
          {...props}
        >
          {children}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}

export function PopoverHeader({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="popover-header"
      className={cn('flex items-center justify-between gap-2 pb-2 border-b border-border-muted', className)}
      {...props}
    />
  );
}

export function PopoverTitle({ className, ref, ...props }) {
  return (
    <BasePopover.Title
      ref={ref}
      data-slot="popover-title"
      className={cn(
        'm-0 text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] font-semibold text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function PopoverDescription({ className, ref, ...props }) {
  return (
    <BasePopover.Description
      ref={ref}
      data-slot="popover-description"
      className={cn(
        'm-0 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}
