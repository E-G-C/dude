import React, { useEffect, useId, useRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useAnnounce } from './live-announcer.jsx';

const INTENT_META = Object.freeze({
  info: Object.freeze({ Icon: Info, iconClass: 'text-info' }),
  success: Object.freeze({ Icon: CheckCircle2, iconClass: 'text-success' }),
  warning: Object.freeze({ Icon: AlertTriangle, iconClass: 'text-attention' }),
  error: Object.freeze({ Icon: AlertCircle, iconClass: 'text-danger' }),
});

export function NoticeTitle({ className, ref, ...props }) {
  return (
    <span
      ref={ref}
      data-slot="notice-title"
      data-dude-notice-title=""
      className={cn('font-semibold text-foreground me-1.5', className)}
      {...props}
    />
  );
}

export function NoticeBody({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="notice-body"
      data-dude-notice-body=""
      className={cn('dude-notice-body', className)}
      {...props}
    />
  );
}

export function NoticeActions({ className, ref, ...props }) {
  return (
    <div
      ref={ref}
      data-slot="notice-actions"
      data-dude-notice-actions=""
      className={cn('dude-notice-actions', className)}
      {...props}
    />
  );
}

export function Notice({
  intent = 'info',
  title,
  titleId,
  icon,
  children,
  actions,
  actionsClassName,
  focusRef,
  className,
  narrow = false,
  role = 'group',
  politeness,
  tabIndex,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ref,
  ...props
}) {
  const autoTitleId = useId();
  const bodyRef = useRef(null);
  const lastAnnounced = useRef('');
  const { announce } = useAnnounce();
  const safeIntent = INTENT_META[intent] ? intent : 'info';
  const { Icon, iconClass } = INTENT_META[safeIntent];
  const resolvedTitleId = titleId ?? (title ? autoTitleId : undefined);
  const resolvedLabelledBy = ariaLabelledBy ?? (!ariaLabel && resolvedTitleId ? resolvedTitleId : undefined);
  const resolvedPoliteness = politeness ?? (safeIntent === 'error' || safeIntent === 'warning' ? 'assertive' : 'polite');
  const resolvedRef = focusRef ?? ref;
  const resolvedTabIndex = tabIndex !== undefined ? tabIndex : (focusRef ? -1 : undefined);

  useEffect(() => {
    const text = bodyRef.current?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (!text) return;
    const key = `${resolvedPoliteness}:${text}`;
    if (key === lastAnnounced.current) return;
    lastAnnounced.current = key;
    announce(text, { politeness: resolvedPoliteness });
  });

  return (
    <div
      ref={resolvedRef}
      data-slot="notice"
      data-dude-notice=""
      data-intent={safeIntent}
      role={role || undefined}
      aria-label={ariaLabel}
      aria-labelledby={resolvedLabelledBy}
      tabIndex={resolvedTabIndex}
      className={cn('dude-notice', narrow && 'dude-notice-narrow', className)}
      {...props}
    >
      <span className={cn('dude-notice-icon', !icon && iconClass)} aria-hidden="true">
        {icon ?? <Icon className="size-4" />}
      </span>
      <NoticeBody ref={bodyRef}>
        {title && <NoticeTitle id={resolvedTitleId}>{title}</NoticeTitle>}
        {children}
      </NoticeBody>
      {actions && <NoticeActions className={actionsClassName}>{actions}</NoticeActions>}
    </div>
  );
}
