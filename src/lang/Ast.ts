// AST node types for the HyperScript language.
// Tagged unions discriminated by `kind`.

// ---- Expressions ----

export interface LiteralNumber { kind: 'LiteralNumber'; value: number }
export interface LiteralString { kind: 'LiteralString'; value: string }
export interface LiteralBool   { kind: 'LiteralBool'; value: boolean }
export interface LiteralNull   { kind: 'LiteralNull' }
export interface Variable      { kind: 'Variable'; name: string }
export interface Binary        { kind: 'Binary'; left: Expr; op: string; right: Expr }
export interface Unary         { kind: 'Unary'; op: string; expr: Expr }
export interface CallExpr      { kind: 'Call'; name: string; args: Expr[] }

export type Expr =
  | LiteralNumber | LiteralString | LiteralBool | LiteralNull
  | Variable | Binary | Unary | CallExpr;

// ---- Statements ----

export interface SpawnStmt     { kind: 'Spawn'; name: string | null }
export interface ReflectStmt   { kind: 'Reflect'; source: Expr; face: Expr; radius: Expr; name: string | null }
export interface LetStmt       { kind: 'Let'; name: string; value: Expr }
export interface SetStmt       { kind: 'Set'; key: string; value: Expr }
export interface ExportStmt    { kind: 'ExportFamily'; filename: string }
export interface FocusStmt     { kind: 'Focus'; target: Expr }
export interface HighlightStmt { kind: 'Highlight'; target: Expr }

export interface IfStmt {
  kind: 'If';
  condition: Expr;
  body: Stmt[];
  elseIfs: { condition: Expr; body: Stmt[] }[];
  elseBody: Stmt[] | null;
}

export interface ForStmt {
  kind: 'For';
  loopVar: string;
  iterExpr: Expr;
  body: Stmt[];
}

export interface RepeatStmt {
  kind: 'Repeat';
  count: Expr;
  body: Stmt[];
}

export interface AnimationStmt {
  kind: 'Animation';
  enabled: boolean;
  velocity?: number;
}

export interface MaxDepthStmt {
  kind: 'MaxDepth';
  value: number;
}

export type Stmt =
  | SpawnStmt | ReflectStmt | LetStmt | SetStmt
  | ExportStmt | FocusStmt | HighlightStmt
  | IfStmt | ForStmt | RepeatStmt | AnimationStmt | MaxDepthStmt;
