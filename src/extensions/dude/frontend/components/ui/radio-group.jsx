import React from 'react';
import { Radio as BaseRadio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { cn } from '../../lib/utils.js';

// No grid: if a line has a `min-height`, WebKit keeps the height of its row in a grid when the window gets narrower,
// and the text runs into the next line (see the top of styles.css).
export function RadioGroup({ className, ref, ...props }) {
  return (
    <BaseRadioGroup
      ref={ref}
      data-slot="radio-group"
      className={cn('flex flex-col gap-2 min-w-0', className)}
      {...props}
    />
  );
}

export function RadioGroupItem({ className, ref, ...props }) {
  return (
    <BaseRadio.Root
      ref={ref}
      data-slot="radio-group-item"
      className={cn(
        'group/radio peer relative inline-flex size-6 shrink-0 items-center justify-center rounded-full',
        'cursor-pointer',
        'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring',
        'data-[disabled]:cursor-default',
        className,
      )}
      {...props}
    >
      <span
        data-slot="radio-group-control"
        aria-hidden="true"
        className={cn(
          'inline-flex size-4 items-center justify-center rounded-full border border-input bg-raised transition-colors',
          'group-[:hover:not([data-disabled]):not([data-checked])]/radio:border-border-control-hover',
          'group-[&[data-checked]:not([data-disabled])]/radio:border-brand-emphasis',
          'group-[&[aria-invalid=true]:not([data-disabled])]/radio:border-danger group-[&[data-invalid]:not([data-disabled])]/radio:border-danger',
          'group-data-[disabled]/radio:border-dashed group-data-[disabled]/radio:border-border-disabled group-data-[disabled]/radio:bg-disabled-surface',
        )}
      >
        <BaseRadio.Indicator
          data-slot="radio-group-indicator"
          className="size-2 rounded-full bg-brand-emphasis data-[disabled]:bg-disabled-foreground"
        />
      </span>
    </BaseRadio.Root>
  );
}
