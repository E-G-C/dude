import React, { Component, useCallback, useMemo } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import {
  A2UI_EXCLUDED_COMPONENTS,
  A2UI_LIMITS,
  evaluateA2uiChecks,
  getA2uiPath,
  getPointer,
  parseA2uiSurface,
  resolveDynamic,
  setPointer,
} from '../../lib/a2ui.mjs';
import { cn } from '../lib/utils.js';
import { DEFAULT_A2UI_RENDERER_REGISTRY } from './catalog.jsx';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_EXPANDED_NODES = A2UI_LIMITS.maxComponents * 4;

function lookupProtocolDescriptor(node, protocolRegistry, surfaceCatalogId) {
  const comp = typeof node?.component === 'string' ? node.component : '';
  if (!comp || !protocolRegistry) return null;
  const explicitCid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
  if (explicitCid !== undefined && explicitCid !== protocolRegistry.catalogId) {
    const cat = protocolRegistry.catalogs && Object.hasOwn(protocolRegistry.catalogs, explicitCid)
      ? protocolRegistry.catalogs[explicitCid]
      : null;
    return cat?.components && Object.hasOwn(cat.components, comp) ? cat.components[comp] : null;
  }
  if (surfaceCatalogId && protocolRegistry.catalogs && Object.hasOwn(protocolRegistry.catalogs, surfaceCatalogId)) {
    const cat = protocolRegistry.catalogs[surfaceCatalogId];
    if (cat?.components && Object.hasOwn(cat.components, comp)) return cat.components[comp];
  }
  return protocolRegistry.components && Object.hasOwn(protocolRegistry.components, comp)
    ? protocolRegistry.components[comp]
    : null;
}

function getChildIds(node, protocolRegistry, surfaceCatalogId) {
  if (!node || node.degraded === true) return [];
  const desc = lookupProtocolDescriptor(node, protocolRegistry, surfaceCatalogId);
  if (desc && typeof desc.getChildren === 'function') {
    return desc.getChildren(node).filter((cid) => typeof cid === 'string');
  }
  /** @type {string[]} */
  const out = [];
  if (Array.isArray(node.children)) {
    for (const cid of node.children) {
      if (typeof cid === 'string') out.push(cid);
    }
  }
  if (typeof node.child === 'string') out.push(node.child);
  if (Array.isArray(node.tabItems)) {
    for (const tab of node.tabItems) {
      if (tab && typeof tab.child === 'string') out.push(tab.child);
    }
  }
  const explicitCid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
  const isBasicModal = node.component === 'Modal' && (!explicitCid || explicitCid === protocolRegistry?.catalogId);
  if (isBasicModal) {
    if (typeof node.trigger === 'string') out.push(node.trigger);
    if (typeof node.content === 'string') out.push(node.content);
  }
  return out;
}

function resolveRenderer(node, activeRegistry, surfaceCatalogId) {
  const compName = typeof node?.component === 'string' ? node.component : '';
  if (!compName || Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, compName)) return null;
  const explicitCid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
  if (explicitCid !== undefined) {
    const cat = activeRegistry.catalogs && Object.hasOwn(activeRegistry.catalogs, explicitCid)
      ? activeRegistry.catalogs[explicitCid]
      : null;
    if (cat?.components && Object.hasOwn(cat.components, compName)) {
      return cat.components[compName];
    }
    if (explicitCid === activeRegistry.protocolRegistry?.catalogId) {
      return Object.hasOwn(activeRegistry.components, compName) ? activeRegistry.components[compName] : null;
    }
    return null;
  }
  if (surfaceCatalogId && activeRegistry.catalogs && Object.hasOwn(activeRegistry.catalogs, surfaceCatalogId)) {
    const cat = activeRegistry.catalogs[surfaceCatalogId];
    if (cat?.components && Object.hasOwn(cat.components, compName)) {
      return cat.components[compName];
    }
  }
  return Object.hasOwn(activeRegistry.components, compName) ? activeRegistry.components[compName] : null;
}

/**
 * Pure bounded DAG expansion guard capping total visited render edges at
 * `MAX_EXPANDED_NODES` (`A2UI_LIMITS.maxComponents * 4` = 256).
 */
export function exceedsA2uiExpandedLimit(
  parsed,
  protocolRegistry = DEFAULT_A2UI_RENDERER_REGISTRY.protocolRegistry,
  limit = MAX_EXPANDED_NODES,
) {
  if (!parsed || !parsed.componentsById || typeof parsed.rootId !== 'string') return false;
  let expanded = 0;
  const walk = (id, ancestors) => {
    if (typeof id !== 'string' || !Object.hasOwn(parsed.componentsById, id)) return false;
    if (ancestors.has(id)) return false;
    expanded += 1;
    if (expanded > limit) return true;
    const node = parsed.componentsById[id];
    if (!node || node.degraded === true) return false;
    const children = getChildIds(node, protocolRegistry, parsed.catalogId);
    if (children.length === 0) return false;
    ancestors.add(id);
    for (const cid of children) {
      if (walk(cid, ancestors)) {
        ancestors.delete(id);
        return true;
      }
    }
    ancestors.delete(id);
    return false;
  };
  return walk(parsed.rootId, new Set());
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

function mergeErrorMaps(primary, secondary) {
  /** @type {Record<string, string[]>} */
  const merged = Object.create(null);
  const addFrom = (source) => {
    if (!source || typeof source !== 'object') return;
    for (const key of Object.keys(source)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const list = source[key];
      if (!Array.isArray(list) || list.length === 0) continue;
      if (!Object.hasOwn(merged, key)) merged[key] = [];
      for (const message of list) {
        if (typeof message === 'string' && message && !merged[key].includes(message)) {
          merged[key].push(message);
        }
      }
    }
  };
  addFrom(primary);
  addFrom(secondary);
  return merged;
}

function DegradedNode({ node }) {
  const reason = typeof node.reason === 'string' && node.reason
    ? node.reason
    : `Unsupported component "${node.component}" omitted.`;
  const detail = typeof node.detail === 'string' && node.detail ? node.detail : '';
  return (
    <div
      className="dude-a2ui-degraded"
      data-a2ui-degraded="true"
      data-a2ui-component-id={node.id}
      role="note"
    >
      <Info aria-hidden="true" className="dude-a2ui-degraded-icon" />
      <span className="min-w-0 flex-1 break-words">
        {reason}
        {detail ? ` (${detail})` : ''}
      </span>
    </div>
  );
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
  const activeRegistry = registry && registry.components && registry.protocolRegistry
    ? registry
    : DEFAULT_A2UI_RENDERER_REGISTRY;

  const effectiveMaxPayloadBytes = maxPayloadBytes !== undefined
    ? maxPayloadBytes
    : (maxStringBytes > A2UI_LIMITS.maxStringLength
      ? Math.max(A2UI_LIMITS.maxPayloadBytes, maxStringBytes + A2UI_LIMITS.maxPayloadBytes)
      : A2UI_LIMITS.maxPayloadBytes);

  const parsedState = useMemo(() => {
    if (!surface) return { ok: false, surface: null, error: 'missing_surface' };
    try {
      const parsed = parseA2uiSurface(surface, {
        registry: activeRegistry.protocolRegistry,
        allowPartialDegradation: true,
        maxPayloadBytes: effectiveMaxPayloadBytes,
        maxStringBytes,
      });
      if (exceedsA2uiExpandedLimit(parsed, activeRegistry.protocolRegistry)) {
        return { ok: false, surface: null, error: 'expanded_limit_exceeded' };
      }
      return { ok: true, surface: parsed, error: null };
    } catch {
      return { ok: false, surface: null, error: 'invalid_surface' };
    }
  }, [surface, activeRegistry.protocolRegistry, effectiveMaxPayloadBytes, maxStringBytes]);

  const normalized = parsedState.surface;
  const model = useMemo(() => {
    if (dataModel && typeof dataModel === 'object' && !Array.isArray(dataModel)) {
      return dataModel;
    }
    return normalized ? normalized.initialDataModel : {};
  }, [dataModel, normalized]);

  const checkErrors = useMemo(() => {
    if (!normalized || !showValidation) return null;
    try {
      return evaluateA2uiChecks(
        normalized,
        model,
        activeRegistry.protocolRegistry,
        { maxStringBytes },
      ).errorsByComponentId;
    } catch {
      return null;
    }
  }, [normalized, showValidation, model, activeRegistry.protocolRegistry, maxStringBytes]);

  const mergedErrors = useMemo(
    () => mergeErrorMaps(checkErrors, errorsByComponentId),
    [checkErrors, errorsByComponentId],
  );

  const resolve = useCallback(
    (expr, catalogId) => {
      try {
        return resolveDynamic(
          expr,
          model,
          activeRegistry.protocolRegistry,
          0,
          catalogId ?? normalized?.catalogId,
        );
      } catch {
        return undefined;
      }
    },
    [model, activeRegistry.protocolRegistry, normalized?.catalogId],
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

  if (!parsedState.ok || !normalized) {
    return fallback ?? null;
  }

  const renderNode = (id, ancestors, keySuffix) => {
    if (typeof id !== 'string' || !Object.hasOwn(normalized.componentsById, id)) return null;
    if (ancestors.has(id)) return null;
    const node = normalized.componentsById[id];
    if (!node) return null;

    const nodeKey = keySuffix !== undefined ? `${id}:${keySuffix}` : id;
    const Renderer = node.degraded === true ? null : resolveRenderer(node, activeRegistry, normalized.catalogId);
    if (!Renderer) {
      return <DegradedNode key={nodeKey} node={node} />;
    }

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(id);
    const nodeErrors = Object.hasOwn(mergedErrors, id) ? mergedErrors[id] : [];
    const explicitCid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
    const nodeResolve = explicitCid && explicitCid !== normalized.catalogId
      ? (expr) => resolve(expr, explicitCid)
      : resolve;

    return (
      <Renderer
        key={nodeKey}
        node={node}
        surface={normalized}
        dataModel={model}
        disabled={disabled}
        errors={nodeErrors}
        errorsByComponentId={mergedErrors}
        protocolRegistry={activeRegistry.protocolRegistry}
        surfaceContext={surfaceContext}
        maxStringBytes={maxStringBytes}
        resolve={nodeResolve}
        getValue={getValue}
        setValue={setValue}
        renderChild={(childId, childKeySuffix) => renderNode(childId, nextAncestors, childKeySuffix)}
        onAction={onAction}
      />
    );
  };

  const rootErrors = Object.hasOwn(mergedErrors, 'root') ? mergedErrors.root : [];

  return (
    <A2uiErrorBoundary surfaceKey={normalized.surfaceId} fallback={fallback}>
      <div
        className={cn('dude-a2ui-surface', className)}
        data-a2ui-surface={normalized.surfaceId}
      >
        {renderNode(normalized.rootId, new Set())}
        {rootErrors.length > 0 && (
          <div className="dude-a2ui-err" role="alert" data-a2ui-root-error="true">
            {rootErrors.map((message, index) => (
              <span key={index} className="dude-a2ui-err-row">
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
