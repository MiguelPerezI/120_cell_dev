# 3D Hyperbolic Sandbox — Mathematical Exposition

## The Dodecahedron

Regular dodecahedron: **20 vertices**, **12 pentagonal faces**, **30 edges**.
Its symmetry group is the full icosahedral group \( H_3 \) of order 120.

### Vertex construction

The 20 vertices are the 8 corners of a unit cube \( (\pm 1, \pm 1, \pm 1) \)
plus 12 others at golden-ratio offsets:

\[
\phi = \frac{1 + \sqrt{5}}{2} \approx 1.61803{\dots}
\]

\[
\begin{aligned}
\text{Cube corners:} &\quad (\pm 1, \pm 1, \pm 1) &&\text{(8 vertices)} \\[4pt]
\text{Golden offsets:} &\quad (0, \pm \phi, \pm \tfrac{1}{\phi}) &&\text{and its cyclic permutations} &&\text{(12 vertices)}
\end{aligned}
\]

The 12 pentagonal faces are given by a connectivity table of 5 indices each,
wound CCW so outward normals point away from the origin.

### Face data

For each of the 12 faces we precompute in local space:

- **Centroid** \( \mathbf{c}_f = \frac{1}{5}\sum_{i=0}^4 \mathbf{v}_i \)
- **Normal** \( \mathbf{n}_f = \frac{(\mathbf{v}_1 - \mathbf{v}_0) \times (\mathbf{v}_2 - \mathbf{v}_0)}{\|(\mathbf{v}_1 - \mathbf{v}_0) \times (\mathbf{v}_2 - \mathbf{v}_0)\|} \)

## Multi-instance architecture

Each dodecahedron lives in a `DodecInstance` — a wrapper holding:

| Field | Purpose |
|---|---|
| `group: Group` | Arbitrary world-space transform (position, rotation, scale) |
| `cellMesh: Mesh` | Face-center-colored triangulated cell geometry |
| `edgeMesh: LineSegments` | Wireframe edges with additive-purple material |
| `data: DodecInstanceData` | Local vertex buffer, face index buffer, centroids, normals |

Instance 0 is the seed dodecahedron. Every committed inversion produces a new instance;
the scene maintains `instances[]`, `undoStack[]`, and `redoStack[]`.

### Global face addressing

With multiple instances, a face is identified by:

\[
\text{globalFaceId} = \text{instanceIdx} \cdot 12 + \text{localFaceId}
\]

A raycast against all `instances[i].cellMesh` yields one hit;
the instance index comes from `instanceIndexFor(mesh)`, and `faceIndex`
is the Three.js triangle index, divided by 3 (we emit 3 fan-triangles per
pentagon) to recover the logical local face.

## Spherical Inversion

The central geometric operation. Given a sphere \( S(\mathbf{a}, r) \) with
center \( \mathbf{a} \) and radius \( r > 0 \), the inversion map is

\[
\boxed{\sigma(\mathbf{x}; \mathbf{a}, r) = \mathbf{a} + \frac{r^2}{\|\mathbf{x} - \mathbf{a}\|^2} \cdot (\mathbf{x} - \mathbf{a})}
\]

### Key properties

1. **Involution** — \( \sigma(\sigma(\mathbf{x})) = \mathbf{x} \). Applying inversion twice returns the original point.
2. **Conformal** — Preserves angles. The angle between two curves at a point is unchanged.
3. **Circle-preserving** — The image of any circle (or line) is either a circle or a line. In particular:
   - A circle not through \( \mathbf{a} \) maps to another circle not through \( \mathbf{a} \).
   - A circle through \( \mathbf{a} \) maps to a line.
4. **Orientation-reversing** — The handedness of a tangent frame flips. Face windings that
   were CCW in the source may become CW in the image.

### Implementation

Each frame while the user holds left-click, every vertex of the source
instance is inverted through the expanding Fresnel sphere:

```
for each vertex v_i of the source instance:
    world_i = source.group.matrixWorld × v_i
    δ = world_i − center
    result_i = center + (radius² / |δ|²) · δ        (stored in world space)
```

The resulting positions are a new set of 20 world-space vertices.
The instance inherits the *face connectivity* of the source, but the
geometry is rebuilt each frame via `rebuildGeometry()`.

### Normal correction after inversion

Because inversion is orientation-reversing, some face normals may point
inward after the mapping. We detect this with the signed scalar product:

\[
\mathbf{n}_f \cdot (\mathbf{c}_f - \mathbf{c}_{\text{poly}}) < 0
\]

If negative, the face winding is reversed from \( [0, 1, 2, 3, 4] \) to
\( [0, 4, 3, 2, 1] \), flipping the normal outward.

---

## The Emission System

Left-click on a face begins an **emission**: a glowing orange point that
travels outward along the face normal, accompanied by a transparent
expanding sphere.

### Emission state machine

```
pointerdown(L)    →  startEmission(faceId)    emission.frozen = false
pointermove       →  tick()                    animate point + sphere + preview
pointerup(L)      →  emission.frozen = true    freeze current state
pointerup(R)      →  commitEmission()          make preview permanent, push undo stack
CTRL+Z            →  undo()                    pop undo stack, remove instance
CTRL+Y            →  redo()                    pop redo stack, re-add instance
```

### Tick loop

Each frame while `!emission.frozen`:

1. Move sprite position along face normal: \( \mathbf{p}' = \mathbf{p} + v \cdot \Delta t \cdot \hat{\mathbf{n}}_f \)
2. Translate sphere to \( \mathbf{p}' \)
3. Expand sphere radius: \( r = \|\mathbf{p}' - \mathbf{v}_0\| \) (distance to a face vertex)
4. Invert all 20 source vertices through sphere \( S(\mathbf{p}', r) \)
5. Correct normals, rebuild preview geometry

The preview dodecahedron morphs in real time as the sphere grows.

### Fresnel holographic sphere

The sphere shader uses the Fresnel effect — opacity peaks at glancing angles:

\[
\alpha = 0.55 \cdot \big(1 - |\,\hat{\mathbf{n}} \cdot \hat{\mathbf{v}}\,|\,\big)^{2.5}
\]

where \( \hat{\mathbf{n}} \) is the surface normal and \( \hat{\mathbf{v}} \) is the view direction.
The exponent 2.5 concentrates the glow to the edges. Additive blending gives a holographic look.

The traveling point is a `Sprite` with a radial-gradient CanvasTexture (orange core, fading edges).

---

## The Circumcenter Correction

**The central mathematical insight of Phase 3.**

### The problem

After spherical inversion, the face of the reflected dodecahedron is no longer
a *regular* pentagon — though it is still a concyclic one (all 5 vertices lie
on a common circle, since inversion preserves circles). In a regular pentagon,
the centroid and the circumcenter coincide. After inversion, they diverge.

If we start the emission point at the centroid \( \mathbf{c}_f \), the
distances to the 5 face vertices are not equal:

\[
\|\mathbf{c}_f - \mathbf{v}_0\| \neq \|\mathbf{c}_f - \mathbf{v}_1\| \neq \|\mathbf{c}_f - \mathbf{v}_2\| \neq \cdots
\]

This means the sphere does not cleanly pass through all 5 vertices, producing
visible drift — the transparent sphere appears slightly offset from the face.

### Why the "inversion metric" is unnecessary

A proposed fix called for replacing Euclidean distance with an
inversion-adjusted metric:

\[
\|\sigma(x) - \sigma(y)\| = \frac{r^2 \, \|x - y\|}{\|x - \mathbf{a}\| \, \|y - \mathbf{a}\|}
\]

This is a well-known identity for the distance between two points after
inversion. However, it is **not needed here**. The reason is a fundamental
property of spherical inversion:

> **Spherical inversion is conformal and circle-preserving.**

The 5 face vertices of a dodecahedron face — both the original and any
recursively inverted copy — always lie on a common circle. They are
**concyclic** at every recursion depth.

For any set of concyclic points in 3D, the circumcenter of any 3 of them
is the center of the circle. A point placed on the line through the
circumcenter, perpendicular to the circle's plane, is equidistant from
*all* points on the circle (by the Pythagorean theorem).

The face normal IS perpendicular to the circle's plane (inversion preserves
angles). So:

> Moving the emission point along the face normal, starting from the
> circumcenter of the face's 5 vertices, guarantees that the point is
> equidistant from all 5 vertices at all times, at any recursion depth.

Ordinary Euclidean distance works perfectly — the only fix needed is the
starting position.

### The correction

Replace the centroid with the circumcenter of the first 3 face vertices
as the origin for the emission point and sphere:

\[
\begin{aligned}
\text{Before:} &\quad \mathbf{p}_0 = \mathbf{c}_f \quad\text{(centroid)} \\
\text{After:}  &\quad \mathbf{p}_0 = \operatorname{circumcenter}(\mathbf{v}_0, \mathbf{v}_1, \mathbf{v}_2)
\end{aligned}
\]

#### Computing the circumcenter in 3D

Given three points \( A, B, C \) in \( \mathbb{R}^3 \):

1. Build a local 2D coordinate system in the triangle's plane:
   \[
   \hat{\mathbf{u}} = \frac{B - A}{\|B - A\|}, \qquad
   \hat{\mathbf{n}} = \frac{(B - A) \times (C - A)}{\|(B - A) \times (C - A)\|}, \qquad
   \hat{\mathbf{v}} = \hat{\mathbf{n}} \times \hat{\mathbf{u}}
   \]

2. Project \( B \) and \( C \) to 2D with \( A \) as origin:
   \[
   B' = \big((B - A) \cdot \hat{\mathbf{u}},\; (B - A) \cdot \hat{\mathbf{v}}\big)
   \]
   \[
   C' = \big((C - A) \cdot \hat{\mathbf{u}},\; (C - A) \cdot \hat{\mathbf{v}}\big)
   \]
   So in the \( (\hat{\mathbf{u}}, \hat{\mathbf{v}}) \) plane:
   \[
   A' = (0,0), \quad B' = (b_x, b_y), \quad C' = (c_x, c_y)
   \]

3. Compute the 2D circumcenter of triangle \( A'B'C' \) using the
   standard formula. Let \( D = 2\,(b_x c_y - c_x b_y) \). Then:
   \[
   U_x = \frac{\|B'\|^2 \cdot c_y - \|C'\|^2 \cdot b_y}{D}
   \]
   \[
   U_y = \frac{\|C'\|^2 \cdot b_x - \|B'\|^2 \cdot c_x}{D}
   \]

4. Unproject to 3D:
   \[
   \operatorname{circumcenter}(A,B,C) = A + U_x \cdot \hat{\mathbf{u}} + U_y \cdot \hat{\mathbf{v}}
   \]

The denominator \( D \) is twice the signed area of the triangle.
If \( |D| < \varepsilon \) (collinear points, which cannot occur for a
non-degenerate pentagon), the function falls back to the centroid.

### Why any 3 vertices work

Since all 5 vertices of a pentagonal face are concyclic (they lie on the
same circle), the circumcenter of *any* choice of 3 of them is identical —
it is the center of their common circle. For the first generated dodecahedron
(the original), the pentagon is regular and the circumcenter equals the
centroid. After inversion, the pentagon distorts (centroid ≠ circumcenter),
but all 5 vertices remain on their common circle.

The implementation picks vertices 0, 1, and 2 from the face; any other
triple would yield the same result.

---

## Undo / Redo

CTRL+Z pops the most recently committed instance from `undoStack`
and moves it to `redoStack`, removing it from the scene.

CTRL+Y pops from `redoStack`, pushes to `undoStack`, and re-adds
the instance to the scene.

Committing a new instance clears `redoStack` — the usual destructive
edit model (we cannot redo into a timeline that diverged).

---

## Visual design

| Element | Style |
|---|---|
| Cell faces | Vertex-colored via face palette (12 distinct hues), `MeshStandardMaterial` with metalness 0.85, roughness 0.38 |
| Cell edges | Additive-blended purple line segments, 0.95 opacity |
| Emission point | Orange radial-gradient `Sprite`, additive blending |
| Inversion sphere | Fresnel shader with additive blending, \( \operatorname{pow}(\cdot, 2.5) \) edge concentration |
| Background | Animated gradient (deep purple → near-black), vignette |
| Lighting | Hemisphere light (sky/gnd) + key directional + fill directional |
| Post-processing | Two-pass compositor (background scene + main scene), ACES filmic tone mapping |
| HUD labels | SVG leader-line annotations: `D{instance}-F{localFace}` in cyan |
| Landing page | Glass-card module selector with animated SVG thumbnails |

---

## File map

```
src/
├── data/dodec.ts              Vertex coordinates, face connectivity, edge adjacency
├── scene/DodecScene.ts        DodecInstance class, emission system, spherical inversion,
│                              normal correction, circumcenter computation, undo/redo
├── scene/materials.ts         Shared cell/edge/background materials (reused from 120-cell)
├── config/visuals.ts          Palette, lights, camera defaults, motion timings
├── ui/DodecHudAnnotation.ts   SVG hover labels for dodecahedron faces
├── ui/ModuleLanding.ts        Module selection cards (Polytopes, Hyperbolic, Möbius, Chess)
└── main.ts                    Entry point, render loop dispatcher, module switching
```
