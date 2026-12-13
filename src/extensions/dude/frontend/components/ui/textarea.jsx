import React from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { cn } from '../../lib/utils.js';

export function Textarea({ className, ref, ...props }) {
  return (
    <BaseField.Control
      ref={ref}
      render={<textarea />}
      data-slot="textarea"
      className={cn(
        'flex w-full min-w-0 min-h-[84px] resize-y rounded-md border border-input bg-raised px-2.5 py-1.5',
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
