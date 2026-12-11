// Lexer for HyperScript. Tokenises source text into a flat token array.

export interface Token {
  type: 'keyword' | 'identifier' | 'number' | 'string' | 'op' | 'newline' | 'eof';
  value: string;
  line: number;  // 1-based
  col: number;   // 1-based
}

const KEYWORDS = new Set([
  'spawn', 'reflect', 'from', 'face', 'radius', 'as',
  'let', 'if', 'else', 'do', 'end',
  'for', 'in', 'repeat',
  'set', 'export', 'family', 'focus', 'highlight',
  'null', 'on', 'off', 'true', 'false',
  'and', 'or', 'not', 'mod',
  'animation', 'vel',
  'maxdepth',
]);

export function lex(source: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  let col = 1;

  const add = (type: Token['type'], value: string) => {
    tokens.push({ type, value, line, col });
  };

  const peek = (n = 0): string => pos + n < source.length ? source[pos + n] : '\0';
  const advance = (): string => {
    const ch = source[pos++];
    if (ch === '\n') { line++; col = 1; } else { col++; }
    return ch;
  };

  while (pos < source.length) {
    const ch = peek();

    // Whitespace (not newline).
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance();
      continue;
    }

    // Newline — only emit when it separates statements (not blank lines in a row).
    if (ch === '\n') {
      advance();
      // Skip consecutive blank lines — only emit one newline.
      if (tokens.length > 0 && tokens[tokens.length - 1].type !== 'newline') {
        add('newline', '\n');
      }
      continue;
    }

    // Comment — skip to end of line.
    if (ch === '#') {
      while (peek() !== '\n' && peek() !== '\0') advance();
      continue;
    }

    // String literals.
    if (ch === '"') {
      advance(); // opening quote
      let val = '';
      const startLine = line;
      while (peek() !== '"' && peek() !== '\0' && line === startLine) {
        if (peek() === '\\') {
          advance();
          const esc = advance();
          if (esc === 'n') val += '\n';
          else if (esc === 't') val += '\t';
          else if (esc === '"') val += '"';
          else if (esc === '\\') val += '\\';
          else val += esc;
        } else {
          val += advance();
        }
      }
      if (peek() === '"') advance(); // closing quote
      add('string', val);
      continue;
    }

    // Numbers.
    if (ch >= '0' && ch <= '9') {
      let val = '';
      while ((peek() >= '0' && peek() <= '9') || peek() === '.') val += advance();
      if (peek() === 'e' || peek() === 'E') {
        val += advance();
        if (peek() === '+' || peek() === '-') val += advance();
        while (peek() >= '0' && peek() <= '9') val += advance();
      }
      add('number', val);
      continue;
    }

    // Identifiers and keywords.
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let val = '';
      while (
        (peek() >= 'a' && peek() <= 'z') ||
        (peek() >= 'A' && peek() <= 'Z') ||
        (peek() >= '0' && peek() <= '9') ||
        peek() === '_'
      ) val += advance();
      add(KEYWORDS.has(val) ? 'keyword' : 'identifier', val);
      continue;
    }

    // Multi-char operators.
    if ((ch === '=' || ch === '!' || ch === '<' || ch === '>') && peek(1) === '=') {
      add('op', advance() + advance());
      continue;
    }
    if (ch === '<' && peek(1) === '=') { add('op', '<='); advance(); advance(); continue; }
    if (ch === '>' && peek(1) === '=') { add('op', '>='); advance(); advance(); continue; }

    // Single-char operators and punctuation.
    if ('+-*/()=,<>'.includes(ch)) {
      add('op', advance());
      continue;
    }

    // Unknown character — skip it.
    advance();
  }

  add('eof', '');
  return tokens;
}
