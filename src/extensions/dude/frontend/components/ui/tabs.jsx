import React, { createContext, useContext } from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cn } from '../../lib/utils.js';

const TabsListContext = createContext('line');

export function Tabs({ className, orientation = 'horizontal', ref, ...props }) {
  return (
    <BaseTabs.Root
      ref={ref}
      data-slot="tabs"
      orientation={orientation}
      className={cn(
        'flex min-w-0',
        orientation === 'vertical' ? 'flex-row gap-3' : 'flex-col gap-2',
        className,
      )}
      {...props}
    />
  );
}

export function TabsList({ variant = 'line', className, ref, ...props }) {
  return (
    <TabsListContext.Provider value={variant}>
      <BaseTabs.List
        ref={ref}
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(
          'relative flex min-w-0',
          variant === 'nav'
            ? 'flex-col items-stretch gap-px w-full p-0 border-b-0'
            : variant === 'segmented'
              ? 'inline-flex flex-wrap items-center gap-0 rounded-lg border border-border bg-raised p-0.5'
              : 'flex-wrap items-center gap-0.5 border-b border-border',
          variant !== 'nav'
            && 'data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-[orientation=vertical]:border-b-0',
          className,
        )}
        {...props}
      />
    </TabsListContext.Provider>
  );
}

export function TabsTrigger({ className, ref, ...props }) {
  const variant = useContext(TabsListContext);
  return (
    <BaseTabs.Tab
      ref={ref}
      data-slot="tabs-trigger"
      className={cn(
        'relative inline-flex shrink-0 items-center',
        'text-[length:var(--dude-text-300,14px)] leading-[var(--dude-leading-300,20px)]',
        'cursor-pointer select-none transition-colors',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        'hover:not-data-[disabled]:bg-hover hover:not-data-[disabled]:text-foreground',
        'data-[disabled]:cursor-default data-[disabled]:text-disabled-foreground',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
        variant === 'nav'
          ? 'dude-nav-row w-full min-w-0 min-h-[var(--d-row-h,36px)] justify-start gap-2 rounded-md border-0 py-1 ps-2.5 pe-2 text-start text-foreground font-normal aria-[current=page]:bg-selected aria-[current=page]:font-semibold data-[active]:bg-selected data-[active]:font-semibold'
          : variant === 'segmented'
            ? 'min-h-6 justify-center gap-1.5 whitespace-nowrap rounded-md border-0 px-2.5 py-0.5 text-muted-foreground data-[active]:bg-selected data-[active]:font-semibold data-[active]:text-foreground'
            : 'min-h-[var(--d-ctrl-h,32px)] justify-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-3 py-1 -mb-px text-muted-foreground data-[active]:border-brand data-[active]:font-semibold data-[active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ref, ...props }) {
  return (
    <BaseTabs.Panel
      ref={ref}
      data-slot="tabs-content"
      className={cn(
        'min-w-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        className,
      )}
      {...props}
    />
  );
}

export function TabsIndicator({ className, ref, ...props }) {
  return (
    <BaseTabs.Indicator
      ref={ref}
      data-slot="tabs-indicator"
      className={cn('pointer-events-none', className)}
      {...props}
    />
  );
}
