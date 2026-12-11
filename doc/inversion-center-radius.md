# Inversion center & radius from a dodecahedron face — exact construction

**Subject.** The "hyperbolic" tab (and the related "Möbius" tab) of the
`120_Cell_dev` app: click a face of a dodecahedron and a **spherical inversion**
is applied, with a face-dependent **center** and **radius**, so that reflected
dodecahedra grow into a hyperbolic dodecahedron honeycomb.

**Scope.** This documents the *exact way the center and radius are computed
from a clicked face*, as implemented in the code, and then characterizes the
geometry precisely (dihedral angle, hyperbolic model, and the subtlety of
iterating the construction). All formulas are verified numerically against the
actual dodecahedron in `src/data/dodec.ts`.

---

## 1. The construction in one block

Given a clicked face with **5 world-space vertices** `v₀ … v₄` and an
**outward unit normal** `n̂`:

```
ρ            = |circumcenter(v₀,v₁,v₂) − v₀|        (face circumradius)
R            = φ · ρ                                  (inversion radius, φ = golden ratio)
offset       = √(R² − ρ²) = ρ·√φ                     (Pythagorean lift along the normal)
center a     = circumcenter(v₀,v₁,v₂) + offset · n̂   (INVERSION CENTER, a point)
radius r     = |a − v₀| = R                            (INVERSION RADIUS, a scalar)
```

and the inversion applied to every vertex `x` of the source cell:

```
σ(x ; a, r) = a + (r² / ‖x − a‖²) · (x − a)
```

The new cell is the image of the source under `σ`; it shares the clicked face
with the source because the inversion sphere passes through all 5 face
vertices (so they are fixed points of `σ`).

**The two non-obvious choices are (i) the *circumcenter* of the face (not its
centroid) as the base point, and (ii) lifting the center *along the normal* by
exactly `√(R²−ρ²)` so the sphere is tangent to the face's circumcircle.**
The radius multiplier `φ = 1.61803…` is the project's default size parameter.

---

## 2. Where this lives in the code

The app is TypeScript + three.js, bundled by Vite. The "hyperbolic" tab
(`main.ts: showHyperbolic`) uses a regular **dodecahedron** (`DODEC_SPEC`,
`src/data/dodec.ts`); the "Möbius" tab (`showMobius`) uses a **cube** grid
(`CUBE_SPEC`). Both run the same `DodecScene` engine — only the polyhedron
`spec` differs — so the formulas below are polyhedron-agnostic.

The click → inversion flow:

| Step | File / line | What it does |
|---|---|---|
| Raycast face | `src/scene/DodecScene.ts:1635` `raycastFace` | screen → global face id |
| 3D circumcenter | `src/scene/DodecScene.ts:659` `computeCircumcenter3D` | center of the face's circumscribed circle |
| Face world data | `src/scene/DodecScene.ts:1360` `faceWorldData` | world-space face center + outward normal |
| Face world verts | `src/scene/DodecScene.ts:1375` `faceWorldVertices` | the 5 face vertices in world space |
| **Grid reflection** (Möbius SHIFT+click) | `src/scene/DodecScene.ts:1100` `invertGridFromFace` | the construction in §1, applied to every visible instance |
| **Single reflection** (script) | `src/scene/DodecScene.ts:1046` `reflectFromFace` | same construction, one child |
| **Animated spawn** (hyperbolic SHIFT+ALT+click) | `src/scene/DodecScene.ts:1279` `instantSpawn` → `:1155` `reflectFromFaceAnimated` | offset grows 0 → `√(R²−ρ²)` over time |
| **Snap-to-face** (CTRL+ALT+right-click) | `src/scene/DodecScene.ts:1344` `computeFaceInversionConfig` | returns `{center, radius}` for the floating sphere |
| Inversion kernel | `src/scene/DodecScene.ts:560` `invertVertices` | `σ(x;a,r)` per vertex |
| Orientation fix | `src/scene/DodecScene.ts:602` `ensureOutwardNormals` | reverse winding where inversion flipped a normal |

All four spawn paths use the *identical* circumcenter + Pythagorean-offset
construction. The canonical block (`invertGridFromFace`, lines 1100–1112):

```ts
const circumcenter = computeCircumcenter3D(verts[0], verts[1], verts[2]);
const circumradius = circumcenter.distanceTo(verts[0]);
const targetRadius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS,
                      this.defaultSpawnRadius * circumradius));   // φ · ρ
const offset = Math.sqrt(targetRadius*targetRadius - circumradius*circumradius);
const center = circumcenter.clone().addScaledVector(data.normal, offset);
const actualRadius = center.distanceTo(verts[0]);               // = targetRadius
```

with `defaultSpawnRadius = 1.618` (`DodecScene.ts:816`, "golden ratio") and
clamps `MIN_RADIUS = 0.05`, `MAX_RADIUS = 25.0` (`:74`).

---

## 3. Why the **circumcenter**, not the centroid

This is "the central mathematical insight of Phase 3" (already noted in
`doc/hyperbolic-sandbox.md:154`). Spherical inversion is conformal and
circle-preserving, so the 5 vertices of a face — original *or* recursively
inverted — are always **concyclic** (on one circle). For concyclic points the
circumcenter of any 3 of them is the center of that circle, and a point on the
line through the circumcenter perpendicular to the circle's plane is
equidistant from *every* point on the circle (Pythagoras). The face normal *is*
that perpendicular (inversion preserves angles), so centering the inversion
sphere on the normal through the **circumcenter** guarantees it passes through
all 5 face vertices simultaneously — at any recursion depth. The centroid
would not: after the first inversion, centroid ≠ circumcenter, and a
centroid-based sphere would miss the vertices and the new cell would not share
the face cleanly. Only the starting point changes; ordinary Euclidean distance
is enough.

`computeCircumcenter3D(a,b,c)` projects the triangle into its own plane, takes
the 2-D circumcenter, and unprojects. Any 3 of the 5 face vertices give the
same point.

---

## 4. Why this is a *hyperbolic* construction

Two facts make the single inversion a hyperbolic reflection (an isometry of
hyperbolic 3-space in the conformal ball model):

1. **Sphere through the face** → the image cell shares the face (the sphere is
   fixed pointwise along the face's circumcircle; the inversion sphere *is* the
   shared face-sphere). This gives a face-to-face gluing.

2. **The face-sphere is orthogonal to a ball centered at the dodecahedron's
   center.** The sphere center lies on the outward normal through the face
   circumcenter at distance `|a| = r_in + offset` from the cell center, with
   radius `R = φρ`. A sphere is orthogonal to a ball of radius `B` centered at
   the cell center iff `|a|² = R² + B²`, i.e. `B² = |a|² − R²`. For the
   dodecahedron this is **positive for every k ≥ 1**:

   `B(k)² = (r_in + ρ√(k²−1))² − (kρ)² = (r_in² − ρ²) + 2·r_in·ρ·√(k²−1) > 0`.

   Inversions in spheres orthogonal to a common boundary ball are exactly the
   hyperbolic reflections of that ball model. So **the first inversion is a
   genuine hyperbolic isometry**, and the first child is a *congruent* regular
   hyperbolic dodecahedron glued face-to-face to the parent. Repeating builds a
   face-to-face honeycomb of conformal dodecahedra.

---

## 5. The dodecahedron's own golden-ratio geometry

The seed dodecahedron (`dodec.ts`) is saturated with `φ = (1+√5)/2`. With the
cube-corners-at-`±1` convention used in the file:

| quantity | value | relation |
|---|---|---|
| edge length `a` | 1.236068 | `2/φ = √5 − 1` |
| face circumradius `ρ` | 1.051462 | `a/(2 sin 36°)` |
| cell inradius `r_in` (center→face) | 1.376382 | `ρ·φ²/2` |
| cell midradius (center→edge-mid) | 1.618034 | `φ` exactly |
| cell circumradius (center→vertex) | 1.732051 | `√3` exactly |
| Euclidean dodec dihedral | 116.5651° | `arccos(−1/√5)` |

The inversion radius is `R = φρ`. The lift is `offset = √(R²−ρ²) = ρ√(φ²−1) =
ρ√φ` (using `φ²−1 = φ`). So the construction's two free-looking constants,
`φρ` and `ρ√φ`, are the same `φ` in two guises.

---

## 6. Dihedral angle and the regular honeycombs — the precise picture

For the honeycomb to be a *closed, edge-to-edge, regular* Coxeter honeycomb
`{5,3,q}` (q dodecahedra meeting at each edge), the cell's dihedral angle must
be `2π/q`. The dihedral of the conformal dodecahedron is a function of the
multiplier `k = R/ρ`:

- It is **regular** (all 30 edges identical — verified to `~1e-14`).
- As `k → ∞` the face-spheres flatten to the face planes and the dihedral →
  the Euclidean value **116.565°** (no tiling).
- It has a **minimum of exactly 60°** at `k ≈ 1.2584` — the **ideal
  `{5,3,6}`** honeycomb (vertices on the sphere at infinity, 6 cells/edge).
- It rises back through the family; the three regular dodecahedral honeycombs
  of `H³` sit at:

| honeycomb | dihedral | cells/edge | multiplier `k = R/ρ` |
|---|---|---|---|
| `{5,3,4}` order-4 | 90° | 4 | **≈ 3.35182** |
| `{5,3,5}` order-5 | 72° | 5 | **≈ 1.90211** (rising branch; a second near-degenerate solution sits just above `k=1`) |
| `{5,3,6}` ideal | 60° | 6 | **≈ 1.25841** (family minimum) |

**The project's default `k = φ = 1.61803` gives a dihedral of `66.0086°`,
i.e. `360/66.0086 ≈ 5.454` cells per edge — not an integer.** So `φ` sits
between `{5,3,5}` (72°) and the ideal `{5,3,6}` (60°) and is **not itself a
closed Coxeter honeycomb angle.** The construction still produces a clean
face-to-face gluing of congruent *first-generation* cells; what it does *not*
do at `k = φ` is tile all of `H³` edge-to-edge without overlap (that needs one of
the three angles above).

---

## 7. Iteration: why the fixed-`φ` formula drifts (the subtlety)

The first inversion is a hyperbolic isometry of the ball `B(φ)`, so the **first
child is congruent to the parent**. The catch is in *how the next sphere is
chosen*. The code re-derives every face-sphere from the current (already
distorted) face with the **fixed** multiplier `R = φ·(that face's circumradius)`
and `center = circumcenter + √(R²−ρ²)·normal`. This recipe is **not
Möbius-covariant**: a sphere inversion does not carry circumcenters to
circumcenters, nor preserve Euclidean circumradii, so the sphere the formula
builds on a *child's* face is generally *not* the Möbius image of the parent's
face-sphere — and therefore is *not* orthogonal to the parent's ball `B`.

Measured on the actual dodecahedron (orthogonality `B² = |a|² − R²` of each
face-sphere; the parent's ball has `B² = 4.47062`):

| generation | face-sphere `B²` values (non-glued faces) |
|---|---|
| 0 (parent) | `4.4706` for all 12 faces (symmetric) |
| 1 (child) | `4.793` (5 faces), `5.209` (5 faces), `5.064` (1 face); the glued face reads `−2.893` (invalid — expected, you never reflect back through it) |

The child's faces are orthogonal to *three different, larger* balls — not the
parent's — so the child is not congruent to the parent in a single `H³` model,
and the "model ball" drifts (~3–8% per generation) as the recursion deepens.

This is **not special to `φ`**: scanning `k` from 1 to 10, the drift
`max|child_B² − parent_B²|` never reaches zero (minimum `≈ 0.55` at
`k ≈ 1.418`, dihedral `≈ 61.8°`). No fixed multiplier makes the
"φ × circumradius" recipe exactly isometry-covariant, because the recipe
itself (circumcenter + normal lift + fixed-multiple radius) is not preserved by
Möbius maps.

**Implication.** The app builds a self-similar *tree* of face-glued conformal
dodecahedra (each child is a Möbius image of a regular dodecahedron and shares
one face with its parent) — a legitimate, elegant hyperbolic-style honeycomb.
For an *exactly regular, congruent-cell* Coxeter honeycomb
(`{5,3,4}` / `{5,3,5}` / `{5,3,6}`), each face-sphere would instead have to be
chosen **orthogonal to one fixed boundary ball** (the isometry-correct sphere
per face), which is a per-face radius `ρ_face·k_honeycomb` only on the very
first cell and a different, geometry-derived value on every cell thereafter —
not the global `φ·circumradius` shortcut. A concrete refinement, if a true
regular honeycomb is desired, is to fix `B` once (e.g. pick `k` from the table
in §6) and compute each face-sphere as the unique sphere through that face's
vertices orthogonal to `B`.

---

## 8. Re-orienting the face normals after each iteration

Spherical inversion `σ(x)=a+(r²/‖x−a‖²)(x−a)` is **orientation-reversing**: it is
conformal but acts like a reflection (its Jacobian has negative determinant), so
a source dodecahedron whose faces are wound CCW-outward becomes, after
inversion, wound the opposite way — the face normals would point *inward* on the
new cell. Left uncorrected the new cell renders inside-out, and more importantly
the **next** click's outward normal (which decides which side of the face the
inversion center is placed on) would be wrong, placing the center on the
parent's side so the child overlaps the parent instead of tiling outward.

The fix is `ensureOutwardNormals` (`DodecScene.ts:602`), run after **every**
inversion in every code path (`reflectFromFace`, `invertGridFromFace`, the
animated `finalizeAnimation` / `refreshAnimationTask`, `startEmission`,
`updateEmissionDrag`, and the live preview). Per face, recomputed from the
freshly inverted vertices:

1. **Polyhedron center** `c` = centroid of all 20 inverted vertices.
2. **Face centroid** `c_f` = average of the face's 5 vertices; **face normal**
   `n_f = (v₁−v₀)×(v₂−v₀)` (from the first 3 vertices).
3. **Test** `n_f · (c_f − c)`. If `< 0` the normal points toward the polyhedron
   interior → the winding is wrong for this face.
4. **Fix** reverse that face's winding `[0,1,2,3,4] → [0,4,3,2,1]` (keep vertex
   0, reverse the rest), which flips its normal outward.
5. A new faces array is returned only if some face changed.

The correction is **per face, not a single global flip**, deliberately. The
image of a convex dodecahedron under a sphere inversion is generally *not*
Euclidean-convex, and the "outward" reference (the vertex centroid) is itself
recomputed from the distorted geometry each iteration, so a per-face signed
test is the robust way to guarantee every face's normal points away from the
cell's centroid. Because the corrected windings flow back into
`computeInstanceData` (which rebuilds the face normals/centroids the *next*
click reads via `raycastFace → faceWorldData`), correct outward normals are what
makes the recursion chain reliably: each `center = circumcenter + offset·n̂` is
placed on the true outside of the clicked face.

(The orientation reversal is the same reason the inversion counts as a
*reflection* — an orientation-reversing hyperbolic isometry, consistent with §5.)

## 9. Both tabs share the engine

The "hyperbolic" tab (`DODEC_SPEC`, dodecahedron) and the "Möbius" tab
(`CUBE_SPEC`, cube grid) are the same `DodecScene` with a different polyhedron
`spec`. `invertGridFromFace`, `reflectFromFace`, `instantSpawn`, and
`computeFaceInversionConfig` are all spec-agnostic, so §1–§4 apply verbatim to
the cube grid (with `{4,3,4}` as the regular cubic honeycomb, dihedral 90°,
reached at a different multiplier). The floating blue inversion sphere and its
SHIFT+click "reflect entire grid through a face" are wired in
`src/controls/MobiusInversion.ts` (`:565` calls `invertGridFromFace`); the
hyperbolic tab's quick SHIFT+ALT+click uses `instantSpawn`.

---

## 10. Verification (numerical, against `dodec.ts`)

- **Sphere passes through all 5 face vertices** at `k = φ`: each
  `|a − vᵢ| − R` is `≤ 2.2e-16` (machine precision). ✓
- **Dihedral regularity**: max deviation of the dihedral across all 30 edges is
  `~3e-14`. ✓
- **`k → ∞` dihedral → 116.5651°** (Euclidean dodec) — confirms the measure. ✓
- **Minimum dihedral = 60.0000000°** at `k = 1.25840858` (ideal `{5,3,6}`). ✓
- **Orthogonality** `B² = |a|² − R² > 0` for all `k ≥ 1` (so every choice gives a
  valid first-step hyperbolic reflection). ✓
- **Golden identities**: `r_in/ρ = φ²/2 = 1.30901699`, midradius `= φ`,
  circumradius `= √3`, edge `= 2/φ`. ✓

Reproducible scripts: `dodec_verify.py` (geometry + sphere-through-vertices),
`dodec_dihedral.py` (dihedral vs `k`, all 30 edges), `dodec_chain.py`
(generation drift), `dodec_magick.py` (scan `k` for a covariant multiplier).

---

### One-line answer

> For a clicked face with circumradius `ρ` and outward normal `n̂`, the
> inversion **center** is the face's 3-D circumcenter lifted by
> `√(R²−ρ²)·n̂` and the inversion **radius** is `R = φ·ρ`
> (`φ = (1+√5)/2`); the sphere passes through all 5 face vertices, so the
> inverted dodecahedron is glued face-to-face to the source. The first such
> reflection is a hyperbolic isometry (the sphere is orthogonal to a ball
> `B = √(|a|²−R²)`); `φ` gives a first-cell dihedral of `≈ 66.0°`, and the
> exactly regular honeycombs `{5,3,4}/{5,3,5}/{5,3,6}` require `R/ρ ≈
> 3.35 / 1.90 / 1.26` respectively.