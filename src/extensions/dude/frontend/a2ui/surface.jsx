import React, { Component, Fragment, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  A2UI_LIMITS,
  a2uiText,
  evaluateA2uiChecks,
  expandA2uiSurface,
  getA2uiPath,
  getPointer,
  parseA2uiSurface,
  resolveDynamic,
  setPointer,
} from '../../lib/a2ui.mjs';
import { cn } from '../lib/utils.js';
import { DEFAULT_A2UI_RENDERER_REGISTRY, DegradedNote } from './catalog.jsx';

/** @param {Record<string, any> | undefined} map @param {string | undefined} key */
const own = (map, key) => (map && key && Object.hasOwn(map, key) ? map[key] : undefined);

/** The renderer of `node`, or nothing for a part that Canvas leaves out or doesn't know. */
function resolveRenderer(node, registry, surfaceCatalogId) {
  if (node.degraded === true) return undefined;
  const explicit = node['@catalogId'];
  const special = own(own(registry.catalogs, explicit ?? surfaceCatalogId)?.components, node.component);
  if (special || (explicit !== undefined && explicit !== registry.protocolRegistry.catalogId)) return special;
  return own(registry.components, node.component);
}

class A2uiErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, surfaceKey: props.surfaceKey };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.surfaceKey !== state.surfaceKey) {
      return { failed: false, surfaceKey: props.surfaceKey };
    }
    return null;
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}

/**
 * Surface-agnostic reusable A2UI v1.0 host for internal Dude Canvas views.
 * Zero Inbox transport or receipt dependencies (`SC-004`).
 */
export function A2uiSurface({
  surface,
  dataModel,
  onChange,
  onAction,
  registry = DEFAULT_A2UI_RENDERER_REGISTRY,
  disabled = false,
  showValidation = false,
  errorsByComponentId,
  maxStringBytes = A2UI_LIMITS.maxStringLength,
  maxPayloadBytes,
  surfaceContext,
  fallback = null,
  className,
}) {
  const uid = useId();
  // Someone pressed a button that its own rules block, so the fields say what is missing. That ends once the form is sent.
  const [attempted, setAttempted] = useState(false);
  useEffect(() => { if (disabled) setAttempted(false); }, [disabled]);
  const activeRegistry = registry && registry.components && registry.protocolRegistry
    ? registry
    : DEFAULT_A2UI_RENDERER_REGISTRY;
  const { protocolRegistry } = activeRegistry;

  const effectiveMaxPayloadBytes = maxPayloadBytes !== undefined
    ? maxPayloadBytes
    : (maxStringBytes > A2UI_LIMITS.maxStringLength
      ? Math.max(A2UI_LIMITS.maxPayloadBytes, maxStringBytes + A2UI_LIMITS.maxPayloadBytes)
      : A2UI_LIMITS.maxPayloadBytes);

  const parsed = useMemo(() => {
    try {
      return parseA2uiSurface(surface, {
        registry: protocolRegistry,
        allowPartialDegradation: true,
        maxPayloadBytes: effectiveMaxPayloadBytes,
        maxStringBytes,
      });
    } catch {
      return null;
    }
  }, [surface, protocolRegistry, effectiveMaxPayloadBytes, maxStringBytes]);

  const model = useMemo(() => {
    if (dataModel && typeof dataModel === 'object' && !Array.isArray(dataModel)) {
      return dataModel;
    }
    return parsed ? parsed.initialDataModel : {};
  }, [dataModel, parsed]);

  // Lists follow the data, so this runs again after every change. It fails when the data makes the surface too large.
  const shown = useMemo(() => {
    try {
      return expandA2uiSurface(parsed, model, protocolRegistry);
    } catch {
      return null;
    }
  }, [parsed, model, protocolRegistry]);

  // The rules of a button block it from the start. Messages on fields wait for an attempt to send.
  const messages = useMemo(() => {
    const merged = Object.create(null);
    try {
      const failed = Object.entries(evaluateA2uiChecks(shown, model, protocolRegistry, { maxStringBytes }).errorsByComponentId)
        .filter(([id]) => showValidation || attempted || shown.componentsById[id].component === 'Button');
      // A message about the whole form is on `root`. If that is a button, only its own rules block it, and `failed` has them.
      const given = Object.entries(errorsByComponentId ?? {})
        .filter(([id]) => shown.componentsById[id]?.component !== 'Button');
      for (const [id, list] of [...failed, ...given]) {
        merged[id] = [...new Set([...(merged[id] ?? []), ...list])];
      }
    } catch {
      // Without a surface, there is nothing to check.
    }
    return merged;
  }, [shown, model, protocolRegistry, maxStringBytes, showValidation, attempted, errorsByComponentId]);

  const resolve = useCallback(
    (expr, catalogId) => {
      try {
        return resolveDynamic(expr, model, protocolRegistry, 0, catalogId ?? shown?.catalogId);
      } catch {
        return undefined;
      }
    },
    [model, protocolRegistry, shown?.catalogId],
  );

  const getValue = useCallback(
    (binding) => {
      const ptr = getA2uiPath(binding);
      if (ptr !== null) {
        try {
          return getPointer(model, ptr);
        } catch {
          return undefined;
        }
      }
      return resolve(binding);
    },
    [model, resolve],
  );

  const setValue = useCallback(
    (binding, nextValue) => {
      if (disabled || typeof onChange !== 'function') return;
      const ptr = getA2uiPath(binding);
      if (ptr === null) return;
      try {
        const updated = setPointer(model, ptr, nextValue, { maxStringBytes });
        onChange(updated, ptr);
      } catch {
        // Ignore out-of-bounds pointer writes cleanly without crashing the surface.
      }
    },
    [disabled, onChange, model, maxStringBytes],
  );

  if (!shown) return fallback;

  // A button speaks for the part inside it, because a screen reader stops at the button.
  const spokenText = (node, key) => a2uiText(resolve(node.accessibility?.[key], node['@catalogId'])).trim()
    || (node.component === 'Button' && node.child ? spokenText(shown.componentsById[node.child], key) : '');

  /**
   * What a renderer spreads for `node`, with only the keys that are set: `root` on its outer element, and
   * `spoken` on the element that a screen reader names. `note` is the text of the description.
   */
  const describe = (node) => {
    const { live, hidden } = node.accessibility ?? {};
    const label = spokenText(node, 'label');
    const description = spokenText(node, 'description');
    const descriptionId = `${uid}${node.id}`;
    return {
      root: {
        'data-a2ui-component-id': node.id,
        ...(node.weight > 0 && { 'data-a2ui-weight': node.weight, style: { flexGrow: node.weight } }),
        ...(live && { 'aria-live': live }),
        ...(resolve(hidden, node['@catalogId']) === true && { 'aria-hidden': true, inert: true }),
      },
      spoken: {
        ...(label && { 'aria-label': label, 'aria-labelledby': undefined }),
        ...(description && { 'aria-describedby': descriptionId }),
      },
      note: description && <span id={descriptionId} hidden>{description}</span>,
    };
  };

  const renderNode = (id, keySuffix) => {
    const node = shown.componentsById[id];
    const { root, spoken, note } = describe(node);
    const Renderer = resolveRenderer(node, activeRegistry, shown.catalogId);

    return (
      <Fragment key={`${id}:${keySuffix}`}>
        {Renderer ? (
          <Renderer
            node={node}
            root={root}
            spoken={spoken}
            surface={shown}
            dataModel={model}
            disabled={disabled}
            errors={messages[id] ?? []}
            errorsByComponentId={messages}
            protocolRegistry={protocolRegistry}
            surfaceContext={surfaceContext}
            maxStringBytes={maxStringBytes}
            resolve={(expr) => resolve(expr, node['@catalogId'])}
            getValue={getValue}
            setValue={setValue}
            describe={describe}
            renderChild={renderNode}
            onAction={onAction}
            onBlocked={() => setAttempted(true)}
          />
        ) : (
          <DegradedNote
            root={{ ...root, ...spoken }}
            reason={node.reason || `Unsupported component "${node.component}" omitted.`}
            detail={node.detail}
          />
        )}
        {note}
      </Fragment>
    );
  };

  return (
    <A2uiErrorBoundary surfaceKey={shown.surfaceId} fallback={fallback}>
      <div
        className={cn('dude-a2ui-surface', className)}
        data-a2ui-surface={shown.surfaceId}
      >
        {renderNode(shown.rootId)}
        {messages.root && shown.componentsById.root.component !== 'Button' && (
          <div className="dude-a2ui-err" role="alert" data-a2ui-root-error="true">
            {messages.root.map((message) => (
              <span key={message} className="dude-a2ui-err-row">
                <AlertCircle aria-hidden="true" className="dude-a2ui-err-icon" />
                <span className="min-w-0 flex-1 break-words">{message}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </A2uiErrorBoundary>
  );
}
