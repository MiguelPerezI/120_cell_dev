# 120-Cell

An interactive OpenGL visualization of the **120-cell** (also called the
*hyperdodecahedron*) — the four-dimensional analogue of the dodecahedron. It is
one of the six regular convex 4-polytopes, built from:

- 600 vertices
- 1200 edges
- 720 pentagonal faces
- 120 dodecahedral cells

The program keeps the 120-cell in its native 4D coordinates, rotates it in 4D,
and then projects it down to 3D (by perspective divide along the 4th axis)
before OpenGL draws it on your 2D screen.

---

## Prerequisites

Linux with OpenGL, GLU, and FreeGLUT development headers.

On Ubuntu / Debian:

```bash
sudo apt install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
```

## Build

The whole project compiles as a single translation unit — `MainOpenGL.cpp`
includes the `.cpp` files of the math library directly.

```bash
g++ MainOpenGL.cpp -o open -lGLU -lGL -lglut
```

## Run

```bash
./open
```

Run from the repository root. At startup the program opens three files from
the current working directory — `faces.txt`, `cells.txt`, and `edges.txt` —
so if you launch from elsewhere you will see errors and a blank window.

The window is 1300×1300. There is no in-program quit key; close the window
through your window manager (or `Ctrl-C` the terminal).

## Controls

| Key     | Effect                                                                 |
|---------|------------------------------------------------------------------------|
| `r` / `R` | Orbit the camera around the polytope (forward / backward)            |
| `f` / `F` | Dolly the camera out / in (zoom)                                     |
| `v` / `V` | Rotate the polytope in the 4D ZW-plane (the "4D spin")               |
| `m` / `M` | Explode / collapse — translate each cell outward from the polytope center |
| `b` / `B` | Contract / expand — pull each cell's vertices toward its own centroid |

All five controls are *incremental*: holding or tapping a key nudges the
corresponding parameter. Uppercase reverses the direction.

## Things to try

1. **See the individual cells.** Tap `m` repeatedly until the 120 cells have
   clearly separated. You are now looking at an "exploded view" of the
   hyperdodecahedron; each blob is one of the 120 dodecahedra.

2. **Watch a 4D rotation.** From either the normal or exploded view, hold `v`.
   The polytope appears to pulse and reshape — that is the ZW-plane rotation
   continuously changing which 3D slice of the 4D shape you are seeing.

3. **Collapse to stars.** With `b`, each cell's 20 vertices shrink toward its
   centroid; press it enough and every cell becomes a point. Uppercase `B`
   pushes them back out.

4. **Schlegel-diagram feel.** Combine a partial `m` (cells slightly pulled
   apart) with a slow `v` rotation and a moderate `r` orbit.

## Troubleshooting

- **`fatal error: GL/glut.h: No such file or directory`** — install
  `freeglut3-dev` (see Prerequisites).
- **"EL archivo que inserto es vacío" (Spanish error)** — the program could
  not find one of `faces.txt`, `cells.txt`, or `edges.txt`. Run `./open` from
  the repo root.
- **Blank / black window** — verify hardware OpenGL is available
  (`glxinfo | grep "direct rendering"`).

## Further reading

- See `TECHNICAL.md` for the developer's guide: data files, rendering
  pipeline, 4D math conventions, and where to start for common modifications.
