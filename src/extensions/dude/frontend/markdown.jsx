import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ExternalLink } from 'lucide-react';
import { lexer } from 'marked';
import { scopedThemeStyle, useAppearanceSettings } from './theme.js';

// Only an absolute web address becomes a link. Canvas serves no document files,
// so a relative link, an anchor, or any other scheme stays its text.
const WEB_LINK = /^https?:\/\//i;
// Canvas's own copies of Pele and the diagram viewer, loaded when first needed.
// Like Review's engine, they stay runtime imports beside the single bundle.
const PELE = '/assets/pele.js', VIEWER = '/assets/viewer.js';

/** The plain text of inline tokens, for a link's accessible name. @param {any[]} tokens @returns {string} */
const plain = tokens => tokens.map(token => (token.tokens ? plain(token.tokens) : token.text ?? '')).join('');

/**
 * One document's Markdown as React elements. marked's lexer tokens map to
 * elements, never through its HTML output, so every string reaches the page as
 * text: raw HTML and unknown tokens show their source, and an image shows its
 * alt text. Only a mermaid block becomes markup: Pele draws it and escapes its
 * text. Nothing in the document is fetched or run. Headings sit under the
 * reader's h2, so # is h3.
 * @param {{ text: string, allowLinks?: boolean }} props
 */
export function Markdown({ text, allowLinks = true }) {
  const tokens = useMemo(() => lexer(text), [text]);
  return <div className="dude-markdown">{blocks(tokens, allowLinks)}</div>;
}

/** @param {any[]} tokens @param {boolean} [allowLinks] */
function blocks(tokens, allowLinks = true) {
  return keyed(tokens, (token, key) => block(token, key, allowLinks));
}

/** Whether there is a mermaid block in it. @param {any} token @returns {boolean} */
const hasMermaid = token => token.lang === 'mermaid' || Boolean((token.items ?? token.tokens)?.some(hasMermaid));

/**
 * Like map, with keys that count from the last mermaid block on, so text added or removed
 * above a diagram leaves it alone. A key by position would make it anew and close its open
 * viewer. A key by number could move it, and a moved viewer no longer lies above everything.
 * @param {any[]} tokens @param {(token: any, key: string) => any} make
 */
function keyed(tokens, make) {
  let part = 0, at = 0;
  return tokens.map(token => {
    if (hasMermaid(token)) { part += 1; at = 0; }
    return make(token, `${part}.${at++}`);
  });
}

/** @param {any} token @param {string} key @param {boolean} [allowLinks] */
function block(token, key, allowLinks = true) {
  switch (token.type) {
    case 'heading': {
      const Heading = `h${Math.min(token.depth + 2, 6)}`;
      return <Heading key={key}>{inline(token.tokens, allowLinks)}</Heading>;
    }
    case 'paragraph': return <p key={key}>{inline(token.tokens, allowLinks)}</p>;
    case 'text': return <p key={key}>{token.tokens ? inline(token.tokens, allowLinks) : token.text}</p>;
    case 'list': {
      const List = token.ordered ? 'ol' : 'ul';
      // A tight item holds text tokens; a loose one holds paragraphs.
      return <List key={key} start={token.ordered && token.start !== 1 ? token.start : undefined}>
        {keyed(token.items, (item, index) => <li key={index}>{keyed(item.tokens, (child, at) => child.type === 'text'
          ? <React.Fragment key={at}>{child.tokens ? inline(child.tokens, allowLinks) : child.text}</React.Fragment>
          : block(child, at, allowLinks))}</li>)}
      </List>;
    }
    case 'blockquote': return <blockquote key={key}>{blocks(token.tokens, allowLinks)}</blockquote>;
    // A code block, or a block of raw HTML shown as its source.
    case 'code': case 'html': return token.lang === 'mermaid' ? <Mermaid key={key} text={token.text} />
      : <pre key={key} className="dude-markdown-code"><code>{token.text}</code></pre>;
    case 'table': return <Table key={key} token={token} allowLinks={allowLinks} />;
    case 'hr': return <hr key={key} />;
    case 'space': case 'def': return null;
    default: return <p key={key}>{token.raw}</p>;
  }
}

/** @param {any[]} tokens @param {boolean} [allowLinks] */
function inline(tokens, allowLinks = true) {
  return tokens.map((token, key) => {
    switch (token.type) {
      case 'text': return token.tokens ? <React.Fragment key={key}>{inline(token.tokens, allowLinks)}</React.Fragment> : token.text;
      // The escaped character, the literal tag, or the image's alt text: nothing is loaded.
      case 'escape': case 'html': case 'image': return token.text;
      case 'strong': return <strong key={key}>{inline(token.tokens, allowLinks)}</strong>;
      case 'em': return <em key={key}>{inline(token.tokens, allowLinks)}</em>;
      case 'del': return <del key={key}>{inline(token.tokens, allowLinks)}</del>;
      case 'codespan': return <code key={key} className="dude-markdown-codespan">{token.text}</code>;
      case 'br': return <br key={key} />;
      case 'link': return allowLinks && WEB_LINK.test(token.href)
        // About's repository link: a new tab, named as one, with the open icon after the text.
        ? <a key={key} href={token.href} target="_blank" rel="noopener noreferrer" className="dude-link"
          aria-label={`${plain(token.tokens)} (opens in a new tab)`}>
          {inline(token.tokens, allowLinks)}<ExternalLink className="dude-link-icon size-3.5" aria-hidden="true" />
        </a>
        : <React.Fragment key={key}>{token.tokens ? inline(token.tokens, allowLinks) : token.text}</React.Fragment>;
      default: return token.raw;
    }
  });
}

/**
 * Why Pele can't draw a block, in one line from PeleError's own code, line, and
 * column. Its message for a syntax error only lists parser tokens.
 * @param {any} error @param {string} text
 */
function reason({ code, line, column, message }, text) {
  if (code !== 'syntax' || !line) return message;
  const near = text.split('\n')[line - 1]?.slice(column - 1).trim().slice(0, 60);
  return <>syntax error on line {line}{near && <>, near <code>{near}</code></>}</>;
}

/** Pele and the diagram viewer. */
export const loadDrawing = () => Promise.all([import(PELE), import(VIEWER)]);

/**
 * The button in a diagram's corner. It opens the diagram in the whole window.
 * @param {{ draw: (loaded: any[]) => { svg: string, onPick?: (box: string) => void }, onProblem: (line: string | null) => void }} props
 */
export function Expand({ draw, onProblem }) {
  const open = async ({ currentTarget: opener }) => {
    try {
      const loaded = await loadDrawing();
      onProblem(null);
      loaded[1].openViewer({ ...draw(loaded), opener, tokens: mode => scopedThemeStyle({ mode, followAppTheme: false }) });
    } catch { onProblem('Can’t open this diagram: its viewer did not load.'); }
  };
  return <button type="button" className="dude-expand" aria-label="View diagram in lightbox" onClick={open}>⛶</button>;
}

/**
 * One mermaid block: Pele's drawing with the block's text below it, or just the
 * text while Pele loads and when it can't draw it. A document may come from
 * anyone, so every drawing has links and images off.
 * @param {{ text: string }} props
 */
function Mermaid({ text }) {
  const place = useRef(null);
  // undefined until Pele answers, null for a drawing, else the line above the text.
  const [problem, setProblem] = useState();
  const [font, setFont] = useState('');
  const { choices, hostValues } = useAppearanceSettings();
  const options = { links: false, images: false, fontSize: parseFloat(font), fontFamily: font.slice(font.indexOf(' ') + 1) };
  // The text size and font around the block. Not a layout effect: Canvas writes them in one, after its children's.
  useEffect(() => {
    const { fontSize, fontFamily } = getComputedStyle(place.current);
    setFont(`${fontSize} ${fontFamily}`);
  }, [choices, hostValues]);
  // A new theme needs no new drawing, because its colors are CSS variables. In WebKit, drawing again moves the page.
  useEffect(() => {
    if (!font) return undefined;
    let drawn, size, gone = false;
    import(PELE).then(({ mount }) => {
      if (gone) return;
      // Shown outside React, so that Pele can measure the frame.
      const frame = place.current.parentNode;
      frame.hidden = false;
      drawn = mount(place.current, text, { ...options, zoom: false });
      frame.hidden = Boolean(drawn.error);
      // Not Pele's onRender, which stays silent when a drawing only shrinks with its column.
      size = new ResizeObserver(() => frame.toggleAttribute('data-small', Math.min(frame.offsetWidth, frame.offsetHeight) < 120));
      size.observe(frame);
      flushSync(() => setProblem(drawn.error ? <>Can’t draw this diagram: {reason(drawn.error, text)}</> : null));
    }).catch(() => setProblem('Can’t draw this diagram: Pele, which draws it, did not load.'));
    return () => { gone = true; drawn?.destroy(); size?.disconnect(); };
  }, [text, font]);
  // Drawn for the window, so a chart turned to fit the column gets its own layout back.
  const draw = ([{ render }]) => ({ svg: render(text, { ...options, maxWidth: innerWidth }).svg });
  const code = <pre className="dude-markdown-code"><code>{text}</code></pre>;
  return <div className="dude-mermaid-group">
    {problem && <p className="dude-mermaid-error">{problem}</p>}
    <div className="dude-mermaid" hidden>
      <div ref={place} />
      <Expand draw={draw} onProblem={setProblem} />
    </div>
    {problem === null ? <details className="dude-disclosure"><summary>Mermaid source</summary>{code}</details> : code}
  </div>;
}

/**
 * A table scrolls sideways inside its own box when it is too wide. One that
 * cannot fit even at its narrowest gets readable columns (`data-wide`, set
 * outside React so it can be measured without), and only then is the box a
 * keyboard stop, as About's panel is only while it can scroll.
 * @param {{ token: any, allowLinks?: boolean }} props
 */
function Table({ token, allowLinks = true }) {
  const box = useRef(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const node = box.current;
    const measure = () => {
      node.removeAttribute('data-wide');
      const fits = node.scrollWidth <= node.clientWidth + 1;
      node.toggleAttribute('data-wide', !fits);
      setWide(!fits);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  /** @param {'th'|'td'} Cell @param {any} entry @param {number} index */
  const cell = (Cell, entry, index) => <Cell key={index} scope={Cell === 'th' ? 'col' : undefined}
    style={entry.align ? { textAlign: entry.align } : undefined}>{inline(entry.tokens, allowLinks)}</Cell>;
  return <div ref={box} className="dude-markdown-table" tabIndex={wide ? 0 : undefined} role={wide ? 'region' : undefined}
    aria-label={wide ? 'Table' : undefined}>
    <table>
      <thead><tr>{token.header.map((header, index) => cell('th', header, index))}</tr></thead>
      <tbody>{token.rows.map((row, index) => <tr key={index}>{row.map((data, at) => cell('td', data, at))}</tr>)}</tbody>
    </table>
  </div>;
}
