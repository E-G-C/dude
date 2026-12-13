import React from 'react';
import { cn } from '../../lib/utils.js';

export function Card({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card"
      className={cn(
        'flex flex-col gap-3 rounded-md border border-border bg-card text-card-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-header"
      className={cn(
        'grid auto-rows-min grid-rows-[auto_auto] items-start gap-1 px-3.5 pt-3 has-data-[slot=card-action]:grid-cols-[1fr_auto]',
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-title"
      className={cn(
        'text-[length:var(--dude-text-400,16px)] leading-[var(--dude-leading-400,22px)] font-semibold break-words',
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-description"
      className={cn(
        'text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground break-words',
        className,
      )}
      {...props}
    />
  );
}

export function CardAction({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-action"
      className={cn('col-start-2 row-span-2 row-start-1 self-start justify-self-end', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-content"
      className={cn('px-3.5 pb-3 [&:not(:first-child)]:pt-0 [&:first-child]:pt-3', className)}
      {...props}
    />
  );
}

export function CardFooter({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="card-footer"
      className={cn(
        'flex flex-wrap items-center gap-2 border-t border-border-muted px-3.5 py-2.5',
        className,
      )}
      {...props}
    />
  );
}
