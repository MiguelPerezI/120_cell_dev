# Technical Manual — 120-Cell Renderer

This document is the developer's guide to the project. It explains how the
pieces fit together, what each file owns, how a frame is drawn, and where to
start when you want to change something. Pair it with `README.md` (the user
manual) for a complete picture.

---

## 1. Project layout

All sources sit in the repository root — no build system, no include paths,
just one compile command.

| File | Responsibility |
|---|---|
| `MainOpenGL.cpp` | Everything: the `HyperDodecahedron` class, the global animation state, the rendering pipeline, the GLUT callbacks (keyboard, timer, display), and `main()`. ~1248 lines. |
| `Vector3D.hpp` / `.cpp` | 3D vector with homogeneous storage (`u[4]`). Addition, subtraction, dot, cross, normalization, centroid helpers. |
| `Vector4D.hpp` / `.cpp` | 4D vector with homogeneous storage (`u[5]`). Addition, subtraction, 4D cross product (takes three vectors; computed from 3×3 subdeterminants), scalar ops, robust normalization. |
| `Matrix3D.hpp` / `.cpp` | 4×4 matrix for 3D transforms. Constructor taking `(char axis, double angle)` builds a rotation around the named axis. |
| `Matrix4D.hpp` / `.cpp` | 5×5 matrix for 4D transforms. Most important constructor: `Matrix4D(char,char,char,char,double,double)` — rotates simultaneously in two orthogonal planes of 4D space (SO(4) double-plane form). A second constructor takes a single plane plus a radian angle. |
| `cells.txt` | 120 lines × 12 ints — for each of the 120 cells, the indices of its 12 pentagonal faces. |
| `faces.txt` | 1440 lines × 5 ints — for each *cell-face* (120 × 12 = 1440), the 5 vertex indices of that pentagon. Faces shared between two cells appear twice; this keeps the rendering loop simple. |
| `edges.txt` | 600 lines × 4 ints — for each vertex, the indices of its 4 neighbours. (Currently loaded but not used by the renderer; available if you want to draw edges.) |

Because `MainOpenGL.cpp` `#include`s the `.cpp` files of the math library
directly (not the `.hpp`s), the whole program compiles as a single
translation unit. This is unusual but intentional — it means you never need
a Makefile.

## 2. A little math, just enough

**The 120-cell** is one of the six regular 4-polytopes, the 4D cousin of the
dodecahedron. Where a dodecahedron has 12 pentagonal *faces* bounding a 3D
volume, the 120-cell has 120 dodecahedral *cells* bounding a 4D volume.

**Why 4D vectors?** Its vertices live naturally in 4D space. The vertex
coordinates are hardcoded at `MainOpenGL.cpp:34-634` using the golden ratio
φ ≈ 1.618 — 600 `Vector4D` literals.

**4D → 3D projection** works the same way 3D → 2D works on a screen: you
pick a projection axis (here, the 4th axis `w` / `t`), place a "camera" on
that axis at some distance `A`, and each 4D point is mapped to 3D by
perspective divide:

```
factor = A / (A - w)
(X, Y, Z) = factor * (x, y, z)
```

Points closer to the 4D camera get magnified; points far from it shrink. See
`MainOpenGL.cpp:861-894`. `A` is chosen as `1.61 * 1.85 * r` where `r` is the
size of the polytope (`MainOpenGL.cpp:901`).

After that, OpenGL's ordinary 3D→2D perspective finishes the job.

## 3. The data model

`class HyperDodecahedron` (`MainOpenGL.cpp:21-805`) is the single model
object. It owns:

- `Vector4D vertex[600]` — the 4D vertex coordinates (scaled by `r` at
  construction).
- `Vector4D normals[120]` — one per cell; each is the *centroid* of the
  cell's 12 face centroids, i.e. the cell's center in 4D.
- `Vector4D center` — the polytope's center: the mean of all 120 cell
  normals. Unsurprisingly this ends up at the origin, but it's computed
  rather than assumed.
- `int edges[600][4]` — the vertex-adjacency list, loaded from `edges.txt`.
- `double r` — scale parameter.

The global `int faces[1440][5]` (`MainOpenGL.cpp:832`) lives outside the
class because it is read by the rendering loop directly.

## 4. Initialization walkthrough

The single global instance is created at `MainOpenGL.cpp:834`:

```cpp
HyperDodecahedron cell = HyperDodecahedron(0.5, 0.0);
```

That constructor (`MainOpenGL.cpp:31-799`) does the following:

1. **Populate 600 vertices.** The hardcoded 4D literals are copied into
   `vertex[]` and each is scaled by `r` (the first argument, `0.5`).
2. **Apply a one-time 4D rotation** to the vertex set (lines 673-681), so
   the polytope does not start aligned with the world axes.
3. **Read `faces.txt`** into the global `faces[1440][5]` (`MainOpenGL.cpp:639-647`).
4. **Read `cells.txt`** into a local `faceNum[120][12]` (lines 655-665).
   This table tells the initializer *which* 12 faces belong to each cell.
5. **Compute cell normals** (lines 684-751): for each cell, walk its 12
   faces, take each face's centroid (mean of 5 vertices), then take the mean
   of those 12 centroids → `normals[i]`.
6. **Compute the polytope center** (lines 757-760) as the mean of all 120
   cell normals.
7. **Read `edges.txt`** into `edges[600][4]` (lines 779-792).

Error messages from the file-loading code are in Spanish
(*"EL archivo que inserto es vacío"*) — a leftover from the author's
original environment.

## 5. Frame pipeline

```
glutMainLoop
  └── TimerFunction (every 20 ms → ~50 FPS)   [MainOpenGL.cpp:1153]
        ├── updates globals (count, ciclo, ...)
        ├── sets the view matrix with gluLookAt (camera orbits at radius `rad`)
        └── glutPostRedisplay
              └── display                         [MainOpenGL.cpp:1098]
                    └── ProcessingProto           [MainOpenGL.cpp:1014]
                          └── Draw                [MainOpenGL.cpp:1005]
                                └── drawHyperDodecahedron(cell, 0,
                                        rotSpeed, rotAxe, rot)   [line 1009]
                                      │
                                      └── for each of 120 cells, reverse order:
                                            for each of 12 faces in the cell:
                                              - fetch 5 Vector4D vertices
                                              - apply per-cell explosion offset (iC2)
                                              - apply per-cell contraction  (iC)
                                              - apply 4D ZW-plane rotation  (phi)
                                              - drawPentagon4D
                                                  - perspective-divide each vertex
                                                    to 3D
                                                  - triangulate pentagon as a fan
                                                    of 3 triangles
                                                  - renderFacetOpenGL per triangle
                                                    (sets color, emits glVertex3f)
```

The outer loop iterates cells in **reverse order** (`MainOpenGL.cpp:911`) —
this is a cheap painter's-algorithm approximation. It relies on the cells
already being roughly ordered back-to-front in `faces.txt`; it will break if
you enable blending / transparency without a proper z-sort.

## 6. 4D → 3D projection details

`drawPentagon4D()` at `MainOpenGL.cpp:861-894` does the projection. For each
4D vertex `p` plus a 4D translation `T`:

```cpp
double p = A / (A - (point.t() + T.t()));
Vector3D projected = p * Vector3D(point.x() + T.x(),
                                  point.y() + T.y(),
                                  point.z() + T.z());
```

Key points:

- This is **perspective divide**, not stereographic projection (despite the
  Spanish comment at line 899 labeling it "Proyección Estereográfica").
- `A` (≈ `3 × r`) plays the role of focal length. Smaller `A` → more extreme
  4D perspective distortion.
- `T` is the per-cell offset `move` (line 916) used to produce the "explode"
  effect; it shifts the whole cell in 4D *before* projection, which is
  visually richer than shifting it in 3D.

## 7. Animation state and input

The controls map one-to-one to global variables that feed the render loop.

| Global | Default | Key | Fed into |
|---|---|---|---|
| `count`    | 0.0  | `r` / `R` | Camera azimuth. `gluLookAt` uses `(rad·cos count, rad·sin count, 9)` (line 1163). |
| `rad`      | 10.0 | `f` / `F` | Camera orbit radius — the zoom. |
| `rot`      | 0.0  | `v` / `V` | `phi` in `drawHyperDodecahedron`; becomes the ZW-plane rotation angle inside `Matrix4D Rz` at line 904. |
| `rotAxe`   | 0.0  | `m` / `M` | `iC2` — per-cell 4D translation *outward* from the polytope center (the "explode" amount). |
| `rotSpeed` | 0.0  | `b` / `B` | `iC` — contraction: each face-vertex is linearly interpolated toward its cell's centroid. At `rotSpeed = 1.0`, every face collapses to that centroid. |

There is also a frame counter `ciclo` that wraps every 100 frames
(`MainOpenGL.cpp:1157-1160`). It's not currently read anywhere, but it is a
handy hook for animations.

## 8. Rotation conventions

The `Matrix4D` class offers two rotation constructors:

- **Double-plane:** `Matrix4D(char p0a, char p0b, char p1a, char p1b,
  double u, double v)` — rotates by `u` in the plane spanned by the axes
  `p0a`/`p0b` *and* by `v` in the plane spanned by `p1a`/`p1b` (angles in
  degrees). This is the SO(4) double-plane form: every rotation in 4D
  decomposes into two independent 2D rotations on two orthogonal planes.
- **Single-plane:** `Matrix4D(char t0, char t1, double u)` — rotates by `u`
  radians in the plane spanned by axes `t0` / `t1`. (Axis codes: `'x'`,
  `'y'`, `'z'`, `'t'`.)

The renderer uses a hand-rolled Z-T rotation matrix (`MainOpenGL.cpp:904`)
rather than either constructor — this is the rotation that key `v` drives.

## 9. Color and lighting

- **Colors** are assigned in bands by cell ID in `renderFacetOpenGL`
  (`MainOpenGL.cpp:841-851`): 12 color recipes, chained `if`s, each
  matching a band of 10 cell IDs. Some of the later bands shade by cell ID
  (e.g. `glColor3ub(white, color, white)`) producing gradients.
- **Lighting** is a single directional light at (1, 1, 0.25)
  (`MainOpenGL.cpp:1071`), color materials enabled, `GL_AMBIENT_AND_DIFFUSE`
  tracked from `glColor*` calls, high specular shine (128). No shadows, no
  shaders — fixed-function pipeline throughout.

## 10. How to make common changes

Concrete starting points for likely modifications:

- **Add a quit key.** Extend the `switch` in `keyboard()` at
  `MainOpenGL.cpp:1171` — e.g. `case 27: exit(0);` for ESC.
- **Change the rotation plane for `v`/`V`.** The hand-rolled 4D rotation
  matrix is at `MainOpenGL.cpp:904-907`. Swap which axes carry the
  `cos`/`sin` entries to rotate in a different plane (e.g. XW instead of
  ZW).
- **Recolor the cells.** Edit the if-chain in `renderFacetOpenGL` at
  `MainOpenGL.cpp:841-851`. An easier refactor: replace with an
  `HSV→RGB` function of `color / 120.0`.
- **Render edges instead of filled faces.** The `edges[600][4]` table is
  already loaded and exposed via `HyperDodecahedron::getEdges()`
  (`MainOpenGL.cpp:801`). Replace `renderFacetOpenGL`'s `GL_TRIANGLES`
  section with a `GL_LINES` loop that walks each vertex's 4 neighbours.
- **Window size / FPS.** `glutInitWindowSize(1300, 1300)` at
  `MainOpenGL.cpp:1085`; the 20 ms timer at `MainOpenGL.cpp:1092`.
- **Field of view / clip planes.** `gluPerspective` at
  `MainOpenGL.cpp:1137`.
- **Change the starting orientation.** The one-time 4D rotation applied in
  the constructor is at `MainOpenGL.cpp:673-681`; replace with the identity
  to see the polytope "axis-aligned".

## 11. Known quirks

- **Spanish comments / error messages** scattered through the file-loading
  code and the projection comment. Not a bug — just unlocalized.
- **Painter's algorithm is fragile.** Reverse-iterating cells happens to
  work because of the ordering baked into `faces.txt`; introducing
  transparency, or a different iteration order, will show wrong-depth
  artifacts. The fix is to `glEnable(GL_DEPTH_TEST)` (already on) *and*
  avoid blending, or to do a real z-sort.
- **Face duplication.** `faces.txt` stores 1440 face records rather than
  the 720 unique pentagons — every shared face is drawn twice. This wastes
  roughly half the draw calls but keeps the inner loop trivially simple.
- **Unused data.** `edges.txt` is loaded into `HyperDodecahedron::edges`
  but never read by the renderer. It's there waiting for a wireframe mode.
- **Single TU build.** Because `MainOpenGL.cpp` `#include`s the math
  `.cpp` files, you cannot add a second `.cpp` that also includes them
  without multiple-definition errors.
- **No shutdown path.** There is no quit key and no `glutLeaveMainLoop`
  hook — close the window or SIGINT the terminal.

## 12. Further reading

- Wikipedia, *120-cell* — coordinates, symmetry group, and the Schläfli
  symbol {5,3,3}.
- *Schlegel diagram* — the flattening-into-one-cell visualization that the
  `m` (explode) control evokes.
- H. S. M. Coxeter, *Regular Polytopes* — the canonical reference for the
  six regular 4-polytopes.
