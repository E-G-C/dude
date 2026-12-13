import React from 'react';
import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function Accordion({ className, ref, ...props }) {
  return (
    <BaseAccordion.Root
      ref={ref}
      data-slot="accordion"
      className={cn('flex flex-col min-w-0', className)}
      {...props}
    />
  );
}

export function AccordionItem({ className, ref, ...props }) {
  return (
    <BaseAccordion.Item
      ref={ref}
      data-slot="accordion-item"
      className={cn('border-b border-border min-w-0', className)}
      {...props}
    />
  );
}

export function AccordionTrigger({ className, children, ref, ...props }) {
  return (
    <BaseAccordion.Header data-slot="accordion-header" className="m-0 flex min-w-0">
      <BaseAccordion.Trigger
        ref={ref}
        data-slot="accordion-trigger"
        className={cn(
          'group flex flex-1 min-w-0 min-h-[var(--d-row-h,36px)] items-center justify-between gap-2 py-1.5 px-2 text-start',
          'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] font-semibold text-foreground',
          'bg-transparent border-0 cursor-pointer break-words transition-colors',
          'hover:not-data-[disabled]:bg-hover',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
          'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
          className,
        )}
        {...props}
      >
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-data-[panel-open]:rotate-180"
        />
      </BaseAccordion.Trigger>
    </BaseAccordion.Header>
  );
}

export function AccordionContent({ className, children, ref, ...props }) {
  return (
    <BaseAccordion.Panel
      ref={ref}
      data-slot="accordion-content"
      className={cn(
        'overflow-hidden text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)] text-foreground',
        className,
      )}
      {...props}
    >
      <div className="px-2 pt-1 pb-3">{children}</div>
    </BaseAccordion.Panel>
  );
}
