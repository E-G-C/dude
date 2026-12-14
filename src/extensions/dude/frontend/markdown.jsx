import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { lexer } from 'marked';

// Only an absolute web address becomes a link. Canvas serves no document files,
// so a relative link, an anchor, or any other scheme stays its text.
const WEB_LINK = /^https?:\/\//i;

/** The plain text of inline tokens, for a link's accessible name. @param {any[]} tokens @returns {string} */
const plain = tokens => tokens.map(token => (token.tokens ? plain(token.tokens) : token.text ?? '')).join('');

/**
 * One document's Markdown as React elements. marked's lexer tokens map to
 * elements, never through its HTML output, so every string reaches the page as
 * text: raw HTML and unknown tokens show their source, an image shows its alt
 * text, and nothing in the document is fetched or run. Headings sit under the
 * reader's h2, so # is h3.
 * @param {{ text: string, allowLinks?: boolean }} props
 */
export function Markdown({ text, allowLinks = true }) {
  const tokens = useMemo(() => lexer(text), [text]);
  return <div className="dude-markdown">{blocks(tokens, allowLinks)}</div>;
}

/** @param {any[]} tokens @param {boolean} [allowLinks] */
function blocks(tokens, allowLinks = true) {
  return tokens.map((token, index) => block(token, index, allowLinks));
}

/** @param {any} token @param {number} key @param {boolean} [allowLinks] */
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
        {token.items.map((item, index) => <li key={index}>{item.tokens.map((child, at) => child.type === 'text'
          ? <React.Fragment key={at}>{child.tokens ? inline(child.tokens, allowLinks) : child.text}</React.Fragment>
          : block(child, at, allowLinks))}</li>)}
      </List>;
    }
    case 'blockquote': return <blockquote key={key}>{blocks(token.tokens, allowLinks)}</blockquote>;
    // A code block, or a block of raw HTML shown as its source.
    case 'code': case 'html': return <pre key={key} className="dude-markdown-code"><code>{token.text}</code></pre>;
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
