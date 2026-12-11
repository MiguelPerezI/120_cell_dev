# 120-Cell — Hyperdodecahedron

**[Live demo](https://miguelperezi.github.io/120_cell_dev/)**

A modern, glassy, shader-lit rendering of the **120-cell** (the 4D cousin of
the dodecahedron) built with TypeScript, Vite, and three.js.

The 120-cell is one of the six regular convex 4-polytopes:

- 600 vertices
- 1200 edges
- 720 pentagonal faces
- 120 dodecahedral cells

This app keeps the polytope in its native 4D coordinates, rotates it in 4D,
and projects it down to 3D by perspective divide along the w-axis — exactly
the math from the original C++ program, which lives unchanged in
[`120_cell_legacy/`](120_cell_legacy/README.md).

## Quick start

```bash
npm install
npm run dev
```

Open the printed localhost URL. The first run extracts the 600 vertex
literals from the legacy source into a TypeScript module — if you ever wipe
`src/data/vertices.ts` or the `public/data/*.json` files, regenerate them
with:

```bash
npm run extract
```

### Production build

```bash
npm run build
npm run preview
```

The bundle in `dist/` is a standalone static app — drop it on any static
host. All topology data (vertices, faces, cells) is inlined into the JS
bundle at build time, so the only files Apache needs to serve are
`index.html`, `assets/*`, and `.htaccess`.

### Deploy to a UserDir Apache host

For shell-account hosting like
`https://michelle.esfm.ipn.mx/~<user>/`:

```bash
npm run deploy
```

This builds and rsyncs `dist/` to `miguel@michelle.esfm.ipn.mx:public_html/`.
**The remote `public_html` is wiped before each deploy** (everything inside
is deleted, the directory itself is kept), so don't store anything else
there — every deploy is a clean overwrite. Override the destination
per-run:

```bash
DEPLOY_REMOTE=user@host.example.edu DEPLOY_DIR=public_html npm run deploy
```

Prerequisites: SSH key access to the remote, and `rsync` on both ends.

The shipped `public/.htaccess` only uses directives permitted under
`AllowOverride FileInfo AuthConfig Limit Indexes` (DirectoryIndex,
`IndexIgnore`, and `Header` cache-control), so it works on locked-down
UserDir Apache configs that disallow `mod_rewrite`, `ExecCGI`, and even
the `Options` directive.

### Notebook (GitHub Gist backend)

The "notebook" feature lives behind one specific cell click. Storage is a
**secret GitHub Gist's comment thread** — each save creates a new
comment, and the modal lists them all as separate entries. The static
site is just a wide cyberpunk-style editor over the comments API. This
design exists because the school server doesn't run PHP/CGI under
`~/public_html`, so dynamic state has to live elsewhere.

#### About privacy (read this)

The gist URL is in the JS bundle — it has to be, since the page must
reach it. Anyone who opens DevTools can see the URL and run

```bash
curl https://api.github.com/gists/<id>/comments
```

to read every entry, **without** any token. The PAT gate inside the
modal is therefore a UX gate, not access control: it forces *the page*
to demonstrate intent before it makes the network call, but it does
not stop direct API access by anyone with the URL.

If you need confidential storage, use a private repo + a server, not
a gist. (For this project, the threat model is "casual snooper who
loaded the page," and that's what the gate is for.)

**One-time setup (already done for the deployed copy):**

1. Create a *secret* gist at https://gist.github.com/ with filename
   `120_cell_notebook.txt` and an empty body. Copy the hex ID at the
   end of the URL into [`src/config/gist.ts`](src/config/gist.ts).
2. Create a fine-grained personal access token with **only the `gist`
   scope** at https://github.com/settings/tokens. Set a short
   expiration (30–90 days) and rotate periodically.

**Per-device behaviour:**

- Opening the modal shows a **locked screen** asking for your PAT. No
  network calls fire until you unlock.
- Pasting the PAT triggers a quick `GET /user` probe; only valid
  tokens are persisted to `localStorage`.
- After unlock, the modal fetches **all gist comments** (paginated)
  and renders each as a separate entry card with a copy button.
- Saving creates a new comment; it pops to the top of the list.
- A "forget token" button wipes the PAT from `localStorage`.
- 401/403 responses from GitHub auto-clear the cached PAT and
  return you to the locked screen — useful when the token expires.

**Modal actions:**

| Where | Button | What |
| --- | --- | --- |
| Toolbar | ↻ Reload | Re-fetch all entries from the gist |
| Toolbar | ⎘ Copy all | Copies every entry's body, joined by `---` separators |
| Each entry | ⎘ copy | Copies that one entry's body |
| Composer | ⎘ Paste | Append clipboard contents to the new-entry textarea |
| Composer | ⌫ Clear | Wipe the new-entry textarea (confirms if non-empty) |
| Composer | ⏎ Save | POST a new comment, prepend to the list |
| Composer | forget token | Remove PAT from this device's localStorage |

**Test it locally before deploying:**

```bash
npm run preview        # serves dist/ at http://127.0.0.1:4173/
```

- Click Start on the splash.
- At the default Contract value the purple cell click does nothing.
- Slide Contract down to 0.34. The purple cell becomes "armed."
- Click it. The modal opens **locked**: a single PAT input, no
  entries visible. (Verify in DevTools → Network: nothing has been
  fetched from GitHub yet.)
- Paste your PAT and hit Unlock. The token is probed against
  `GET /user`; on success the modal flips to its full layout and
  loads all existing gist comments.
- Type into the composer and click Save → a new entry appears at the
  top of the list.
- Click Reload → re-fetches from the gist (useful when you've saved
  on another device).
- Click Copy all → the clipboard now holds every entry separated by
  `---`. Per-entry copy works too.
- Click Forget token → modal returns to locked, localStorage is
  wiped, next click on cell 119 prompts again.

**Then deploy:**

```bash
npm run deploy
scripts/verify-deploy.sh record   # snapshot the live bundle hashes
```

**On any new device, or any time you've been away, before pasting
your PAT:**

```bash
scripts/verify-deploy.sh check
```

The script downloads each file the deploy uploaded, hashes it, and
diffs against the snapshot taken right after `npm run deploy`. If
any file differs (e.g., the school admin replaced the JS bundle to
phish your PAT), the check fails loudly. **Don't paste your PAT
until it passes.** If a legitimate redeploy happened on a different
machine, just re-record after pulling the latest code.

The snapshot file (`scripts/.deploy-checksums`) is gitignored and
never deployed.

**Rollback if you don't like the gist version:**

```bash
git revert HEAD          # if you've committed; otherwise `git stash`
npm run deploy           # ship the previous code
```

The gist itself is untouched by any rollback — your saved notes
survive. To go further and fully retire the gist setup, also
**revoke the PAT** at https://github.com/settings/tokens and delete
the gist if you no longer want it.

**Why the unlock value isn't in the bundle:**
The Contract slider value that "arms" cell 119 doesn't appear as a
literal in the deployed JS — it's stored as a SHA-256 hash and
checked at click time. This only thwarts casual snooping; the slider
has 101 possible values, so anyone determined can brute-force it.
But ctrl-F for the value in the minified bundle returns no hits.

**About the legacy gist file:** earlier versions of this app stored
the notebook as a single file (`120_cell_notebook.txt`) inside the
gist. That file is still there but ignored by the new modal — only
comments are surfaced. If you want to migrate that content, copy it
out of the gist on github.com and paste it as a new comment.

### Chat (DeepSeek backend)

A second armed cell (cell 118, painted **blue**) opens a chat modal
backed by the DeepSeek API. Same hash gate: only clickable at the
"correct" Contract value as cell 119.

**One-time setup per device:**

1. Get a DeepSeek API key from https://platform.deepseek.com/.
2. At Contract = 0.34, click the blue cell. The modal opens locked.
3. Paste your key and click Unlock. The key is probed against
   `api.deepseek.com` (a tiny 1-token completion); if it works, the
   key is persisted to `localStorage` and the modal flips to the
   chat view.

**Behaviour:**

- The browser calls `https://api.deepseek.com/chat/completions`
  directly. The key never reaches michelle.
- Default model is **`deepseek-v4-pro`**. Switch in the sidebar
  (v4-pro / v4-flash / chat / reasoner).
- Sidebar parameters: temperature, max output tokens, reasoning
  effort (low/medium/high), thinking on/off, optional system prompt.
- Streaming responses (SSE). Stop button aborts mid-stream; the
  partial reply is kept as context for the next turn.
- Conversation memory is **session-only**: held in JS while the
  modal is open. Closing the tab discards it. Clear conversation
  wipes it on demand.
- Forget key: removes the key from `localStorage`.

**CORS reality check:** if your first probe call returns a CORS error
in DevTools (preflight rejection, missing `Access-Control-Allow-Origin`),
the browser-direct design can't ship from this site. The fix would be
a server-side proxy somewhere that's not michelle (e.g., Cloudflare
Worker). We documented this in the plan file.

**The DeepSeek key has broad scope.** Unlike the gist PAT, you can't
narrow a DeepSeek key to one feature. Treat it like a wallet — paste
only on devices you trust, set short expirations on the platform, and
rotate periodically.

## Controls

The keyboard map matches the legacy C++ program, so anyone who knew the
original feels at home:

| Key       | Effect                                                            |
| --------- | ----------------------------------------------------------------- |
| drag      | Orbit the camera                                                  |
| scroll    | Zoom                                                              |
| `r` / `R` | Auto-orbit forward / backward                                     |
| `f` / `F` | Dolly out / in                                                    |
| `v` / `V` | 4D ZW-plane spin — the "4D rotation"                              |
| `m` / `M` | Explode each cell outward from the polytope center / collapse    |
| `b` / `B` | Contract each cell toward its own centroid / expand               |
| `Esc`     | Close the Legacy modal                                            |

The top-left glass panel exposes the same controls as live sliders, plus a
bloom strength dial and a reset button.

## Start screen

On first load you'll see a glass splash with two sliders — **Explode** and
**Contract**. Adjusting them previews the polytope's opening pose live
behind the splash; click **Start** to commit that pose and enter the
interactive scene. The same two sliders remain available inside the
top-left panel, so you can retune at any point.

## Toddler Mode

Click the big pulsing **Toddler Mode** button and hand the laptop to your
2-year-old. Every keypress (or tap) randomizes **one** of three rotation
knobs: 3D camera orbit speed, 4D ZW-plane spin speed, or the 4D extra-plane
(random plane + random speed). Nothing else changes — no explode, no
contract, no color flashes — so the cells stay clearly visible. When nobody
is pressing keys, rotations gently decay toward a calm baseline. A soft
pentatonic note plays on each keypress so the feedback sounds nice.

Parents: a small `×` in the corner exits. `Shift + Esc` is a keyboard
escape hatch. A mute button lives in the top-left while toddler mode is
active.

## Architecture (at a glance)

```
src/
  main.ts                      Entry — boots scene + input + UI.
  scene/
    Scene120Cell.ts            Renderer, camera, scene, EffectComposer.
    Cell120Geometry.ts         Merged BufferGeometry + per-frame rebuild.
    topology.ts                600 verts + 1440 faces + 120 cell normals.
    projection.ts              4D rotate + perspective divide.
    materials.ts               ShaderMaterial factories.
    ParticleSystem.ts          Additive points for toddler bursts.
  shaders/                     GLSL strings for cells, background, particles.
  controls/
    MainKeyboard.ts            Legacy r/f/v/m/b semantics.
    ToddlerInput.ts            Random effect bank with decay.
  audio/
    ToddlerAudio.ts            WebAudio pentatonic pluck bank.
  ui/                          Glass overlays (controls, legacy modal, toggle).
  styles/app.css               Glass theme.
  data/vertices.ts             Generated: the 600 4D vertex literals.
public/data/                   Generated: cells/faces/edges topology JSON.
scripts/extract-assets.mjs     Regenerates the two "Generated" inputs above.
```

Only 600 vertices live on the CPU, so per-frame 4D→3D projection + re-upload
of the position buffer is practically free. Everything aesthetic (Fresnel
rim, hue gradient, bloom, nebula) is on the GPU.

## License

MIT — see [`LICENSE`](LICENSE). The legacy C++ code retains its own copy at
[`120_cell_legacy/LICENSE`](120_cell_legacy/LICENSE).
