// In-page measurement helpers for verify.mjs. Injected after each load as window.__v.
// Mock-only tooling; nothing here ships. Round 5 copy: roots, preview exclusions, SVG checks, names.
export const HELPERS = String.raw`
window.__v = (() => {
  const ROOTS = () => { const r = ['#app', '#tip'].map((s) => document.querySelector(s)).filter(Boolean); return r.filter((x) => !r.some((y) => y !== x && y.contains(x))); };
  const parse = (s) => {
    if (!s || s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (s.startsWith('color(srgb')) { const p = s.replace(/color\(srgb|\)/g, '').split(/[ \/]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null;
    const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (t, b) => { const a = t.a + b.a * (1 - t.a); if (!a) return { r: 0, g: 0, b: 0, a: 0 }; const m = (k) => (t[k] * t.a + b[k] * b.a * (1 - t.a)) / a; return { r: m('r'), g: m('g'), b: m('b'), a }; };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  function bgOf(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 0.999) break; }
    }
    let res = parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
    if (res.a < 1) res = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) res = over(layers[i], res);
    return res;
  }
  const isVis = (el) => {
    if (!el || !el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    if (el.closest('.vh, [hidden]')) return false;
    for (let e = el; e; e = e.parentElement) { if (getComputedStyle(e).opacity === '0') return false; }
    return true;
  };
  const inert = (el) => Boolean(el.closest('[inert]'));
  const preview = (el) => Boolean(el.closest('.pv-root, .art, .cmpcell > h3'));
  const desc = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = el.classList.length ? '.' + [...el.classList].slice(0, 3).join('.') : '';
    const fk = el.dataset && el.dataset.fkey ? '[fk=' + el.dataset.fkey + ']' : '';
    return el.tagName.toLowerCase() + id + cls + fk + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '"';
  };
  function allEls() { const out = []; for (const r of ROOTS()) { out.push(r, ...r.querySelectorAll('*')); } return out; }
  function textEls() {
    const set = new Set();
    for (const root of ROOTS()) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
      let n; while ((n = w.nextNode())) { const p = n.parentElement; if (p && !['SCRIPT', 'STYLE', 'TITLE', 'svg', 'symbol'].includes(p.tagName)) set.add(p); }
    }
    return [...set];
  }
  // Text contrast for every visible text element in product chrome (previews excluded; disabled exempt).
  function contrast() {
    const fails = [], all = []; let n = 0, exempt = 0, min = 99, minAt = '';
    for (const el of textEls()) {
      if (!isVis(el) || preview(el) || inert(el)) continue;
      if (el.closest(':disabled, [aria-disabled="true"]')) { exempt += 1; continue; }
      const cs = getComputedStyle(el);
      let c = parse(cs.color); if (!c) continue;
      let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
      c = { ...c, a: c.a * op };
      const bg = bgOf(el), fg = over(c, bg), r = ratio(fg, bg), size = parseFloat(cs.fontSize), wt = Number(cs.fontWeight);
      const need = size >= 24 || (size >= 18.66 && wt >= 700) ? 3 : 4.5;
      n += 1; if (r < min) { min = r; minAt = desc(el) + ' ' + hex(fg) + ' on ' + hex(bg); }
      if (r + 0.005 < need) fails.push({ el: desc(el), fg: hex(fg), bg: hex(bg), ratio: Math.round(r * 100) / 100, need });
    }
    // Placeholders
    for (const el of document.querySelectorAll('#app input[placeholder], #app textarea[placeholder], #layer input[placeholder], #layer textarea[placeholder]')) {
      if (!isVis(el) || el.value || inert(el)) continue;
      const c = parse(getComputedStyle(el, '::placeholder').color), bg = bgOf(el), r = ratio(over(c, bg), bg); n += 1;
      if (r < min) { min = r; minAt = desc(el) + ' placeholder'; }
      if (r + 0.005 < 4.5) fails.push({ el: desc(el) + ' ::placeholder', fg: hex(over(c, bg)), bg: hex(bg), ratio: Math.round(r * 100) / 100, need: 4.5 });
    }
    // Non-text: borders of text fields and selects (1.4.11)
    const nt = []; let nn = 0;
    for (const el of document.querySelectorAll('#app input:not([type=radio]):not([type=checkbox]):not([type=hidden]), #app textarea, #app select, #layer input, #layer textarea, .fl')) {
      if (!isVis(el) || inert(el) || preview(el)) continue;
      const cs = getComputedStyle(el); if (cs.borderTopStyle === 'none' || parseFloat(cs.borderTopWidth) === 0) continue;
      const host = el.closest('.fl, .search, .composer') || el;
      const hc = getComputedStyle(host); if (host !== el && (hc.borderTopStyle !== 'none' && parseFloat(hc.borderTopWidth) > 0)) { if (host !== el) continue; }
      const b = parse(cs.borderTopColor), bg = bgOf(el.parentElement), r = ratio(over(b, bg), bg); nn += 1;
      if (r + 0.005 < 3) nt.push({ el: desc(el), border: hex(over(b, bg)), bg: hex(bg), ratio: Math.round(r * 100) / 100 });
    }
    return { n, exempt, min: Math.round(min * 100) / 100, minAt, fails, nonText: { n: nn, fails: nt } };
  }
  // Clipping and overflow: horizontal clip of text, elements spilling out of their pane, page overflow.
  function clipping(allow = []) {
    const out = [], allowed = [];
    const ok = (el) => allow.some((s) => el.matches(s) || el.closest(s));
    const docOver = document.documentElement.scrollWidth - innerWidth;
    for (const el of allEls()) {
      if (!isVis(el) || preview(el) || el.closest('#artwrap')) continue;
      const cs = getComputedStyle(el);
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      const clipsX = ['hidden', 'clip'].includes(cs.overflowX) || cs.textOverflow === 'ellipsis';
      const clipsY = ['hidden', 'clip'].includes(cs.overflowY);
      if (hasText && clipsX && el.scrollWidth > el.clientWidth + 1) (ok(el) ? allowed : out).push({ kind: 'clipped-x', el: desc(el) });
      if (hasText && clipsY && el.scrollHeight > el.clientHeight + 1 && cs.webkitLineClamp === 'none') (ok(el) ? allowed : out).push({ kind: 'clipped-y', el: desc(el) });
      if (['auto', 'scroll'].includes(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && !ok(el)) out.push({ kind: 'h-scroll', el: desc(el) });
      if (hasText) {
        const pane = el.closest('.pane, .menu, [role=dialog], .rv-main, .rvside, .tip');
        if (pane && pane !== el) {
          const pr = pane.getBoundingClientRect(), r = el.getBoundingClientRect();
          if (r.right > pr.right + 1.5 || r.left < pr.left - 1.5) {
            let sc = false; for (let e = el.parentElement; e && e !== pane; e = e.parentElement) { const c = getComputedStyle(e).overflowX; if (c === 'auto' || c === 'scroll') { sc = true; break; } }
            if (!sc) (ok(el) ? allowed : out).push({ kind: 'outside-pane', el: desc(el) });
          }
        }
      }
    }
    return { docOver, offenders: out, allowed: allowed.length, allowedList: allowed.slice(0, 50) };
  }
  // Targets (WCAG 2.5.8): 24x24 minimum or the spacing exception; inline links and separators are exempt.
  function targets() {
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=radio], [role=checkbox], [role=row][tabindex], [tabindex="0"]';
    const els = [...new Set(ROOTS().flatMap((r) => [...r.querySelectorAll(sel)]))].filter((el) => isVis(el) && !inert(el) && !preview(el));
    const rects = els.map((el) => ({ el, r: el.getBoundingClientRect() }));
    const small = [], short = [], narrow = [], exempt = { inline: 0, separator: 0, labelled: 0 };
    for (const { el, r } of rects) {
      if (r.width >= 23.5 && r.height >= 23.5) continue;
      if (el.matches('[role=separator]')) { exempt.separator += 1; continue; }
      if (el.matches('input[type=radio], input[type=checkbox]')) { const lab = el.closest('label'); if (lab) { const lr = lab.getBoundingClientRect(); if (lr.width >= 24 && lr.height >= 24) { exempt.labelled += 1; continue; } } }
      const p = el.parentElement, inlineCtx = p && ['P', 'LI', 'SPAN', 'DD', 'TD'].includes(p.tagName) && (p.textContent.trim().length > (el.textContent || '').trim().length + 8);
      if (inlineCtx && getComputedStyle(el).display.startsWith('inline')) { exempt.inline += 1; continue; }
      // Strict brief check (revision 1): every non-exempt target is at least 24px tall and wide, with no spacing exception.
      if (r.height < 23.5) short.push({ el: desc(el), w: Math.round(r.width), h: Math.round(r.height * 10) / 10 });
      if (r.width < 23.5) narrow.push({ el: desc(el), w: Math.round(r.width * 10) / 10, h: Math.round(r.height) });
      // spacing exception: a 24px circle on the target's center must not meet another target
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let clash = false;
      for (const o of rects) {
        if (o.el === el || o.el.contains(el) || el.contains(o.el)) continue;
        const dx = Math.max(o.r.left - cx, 0, cx - o.r.right), dy = Math.max(o.r.top - cy, 0, cy - o.r.bottom);
        if (Math.hypot(dx, dy) < 12) { clash = true; break; }
      }
      if (clash) small.push({ el: desc(el), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return { n: els.length, small, short, narrow, exempt };
  }
  // Anti-vibe computed checks over product chrome.
  function antivibe(accentHex) {
    const res = { gradient: [], backdrop: [], upper: [], spacing: [], radii: {}, shadowRowsPanes: [], shadowOther: [], filledAccent: [], transitionAll: [], emoji: [] };
    const acc = accentHex ? parse(accentHex.length === 7 ? 'rgb(' + [1, 3, 5].map((i) => parseInt(accentHex.slice(i, i + 2), 16)).join(',') + ')' : accentHex) : null;
    for (const el of allEls()) {
      if (!isVis(el) || preview(el)) continue;
      const cs = getComputedStyle(el);
      if (/gradient\(/.test(cs.backgroundImage) || /gradient\(/.test(cs.borderImageSource) || /gradient\(/.test(cs.maskImage || '')) res.gradient.push(desc(el));
      if (cs.backdropFilter && cs.backdropFilter !== 'none') res.backdrop.push(desc(el));
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (hasText && cs.textTransform === 'uppercase') res.upper.push(desc(el));
      if (hasText && cs.letterSpacing !== 'normal' && parseFloat(cs.letterSpacing) !== 0) res.spacing.push(desc(el) + ' ' + cs.letterSpacing);
      const bgc = parse(cs.backgroundColor), bordered = ['Top', 'Right', 'Bottom', 'Left'].some((s) => cs['border' + s + 'Style'] !== 'none' && parseFloat(cs['border' + s + 'Width']) > 0);
      if ((bgc && bgc.a > 0) || bordered) {
        for (const k of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius']) {
          let v = cs[k]; if (v.includes('%')) v = v; else { const px = parseFloat(v); v = px >= 999 ? '999px' : px > 0 && Math.abs(r2(el) - px) < 1 ? 'round' : Math.round(px * 10) / 10 + 'px'; }
          (res.radii[v] ||= new Set()).add(el.className && typeof el.className === 'string' ? el.className.split(' ')[0] || el.tagName : el.tagName);
        }
      }
      if (cs.boxShadow !== 'none') {
        if (el.matches('.pane:not(.drawer), [role=row], .lrow, .nav-row, .irow, .trow, .bcard, .dg-n, .wgrp, li')) res.shadowRowsPanes.push(desc(el));
        else res.shadowOther.push(desc(el).slice(0, 60));
      }
      if (acc && el.matches('button, a') && !inert(el) && bgc && bgc.a > 0.9 && Math.abs(bgc.r - acc.r) + Math.abs(bgc.g - acc.g) + Math.abs(bgc.b - acc.b) < 6) res.filledAccent.push(desc(el));
      const tp = cs.transitionProperty.split(',').map((s) => s.trim()), td = cs.transitionDuration.split(',').map(parseFloat);
      if (tp.some((p, i) => p === 'all' && (td[i % td.length] || 0) > 0)) res.transitionAll.push(desc(el));
      if (hasText && /\p{Extended_Pictographic}/u.test([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(''))) res.emoji.push(desc(el));
    }
    const radii = {}; for (const [k, v] of Object.entries(res.radii)) radii[k] = [...v].slice(0, 6);
    res.radii = radii;
    return res;
    function r2(e) { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) / 2; }
  }
  function paneRects() {
    const o = {};
    for (const [k, s] of [['nav', '#nav'], ['center', '#center'], ['right', '#right']]) {
      const el = document.querySelector(s); if (!el || !isVis(el) || el.dataset.hidden === 'true') continue;
      const r = el.getBoundingClientRect(); if (r.width < 10) continue;
      o[k] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(Math.min(r.height, innerHeight - r.top)) };
    }
    return o;
  }
  function visibleIn(el, box) { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5; }
  // Focus not obscured: the focused control is inside the viewport and its scroll containers, and on top at its center.
  function focusOk() {
    const a = document.activeElement; if (!a || a === document.body) return { ok: true, end: true, el: 'end of page' };
    const r = a.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return { ok: false, why: 'no box', el: desc(a) };
    let box = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    for (let e = a.parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e); if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) { const q = e.getBoundingClientRect(); box = { top: Math.max(box.top, q.top), left: Math.max(box.left, q.left), bottom: Math.min(box.bottom, q.bottom), right: Math.min(box.right, q.right) }; } }
    const vt = Math.max(r.top, box.top), vb = Math.min(r.bottom, box.bottom), vl = Math.max(r.left, box.left), vr = Math.min(r.right, box.right);
    if (vb - vt < Math.min(8, r.height * 0.5) || vr - vl < Math.min(8, r.width * 0.5)) return { ok: false, why: 'scrolled out', el: desc(a) };
    const hit = document.elementFromPoint((vl + vr) / 2, (vt + vb) / 2);
    const tip = hit && hit.closest && hit.closest('#tip');
    if (!hit || (!a.contains(hit) && !hit.contains(a) && !(a.labels && [...a.labels].some((l) => l.contains(hit))) && !tip)) return { ok: false, why: 'covered by ' + (hit ? desc(hit) : 'nothing'), el: desc(a) };
    let host = a, cs = getComputedStyle(a); let ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    if (!ring) { const w = a.closest('.composer, .search, .fl'); if (w) { const wc = getComputedStyle(w); if (wc.outlineStyle !== 'none' && parseFloat(wc.outlineWidth) > 0) { ring = true; host = w; cs = wc; } } }
    let ringRatio = null;
    if (ring) { const c = parse(cs.outlineColor), bg = bgOf(host.parentElement); ringRatio = Math.round(ratio(over(c, bg), bg) * 100) / 100; }
    return { ok: true, ring, ringRatio, via: host === a ? 'self' : 'container', mock: Boolean(a.closest('.mockstrip, .notes')), el: desc(a) };
  }
  // SVG: text labels need 4.5:1; information-bearing strokes, fills, and diagram node borders need 3:1 (WCAG 1.4.11).
  function svgChecks() {
    const T = { n: 0, min: 99, minAt: '', fails: [] }, G = { n: 0, min: 99, minAt: '', fails: [], kinds: {} };
    const rec = (o, need, ratioV, what, fgc, bgc) => { o.n += 1; if (ratioV < o.min) { o.min = ratioV; o.minAt = what + ' ' + hex(fgc) + ' on ' + hex(bgc); } if (ratioV + 0.005 < need) o.fails.push({ el: what, fg: hex(fgc), bg: hex(bgc), ratio: Math.round(ratioV * 100) / 100 }); };
    const visSvg = (el) => { const svg = el.closest('svg'); if (!svg || !svg.getClientRects().length) return false; if (getComputedStyle(el).display === 'none') return false; for (let e = el; e && e !== document.body; e = e.parentElement || e.parentNode) { if (e.nodeType !== 1) break; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; if (e.classList && (e.classList.contains('vh') || e.hasAttribute('hidden'))) return false; } const r = svg.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const roots = ROOTS();
    const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]).filter((e) => !preview(e) && !e.closest('[inert]'));
    for (const t of all('svg text')) { if (!visSvg(t)) continue; const cs = getComputedStyle(t), bg = bgOf(t.closest('svg').parentElement), fg = over(parse(cs.fill), bg); rec(T, 4.5, ratio(fg, bg), desc(t), fg, bg); }
    const kind = (k) => { G.kinds[k] = (G.kinds[k] || 0) + 1; };
    for (const p of all('.dg-edges > path')) { if (!visSvg(p)) continue; const ps = parse(getComputedStyle(p).stroke); if (!ps) continue; const bg = bgOf(p.closest('svg').parentElement), c = over(ps, bg); kind('edge'); rec(G, 3, ratio(c, bg), 'edge ' + p.getAttribute('class'), c, bg); }
    for (const l of all('.tl .tl-c line')) { if (!visSvg(l)) continue; const ls = parse(getComputedStyle(l).stroke); if (!ls) continue; const bg = bgOf(l.closest('li')), c = over(ls, bg); kind('timeline connector'); rec(G, 3, ratio(c, bg), 'connector', c, bg); }
    for (const g of all('svg.tg-g')) {
      if (!visSvg(g.firstElementChild || g)) continue; const bg = bgOf(g.parentElement), first = g.firstElementChild, cs = getComputedStyle(first);
      const fill = parse(cs.fill), stroke = parse(cs.stroke);
      const useFill = fill && fill.a > 0 && ratio(over(fill, bg), bg) >= 1.5;
      const c0 = useFill ? fill : stroke; if (!c0) { G.skipped = (G.skipped || 0) + 1; continue; } const c = over(c0, bg); kind('glyph'); rec(G, 3, ratio(c, bg), 'glyph ' + g.getAttribute('class'), c, bg);
      const inner = g.children[1]; const ins = inner ? parse(getComputedStyle(inner).stroke) : null; if (useFill && ins && ins.a > 0) { const ic2 = over(ins, over(fill, bg)); kind('glyph mark'); rec(G, 3, ratio(ic2, over(fill, bg)), 'glyph mark ' + g.getAttribute('class'), ic2, over(fill, bg)); }
    }
    for (const r of all('.pbar rect')) {
      if (!visSvg(r)) continue; const bg = bgOf(r.closest('svg').parentElement), cls = r.getAttribute('class');
      let c;
      if (cls === 's-open') c = over(parse(getComputedStyle(r).stroke), bg);
      else if (cls === 's-prog' || cls === 's-blk') { const id = (r.getAttribute('fill') || '').replace(/url\(#|\)/g, ''); const pat = document.getElementById(id); const fgEl = pat && pat.querySelector(cls === 's-prog' ? '.pt-prog' : '.pt-blk'); c = over(parse(getComputedStyle(fgEl).fill), bg); }
      else c = over(parse(getComputedStyle(r).fill), bg);
      kind('bar ' + cls); rec(G, 3, ratio(c, bg), 'bar ' + cls, c, bg);
    }
    for (const n of all('.dg-n')) { if (!isVis(n)) continue; const bg = bgOf(n.parentElement), c = over(parse(getComputedStyle(n).borderTopColor), bg); kind('node border'); rec(G, 3, ratio(c, bg), 'node ' + desc(n), c, bg); }
    for (const k of ['text', 'gfx']) { const o = k === 'text' ? T : G; o.min = Math.round(o.min * 100) / 100; }
    return { text: T, gfx: G };
  }
  // Accessible names for interactive elements (approximation of the accname algorithm).
  function names() {
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=option], [role=row][tabindex], [role=separator][tabindex]';
    const els = [...new Set(ROOTS().flatMap((r) => [...r.querySelectorAll(sel)]))].filter((el) => isVis(el) && !inert(el) && !preview(el));
    const unnamed = [];
    for (const el of els) {
      let n = el.getAttribute('aria-label') || '';
      if (!n && el.getAttribute('aria-labelledby')) n = el.getAttribute('aria-labelledby').split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ');
      if (!n && el.labels && el.labels.length) n = [...el.labels].map((l) => l.textContent).join(' ');
      if (!n && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) n = el.textContent;
      if (!n) n = el.getAttribute('title') || '';
      if (!n.trim()) unnamed.push(desc(el));
    }
    return { n: els.length, unnamed };
  }
  return { contrast, clipping, targets, antivibe, paneRects, visibleIn, focusOk, desc, isVis, bgOf, hex, parse, ratio, svgChecks, names };
})();
true;
`;
