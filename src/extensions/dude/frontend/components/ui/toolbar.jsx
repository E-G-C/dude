import React from 'react';
import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { cn } from '../../lib/utils.js';
import { buttonVariants } from './button.jsx';

export function Toolbar({ orientation = 'horizontal', className, ref, ...props }) {
  return (
    <BaseToolbar.Root
      ref={ref}
      data-slot="toolbar"
      orientation={orientation}
      className={cn(
        'flex min-w-0 items-center gap-1',
        orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap',
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarGroup({ className, ref, ...props }) {
  return (
    <BaseToolbar.Group
      ref={ref}
      data-slot="toolbar-group"
      className={cn('flex items-center gap-1', className)}
      {...props}
    />
  );
}

export function ToolbarButton({
  variant = 'ghost',
  size = 'default',
  pressed,
  focusableWhenDisabled = false,
  className,
  render,
  nativeButton,
  type,
  ref,
  ...props
}) {
  const buttonType = !render && type === undefined ? 'button' : type;
  const isPressed = pressed === true;
  return (
    <BaseToolbar.Button
      ref={ref}
      data-slot="toolbar-button"
      data-variant={variant}
      data-size={size}
      render={render}
      nativeButton={nativeButton}
      type={buttonType}
      focusableWhenDisabled={props.disabled ? focusableWhenDisabled : false}
      aria-pressed={pressed === undefined ? undefined : isPressed}
      className={cn(
        buttonVariants({ variant, size }),
        isPressed && 'bg-selected text-foreground font-semibold',
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarToggleButton({ pressed = false, ...props }) {
  return <ToolbarButton pressed={Boolean(pressed)} {...props} />;
}

export function ToolbarLink({ className, ref, ...props }) {
  return (
    <BaseToolbar.Link
      ref={ref}
      data-slot="toolbar-link"
      className={cn(
        'inline-flex min-h-6 items-center text-link underline underline-offset-2 decoration-1',
        'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:decoration-2',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'aria-[disabled=true]:cursor-default aria-[disabled=true]:text-disabled-foreground aria-[disabled=true]:no-underline',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground data-[disabled]:no-underline',
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarSeparator({ className, ref, ...props }) {
  return (
    <BaseToolbar.Separator
      ref={ref}
      data-slot="toolbar-separator"
      className={cn(
        'shrink-0 bg-border',
        'data-[orientation=horizontal]:my-0.5 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-5',
        'data-[orientation=vertical]:mx-0.5 data-[orientation=vertical]:h-5 data-[orientation=vertical]:w-px',
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarInput({ className, ref, ...props }) {
  return (
    <BaseToolbar.Input
      ref={ref}
      data-slot="toolbar-input"
      className={cn(
        'min-h-[var(--d-ctrl-h,32px)] min-w-0 rounded-md border border-input bg-raised px-2.5 py-1',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        'hover:not-disabled:not-aria-[disabled=true]:not-data-[disabled]:border-border-control-hover',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'disabled:cursor-default disabled:border-dashed disabled:border-border-disabled disabled:bg-disabled-surface disabled:text-disabled-foreground',
        'aria-[disabled=true]:cursor-default aria-[disabled=true]:border-dashed aria-[disabled=true]:border-border-disabled aria-[disabled=true]:bg-disabled-surface aria-[disabled=true]:text-disabled-foreground',
        'data-[disabled]:cursor-default data-[disabled]:border-dashed data-[disabled]:border-border-disabled data-[disabled]:bg-disabled-surface data-[disabled]:text-disabled-foreground',
        className,
      )}
      {...props}
    />
  );
}
