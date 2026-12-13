import React from 'react';
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { cn } from '../../lib/utils.js';

export function Switch({
  className,
  disabled = false,
  focusableWhenDisabled = false,
  onCheckedChange,
  onClick,
  onKeyDown,
  onKeyUp,
  ref,
  ...props
}) {
  const isFocusableDisabled = Boolean(disabled && focusableWhenDisabled);
  const focusableDisabledRootProps = isFocusableDisabled
    ? { 'aria-disabled': 'true', 'data-disabled': '' }
    : {};
  const focusableDisabledThumbProps = isFocusableDisabled
    ? { 'data-disabled': '' }
    : {};

  function handleCheckedChange(nextChecked, eventDetails) {
    if (isFocusableDisabled) {
      eventDetails?.cancel?.();
      return;
    }
    onCheckedChange?.(nextChecked, eventDetails);
  }

  function handleClick(event) {
    if (isFocusableDisabled) {
      event.preventDefault();
      event.preventBaseUIHandler?.();
      return;
    }
    onClick?.(event);
  }

  function handleKeyDown(event) {
    if (isFocusableDisabled && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault();
      event.preventBaseUIHandler?.();
      return;
    }
    onKeyDown?.(event);
  }

  function handleKeyUp(event) {
    if (isFocusableDisabled && event.key === ' ') {
      event.preventDefault();
      event.preventBaseUIHandler?.();
      return;
    }
    onKeyUp?.(event);
  }

  return (
    <BaseSwitch.Root
      ref={ref}
      data-slot="switch"
      disabled={isFocusableDisabled ? false : disabled}
      onCheckedChange={handleCheckedChange}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      className={cn(
        'group/switch peer relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-input bg-raised p-[3px]',
        'cursor-pointer transition-colors',
        'hover:not-data-[disabled]:not-aria-[disabled=true]:not-data-[checked]:border-border-control-hover',
        'data-[checked]:not-data-[disabled]:not-aria-[disabled=true]:border-brand-emphasis data-[checked]:not-data-[disabled]:not-aria-[disabled=true]:bg-brand-emphasis',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'data-[disabled]:cursor-default data-[disabled]:border-dashed data-[disabled]:border-border-disabled data-[disabled]:bg-disabled-surface',
        'aria-[disabled=true]:cursor-default aria-[disabled=true]:border-dashed aria-[disabled=true]:border-border-disabled aria-[disabled=true]:bg-disabled-surface',
        className,
      )}
      {...props}
      {...focusableDisabledRootProps}
    >
      <BaseSwitch.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-4 rounded-full bg-border-control transition-transform',
          'data-[checked]:translate-x-4 rtl:data-[checked]:-translate-x-4',
          'group-[&[data-checked]:not([data-disabled]):not([aria-disabled=true])]/switch:bg-primary-foreground',
          'data-[disabled]:bg-disabled-foreground group-[:where([data-disabled],[aria-disabled=true])]/switch:bg-disabled-foreground',
        )}
        {...focusableDisabledThumbProps}
      />
    </BaseSwitch.Root>
  );
}
