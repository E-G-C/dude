import React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { cn } from '../../lib/utils.js';

const BASE_CLASSES = [
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border',
  'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] font-medium',
  'cursor-pointer select-none transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  'disabled:cursor-default disabled:border-dashed disabled:border-border-disabled disabled:bg-disabled-surface disabled:text-disabled-foreground disabled:font-medium',
  'aria-[disabled=true]:cursor-default aria-[disabled=true]:border-dashed aria-[disabled=true]:border-border-disabled aria-[disabled=true]:bg-disabled-surface aria-[disabled=true]:text-disabled-foreground aria-[disabled=true]:font-medium',
  'data-[disabled]:cursor-default data-[disabled]:border-dashed data-[disabled]:border-border-disabled data-[disabled]:bg-disabled-surface data-[disabled]:text-disabled-foreground data-[disabled]:font-medium',
  '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
  '[&>[data-icon=inline-start]]:-ms-0.5 [&>[data-icon=inline-end]]:-me-0.5',
].join(' ');

const VARIANT_CLASSES = Object.freeze({
  default: [
    'border-brand-emphasis bg-brand-emphasis text-primary-foreground font-semibold',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-brand-hover hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-brand-hover',
    'active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-brand-pressed active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-brand-pressed',
  ].join(' '),
  secondary: [
    'border-border-control bg-raised text-foreground',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-border-control-hover hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-hover',
    'active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-border-control-pressed active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-pressed',
  ].join(' '),
  outline: [
    'border-border-control bg-raised text-foreground',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-border-control-hover hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-hover',
    'active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-border-control-pressed active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-pressed',
  ].join(' '),
  ghost: [
    'border-transparent bg-transparent text-foreground',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-hover active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-pressed',
    'disabled:border-transparent disabled:bg-transparent aria-[disabled=true]:border-transparent aria-[disabled=true]:bg-transparent data-[disabled]:border-transparent data-[disabled]:bg-transparent',
  ].join(' '),
  subtle: [
    'border-transparent bg-transparent text-foreground',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-hover active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-pressed',
    'disabled:border-transparent disabled:bg-transparent aria-[disabled=true]:border-transparent aria-[disabled=true]:bg-transparent data-[disabled]:border-transparent data-[disabled]:bg-transparent',
  ].join(' '),
  destructive: [
    'border-danger bg-raised text-danger',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-danger-subtle active:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:bg-pressed',
  ].join(' '),
  link: [
    'min-h-6 border-transparent bg-transparent px-0 py-0 text-link underline underline-offset-2 decoration-1',
    'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:decoration-2',
    'disabled:border-transparent disabled:bg-transparent disabled:no-underline',
    'aria-[disabled=true]:border-transparent aria-[disabled=true]:bg-transparent aria-[disabled=true]:no-underline',
    'data-[disabled]:border-transparent data-[disabled]:bg-transparent data-[disabled]:no-underline',
  ].join(' '),
});

const SIZE_CLASSES = Object.freeze({
  default: 'min-h-[var(--d-ctrl-h,32px)] px-3 py-1',
  sm: 'min-h-7 px-2.5 py-0.5 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)]',
  xs: 'min-h-6 px-2 py-0.5 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)]',
  lg: 'min-h-9 px-4 py-1.5',
  icon: 'size-[var(--d-ctrl-h,32px)] min-h-6 min-w-6 p-0',
  'icon-sm': 'size-7 min-h-6 min-w-6 p-0',
  'icon-xs': 'size-6 min-h-6 min-w-6 p-0',
});

export function buttonVariants({ variant = 'secondary', size = 'default', className } = {}) {
  return cn(
    BASE_CLASSES,
    SIZE_CLASSES[size] ?? SIZE_CLASSES.default,
    VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.secondary,
    className,
  );
}

export function Button({
  variant = 'secondary',
  size = 'default',
  className,
  render,
  nativeButton,
  type,
  focusableWhenDisabled,
  ref,
  ...props
}) {
  const buttonType = !render && type === undefined ? 'button' : type;
  return (
    <BaseButton
      ref={ref}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      render={render}
      nativeButton={nativeButton}
      type={buttonType}
      focusableWhenDisabled={props.disabled ? focusableWhenDisabled : undefined}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
