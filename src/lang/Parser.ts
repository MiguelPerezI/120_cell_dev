// Recursive-descent parser for the HyperScript language subset.
// Consumes tokens from the lexer and produces an AST.

import type { Token } from './Lexer';
import { lex } from './Lexer';
import type { Expr, Stmt, IfStmt, ForStmt, AnimationStmt, MaxDepthStmt } from './Ast';

export interface ParseError {
  message: string;
  line: number;
  col: number;
}

class Parser {
  private pos = 0;
  private readonly tokens: Token[];

  constructor(source: string) {
    this.tokens = lex(source);
  }

  // ---- Public ----

  parseScript(): { ok: true; stmts: Stmt[] } | { ok: false; errors: ParseError[] } {
    const errors: ParseError[] = [];
    const stmts: Stmt[] = [];
    this.skipNewlines();
    while (!this.isEOF()) {
      try {
        const s = this.parseStmt();
        if (s) stmts.push(s);
        this.skipNewlines();
      } catch (e: any) {
        errors.push({ message: e.message, line: e.line ?? 0, col: e.col ?? 0 });
        this.synchronize();
        this.skipNewlines();
      }
    }
    return errors.length === 0 ? { ok: true, stmts } : { ok: false, errors };
  }

  // ---- Statement parsing ----

  private parseStmt(): Stmt | null {
    const t = this.peek();
    if (!t || t.type === 'eof' || t.type === 'newline') return null;

    switch (t.value) {
      case 'spawn':    return this.parseSpawn();
      case 'reflect':  return this.parseReflect();
      case 'let':      return this.parseLet();
      case 'if':       return this.parseIf();
      case 'for':      return this.parseFor();
      case 'repeat':   return this.parseRepeat();
      case 'set':      return this.parseSet();
      case 'export':   return this.parseExport();
      case 'focus':    return this.parseFocus();
      case 'highlight':return this.parseHighlight();
      case 'animation':return this.parseAnimation();
      case 'maxdepth': return this.parseMaxDepth();
      default:         throw this.err(`unexpected token "${t.value}"`);
    }
  }

  private parseSpawn(): Stmt {
    this.eat('keyword', 'spawn');
    let name: string | null = null;
    if (this.match('keyword', 'as')) {
      name = this.eat('identifier').value;
    }
    return { kind: 'Spawn', name };
  }

  private parseReflect(): Stmt {
    this.eat('keyword', 'reflect');
    this.eat('keyword', 'from');
    const source = this.parseExpr();
    this.eat('keyword', 'face');
    const face = this.parseExpr();
    this.eat('keyword', 'radius');
    const radius = this.parseExpr();
    let name: string | null = null;
    if (this.match('keyword', 'as')) {
      name = this.eat('identifier').value;
    }
    return { kind: 'Reflect', source, face, radius, name };
  }

  private parseLet(): Stmt {
    this.eat('keyword', 'let');
    const name = this.eat('identifier').value;
    this.eat('op', '=');
    const value = this.parseExpr();
    return { kind: 'Let', name, value };
  }

  private parseIf(): IfStmt {
    this.eat('keyword', 'if');
    const condition = this.parseExpr();
    this.eat('keyword', 'do');
    this.skipNewlines();
    const body = this.parseBlock();
    const elseIfs: { condition: Expr; body: Stmt[] }[] = [];

    while (this.match('keyword', 'else')) {
      if (this.match('keyword', 'if')) {
        const elifCond = this.parseExpr();
        this.eat('keyword', 'do');
        this.skipNewlines();
        elseIfs.push({ condition: elifCond, body: this.parseBlock() });
      } else {
        this.skipNewlines();
        this.match('keyword', 'do'); // optional — `else ... end` without `do` is allowed
        this.skipNewlines();
        const elseBody = this.parseBlock();
        return { kind: 'If', condition, body, elseIfs, elseBody };
      }
    }

    return { kind: 'If', condition, body, elseIfs, elseBody: null };
  }

  private parseFor(): ForStmt {
    this.eat('keyword', 'for');
    const loopVar = this.eat('identifier').value;
    this.eat('keyword', 'in');
    const iterExpr = this.parseExpr();
    this.eat('keyword', 'do');
    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'For', loopVar, iterExpr, body };
  }

  private parseRepeat(): Stmt {
    this.eat('keyword', 'repeat');
    const count = this.parseExpr();
    this.eat('keyword', 'do');
    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'Repeat', count, body };
  }

  private parseSet(): Stmt {
    this.eat('keyword', 'set');
    const key = this.eat('identifier').value;
    const value = this.parseExpr();
    return { kind: 'Set', key, value };
  }

  private parseExport(): Stmt {
    this.eat('keyword', 'export');
    this.eat('keyword', 'family');
    const filename = this.eat('string').value;
    return { kind: 'ExportFamily', filename };
  }

  private parseFocus(): Stmt {
    this.eat('keyword', 'focus');
    const t = this.peek();
    if (t.type === 'keyword' && t.value === 'null') {
      this.advance();
      return { kind: 'Focus', target: { kind: 'LiteralNull' } };
    }
    return { kind: 'Focus', target: this.parseExpr() };
  }

  private parseHighlight(): Stmt {
    this.eat('keyword', 'highlight');
    const t = this.peek();
    if (t.type === 'keyword' && t.value === 'null') {
      this.advance();
      return { kind: 'Highlight', target: { kind: 'LiteralNull' } };
    }
    return { kind: 'Highlight', target: this.parseExpr() };
  }

  private parseAnimation(): AnimationStmt {
    this.eat('keyword', 'animation');
    const state = this.eat('keyword');
    if (state.value !== 'on' && state.value !== 'off') {
      throw this.err(`expected "on" or "off", got "${state.value}"`);
    }
    const enabled = state.value === 'on';
    let velocity: number | undefined;
    if (this.match('keyword', 'vel')) {
      const velExpr = this.parseExpr();
      if (velExpr.kind !== 'LiteralNumber') throw this.err('velocity must be a number');
      velocity = (velExpr as any).value;
    }
    return { kind: 'Animation', enabled, velocity };
  }

  private parseMaxDepth(): MaxDepthStmt {
    this.eat('keyword', 'maxdepth');
    const n = this.parseExpr();
    if (n.kind !== 'LiteralNumber') throw this.err('maxdepth requires a number');
    return { kind: 'MaxDepth', value: (n as any).value };
  }

  /** Parse statements until `end` keyword (or EOF). */
  private parseBlock(): Stmt[] {
    const body: Stmt[] = [];
    while (!this.isEOF()) {
      this.skipNewlines();
      const t = this.peek();
      if (t.type === 'keyword' && (t.value === 'end' || t.value === 'else')) break;
      if (t.type === 'eof') break;
      const s = this.parseStmt();
      if (s) body.push(s);
      this.skipNewlines();
    }
    if (this.peek().type === 'keyword' && this.peek().value === 'end') {
      this.advance(); // consume `end`
    }
    return body;
  }

  // ---- Expression parsing (Pratt-like precedence climbing) ----

  private parseExpr(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.match('keyword', 'or')) {
      const op = 'or';
      const right = this.parseAnd();
      left = { kind: 'Binary', left, op, right };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseCmp();
    while (this.match('keyword', 'and')) {
      const op = 'and';
      const right = this.parseCmp();
      left = { kind: 'Binary', left, op, right };
    }
    return left;
  }

  private parseCmp(): Expr {
    let left = this.parseAdd();
    if (this.peek().type === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(this.peek().value)) {
      const op = this.advance().value;
      const right = this.parseAdd();
      return { kind: 'Binary', left, op, right };
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.match('op', '+') || this.match('op', '-')) {
      const op = this.prev().value;
      const right = this.parseMul();
      left = { kind: 'Binary', left, op, right };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (this.match('op', '*') || this.match('op', '/') || this.match('keyword', 'mod')) {
      const op = this.prev().value;
      const right = this.parseUnary();
      left = { kind: 'Binary', left, op, right };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.match('op', '-')) {
      return { kind: 'Unary', op: '-', expr: this.parseUnary() };
    }
    if (this.match('keyword', 'not')) {
      return { kind: 'Unary', op: 'not', expr: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const t = this.advance();

    if (t.type === 'number') {
      return { kind: 'LiteralNumber', value: parseFloat(t.value) };
    }
    if (t.type === 'string') {
      return { kind: 'LiteralString', value: t.value };
    }
    if (t.type === 'keyword') {
      switch (t.value) {
        case 'true': case 'on':  return { kind: 'LiteralBool', value: true };
        case 'false': case 'off': return { kind: 'LiteralBool', value: false };
        case 'null':              return { kind: 'LiteralNull' };
        case 'it':   return { kind: 'Variable', name: 'it' };
        case 'last': return { kind: 'Variable', name: 'last' };
        case 'depth': return { kind: 'Variable', name: 'depth' };
        case 'count': return { kind: 'Variable', name: 'count' };
        case 'pi':   return { kind: 'LiteralNumber', value: Math.PI };
        default: throw this.err(`unexpected keyword "${t.value}" in expression`);
      }
    }
    if (t.type === 'identifier') {
      const name = t.value;
      // Call expressions: faces_of(...), range(...)
      if (name === 'faces_of' || name === 'range' || name === 'face_radius') {
        return this.parseCallRest(name);
      }
      return { kind: 'Variable', name };
    }
    // Parenthesized expression.
    if (t.type === 'op' && t.value === '(') {
      const expr = this.parseExpr();
      this.eat('op', ')');
      return expr;
    }

    throw this.err(`unexpected token "${t.value}"`);
  }

  private parseCallRest(name: string): Expr {
    this.eat('op', '(');
    const args: Expr[] = [];
    if (!(this.peek().type === 'op' && this.peek().value === ')')) {
      args.push(this.parseExpr());
      while (this.match('op', ',')) {
        args.push(this.parseExpr());
      }
    }
    this.eat('op', ')');
    return { kind: 'Call', name, args };
  }

  // ---- Token helpers ----

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'eof', value: '', line: 0, col: 0 };
  }

  private advance(): Token {
    return this.tokens[this.pos++] ?? { type: 'eof', value: '', line: 0, col: 0 };
  }

  private prev(): Token {
    return this.tokens[this.pos - 1] ?? { type: 'eof', value: '', line: 0, col: 0 };
  }

  private match(type: Token['type'], value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    this.advance();
    return true;
  }

  private eat(type: Token['type'], value?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      const expect = value ? `"${value}"` : `<${type}>`;
      throw this.err(`expected ${expect}, got "${t.value || '<eof>'}"`);
    }
    return this.advance();
  }

  private isEOF(): boolean {
    return this.peek().type === 'eof';
  }

  private skipNewlines(): void {
    while (this.peek().type === 'newline') this.advance();
  }

  /** On error, skip to next newline to continue parsing remaining statements. */
  private synchronize(): void {
    while (!this.isEOF() && this.peek().type !== 'newline') this.advance();
    this.skipNewlines();
  }

  private err(message: string): Error & { line: number; col: number } {
    const t = this.peek();
    return Object.assign(new Error(`${message} at line ${t.line}, col ${t.col}`), {
      line: t.line, col: t.col,
    });
  }
}

export function parse(source: string) {
  return new Parser(source).parseScript();
}
