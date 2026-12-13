import React from 'react';
import { Input as BaseInput } from '@base-ui/react/input';
import { cn } from '../../lib/utils.js';

export function Input({ className, type, ref, ...props }) {
  return (
    <BaseInput
      ref={ref}
      data-slot="input"
      type={type}
      className={cn(
        'flex w-full min-w-0 min-h-[var(--d-ctrl-h,32px)] rounded-md border border-input bg-raised px-2.5 py-1',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'placeholder:text-muted-foreground placeholder:opacity-100',
        'hover:not-disabled:border-border-control-hover',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'aria-[invalid=true]:border-danger data-[invalid]:border-danger',
        'disabled:cursor-default disabled:border-dashed disabled:border-border-disabled disabled:bg-disabled-surface disabled:text-disabled-foreground',
        className,
      )}
      {...props}
    />
  );
}
