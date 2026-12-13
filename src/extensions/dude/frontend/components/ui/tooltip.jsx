import React from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cn } from '../../lib/utils.js';

export function TooltipProvider({ delay = 300, ...props }) {
  return <BaseTooltip.Provider data-slot="tooltip-provider" delay={delay} {...props} />;
}

export function Tooltip(props) {
  return <BaseTooltip.Root data-slot="tooltip" {...props} />;
}

export function TooltipTrigger({ render, ...props }) {
  return <BaseTooltip.Trigger data-slot="tooltip-trigger" render={render} {...props} />;
}

export function TooltipContent({
  side = 'top',
  align = 'center',
  sideOffset = 6,
  collisionPadding = 8,
  positionMethod,
  container,
  positionerClassName,
  role = 'tooltip',
  className,
  children,
  ref,
  ...props
}) {
  return (
    <BaseTooltip.Portal container={container}>
      <BaseTooltip.Positioner
        data-slot="tooltip-positioner"
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        positionMethod={positionMethod}
        className={cn('z-50 outline-none', positionerClassName)}
      >
        <BaseTooltip.Popup
          ref={ref}
          data-slot="tooltip-content"
          role={role}
          className={cn(
            'max-w-xs rounded-md border border-border bg-popover px-2 py-1 text-popover-foreground shadow-overlay',
            'text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)]',
            className,
          )}
          {...props}
        >
          {children}
        </BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  );
}
