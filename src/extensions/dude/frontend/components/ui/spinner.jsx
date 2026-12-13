import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils.js';

const SIZE_CLASSES = Object.freeze({
  xs: 'size-3.5',
  sm: 'size-4',
  default: 'size-4',
  md: 'size-5',
  lg: 'size-6',
});

export function Spinner({
  size = 'default',
  label,
  labelPosition = 'after',
  labelClassName,
  className,
  role = 'progressbar',
  'data-icon': dataIcon,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
  ref,
  ...props
}) {
  const iconClass = cn(
    'shrink-0 animate-spin text-current',
    SIZE_CLASSES[size] ?? SIZE_CLASSES.default,
    !label && className,
  );

  if (label) {
    return (
      <span
        ref={ref}
        data-slot="spinner"
        role={role}
        aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
        className={cn(
          'inline-flex items-center gap-1.5 text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-muted-foreground',
          labelPosition === 'before' && 'flex-row-reverse',
          className,
        )}
        {...props}
      >
        <Loader2 aria-hidden="true" className={iconClass} />
        <span className={labelPosition === 'hidden' ? 'sr-only' : labelClassName}>{label}</span>
      </span>
    );
  }

  const hidden = Boolean(dataIcon) || ariaHidden === true || ariaHidden === 'true';

  return (
    <Loader2
      ref={ref}
      data-slot="spinner"
      data-icon={dataIcon}
      role={hidden ? undefined : role}
      aria-label={hidden ? undefined : (ariaLabel ?? 'Loading')}
      aria-hidden={hidden ? 'true' : undefined}
      className={iconClass}
      {...props}
    />
  );
}
