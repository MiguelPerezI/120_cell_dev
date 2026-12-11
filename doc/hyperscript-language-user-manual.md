# HyperScript User Manual

## Documentation Synchronization Policy

This manual is also accessible inside the application — click the `[ ? ]` button in the Hyperbolic Console header to open it as a formatted popup.

Any modification to the HyperScript language must be reflected in both:
1. `docs/hyperscript-language.md` (language specification)
2. `docs/hyperscript-language-user-manual.md` (this manual)

This includes new keywords, syntax changes, runtime behavior, parser updates, geometry semantics, recursive execution rules, transformation logic, export systems, console behavior, variables, loops, and all language-level features. The specification and user manual must remain synchronized with the implementation.

---

## 1. Introduction

HyperScript is a domain-specific language for recursive conformal geometry construction using spherical inversion. It lets you procedurally generate recursive dodecahedral structures, inversion trees, and hyperbolic geometric systems through scripting instead of manual interaction.

Every operation in HyperScript maps directly to the underlying 3D inversion engine. When you type `reflect from D0 face 11 radius 3.262`, the exact same geometry pipeline fires as when you manually click face 11, drag to radius 3.262, and commit — the two paths are mathematically identical.

**Important:** The examples in this manual assume a fresh scene (no prior instances). If you run multiple examples in sequence, instance IDs will differ from what's shown. Use `as <name>` to bind instances to predictable variable names, or reference instances via `last` and variables rather than hardcoded `D0`/`D1` IDs.

---

## 2. Mental Model

Think of the system as a **family tree of dodecahedra** connected by inversion spheres.

```
D0 (root)
 ├── D1 (child of D0, face 11, r=3.26)
 │    ├── D3 (child of D1, face 4, r=1.7)
 │    └── D4 (child of D1, face 8, r=2.1)
 └── D2 (child of D0, face 3, r=2.0)
```

- **Every dodecahedron is a node** in the tree
- **Every `reflect` creates a child** from a parent's face
- **Every child retains inversion lineage** — it knows its parent, source face, and depth
- **Recursive structures form geometric trees** that grow outward from the root

A reflection is not a simple copy. It is a **spherical inversion** — the child geometry is the mathematical inversion of the parent through a sphere centered on the chosen face. This produces the characteristic curved, conformal structures of hyperbolic geometry.

---

## 3. Getting Started

### Opening the Console

In the left control panel, under the "RECURSIVE EXPORTS" section, click:

```
>_ HYPERBOLIC CONSOLE
```

The console slides up from the bottom of the screen. It has three states:
- **Hidden** — off-screen
- **Open** — full editor + output visible
- **Minimized** — header bar only (click `—` to toggle)

### Running Your First Command

Type into the editor:

```
spawn as D0
```

Press `[RUN]` (or `Ctrl+Enter`). You should see in the output:

```
[INFO] Previous recursive family cleared.
--- 14:32:05 ---
[OK] spawned D0
```

A single dodecahedron appears at the origin.

Each `[RUN]` clears all previously generated recursive geometry before executing the new script. This keeps the scene clean and prevents geometry accumulation across runs. The camera, UI, and console history are preserved.

### Reading the Output

The output area shows color-coded log lines:
- **Cyan** (`[OK]`) — commands that succeeded
- **Red** (`[ERROR]`) — something went wrong
- **Gray** (timestamp) — execution boundaries

### Importing Scripts

Click `[IMPORT .HYPER]` to load a `.hyper` script file. The file contents populate the editor and execute automatically.

---

## 4. Spawning Geometry

### Basic Spawn

```
spawn
```

Creates a single dodecahedron at the origin. No name is assigned — you'll need to reference it by its auto-assigned numeric ID (e.g., `D0`).

### Named Spawn

```
spawn as D0
```

Creates a dodecahedron and binds it to the name `D0`. You can use any name: `spawn as root`, `spawn as seed`, etc.

### Auto-Naming

If you spawn without `as`, the instance still gets a numeric ID. The first spawn is always `D0`, the next `D1`, and so on. You can reference any instance by its `D<id>` notation even if you didn't name it explicitly.

---

## 5. Reflecting from Faces

This is the core geometric operation. A reflection performs spherical inversion of a source dodecahedron through a sphere centered on one of its faces.

### Basic Reflection

```
reflect from D0 face 11 radius 3.262
```

This:
1. Takes dodecahedron `D0`
2. Computes the circumcenter of face 11
3. Places an inversion sphere centered along the face normal, at a distance such that the sphere's radius through the face vertices equals 3.262
4. Inverts all vertices of D0 through that sphere
5. Creates a new child dodecahedron from the inverted vertices
6. The child is auto-assigned the next available ID (e.g., `D1`)

### Named Reflection

```
reflect from D0 face 11 radius 3.262 as child1
```

The child is bound to the name `child1` for later reference.

### Face Indices

Each dodecahedron has 12 faces, numbered 0 through 11. Use `faces_of(D0)` to get the full list programmatically.

### Radius

The radius controls the inversion sphere size. Larger radii produce children farther from the parent face. The radius must be at least as large as the face's circumradius (the distance from the face center to its vertices). If you specify a smaller value, it is automatically clamped.

### Using face_radius

After spherical inversion, each dodecahedron's faces have different world-space sizes — a constant radius like `2.5` does not mean the same thing for every face. Use `face_radius(instance, faceIndex)` to query a face's circumradius and scale relative to it:

```
let base = face_radius(D0, 5)
reflect from D0 face 5 radius base * 1.5
```

This ensures each child is sized proportionally to its parent's actual face geometry, producing neater, more consistent recursive structures regardless of how many inversions deep you are.

### Commit Semantics

When you run `reflect`:
- The child is **immediately committed** (no preview phase)
- It appears in the scene, in the family tree, and in exports
- It can be used as a source for further reflections in the same script

This differs from manual interaction where you drag to preview before committing with right-click.

---

## 6. Variables

### Defining Variables

```
let r = 2.5
let name = "output"
let flag = on
```

Variables are dynamically typed and reassignable.

### Using Variables

```
let r = 3.262
reflect from D0 face 11 radius r
```

### Special Built-in Variables

These are always available without `let`:

| Variable | Description |
|----------|-------------|
| `it`     | The result of the last expression |
| `last`   | The most recently created/modified instance |
| `depth`  | Current maximum recursion depth in the scene |
| `count`  | Total number of instances in the scene |
| `pi`     | The constant π (3.14159...) |

Example:

```
if depth < 5 do
    reflect from last face 0 radius 2.0
end
```

### Variable Scope

All variables are global to the script execution. Variables set with `let` persist across statements. Variables set by `repeat` (`i`) or `for...in` (the loop variable) persist after the loop ends.

---

## 7. Geometry References

### By ID

Every dodecahedron has a numeric ID. Reference it with `D` followed by the number:

```
reflect from D0 face 5 radius 2.0
focus D3
highlight D1
```

### By Variable

If you named an instance with `as`, use the variable directly:

```
spawn as root
reflect from root face 0 radius 2.0
```

### By Expression

The source can be any expression that evaluates to a geometry reference:

```
reflect from last face 0 radius 2.0
```

### Resolving IDs

When you pass a number where a geometry reference is expected, it's treated as an instance ID:

```
reflect from 0 face 11 radius 3.262
```

This is equivalent to `reflect from D0 face 11 radius 3.262`.

---

## 8. Multi-Line Scripts

Scripts execute statements in order, top to bottom. Each statement can reference results from previous statements.

### Chaining Reflections

```
spawn as D0

reflect from D0 face 11 radius 3.262
reflect from D1 face 4 radius 1.7
reflect from D2 face 9 radius 2.4
```

This creates a 4-node chain: D0 → D1 → D2 → D3, each reflecting from the previous.

### Automatic Naming

Since only `D0` is explicitly named, the children auto-receive `D1`, `D2`, `D3`. You can reference them by those IDs in later commands.

### Execution Order

Statements run sequentially. If statement 3 references `D2`, and `D2` was created by statement 2, it works. If you reference `D5` before it exists, you'll get an error.

---

## 9. Control Flow: Conditionals

### If / Else If / Else

```
if depth < 3 do
    reflect from D0 face 0 radius 2.0
end
```

With else-if chain:

```
if count == 0 do
    spawn as D0
else if count < 5 do
    reflect from last face 0 radius 2.0
else
    export family "done.stl"
end
```

### Conditions

Any expression can be a condition. **Falsy** values: `null`, `off`, `false`, `0`. Everything else is **truthy**.

### Comparison Operators

`==`, `!=`, `<`, `>`, `<=`, `>=`, `and`, `or`, `not`

```
if depth >= 2 and count < 10 do
    reflect from last face 5 radius 1.5
end
```

---

## 9.5. Animation Mode

Recursive growth emerges progressively — each child dodecahedron expands outward from its parent face before the next child begins, like crystalline growth or hyperbolic blooming. As of Phase 15 this is a **core engine behavior**, not just a scripting feature.

### Manual vs. Scripted Animation

| Interaction | Behavior |
|-------------|----------|
| Quick-click a face (release within 200 ms) | The child grows outward animatedly, always |
| Hold + drag (tug sculpting) | User-controlled radius growth via mouse, unchanged |
| Scripted `reflect` with `animation on` | Sequential animated growth — parent finishes before child starts |
| Scripted `reflect` with `animation off` | Instant commit — useful for batch construction |

Quick-clicks are always animated, independent of the `animation on/off` flag. The `animation` directive only controls the **scripted** path; manual clicks always feel organic. If you want batch instant manual construction, use a script with `animation off` instead of clicking.

The hold+tug path is preserved exactly as before — it gives you direct control over recursive radius for artistic sculpting. Right-click commits the dragged preview instantly without animation.

### Enabling Animation

Place at the top of your script:

```
animation on
```

All scripted `reflect` commands after this will animate sequentially: parent finishes growing → children begin → grandchildren begin, preserving recursive causality.

### Velocity Control

```
animation on vel 0.75
```

`vel` controls the growth speed in world units per second. Default is `1.0`. Lower values produce slow cinematic growth; higher values produce fast procedural construction.

| Value | Effect |
|-------|--------|
| `0.25` | Very slow, cinematic |
| `0.5` | Slow, deliberate |
| `1.0` | Default, balanced |
| `2.0` | Fast, procedural |

### Disabling Animation

```
animation off
```

Returns to instant-commit mode for **scripted** `reflect` commands — they create geometry immediately. This does not affect manual quick-clicks; those always animate.

### Example

```
animation on vel 0.75

spawn as D0

reflect from D0 face 11 radius 3.2
reflect from D1 face 4 radius 1.8
reflect from D2 face 9 radius 1.1
```

Execution: D0 appears instantly → D1 grows outward from D0.face(11) → D2 grows from D1.face(4) → D3 grows from D2.face(9). Each growth animation completes before the next begins.

> **Note:** In animation mode, only the evolving dodecahedra are visible — no construction spheres or emitter points are shown, keeping the playback clean and cinematic. Reflect commands log `[ANIM]` instead of `[OK]` in the console, indicating the operation is queued for animation rather than completed instantly.

### Note on Quick-Click Animation

Even with `animation off` in a script, manual quick-clicks still animate. This is intentional — the engine treats animation as the natural mode of recursion, with `animation off` providing an opt-out for **scripted batch operations only**. Rapid quick-clicks queue up and play sequentially, just like scripted reflects: each generation finishes growing before the next begins.

---

## 9.6. Numerical Stability

Deeper recursion (typically depth 4+) can produce degenerate geometry — stretched polygons, black slabs, warped meshes. The engine applies automatic protections to keep geometry bounded and valid.

### Maximum Recursion Depth

```
maxdepth 10
```

Limits how deep the inversion tree can grow. Default is `32`. When the limit is reached, further `reflect` commands throw an error. Place at the top of a script to guard against runaway recursion.

### Radius Clamping

All inversion radii are clamped to `[0.05, 25.0]`. Radii outside this range are silently clamped, preventing near-singularity inversions and metric explosion.

### Degenerate Geometry Rejection

The engine rejects geometry where:
- Computed radius is non-finite (NaN or Infinity)
- Inversion produces non-finite vertex coordinates

These checks abort the offending operation with a clear error message before corrupted geometry enters the scene.

### Growth Stabilization

During animation playback, the expanding radius is clamped at each frame to `[MIN_RADIUS, MAX_RADIUS]`, and the offset along the face normal is capped to the target to prevent overshoot.

### Recommended Pattern

For scripts that go deep:

```
animation on vel 0.75
maxdepth 20
set max_depth 15

spawn as D0
repeat 15 do
    reflect from last face 0 radius 2.0
end
```

The `maxdepth` statement is the safety net — the loop asks for 15, but if something destabilizes earlier, the engine stops gracefully instead of producing corrupted output.

---

## 10. Control Flow: Loops

### Repeat (Fixed Count)

```
repeat 12 do
    reflect from D0 face i radius 2.0
end
```

- Executes the body `n` times
- The variable `i` is set to 0, 1, 2, ... n-1 on each iteration
- `i` persists after the loop (holds `n-1`)

### Repeat with Expressions

```
let n = 5
repeat n * 2 do
    reflect from last face i radius 1.5
end
```

### For...In (Array Iteration)

```
for f in faces_of(D0) do
    reflect from D0 face f radius 2.0
end
```

This reflects from every face of D0, creating 12 children.

### Range

`range(n)` produces `[0, 1, ..., n-1]`.
`range(a, b)` produces `[a, a+1, ..., b-1]`.
`range(a, b, step)` produces values from `a` to `b` (exclusive) stepping by `step`.

```
for r in range(10, 30, 5) do
    reflect from D0 face 0 radius r / 10
end
```

### Faces_of

`faces_of(instance)` always returns `[0, 1, 2, ..., 11]` — all 12 face indices of a dodecahedron.

```
for f in faces_of(last) do
    if f mod 2 == 0 do
        reflect from last face f radius 2.0
    end
end
```

---

## 11. Scene Configuration

The `set` command configures the scene engine.

### Tug Sensitivity

```
set tug 1.5
```

Controls how strongly dodecahedra are pulled during interactive dragging. Range: 0.25 to 3.0. Default: 1.0.

### Visibility Toggles

```
set wireframes on
set wireframes off

set emitters on
set emitters off

set spheres on
set spheres off
```

`on` and `off` are boolean literals (same as `true` and `false`).

### Max Depth

```
set max_depth 5
```

Caps the recursion depth for future reflections. Note: this sets a limit but does not delete existing deeper nodes.

---

## 12. Camera & Selection

### Focus (Fly Camera)

```
focus D3
```

Animates the camera to frame dodecahedron `D3`.

```
focus null
```

Clears the focus, returning to free camera.

### Highlight

```
highlight D3
```

Applies a cyan glow highlight to `D3`.

```
highlight null
```

Clears the highlight.

---

## 13. Exporting Geometry

### Export Entire Family

```
export family "my_structure.stl"
```

This:
1. Collects all committed instances in the scene
2. Converts each to world-space triangulated geometry
3. Merges everything into a single STL file
4. Opens the export dialog for download

The filename must be a quoted string. All instances are included — there is no filtering by depth or branch.

---

## 14. `.hyper` Script Files

HyperScript files use the `.hyper` extension. They are plain text files containing HyperScript commands.

### Creating a Script

Save your commands in a `.hyper` file:

```
spawn as D0
reflect from D0 face 11 radius 3.262
reflect from D1 face 4 radius 1.7
reflect from D2 face 9 radius 2.4
export family "chain.stl"
```

### Importing

Click `[IMPORT .HYPER]` in the console, select your `.hyper` file. It loads into the editor and runs automatically.

### Saving from the Scene

Click `[SAVE TO HYPERSCRIPT]` in the control panel (under "RECURSIVE EXPORTS") to serialize the current scene into a `.hyper` file. This works regardless of how the geometry was created — manual clicks, drags, or script executions. The generated script preserves the recursive hierarchy, parent-child lineage, and the exact radii used, so re-importing reproduces the same structure.

```
[ SAVE TO HYPERSCRIPT ]  →  recursive_structure.hyper
```

This bridges interactive sculpting with procedural scripting: build by hand, save as code, reload and modify.

### Workflow

1. Write and test commands in the console editor
2. Save working scripts as `.hyper` files
3. Import them later to recreate structures
4. Use `export family` to extract STL geometry

---

## 15. Runtime Errors & Debugging

### Common Errors

**Unknown identifier:**
```
reflect from D999 face 1 radius 2.0
→ [ERROR] unknown identifier "D999"
```
The instance `D999` doesn't exist yet.

**Invalid face:**
```
reflect from D0 face 99 radius 2.0
```
Face indices must be 0-11. Values outside this range produce geometry errors.

**Wrong types:**
```
reflect from D0 face "hello" radius 2.0
→ [ERROR] face must be a number
```

**Parser errors:**
```
reflec from D0 face 11 radius 3.262
→ [ERROR] Unexpected keyword "from" (expected statement keyword)
```
Typos in command keywords cause parse failures. The parser tries to recover and continue.

### Reading Logs

Every execution prints a timestamp header followed by per-statement log lines. Errors include the specific problem. Check the log output after each `[RUN]`.

### Debugging Strategy

1. Start with a single `spawn` to verify the console works
2. Add one `reflect` at a time
3. Use `count` and `depth` to verify state between commands
4. Use `highlight last` to visually confirm the most recent child
5. Export periodically as checkpoints

---

## 16. Geometric Best Practices

### Manage Recursion Depth

Deep recursion (>10 levels) produces dense geometry. Use `set max_depth` to cap growth:

```
set max_depth 6
```

### Tune Tug Sensitivity

Lower tug values (0.5-1.0) give finer control. Higher values (2.0-3.0) make dragging more responsive but can feel unstable.

### Export Checkpoints

Export after significant construction steps:
```
export family "checkpoint_after_branches.stl"
```

### Avoid Excessive Density

Reflecting from every face at large radii creates overlapping geometry quickly. Start with 2-4 faces per node and adjust.

### Organize Family Trees

Name significant nodes for clarity:
```
spawn as root
reflect from root face 11 radius 3.262 as spine1
reflect from spine1 face 4 radius 1.7 as spine2
```

---

## 17. Procedural Design Patterns

### Flower Pattern

Reflect from multiple faces of the same parent at equal radius:

```
spawn as D0

for f in faces_of(D0) do
    reflect from D0 face f radius 2.2
end
```

This creates 12 children arranged symmetrically around the root.

### Recursive Spine

Chain repeated reflections from the same face:

```
spawn as D0

repeat 8 do
    reflect from last face 11 radius 2.0
end
```

Each iteration reflects from the most recently created child, producing a depth-8 chain.

### Multi-Branch Tree

```
spawn as root

reflect from root face 1 radius 2.0
reflect from root face 4 radius 2.0
reflect from root face 8 radius 2.0

reflect from D1 face 5 radius 1.5
reflect from D1 face 9 radius 1.5

reflect from D2 face 2 radius 1.5
reflect from D2 face 7 radius 1.5
```

This creates a root with 3 children, each with 2 grandchildren — 1 + 3 + 6 = 10 nodes.

### Depth-Limited Growth

```
spawn as D0

repeat 20 do
    if depth < 4 do
        reflect from last face i radius 2.0
    end
end
```

Grows until the depth cap is reached, then stops creating new children.

### Selective Face Branching

```
spawn as D0

for f in faces_of(D0) do
    if f mod 3 == 0 do
        reflect from D0 face f radius 2.5
    end
end
```

Reflects only from faces 0, 3, 6, 9 — every third face.

---

## 18. How Inversion Works

### The Math

Spherical inversion maps a point **x** to its inverse **x'** through a sphere with center **a** and radius **R**:

```
σ(x, a, R) = a + (R² / |x - a|²) · (x - a)
```

Points inside the sphere map outside, and vice versa. Points on the sphere stay fixed.

### Inversion Center Placement

When you write `reflect from D0 face 11 radius R`, the system:

1. Computes the **circumcenter** of face 11 — the center of the circle passing through the face's vertices
2. Computes the **circumradius** — distance from circumcenter to any face vertex
3. Derives the **offset** along the face normal using the Pythagorean relationship:

```
R² = circumradius² + offset²
offset = √(R² - circumradius²)
```

4. Places the inversion sphere center at: `circumcenter + normal · offset`

This ensures the inversion sphere passes exactly through the face perimeter at distance R from the center.

### Why R Cannot Be Smaller Than the Circumradius

If R < circumradius, the offset would be imaginary — the sphere would be too small to reach the face vertices. The system clamps R to the circumradius in this case.

### World-Space Inversion

All inversion is performed in **world space**. Every vertex is transformed by the parent dodecahedron's world matrix before inversion. This is why `reflect` from a script produces identical geometry to manual interaction — both use the exact same world-space pipeline.

### Why Reflected Geometry Looks Different

Inverted geometry is not a simple translated copy. The spherical inversion preserves angles (it is conformal) but distorts distances non-linearly. This produces the characteristic curved, organic structures of recursive hyperbolic geometry.

---

## 19. Full Example Projects

### Example A — Simple Recursive Chain

```
spawn as D0

reflect from D0 face 11 radius 3.262
reflect from D1 face 4 radius 1.7
reflect from D2 face 9 radius 2.4

export family "chain.stl"
```

Creates a 4-node linear chain and exports.

### Example B — Recursive Flower

```
spawn as D0

for f in faces_of(D0) do
    reflect from D0 face f radius 2.2
end

export family "flower.stl"
```

Creates a 13-node flower (1 root + 12 children).

### Example C — Depth-Limited Recursive Growth

```
set max_depth 4
spawn as D0

repeat 30 do
    if depth < 4 do
        reflect from last face i mod 12 radius 2.0
    end
end

export family "growth.stl"
```

Grows up to 30 reflections, stopping when depth reaches 4.

### Example D — Multi-Branch Tree

```
spawn as root

let r = 2.0
reflect from root face 1 radius r as a
reflect from root face 5 radius r as b
reflect from root face 9 radius r as c

reflect from a face 3 radius r * 0.7
reflect from a face 7 radius r * 0.7
reflect from b face 3 radius r * 0.7
reflect from b face 7 radius r * 0.7
reflect from c face 3 radius r * 0.7
reflect from c face 7 radius r * 0.7

export family "tree.stl"
```

Creates a root with 3 named children (`a`, `b`, `c`), each with 2 grandchildren — 10 nodes with decreasing radii.

---

## 19b. Additional Examples

### A. Variable Examples

#### Multiple Variables

```
spawn as D0

let r1 = 1.5
let r2 = 2.5
let r3 = 3.5

reflect from D0 face 0 radius r1
reflect from D0 face 4 radius r2
reflect from D0 face 8 radius r3
```

Three children at different distances using named radii.

#### Variable Reassignment

```
spawn as D0

let r = 1.0
reflect from D0 face 0 radius r

let r = r + 0.5
reflect from D0 face 4 radius r

let r = r + 0.5
reflect from D0 face 8 radius r
```

Reuses the same variable, incrementing it for progressively larger radii.

#### Computed Radius from Depth

```
spawn as D0

let base = 1.5
repeat 6 do
    let r = base + depth * 0.4
    reflect from last face i mod 12 radius r
end
```

Radius grows with depth so outer children are farther from their parents.

### B. Loop Examples

#### Simple Repeat with Face Cycling

```
spawn as D0

repeat 12 do
    reflect from D0 face i radius 2.0
end
```

Reflects from every face (0 through 11) exactly once.

#### Nested Loops

```
spawn as D0

for f in faces_of(D0) do
    if f mod 3 == 0 do
        repeat 3 do
            reflect from D0 face f radius 1.5 + i * 0.3
        end
    end
end
```

For every third face (0, 3, 6, 9), creates 3 children at increasing radii.

#### Radius Progression Loop

```
spawn as D0

let r = 1.0
repeat 6 do
    reflect from D0 face i * 2 radius r
    let r = r + 0.3
end
```

Creates 6 children at faces 0, 2, 4, 6, 8, 10 with progressively larger radii.

### C. Conditional Examples

#### Basic If/Else

```
spawn as D0

if count < 3 do
    reflect from D0 face 0 radius 2.0
else
    export family "done.stl"
end
```

Creates children only if fewer than 3 instances exist; otherwise exports.

#### Conditional Face Selection

```
spawn as D0

for f in faces_of(D0) do
    if f mod 2 == 0 do
        reflect from D0 face f radius 2.0
    end
end
```

Reflects only from even-numbered faces (0, 2, 4, 6, 8, 10).

#### Depth-Gated Growth

```
spawn as D0

repeat 20 do
    if depth < 3 do
        reflect from last face i mod 12 radius 2.0
    end
end
```

Stops creating children once the maximum depth reaches 3, regardless of the loop count.

#### Multi-Branch Conditional Radius

```
spawn as D0

for f in faces_of(D0) do
    if f < 4 do
        reflect from D0 face f radius 1.5
    else if f < 8 do
        reflect from D0 face f radius 2.5
    else
        reflect from D0 face f radius 3.5
    end
end
```

Three different radius bands: close faces get small radii, middle faces medium, far faces large.

### D. Combined Patterns

#### Alternating Face Chain

```
spawn as D0

let faceIdx = 0
repeat 10 do
    reflect from last face faceIdx radius 2.0
    let faceIdx = 11 - faceIdx
end
```

Alternates between face 0 and face 11, creating a zigzag chain.

#### Staggered Radius Branching

```
spawn as root

for f in faces_of(root) do
    if f mod 4 == 0 do
        reflect from root face f radius 2.5 as branch
        reflect from branch face 3 radius 1.2
        reflect from branch face 7 radius 1.2
    end
end
```

Creates 3 primary branches (faces 0, 4, 8), each with 2 sub-branches.

#### Sparse Tree

```
spawn as D0

for f in faces_of(D0) do
    if f mod 4 == 0 do
        reflect from D0 face f radius 2.0 as child
        for g in faces_of(child) do
            if g mod 4 == 0 do
                reflect from child face g radius 1.3
            end
        end
    end
end
```

A 2-level sparse tree: root → 3 children (every 4th face) → 3 grandchildren each.

#### Radar Sweep

```
spawn as D0

let angle = 0
repeat 12 do
    let r = 1.5 + i * 0.2
    reflect from D0 face i radius r
end
```

A radial sweep where each successive face gets a slightly larger inversion radius.

### E. face_radius Examples

#### Neat Recursive Chain

```
spawn as D0

let r0 = face_radius(D0, 11)
reflect from D0 face 11 radius r0 * 2.0

let r1 = face_radius(D1, 4)
reflect from D1 face 4 radius r1 * 1.8

let r2 = face_radius(D2, 9)
reflect from D2 face 9 radius r2 * 1.6
```

Each reflection uses a radius proportional to the actual face size, producing consistent visual spacing regardless of how the inversion distorted the parent.

#### Adaptive Radius Flower

```
spawn as D0

for f in faces_of(D0) do
    let cr = face_radius(D0, f)
    reflect from D0 face f radius cr * 1.8
end
```

Every child is sized relative to its specific face's geometry — faces that got stretched by prior inversions automatically get proportionally larger spheres.

#### Depth-Aware Proportional Growth

```
spawn as D0

repeat 8 do
    let cr = face_radius(last, 0)
    reflect from last face 0 radius cr * 1.5
end
```

A linear chain where each successive reflection adapts to the progressively distorted geometry, maintaining a consistent 1.5× multiplier over each face's actual circumradius.

#### Face Size Comparison

```
spawn as D0

let a = face_radius(D0, 0)
let b = face_radius(D0, 6)

reflect from D0 face 0 radius a * 2.0
reflect from D0 face 6 radius b * 2.0
```

Query two different faces on the same dodecahedron. On the root, all faces are identical, but after inversion, different faces can have different sizes — `face_radius` makes this measurable and usable.

#### Self-Similar Recursive Burst

```
spawn as D0

repeat 20 do
    let cr = face_radius(last, i mod 12)
    reflect from last face i mod 12 radius cr * 1.6
end
```

Each iteration queries the actual face size of the most recent child before reflecting, creating a self-adapting stochastic burst.

---

## 20. Quick Reference

### Commands

| Command | Syntax |
|---------|--------|
| Spawn | `spawn` or `spawn as <name>` |
| Reflect | `reflect from <src> face <n> radius <r>` with optional `as <name>` |
| Let | `let <name> = <expr>` |
| If | `if <cond> do ... end` |
| Else if | `else if <cond> do ... end` (inside if block) |
| Else | `else ... end` (inside if block) |
| For | `for <var> in <expr> do ... end` |
| Repeat | `repeat <n> do ... end` |
| Set | `set <key> <value>` |
| Export | `export family "<filename>"` |
| Focus | `focus <expr>` or `focus null` |
| Highlight | `highlight <expr>` or `highlight null` |
| Animation | `animation on` / `animation off` with optional `vel <number>` |
| MaxDepth | `maxdepth <n>` |

### Set Keys

| Key | Values |
|-----|--------|
| `tug` | number (0.25–3.0) |
| `wireframes` | `on` / `off` |
| `emitters` | `on` / `off` |
| `spheres` | `on` / `off` |
| `max_depth` | number |

### Operators (by precedence, highest first)

| Precedence | Operators |
|------------|-----------|
| Unary | `-` (negate), `not` |
| Multiplicative | `*`, `/`, `mod` |
| Additive | `+`, `-` |
| Comparison | `<`, `>`, `<=`, `>=` |
| Equality | `==`, `!=` |
| Logical AND | `and` |
| Logical OR | `or` |

### Built-in Functions

| Function | Returns |
|----------|---------|
| `range(n)` | `[0, 1, ..., n-1]` |
| `range(a, b)` | `[a, a+1, ..., b-1]` |
| `range(a, b, step)` | values from a to b stepping by step |
| `faces_of(inst)` | `[0, 1, ..., 11]` (always 12 faces) |
| `face_radius(inst, face)` | World-space circumradius of that face |

### Special Variables

| Variable | Value |
|----------|-------|
| `it` | Last expression result |
| `last` | Last created/modified instance |
| `depth` | Max recursion depth in scene |
| `count` | Number of instances in scene |
| `pi` | π (3.14159...) |

### Literals

| Type | Examples |
|------|----------|
| Number | `3.262`, `0.5`, `1e-3` |
| String | `"hello"`, `"output.stl"` |
| Boolean | `true`, `false`, `on`, `off` |
| Null | `null` |

> **Tip:** This entire manual is available inside the application. Open the Hyperbolic Console and click the `[ ? ]` button in the header bar.

### Loop Variables

| Loop | Variable | Values |
|------|----------|--------|
| `repeat n` | `i` | `0, 1, 2, ..., n-1` |
| `for v in expr` | `v` (user-named) | each array element |
