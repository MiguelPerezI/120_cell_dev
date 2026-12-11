# HyperScript — A Recursive Conformal Geometry Language

## Documentation Synchronization Policy

Any modification to the HyperScript language implementation must be reflected in both:
1. `docs/hyperscript-language.md` (this specification)
2. `docs/hyperscript-language-user-manual.md` (user manual)

This includes new keywords, syntax changes, runtime behavior, parser updates, geometry semantics, variable semantics, loop semantics, export systems, console behavior, and all language-level features. Both documents must remain synchronized with the implementation.

---

## Overview

HyperScript is a domain-specific scripting language for programmatic recursive
spherical inversion geometry. It replaces manual face-clicking and
sphere-dragging with readable, composable scripts that can generate entire
inversion hierarchies automatically.

### Why a custom language?

The interactive sandbox is expressive but manual. You hover a face, drag a
sphere, right-click to commit — one dodecahedron at a time. This doesn't scale
to complex recursive structures.

HyperScript lets you describe geometry operations directly:

```py
# Interactive (manual):            HyperScript (automatic):
#                                  spawn
# hover face 11                    reflect from it face 11 radius 3.2
# drag to r=3.2                      
# right-click commit               
```

Complex constructions that would take minutes of clicking become one-liners:

```py
for face in faces_of(D3) do
    reflect from D3 face face radius 1.5
end
```

### Design philosophy

HyperScript is designed to feel like a **conversation with the geometry
engine** — direct commands for simple operations, structured blocks for
composition, and mathematical expressiveness for the domain.

| Principle | How it shows up |
|-----------|----------------|
| **Familiar** | `#` comments, `let` variables, `if/for/while` — reads like Python meets bash |
| **Direct** | Simple things are one command: `spawn`, `reflect from D0 face 3 radius 2.1` |
| **Composable** | Functions, loops, conditionals — build complexity from simple pieces |
| **Tolerant** | Optional commas, flexible whitespace, auto-naming when you omit labels |
| **Geometric** | Keywords match the domain: `reflect`, `face`, `radius`, `depth` |

---

## Quick Tour

### Your first script

```py
# Create a seed dodecahedron.
spawn

# Reflect from face 3 with a 2.5-unit inversion sphere.
reflect from D0 face 3 radius 2.5

# Reflect again from the child's face 7.
reflect from D1 face 7 radius 1.8
```

Run this and the engine builds the full 3-generation family tree automatically.

### Variables and references

```py
let r = 2.3
let target_face = 5

spawn as seed
reflect from seed face target_face radius r

# `it` always refers to the last created/changed instance.
reflect from it face 1 radius 1.2
reflect from it face 8 radius 1.6
```

### Loops and iteration

```py
# Reflect from every face of D0.
for face in faces_of(D0) do
    reflect from D0 face face radius 1.5
end

# Generate 12 random children from the last instance.
for i in range(12) do
    reflect from last face random_face() radius random(1.0, 4.0)
end

# Repeat shorthand — same thing, less syntax.
repeat 12 do
    reflect from last face random_face() radius random(1.0, 4.0)
end
```

### Conditionals

```py
for face in faces_of(D0) do
    if face mod 3 == 0 do
        reflect from D0 face face radius 3.0
    else if face mod 3 == 1 do
        reflect from D0 face face radius 1.5
    else
        # Skip every third face entirely.
        continue
    end
end
```

### Functions

```py
fn flower(center, petals, bloom_radius) do
    for i in range(petals) do
        let f = int(i * 12 / petals)
        reflect from center face f radius bloom_radius
    end
end

fn spiral(start, steps, base_radius) do
    let current = start
    for i in range(steps) do
        let r = base_radius * (1.0 + i * 0.3)
        let f = i mod 12
        current = reflect from current face f radius r
    end
end

# Compose them.
spawn as root
flower(root, 6, 2.0)
spiral(root, 8, 1.5)
```

### Constraints and configuration

```py
# Cap recursion depth globally.
set max_depth 8

# Auto-commit reflections (no preview step).
set auto_commit on

# Tug multiplier for the interactive side.
set tug 1.5

# Show/hide visual elements.
set wireframes off
set emitters on
```

### Export

```py
# Export the entire family tree as one STL.
export family "spiral_flower.stl"

# Export a single instance.
export D7 "cell_7.stl"
```

---

## Language Reference

### Comments

```py
# Single-line comment.
# There are no multi-line comments; use repeated # lines.
```

### Literals

| Type | Examples |
|------|----------|
| Number | `3`, `2.5`, `-0.7`, `1e-3` |
| String | `"hello"`, `"family_01.stl"` |
| Boolean | `on`, `off`, `true`, `false` |
| Geometry ref | `D0`, `D7`, `it`, `last` |
| Null | `null` |
| List | `[1, 2, 3]`, `[D0, D1, D3]` |

Numbers are floating-point. Integer coercion is available via `int()`.

Strings support escape sequences: `\n`, `\t`, `\"`, `\\`.

Booleans: both `on`/`off` (more natural for settings) and `true`/`false` (more
natural for expressions) are accepted everywhere.

### Variables

```py
let name = expression
```

Variables are dynamically typed. Reassign with another `let`.

```py
let r = 2.3
let r = r * 1.5    # r is now 3.45
```

Special implicit variables:

| Variable | Meaning |
|----------|---------|
| `it` | The most recent expression result (updated after every statement). |
| `last` | The most recently created/committed instance. |
| `depth` | Current maximum recursion depth in the scene. |
| `count` | Current number of instances in the scene. |

### Commands

#### `spawn`

Create a new seed dodecahedron at the origin.

```py
spawn
spawn as seed              # name it
spawn as D5                # explicit ID (must not collide)
```

Returns: the new `DodecInstance` reference.

#### `reflect`

Perform spherical inversion through a face of a source instance.

```py
reflect from <instance> face <n> radius <r>
reflect from <instance> face <n> radius <r> as <name>
```

- `face <n>`: local face index, 0–11 (pentagon faces of a dodecahedron).
- `radius <r>`: inversion sphere radius in world units. Must be > 0.
- `as <name>`: optional explicit name for the child. Auto-named if omitted.

Examples:

```py
reflect from D0 face 3 radius 2.5
reflect from D0 face 7 radius 1.8 as special_child
reflect from it face 0 radius 0.9
```

What happens internally:
1. Computes the face circumcenter (3D circle center of the 5 concyclic face vertices).
2. Places the inversion sphere center at the circumcenter, offset outward along the face normal by `radius`.
3. Spherically inverts the source instance's vertices through the sphere.
4. Ensures outward-facing normals on the result.
5. Creates and commits a new `DodecInstance`.

Returns: the new child instance reference.

#### `delete`

Remove an instance and all its descendants.

```py
delete D7
```

Includes all recursively child instances (transitively through `parentId`).
Pushed to the undo stack — undoable via the manual CTRL+Z path.

#### `export`

Export geometry to STL.

```py
export family "filename.stl"      # merge all instances
export <instance> "filename.stl"  # single instance
```

Opens the standard STL dialog showing piece count, vertex count, and file size.

#### `focus` / `highlight`

Camera and selection control.

```py
focus D5              # fly camera to instance
highlight D5          # cyan glow highlight
highlight null        # clear highlight
```

#### `set`

Configure engine parameters.

```py
set max_depth 8              # cap recursion depth
set auto_commit on           # commit without preview step
set tug 1.5                  # tug sensitivity multiplier
set wireframes on | off      # edge visibility
set emitters on | off        # emitter point visibility  
set spheres on | off         # inversion sphere visibility
set labels on | off          # face label visibility
```

### Control flow

#### `if` / `else if` / `else`

```py
if condition do
    statements
else if condition do
    statements
else
    statements
end
```

Short form (single statement, no `end`):

```py
if depth < 4 do reflect from D0 face 5 radius 2.0 end
```

Conditions: comparison operators (`==`, `!=`, `<`, `>`, `<=`, `>=`), logical
operators (`and`, `or`, `not`), arithmetic in conditions.

```py
if depth < max_depth and radius > 0.5 do
    reflect from current face 3 radius radius
end
```

#### `for` loop

```py
# Iterate over a range.
for i in range(12) do
    statements
end

# Iterate over faces of an instance (0–11).
for face in faces_of(D3) do
    statements
end

# Iterate over a list.
for item in [D0, D1, D5] do
    statements
end

# Iterate over all instances.
for inst in all do
    statements
end
```

`range(n)` produces 0, 1, 2, ..., n-1.
`range(a, b)` produces a, a+1, ..., b-1.
`range(a, b, step)` produces a, a+step, ..., stopping before b.

#### `while` loop

```py
while condition do
    statements
end

# Example: grow until we hit the depth limit.
while count < 50 and depth < 8 do
    reflect from last face random_face() radius random(1.0, 3.0)
end
```

#### `repeat` loop

Syntactic sugar — a fixed-count loop with implicit counter.

```py
repeat 12 do
    reflect from last face random_face() radius random(1.0, 4.0)
end
```

#### `break` / `continue`

```py
for face in faces_of(D0) do
    if face == 6 do break end       # exit loop entirely
    if face mod 2 == 0 do continue end  # skip to next iteration
    reflect from D0 face face radius 1.5
end
```

### Functions

```py
fn name(param1, param2, ...) do
    statements
end
```

- Parameters are dynamically typed.
- The last expression in the function body is the return value.
- Use `return expr` for early exit.
- Functions can be called before definition (hoisted).

```py
fn ring(center, radius) do
    for face in faces_of(center) do
        reflect from center face face radius radius
    end
end

ring(D0, 2.0)
ring(D3, 1.2)
```

### Expressions and operators

Operators in precedence order:

| Precedence | Operators | Description |
|------------|-----------|-------------|
| 1 | `-x`, `not x` | Unary negation, logical not |
| 2 | `*`, `/`, `mod` | Multiplication, division, modulo |
| 3 | `+`, `-` | Addition, subtraction |
| 4 | `<`, `>`, `<=`, `>=` | Comparison |
| 5 | `==`, `!=` | Equality |
| 6 | `and` | Logical AND |
| 7 | `or` | Logical OR |

Parentheses `( )` override precedence as usual.

```py
let area = pi * r * r
let is_small = radius < 1.0
let valid = depth < max_depth and count < 50
let stepped = (i + 1) * 0.5
```

### Built-in functions

| Function | Description |
|----------|-------------|
| `random()` | Random float in [0, 1) |
| `random(lo, hi)` | Random float in [lo, hi) |
| `random_face()` | Random face index 0–11 |
| `range(n)` | Array [0, 1, ..., n-1] |
| `range(a, b)` | Array [a, a+1, ..., b-1] |
| `range(a, b, step)` | Array [a, a+step, ...] |
| `faces_of(inst)` | Array [0, 1, ..., 11] for the instance |
| `face_radius(inst, face)` | World-space circumradius of the specified face |
| `int(x)` | Truncate toward zero |
| `abs(x)` | Absolute value |
| `sin(x)`, `cos(x)`, `tan(x)` | Trig (radians) |
| `sqrt(x)` | Square root |
| `pow(x, y)` | x^y |
| `pi` | 3.14159... |
| `count` | Current number of instances |
| `max_depth` | Current max recursion depth |

### Geometry reference expressions

```py
D0              # instance by ID
D7              # instance by ID
it              # last expression result (any type)
last            # last created instance (always a geometry ref)
D0.face(3)      # face accessor — used only as argument to `reflect`
D3.parent       # parent instance reference (or null for seed)
D3.children     # list of direct child instances
D3.depth        # recursion depth of this instance (0 for seed)
```

---

## Comparison with the Original `.hyper` Proposal

The improvements.txt draft proposed a language with good ideas but
inconsistencies that would make it hard to learn and parse reliably.

| Aspect | Original `.hyper` | HyperScript (this proposal) |
|--------|-------------------|-----------------------------|
| **Syntax consistency** | Mixed: sometimes `radius: 3.2` in `{ }`, sometimes `radius 2.3 commit` inline | One way: `radius <value>` always |
| **Variables** | None | `let x = expr` |
| **Conditionals** | None | `if/else if/else` |
| **Functions** | None | `fn name(params) do ... end` |
| **Loops** | Only `repeat 12 { }` | `for...in`, `while`, `repeat` |
| **Blocks** | `{ }` with inconsistent content | `do...end` with uniform statement lists |
| **Comments** | Not specified | `#` line comments |
| **Implicit refs** | `current` (ambiguous) | `it` (last result), `last` (last geometry) |
| **Param passing** | Mixed positional + `{key: val}` blocks | Keyword arguments in command position: `face 3 radius 2.5` |
| **Error recovery** | Not addressed | Designed for clear error messages with line/column positions |

### Why `do...end` instead of `{ }`?

- Reads naturally: *"if depth < 8 **do** reflect ... **end**"*
- No brace-matching confusion in nested blocks
- Works well in a REPL (hitting Enter after `do` continues the block)
- Distinct from the JSON-like `{ }` used for STL export metadata elsewhere in the project
- Familiar from Lua, Ruby, Elixir — all known for approachability

### Why `#` comments?

Both bash and Python use `#`. It's the most widely recognized comment character.

### Why `let` for variables?

`let` is used in JavaScript, Rust, Swift, and many modern languages. It's a
clear, unambiguous keyword that signals "I'm creating a binding." No ambiguity
with assignment (which `x = 3` alone would have — is that creating or mutating?).

---

## Example: Complete Scripts

### 1. Recursive flower

```py
# Generate a 6-petal flower around the seed.
spawn as root

fn petal_chain(start, steps, radius) do
    let cur = start
    for i in range(steps) do
        let f = (i * 2) mod 12
        cur = reflect from cur face f radius radius
    end
end

for face in faces_of(root) do
    let child = reflect from root face face radius 2.0
    petal_chain(child, 3, 0.8)
end

export family "flower.stl"
```

### 2. Depth-limited recursive explosion

```py
set max_depth 6
spawn

while count < 200 do
    # Pick a random instance that still has room for children.
    let candidates = all
    # Reflect from a random face with random radius.
    reflect from random_choice(candidates) face random_face() radius random(0.5, 3.5)
end

export family "explosion.stl"
```

### 3. Symmetric icosahedral approximation

```py
spawn as core

# Dodecahedron has 12 faces — generate symmetric children.
for face in faces_of(core) do
    let child = reflect from core face face radius 2.2
    # Each child gets a ring around face 0.
    for f in range(1, 12) do
        reflect from child face f radius 0.9
    end
end

focus core
export family "symmetric.stl"
```

---

## Implementation Roadmap

### Lexer

Token types: `keyword` (spawn, reflect, for, if, ...), `identifier` (variable
names, instance refs), `number`, `string`, `operator`, `newline`, `indent`/`dedent`
(if using significant indentation).

The lexer is straightforward — no complex string interpolation, no regex
literals, no heredocs. ~300 lines of TypeScript.

### Parser

Recursive descent parser producing a simple AST.

AST node types:
- `Command` — spawn, reflect, delete, export, focus, highlight, set
- `Let` — variable binding
- `If` — conditional with optional else-if/else chains
- `For` — for-in loop
- `While` — while loop
- `Repeat` — repeat-count loop
- `FnDef` — function definition
- `FnCall` — function call
- `Binary`, `Unary` — expressions
- `Literal` — numbers, strings, bools, null
- `Variable` — variable reference
- `Block` — sequence of statements

~400 lines of TypeScript.

### Interpreter

Walks the AST and calls into the DodecScene engine.

Requires one new public API method on `DodecScene`:

```typescript
// Programmatic reflection — no mouse interaction needed.
reflectFromFace(
  sourceInstanceId: number,
  faceId: number,
  radius: number,
): DodecInstance
```

This method:
1. Resolves the source instance and face.
2. Computes the circumcenter of the 5 face vertices.
3. Places the inversion center at `circumcenter + normal * radius`.
4. Spherically inverts the source vertices.
5. Ensures outward normals.
6. Creates a `DodecInstance` with lineage (parentId, sourceFaceId, depth+1).
7. Adds it to the scene and `instances` array, pushes to undo stack.
8. Returns the new instance.

Everything else (variables, loops, conditionals, functions) is standard
tree-walking interpreter logic. ~500 lines of TypeScript.

### Console UI

A bottom-docked REPL panel:
- Single-line input with Enter-to-execute.
- Arrow-up/down for command history (stored in `localStorage`).
- Multi-line mode: if the line ends with `do`, the next Enter continues the block
  instead of executing. Block closes on `end`.
- Syntax highlighting via a lightweight token-colorizer.
- Error messages appear inline in muted red below the input line.

The console is a separate UI component (`src/ui/HyperConsole.ts`) that mounts
into `#ui` and communicates with the interpreter.

### `.hyper` file import

A file upload button triggers `FileReader` → interpreter. The interpreter runs
the script against the current scene. Script execution is atomic — if a parse
error occurs, no partial geometry is created.

---

## Design Notes

### Why not just embed Python or Lua?

Embedding a real language sounds appealing but has real costs in a browser
context:

- **Python**: Pyodide is ~6 MB compressed. Heavy for a geometric sandbox.
- **Lua**: lua.vm.js exists but is unmaintained. Fengari is ~200 KB but the
  Lua standard library doesn't know about dodecahedra.
- **JavaScript (`eval`)**: Too permissive, no domain-specific guardrails,
  security concerns with file sharing.

A custom 1–2 KB parser gives us:
- Domain keywords that read naturally.
- Meaningful error messages ("unknown face index 14 on D3" vs "TypeError").
- Controlled execution (no `fetch()`, no `while(true){}` without a timeout).
- Trivial to sandbox and safe to share as `.hyper` files.

### Syntax tolerance

HyperScript is lenient where it helps readability:

```py
# These are all equivalent:
reflect from D0 face 3 radius 2.5
reflect from D0, face 3, radius 2.5
reflect(from: D0, face: 3, radius: 2.5)
```

The parser accepts optional commas between arguments and optional parentheses
around command arguments. This lets users choose the style that reads best to
them.

### Error messages

Error messages follow the Rust/Elm philosophy: point to the exact location and
suggest a fix.

```
Error: unknown instance 'D7' at line 3, column 18
  reflect from D7 face 3 radius 2.5
                   ^^
  Instance D7 does not exist. Available instances: D0, D1, D2, D3.

Error: type mismatch at line 5, column 27
  let r = "hello" * 2
                    ^
  Cannot multiply a string by a number. Did you mean to use a number?
```
