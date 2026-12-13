import React from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { Fieldset as BaseFieldset } from '@base-ui/react/fieldset';
import { cn } from '../../lib/utils.js';

export function FieldGroup({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="field-group"
      className={cn('flex flex-col gap-3 min-w-0', className)}
      {...props}
    />
  );
}

export function Field({ orientation = 'vertical', className, ref, ...props }) {
  return (
    <BaseField.Root
      ref={ref}
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        'group/field flex min-w-0 gap-1.5',
        orientation === 'horizontal' ? 'flex-row flex-wrap items-center gap-2' : 'flex-col',
        'data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function FieldLabel({ className, ref, ...props }) {
  return (
    <BaseField.Label
      ref={ref}
      data-slot="field-label"
      className={cn(
        'inline-flex items-center gap-1 text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] font-semibold text-foreground break-words',
        'group-data-[disabled]/field:text-disabled-foreground',
        'group-data-[invalid]/field:text-danger',
        className,
      )}
      {...props}
    />
  );
}

export function FieldTitle({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="field-title"
      className={cn(
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] font-semibold text-foreground break-words',
        'group-data-[disabled]/field:text-disabled-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function FieldDescription({ className, ref, ...props }) {
  return (
    <BaseField.Description
      ref={ref}
      data-slot="field-description"
      className={cn(
        'text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground break-words',
        className,
      )}
      {...props}
    />
  );
}

export function FieldError({ className, match = true, children, ref, ...props }) {
  if (!children && match === true) return null;
  return (
    <BaseField.Error
      ref={ref}
      data-slot="field-error"
      role="alert"
      match={match}
      className={cn(
        'text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-danger break-words',
        className,
      )}
      {...props}
    >
      {children}
    </BaseField.Error>
  );
}

export function FieldControl({ className, ref, ...props }) {
  return (
    <BaseField.Control
      ref={ref}
      data-slot="field-control"
      className={cn('min-w-0', className)}
      {...props}
    />
  );
}

export function FieldSet({ className, ref, ...props }) {
  return (
    <BaseFieldset.Root
      ref={ref}
      data-slot="fieldset"
      className={cn('flex flex-col gap-2.5 min-w-0 border-0 p-0 m-0', className)}
      {...props}
    />
  );
}

export function FieldLegend({ variant = 'legend', className, ref, ...props }) {
  return (
    <BaseFieldset.Legend
      ref={ref}
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        'font-semibold text-foreground break-words',
        variant === 'label'
          ? 'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)]'
          : 'text-[length:var(--dude-text-400,16px)] leading-[var(--dude-leading-400,22px)]',
        className,
      )}
      {...props}
    />
  );
}
