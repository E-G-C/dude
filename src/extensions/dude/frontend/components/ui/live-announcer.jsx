import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const DEFAULT_CONTEXT = Object.freeze({ announce: () => {} });
const LiveAnnouncerContext = createContext(DEFAULT_CONTEXT);

/**
 * Accessible live-region announcer replacing Fluent's AriaLiveAnnouncer /
 * AnnounceProvider. Uses alternating polite and assertive slots so repeated
 * identical messages are still reliably spoken by assistive technologies.
 * Pass an explicit `value` (for example `{ announce: () => {} }`) to override
 * or silence announcements inside a nested subtree without mounting extra
 * live regions.
 */
export function LiveAnnouncerProvider({ children, value }) {
  const [polite, setPolite] = useState(['', '']);
  const [assertive, setAssertive] = useState(['', '']);
  const politeIndex = useRef(0);
  const assertiveIndex = useRef(0);

  const announce = useCallback((message, options = {}) => {
    const text = typeof message === 'string' ? message.trim() : '';
    if (!text) return;
    const politeness = typeof options === 'string'
      ? options
      : options?.politeness === 'assertive' || options?.assertive === true
        ? 'assertive'
        : 'polite';
    if (typeof document !== 'undefined' && typeof document.ariaNotify === 'function') {
      try {
        document.ariaNotify(text, { priority: politeness === 'assertive' ? 'high' : 'normal' });
        return;
      } catch {
        // Fall through to the mounted DOM live regions if the host blocks ariaNotify.
      }
    }
    if (politeness === 'assertive') {
      const nextSlot = assertiveIndex.current ^ 1;
      assertiveIndex.current = nextSlot;
      setAssertive(nextSlot === 0 ? [text, ''] : ['', text]);
    } else {
      const nextSlot = politeIndex.current ^ 1;
      politeIndex.current = nextSlot;
      setPolite(nextSlot === 0 ? [text, ''] : ['', text]);
    }
  }, []);

  const internalValue = useMemo(() => ({ announce }), [announce]);

  if (value !== undefined) {
    return (
      <LiveAnnouncerContext.Provider value={value}>
        {children}
      </LiveAnnouncerContext.Provider>
    );
  }

  return (
    <LiveAnnouncerContext.Provider value={internalValue}>
      {children}
      <div className="sr-only" data-dude-live-announcer="">
        <div role="status" aria-live="polite" aria-atomic="true" data-dude-live-polite="0">{polite[0]}</div>
        <div role="status" aria-live="polite" aria-atomic="true" data-dude-live-polite="1">{polite[1]}</div>
        <div role="alert" aria-live="assertive" aria-atomic="true" data-dude-live-assertive="0">{assertive[0]}</div>
        <div role="alert" aria-live="assertive" aria-atomic="true" data-dude-live-assertive="1">{assertive[1]}</div>
      </div>
    </LiveAnnouncerContext.Provider>
  );
}

export function useAnnounce() {
  return useContext(LiveAnnouncerContext);
}
