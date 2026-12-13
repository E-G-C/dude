import React from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check, Minus } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function Checkbox({ className, indeterminate, render, nativeButton, ref, ...props }) {
  const useNativeButton = nativeButton ?? (render === undefined);
  return (
    <BaseCheckbox.Root
      ref={ref}
      data-slot="checkbox"
      indeterminate={indeterminate}
      render={render ?? <button type="button" />}
      nativeButton={useNativeButton}
      className={cn(
        'group/checkbox peer relative inline-flex size-6 shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0',
        'cursor-pointer',
        'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring',
        'data-[disabled]:cursor-default',
        className,
      )}
      {...props}
    >
      <span
        data-slot="checkbox-control"
        aria-hidden="true"
        className={cn(
          'inline-flex size-4 items-center justify-center rounded-sm border border-input bg-raised text-primary-foreground transition-colors',
          'group-[:hover:not([data-disabled]):not([data-checked]):not([data-indeterminate])]/checkbox:border-border-control-hover',
          'group-[&[data-checked]:not([data-disabled])]/checkbox:border-brand-emphasis group-[&[data-checked]:not([data-disabled])]/checkbox:bg-brand-emphasis group-[&[data-checked]:not([data-disabled])]/checkbox:text-primary-foreground',
          'group-[&[data-indeterminate]:not([data-disabled])]/checkbox:border-brand-emphasis group-[&[data-indeterminate]:not([data-disabled])]/checkbox:bg-brand-emphasis group-[&[data-indeterminate]:not([data-disabled])]/checkbox:text-primary-foreground',
          'group-[&[aria-invalid=true]:not([data-disabled])]/checkbox:border-danger group-[&[data-invalid]:not([data-disabled])]/checkbox:border-danger',
          'group-data-[disabled]/checkbox:border-dashed group-data-[disabled]/checkbox:border-border-disabled group-data-[disabled]/checkbox:bg-disabled-surface group-data-[disabled]/checkbox:text-disabled-foreground',
        )}
      >
        <BaseCheckbox.Indicator
          data-slot="checkbox-indicator"
          className="flex items-center justify-center text-current"
        >
          {indeterminate
            ? <Minus aria-hidden="true" className="size-3 stroke-[2.5]" />
            : <Check aria-hidden="true" className="size-3 stroke-[2.5]" />}
        </BaseCheckbox.Indicator>
      </span>
    </BaseCheckbox.Root>
  );
}
