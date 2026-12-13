import React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { buttonVariants } from './button.jsx';

export function Dialog(props) {
  return <BaseDialog.Root data-slot="dialog" {...props} />;
}

export function DialogTrigger({ render, ...props }) {
  return <BaseDialog.Trigger data-slot="dialog-trigger" render={render} {...props} />;
}

export function DialogPortal(props) {
  return <BaseDialog.Portal data-slot="dialog-portal" {...props} />;
}

export function DialogClose({ render, ...props }) {
  return <BaseDialog.Close data-slot="dialog-close" render={render} {...props} />;
}

export function DialogBackdrop({ className, ref, ...props }) {
  return (
    <BaseDialog.Backdrop
      ref={ref}
      data-slot="dialog-backdrop"
      className={cn('fixed inset-0 z-50 bg-scrim', className)}
      {...props}
    />
  );
}

export function DialogContent({
  className,
  children,
  showCloseButton = false,
  container,
  backdropClassName,
  viewportClassName,
  ref,
  ...props
}) {
  return (
    <BaseDialog.Portal container={container}>
      <DialogBackdrop className={backdropClassName} />
      <BaseDialog.Viewport
        data-slot="dialog-viewport"
        className={cn(
          'fixed inset-0 z-50 flex items-center justify-center p-3 overflow-y-auto',
          viewportClassName,
        )}
      >
        <BaseDialog.Popup
          ref={ref}
          data-slot="dialog-content"
          className={cn(
            'relative flex flex-col w-[min(560px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-hidden',
            'rounded-lg border border-border-control bg-popover text-popover-foreground shadow-overlay',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className,
          )}
          {...props}
        >
          {children}
          {showCloseButton && (
            <BaseDialog.Close
              data-slot="dialog-close"
              aria-label="Close"
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
                'absolute top-2.5 end-2.5',
              )}
            >
              <X aria-hidden="true" />
            </BaseDialog.Close>
          )}
        </BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

export function DialogHeader({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="dialog-header"
      className={cn(
        'flex items-start justify-between gap-2 shrink-0 border-b border-border px-4 py-3',
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({ className, ref, ...props }) {
  return (
    <BaseDialog.Title
      ref={ref}
      data-slot="dialog-title"
      className={cn(
        'm-0 min-w-0 flex-1 text-[length:var(--dude-text-400,16px)] leading-[var(--dude-leading-400,22px)] font-semibold text-foreground break-words',
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({ className, ref, ...props }) {
  return (
    <BaseDialog.Description
      ref={ref}
      data-slot="dialog-description"
      className={cn(
        'm-0 text-[length:var(--dude-text-200,12px)] leading-[var(--dude-leading-200,16px)] text-muted-foreground break-words',
        className,
      )}
      {...props}
    />
  );
}

export function DialogBody({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="dialog-body"
      className={cn(
        'flex flex-1 min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-3',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        className,
      )}
      {...props}
    />
  );
}

export function DialogFooter({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="dialog-footer"
      className={cn(
        'flex flex-wrap shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-2.5',
        className,
      )}
      {...props}
    />
  );
}

/* Side-anchored Sheet / Drawer overlay variants (for <1080px drawers & Review drawer) */

export function Sheet(props) {
  return <BaseDialog.Root data-slot="sheet" {...props} />;
}

export function SheetTrigger({ render, ...props }) {
  return <BaseDialog.Trigger data-slot="sheet-trigger" render={render} {...props} />;
}

export function SheetClose({ render, ...props }) {
  return <BaseDialog.Close data-slot="sheet-close" render={render} {...props} />;
}

export function SheetContent({
  side = 'right',
  size = 'default',
  className,
  children,
  showCloseButton = false,
  container,
  backdropClassName,
  ref,
  ...props
}) {
  const isLeft = side === 'left';
  return (
    <BaseDialog.Portal container={container}>
      <DialogBackdrop className={backdropClassName} />
      <BaseDialog.Viewport
        data-slot="sheet-viewport"
        className="fixed inset-0 z-50 overflow-hidden"
      >
        <BaseDialog.Popup
          ref={ref}
          data-slot="sheet-content"
          data-side={side}
          className={cn(
            'fixed inset-y-0 z-50 flex flex-col overflow-hidden text-foreground shadow-overlay',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
            isLeft
              ? 'start-0 border-e border-border bg-nav'
              : 'end-0 border-s border-border bg-surface',
            size === 'wide'
              ? 'w-[min(440px,100vw)] max-w-[100vw]'
              : isLeft
                ? 'w-[min(280px,calc(100vw-40px))]'
                : 'w-[min(380px,calc(100vw-40px))]',
            className,
          )}
          {...props}
        >
          {children}
          {showCloseButton && (
            <BaseDialog.Close
              data-slot="sheet-close"
              aria-label="Close"
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
                'absolute top-2.5 end-2.5',
              )}
            >
              <X aria-hidden="true" />
            </BaseDialog.Close>
          )}
        </BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

export const SheetHeader = DialogHeader;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;
export const SheetBody = DialogBody;
export const SheetFooter = DialogFooter;

export const Drawer = Sheet;
export const DrawerTrigger = SheetTrigger;
export const DrawerClose = SheetClose;
export const DrawerContent = SheetContent;
export const DrawerHeader = SheetHeader;
export const DrawerTitle = SheetTitle;
export const DrawerDescription = SheetDescription;
export const DrawerBody = SheetBody;
export const DrawerFooter = SheetFooter;
