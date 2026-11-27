import katex from 'katex';
import React from 'react';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Merender teks campuran bahasa Indonesia dan rumus LaTeX ($...$) menggunakan KaTeX
 * tanpa mengeksekusi HTML bebas pada segmen teks biasa.
 */
export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const segments = React.useMemo(() => {
    const parts: Array<{ type: 'text' | 'math'; value: string }> = [];
    const regex = /\$([^$]+)\$/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      parts.push({ type: 'math', value: match[1] });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push({ type: 'text', value: text.slice(lastIndex) });
    }
    return parts;
  }, [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        const html = katex.renderToString(seg.value, {
          throwOnError: false,
          displayMode: false,
          strict: false,
        });
        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
};
