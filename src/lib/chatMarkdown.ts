// Chat-message renderer: Markdown (via `marked`) with embedded LaTeX
// (via KaTeX). DeepSeek replies frequently mix prose, code fences, lists,
// and math, so we register a `marked` extension for `$…$` (inline) and
// `$$…$$` (block) that runs BEFORE the markdown tokenizer touches them.
//
// Currency-style `$5` is rejected because the inline rule requires the
// opening `$` to be followed by a non-space, non-digit character and the
// closing `$` to not be followed by a digit — matches the pandoc convention.
//
// On any KaTeX error we fall back to the raw TeX inside a styled span so
// streaming half-finished expressions don't blow up the whole bubble.
//
// Extension registration note: `marked` keys its renderer registry on
// `extension.name`, but at parse time it looks renderers up by the
// token's `type` field. The two MUST match. Earlier versions of this
// file used four extensions (`mathBlockDollar`, `mathBlockBracket`,
// `mathInlineDollar`, `mathInlineParen`) whose names didn't match the
// `mathBlock`/`mathInline` types their tokenizers emitted, so the
// renderers were never reached and `marked.parse()` threw on the first
// math token — visible as the chat bubble freezing the moment a `$`
// appeared in the stream. Two extensions, names == types, fixes it.

import { Marked, type Tokens } from 'marked';
import katex from 'katex';

interface MathToken {
  type: 'mathInline' | 'mathBlock';
  raw: string;
  tex: string;
}

const renderMath = (tex: string, displayMode: boolean): string => {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      output: 'html',
      strict: 'ignore',
    });
  } catch {
    const safe = tex
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<span class="chat-math-error">${safe}</span>`;
  }
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;'
    : c === '<' ? '&lt;'
    : c === '>' ? '&gt;'
    : c === '"' ? '&quot;'
    : '&#39;'
  );

const marked = new Marked({ gfm: true, breaks: true });

const inlineMathRenderer = (token: Tokens.Generic) =>
  renderMath((token as unknown as MathToken).tex, false);
const blockMathRenderer = (token: Tokens.Generic) =>
  renderMath((token as unknown as MathToken).tex, true);

// Earliest non-negative index of any of the given needles in `src`,
// or undefined if none match. Used by extension `start()` hooks so
// marked can locate the next math span efficiently.
const earliestIndex = (src: string, needles: readonly string[]): number | undefined => {
  let best = -1;
  for (const n of needles) {
    const i = src.indexOf(n);
    if (i < 0) continue;
    if (best < 0 || i < best) best = i;
  }
  return best < 0 ? undefined : best;
};

marked.use({
  extensions: [
    {
      // Block-level math. Accepts both `$$…$$` and `\[ … \]`.
      // `name` MUST equal the `type` returned below.
      name: 'mathBlock',
      level: 'block',
      start(src: string) {
        return earliestIndex(src, ['$$', '\\[']);
      },
      tokenizer(src: string): MathToken | undefined {
        const m1 = /^\$\$([\s\S]+?)\$\$/.exec(src);
        if (m1) return { type: 'mathBlock', raw: m1[0], tex: m1[1].trim() };
        const m2 = /^\\\[([\s\S]+?)\\\]/.exec(src);
        if (m2) return { type: 'mathBlock', raw: m2[0], tex: m2[1].trim() };
        return undefined;
      },
      renderer: blockMathRenderer,
    },
    {
      // Inline-level math. Accepts both `$…$` and `\( … \)`.
      // `name` MUST equal the `type` returned below.
      name: 'mathInline',
      level: 'inline',
      start(src: string) {
        return earliestIndex(src, ['$', '\\(']);
      },
      tokenizer(src: string): MathToken | undefined {
        // `$…$` — opening `$` must be followed by a non-space,
        // non-digit char; closing `$` must not be followed by a digit.
        // Content cannot contain `$` or newlines, and must not be empty.
        // Rejects currency-style `$5`.
        const m1 = /^\$(?![\s\d$])([^\n$]+?)\$(?!\d)/.exec(src);
        if (m1) return { type: 'mathInline', raw: m1[0], tex: m1[1].trim() };
        // `\(…\)` — DeepSeek's default for inline math when not told
        // otherwise. Without this branch marked would consume `\(` as
        // a backslash escape and the math would render as plain text.
        const m2 = /^\\\(([\s\S]+?)\\\)/.exec(src);
        if (m2) return { type: 'mathInline', raw: m2[0], tex: m2[1].trim() };
        return undefined;
      },
      renderer: inlineMathRenderer,
    },
  ],
});

export function renderChatMarkdown(raw: string): string {
  try {
    return marked.parse(raw, { async: false }) as string;
  } catch {
    // Streaming half-finished input (e.g. an unclosed `$`) or any
    // future renderer bug must not blank the bubble. Fall back to the
    // raw text so the user keeps seeing content.
    return `<pre class="chat-md-fallback">${escapeHtml(raw)}</pre>`;
  }
}
