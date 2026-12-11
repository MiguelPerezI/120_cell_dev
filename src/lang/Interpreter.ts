// Tree-walking interpreter for HyperScript. Maps AST nodes to DodecScene
// engine calls — no duplicate geometry logic.

import type { Expr, Stmt } from './Ast';
import { DodecInstance, type DodecScene } from '../scene/DodecScene';
import type { DodecInstance as IDodecInstance } from '../scene/DodecScene';
import { DODEC_VERTICES, DODEC_FACES } from '../data/dodec';
import { buildFamilySnapshotData } from '../lib/instanceExport';
import { showStlDialog } from '../ui/StlDialog';

export interface LogLine {
  level: 'ok' | 'error' | 'anim';
  message: string;
}

export interface ExecutionResult {
  logs: LogLine[];
}

export class Interpreter {
  private readonly scene: DodecScene;
  private vars = new Map<string, any>();
  private lastResult: any = null;
  private lastInstance: IDodecInstance | null = null;
  readonly logs: LogLine[] = [];

  constructor(scene: DodecScene) {
    this.scene = scene;
  }

  execute(stmts: Stmt[]): ExecutionResult {
    this.logs.length = 0;
    // Seed built-in variables from current scene state.
    this.refreshBuiltins();
    try {
      for (const stmt of stmts) {
        this.evalStmt(stmt);
      }
    } catch (e: any) {
      this.logs.push({ level: 'error', message: e.message ?? String(e) });
    }
    return { logs: this.logs };
  }

  // ---- Statement evaluation ----

  private evalStmt(s: Stmt): void {
    switch (s.kind) {
      case 'Spawn':       this.evalSpawn(s); break;
      case 'Reflect':     this.evalReflect(s); break;
      case 'Let':         this.evalLet(s); break;
      case 'If':          this.evalIf(s); break;
      case 'For':         this.evalFor(s); break;
      case 'Repeat':      this.evalRepeat(s); break;
      case 'Set':         this.evalSet(s); break;
      case 'ExportFamily':this.evalExportFamily(s); break;
      case 'Focus':       this.evalFocus(s); break;
      case 'Highlight':   this.evalHighlight(s); break;
      case 'Animation':   this.evalAnimation(s); break;
      case 'MaxDepth':    this.evalMaxDepth(s); break;
    }
  }

  private evalSpawn(s: Stmt & { kind: 'Spawn' }): void {
    const inst = this.scene.instances.length > 0
      ? this.createSeed(s.name)
      : this.createSeed(s.name);
    this.lastInstance = inst;
    this.lastResult = inst;
    this.logs.push({ level: 'ok', message: `spawned D${inst.id}` });
  }

  private evalReflect(s: Stmt & { kind: 'Reflect' }): void {
    const sourceId = this.resolveGeoId(this.evalExpr(s.source));
    const faceId = this.evalExpr(s.face);
    const radius = this.evalExpr(s.radius);
    if (typeof sourceId !== 'number') throw new Error('source must be a geometry reference');
    if (typeof faceId !== 'number') throw new Error('face must be a number');
    if (typeof radius !== 'number') throw new Error('radius must be a number');

    let inst: DodecInstance;
    let level: 'ok' | 'anim';
    if (this.scene.animationEnabled) {
      inst = this.scene.reflectFromFaceAnimated(sourceId, faceId, radius);
      level = 'anim';
    } else {
      inst = this.scene.reflectFromFace(sourceId, faceId, radius);
      level = 'ok';
    }
    if (s.name) this.vars.set(s.name, inst);
    this.lastInstance = inst;
    this.lastResult = inst;
    this.logs.push({ level, message: `D${inst.id} ← D${sourceId}.face(${faceId})  r=${radius.toFixed(3)}` });
  }

  private evalLet(s: Stmt & { kind: 'Let' }): void {
    const value = this.evalExpr(s.value);
    this.vars.set(s.name, value);
    this.lastResult = value;
  }

  private evalIf(s: Stmt & { kind: 'If' }): void {
    if (this.isTruthy(this.evalExpr(s.condition))) {
      for (const st of s.body) this.evalStmt(st);
      return;
    }
    for (const elif of s.elseIfs) {
      if (this.isTruthy(this.evalExpr(elif.condition))) {
        for (const st of elif.body) this.evalStmt(st);
        return;
      }
    }
    if (s.elseBody) {
      for (const st of s.elseBody) this.evalStmt(st);
    }
  }

  private evalFor(s: Stmt & { kind: 'For' }): void {
    const iter = this.evalExpr(s.iterExpr);
    if (!Array.isArray(iter)) throw new Error('for-in requires an array (range or faces_of)');

    for (const val of iter) {
      this.vars.set(s.loopVar, val);
      this.lastResult = val;
      for (const st of s.body) this.evalStmt(st);
    }
  }

  private evalRepeat(s: Stmt & { kind: 'Repeat' }): void {
    const n = this.evalExpr(s.count);
    if (typeof n !== 'number') throw new Error('repeat count must be a number');
    for (let i = 0; i < n; i++) {
      this.vars.set('i', i);
      this.lastResult = i;
      for (const st of s.body) this.evalStmt(st);
    }
  }

  private evalSet(s: Stmt & { kind: 'Set' }): void {
    const value = this.evalExpr(s.value);
    switch (s.key) {
      case 'tug':
        if (typeof value !== 'number') throw new Error('tug must be a number');
        this.scene.tugMultiplier = value;
        break;
      case 'wireframes':
        this.scene.visibilityFlags.wireframes = this.isTruthy(value);
        break;
      case 'emitters':
        this.scene.visibilityFlags.emitterPoints = this.isTruthy(value);
        break;
      case 'spheres':
        this.scene.visibilityFlags.inversionSpheres = this.isTruthy(value);
        break;
      case 'max_depth':
        if (typeof value !== 'number') throw new Error('max_depth must be a number');
        this.vars.set('max_depth_limit', value);
        break;
      default:
        throw new Error(`unknown setting "${s.key}". Valid: tug, wireframes, emitters, spheres, max_depth`);
    }
    this.logs.push({ level: 'ok', message: `set ${s.key} = ${value}` });
  }

  private evalExportFamily(s: Stmt & { kind: 'ExportFamily' }): void {
    if (this.scene.instances.length === 0) {
      this.logs.push({ level: 'error', message: 'no instances to export' });
      return;
    }
    const data = buildFamilySnapshotData(this.scene.instances);
    showStlDialog(data, s.filename, 'Recursive Family');
    this.logs.push({ level: 'ok', message: `export family → ${s.filename}  (${this.scene.instances.length} pieces)` });
  }

  private evalFocus(s: Stmt & { kind: 'Focus' }): void {
    if (s.target.kind === 'LiteralNull') {
      this.scene.highlightInstance(null);
      this.logs.push({ level: 'ok', message: 'focus cleared' });
      return;
    }
    const id = this.resolveGeoId(this.evalExpr(s.target));
    this.scene.flyToInstance(id);
    this.logs.push({ level: 'ok', message: `focus D${id}` });
  }

  private evalHighlight(s: Stmt & { kind: 'Highlight' }): void {
    if (s.target.kind === 'LiteralNull') {
      this.scene.highlightInstance(null);
      this.logs.push({ level: 'ok', message: 'highlight cleared' });
      return;
    }
    const id = this.resolveGeoId(this.evalExpr(s.target));
    this.scene.highlightInstance(id);
    this.logs.push({ level: 'ok', message: `highlight D${id}` });
  }

  private evalAnimation(s: Stmt & { kind: 'Animation' }): void {
    this.scene.animationEnabled = s.enabled;
    if (s.velocity !== undefined) this.scene.animationVelocity = s.velocity;
    const velStr = s.velocity != null ? ` vel=${s.velocity.toFixed(2)}` : '';
    this.logs.push({ level: 'ok', message: `animation ${s.enabled ? 'on' : 'off'}${velStr}` });
  }

  private evalMaxDepth(s: Stmt & { kind: 'MaxDepth' }): void {
    this.scene.maxDepth = s.value;
    this.logs.push({ level: 'ok', message: `max depth set to ${s.value}` });
  }

  // ---- Expression evaluation ----

  private evalExpr(e: Expr): any {
    switch (e.kind) {
      case 'LiteralNumber': return e.value;
      case 'LiteralString': return e.value;
      case 'LiteralBool':   return e.value;
      case 'LiteralNull':   return null;
      case 'Variable':      return this.evalVariable(e.name);
      case 'Binary': {
        const l = this.evalExpr(e.left);
        const r = this.evalExpr(e.right);
        return this.evalBinary(e.op, l, r);
      }
      case 'Unary': {
        const v = this.evalExpr(e.expr);
        switch (e.op) {
          case '-':   return -v;
          case 'not': return !this.isTruthy(v);
          default: throw new Error(`unknown unary operator "${e.op}"`);
        }
      }
      case 'Call': {
        const args = e.args.map(a => this.evalExpr(a));
        return this.evalCall(e.name, args);
      }
    }
  }

  private evalVariable(name: string): any {
    // Built-in dynamic vars.
    if (name === 'it')   return this.lastResult;
    if (name === 'last') return this.lastInstance ?? this.scene.instances[this.scene.instances.length - 1] ?? null;
    if (name === 'depth') {
      let max = 0;
      for (const i of this.scene.instances) if (i.depth > max) max = i.depth;
      return max;
    }
    if (name === 'count') return this.scene.instances.length;

    // User variable.
    if (this.vars.has(name)) return this.vars.get(name);

    // Geometry reference: D0, D1, D7, etc.
    const geoMatch = /^D(\d+)$/.exec(name);
    if (geoMatch) {
      const id = parseInt(geoMatch[1], 10);
      return this.scene.instances.find(i => i.id === id) ?? null;
    }

    throw new Error(`unknown identifier "${name}"`);
  }

  private evalBinary(op: string, l: any, r: any): any {
    switch (op) {
      case '+':  return l + r;
      case '-':  return l - r;
      case '*':  return l * r;
      case '/':  return l / r;
      case 'mod': return l % r;
      case '==': return l === r;
      case '!=': return l !== r;
      case '<':  return l < r;
      case '>':  return l > r;
      case '<=': return l <= r;
      case '>=': return l >= r;
      case 'and': return this.isTruthy(l) && this.isTruthy(r);
      case 'or':  return this.isTruthy(l) || this.isTruthy(r);
      default: throw new Error(`unknown operator "${op}"`);
    }
  }

  private evalCall(name: string, args: any[]): any {
    switch (name) {
      case 'range': {
        const [a, b, step] = args;
        if (args.length === 1) {
          const result: number[] = [];
          for (let i = 0; i < a; i++) result.push(i);
          return result;
        }
        if (args.length === 2) {
          const result: number[] = [];
          for (let i = a; i < b; i++) result.push(i);
          return result;
        }
        const result: number[] = [];
        for (let i = a; i < b; i += step ?? 1) result.push(i);
        return result;
      }
      case 'face_radius': {
        if (args.length !== 2) throw new Error('face_radius(instance, faceIndex) requires 2 arguments');
        const id = this.resolveGeoId(args[0]);
        if (typeof args[1] !== 'number') throw new Error('face index must be a number');
        if (args[1] < 0 || args[1] >= 12) throw new Error('face index must be 0-11');
        return this.scene.getFaceCircumradius(id, args[1]);
      }
      case 'faces_of': {
        // Validate argument is a geometry ref; always 12 faces per dodecahedron.
        this.resolveGeoId(args[0]);
        return Array.from({ length: 12 }, (_, i) => i);
      }
      default: throw new Error(`unknown function "${name}"`);
    }
  }

  // ---- Helpers ----

  private resolveGeoId(val: any): number {
    if (typeof val === 'number') return val;
    if (val && typeof val === 'object' && 'id' in val) return val.id;
    throw new Error(`cannot resolve geometry reference from "${val}"`);
  }

  private isTruthy(val: any): boolean {
    if (val === null || val === undefined) return false;
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    return true;
  }

  private createSeed(name: string | null): IDodecInstance {
    const inst = DodecInstance.create(
      DODEC_VERTICES, DODEC_FACES,
      this.scene.spec,
      this.scene.cellMat, this.scene.edgeMat,
      this.scene.cylinderGeo, this.scene.cylinderMat,
    );
    this.scene.addInstance(inst);
    if (name) this.vars.set(name, inst);
    return inst;
  }

  private refreshBuiltins(): void {
    // depth/count are dynamic — evaluated fresh each read.
  }
}
