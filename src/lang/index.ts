// HyperScript public API. Parses source text and executes it against a
// DodecScene instance.

import { parse } from './Parser';
import { Interpreter, type ExecutionResult, type LogLine } from './Interpreter';
import type { Stmt } from './Ast';
import type { DodecScene } from '../scene/DodecScene';
import type { ParseError } from './Parser';

export type { ExecutionResult, LogLine, Stmt, ParseError };

/** Parse source into an AST without executing. */
export function parseScript(source: string): { ok: true; stmts: Stmt[] } | { ok: false; errors: ParseError[] } {
  return parse(source);
}

/** Parse and execute HyperScript source against the given scene. */
export function executeScript(source: string, scene: DodecScene): ExecutionResult {
  const result = parse(source);
  if (!result.ok) {
    return {
      logs: result.errors.map(e => ({
        level: 'error' as const,
        message: `${e.message}`,
      })),
    };
  }
  return new Interpreter(scene).execute(result.stmts);
}
