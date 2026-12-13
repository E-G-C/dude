import React from 'react';
import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cn } from '../../lib/utils.js';

const BASE_CLASSES = [
  'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5',
  'min-h-5 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] font-medium',
  '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-3',
].join(' ');

const VARIANT_CLASSES = Object.freeze({
  default: 'border-border bg-sunken text-foreground',
  secondary: 'border-border bg-nav text-muted-foreground',
  outline: 'border-border-control bg-transparent text-foreground',
  brand: 'border-brand-emphasis bg-brand-subtle text-brand',
  success: 'border-success bg-success-subtle text-success',
  warning: 'border-attention bg-attention-subtle text-attention',
  destructive: 'border-danger bg-danger-subtle text-danger',
  info: 'border-info bg-info-subtle text-info',
});

export function badgeVariants({ variant = 'default', className } = {}) {
  return cn(BASE_CLASSES, VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.default, className);
}

export function Badge({ variant = 'default', className, render, ref, ...props }) {
  return useRender({
    defaultTagName: 'span',
    render,
    ref,
    props: mergeProps(
      {
        'data-slot': 'badge',
        'data-variant': variant,
        className: badgeVariants({ variant, className }),
      },
      props,
    ),
  });
}
