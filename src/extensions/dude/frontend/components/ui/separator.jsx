import React from 'react';
import { Separator as BaseSeparator } from '@base-ui/react/separator';
import { cn } from '../../lib/utils.js';

export function Separator({
  orientation = 'horizontal',
  subtle = false,
  className,
  ref,
  ...props
}) {
  return (
    <BaseSeparator
      ref={ref}
      data-slot="separator"
      orientation={orientation}
      className={cn(
        'shrink-0',
        subtle ? 'bg-border-muted' : 'bg-border',
        orientation === 'horizontal' ? 'h-px w-full' : 'w-px self-stretch',
        className,
      )}
      {...props}
    />
  );
}
