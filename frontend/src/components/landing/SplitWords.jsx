import * as React from 'react';
import { cn } from '@/lib/utils';

function extractText(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement(node)) {
    if (node.type === 'br') return ' ';
    return extractText(node.props?.children);
  }
  return '';
}

/**
 * Memecah teks judul per kata ke dalam mask luar + span `.reveal-word`
 * untuk animasi GSAP tanpa plugin berbayar, sambil menjaga elemen anak
 * seperti aksen Instrument Serif Italic, `<RoughUnderline>`, dan `<br />` tetap utuh.
 */
export function SplitWords({
  as: Component = 'span',
  children,
  className = '',
  wordClassName = '',
  label,
  ...rest
}) {
  const accessibleLabel = label ?? extractText(children).replace(/\s+/g, ' ').trim();

  const renderedTokens = React.Children.toArray(children).flatMap((child, childIndex) => {
    if (typeof child === 'string' || typeof child === 'number') {
      const tokens = String(child).split(/(\s+)/);
      return tokens.map((token, tokenIndex) => {
        if (!token) return null;
        if (/^\s+$/.test(token)) {
          return <React.Fragment key={`ws-${childIndex}-${tokenIndex}`}> </React.Fragment>;
        }
        return (
          <span
            key={`word-${childIndex}-${tokenIndex}`}
            aria-hidden="true"
            className="inline-block overflow-hidden align-bottom pt-[0.04em] -mt-[0.04em] pb-[0.12em] -mb-[0.12em]"
          >
            <span className={cn('reveal-word inline-block will-change-transform', wordClassName)}>
              {token}
            </span>
          </span>
        );
      });
    }

    if (React.isValidElement(child)) {
      if (child.type === 'br') {
        return <br key={`br-${childIndex}`} className={child.props?.className} />;
      }

      return (
        <span
          key={`el-${childIndex}`}
          aria-hidden="true"
          className="inline-block overflow-hidden align-bottom px-[0.08em] -mx-[0.08em] pt-[0.06em] -mt-[0.06em] pb-[max(0.22em,12px)] -mb-[max(0.22em,12px)]"
        >
          <span className={cn('reveal-word inline-block will-change-transform', wordClassName)}>
            {child}
          </span>
        </span>
      );
    }

    return child;
  });

  return (
    <Component aria-label={accessibleLabel} className={className} {...rest}>
      <span aria-hidden="true">{renderedTokens}</span>
    </Component>
  );
}

export default SplitWords;
