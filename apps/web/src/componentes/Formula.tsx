import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useMemo } from 'react';

/** Renderiza uma expressão LaTeX com KaTeX. */
export function Formula({ latex, bloco = false }: { latex: string; bloco?: boolean }) {
  const html = useMemo(
    () => katex.renderToString(latex, { throwOnError: false, displayMode: bloco, strict: 'ignore' }),
    [latex, bloco],
  );
  return <span className={bloco ? 'formula bloco' : 'formula'} dangerouslySetInnerHTML={{ __html: html }} />;
}
