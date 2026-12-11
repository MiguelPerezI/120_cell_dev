# Astro PyME — Webapp Adaptation Guide

This is the **exact, copy-pasteable** recipe to turn the existing "DATALAB://GUARDIAN" Dataiku webapp (`OBD/hdfs_datalab/datalab.*`) into **Astro PyME** — a console that runs and monitors the 5-stage scoring pipeline via the five scenarios `ASTROPIVOT → ASTRODATAPULL → ASTROOUTLIERS → ASTROFEATUREENGINEERING → ASTROSCORE`.

You apply this **on the Dataiku server**, not on the local checkout. For each of the four webapp tabs (Python backend, HTML, CSS, JS), replace the **entire tab content** with the code in the corresponding section below, then do the one-time server-side wiring in **Prerequisites**.

The new look is the **Astro Console** theme — deep indigo night base, warm gold primary, violet secondary, soft status colors. The signature element is an animated **pipeline-flow strip** that lights up stage-by-stage during a full run.

---

## New palette (Astro Console)

| Role | Token | Hex |
|---|---|---|
| night base | `--bg-0` | `#0a0e1a` |
| raised panel | `--bg-1` | `#111729` |
| text | `--ink` | `#e8edf7` |
| dim text | `--ink-dim` | `#8a97b4` |
| **primary** | `--gold` | `#f5b840` |
| **secondary** | `--violet` | `#8b7bf0` |
| success | `--green` | `#4ade80` |
| running | `--amber` | `#fbbf24` |
| failed | `--red` | `#f87171` |
| idle | `--slate` | `#64748b` |

Boot logo: **"Astro PyME"** (gold glitch on indigo), with boot-log lines drawn from the real pipeline (`gbc_astro.json [38 trees]`, `17 final vars`, `local[*]`).

---

## Prerequisites (one-time, on the Dataiku server)

The webapp is deployed in project `DATAIKU_PROCESSES_INTEGRATION_DEVELOPMENT`, where the five scenarios already live, so `dataiku.default_project_key()` already scopes the backend to them. Confirm/complete these once:

1. **Scenarios active.** `ASTROPIVOT`, `ASTRODATAPULL`, `ASTROOUTLIERS`, `ASTROFEATUREENGINEERING`, `ASTROSCORE` exist and are **Active** (not disabled) in the project. (You confirmed they exist.)

2. **Wire `env` + `cohort` as scenario variables** (this is what lets operators pick env/cohort per run from the webapp). In **each** of the five scenarios, define two scenario variables:
   - `env` → default `uat`
   - `cohort` → default `202308`

   Then edit that scenario's shell recipe body. Replace the hardcoded lines:
   ```bash
   ENV=uat; JOB=pivot; COHORT=202308
   ```
   with variable interpolation (keeps a safe default if a value is missing):
   ```bash
   ENV="${env:-uat}"; JOB=pivot; COHORT="${cohort:-202308}"
   ```
   (Only `JOB=` differs per scenario: `pivot`, `datapull`, `outliers`, `feature_engineering`, `score`.) For the `score` scenario keep the extra `--py-files "$ROOT_LOCAL/bin/pipebox/score/gbc_json.py"`.

   The webapp triggers with `sc.run(variables={"env":..., "cohort":...})`, overriding the defaults for that run. **Verify:** run a stage from the webapp with `env=sbx` and confirm the recipe log shows `ENV=sbx`. If your DSS version rejects `variables=` (the backend already uses the modern `run_and_wait`, so it should not), the backend falls back to `params=` then to a bare `run()` — in the bare-run fallback the scenario uses its variable defaults, so env/cohort become advisory (read-only). Upgrading DSS or setting the right defaults covers this.

3. **Permissions.** The webapp backend service account needs **Run scenarios** on the project (the guardian app already needed this — confirm). The backend surfaces `disabled` / `forbidden` / `already-running` failures as toasts.

4. **Deploy in-project.** The webapp must live in `DATAIKU_PROCESSES_INTEGRATION_DEVELOPMENT`. If you deploy it in a *different* project, change the backend bootstrap to scope to the Astro project:
   ```python
   ASTRO_PROJECT_KEY = "DATAIKU_PROCESSES_INTEGRATION_DEVELOPMENT"
   project = client.get_project(ASTRO_PROJECT_KEY)
   ```

---

## How to apply

1. Open the webapp editor on the server (the same webapp that holds the current `datalab.*`).
2. For each tab — **Python**, **HTML**, **CSS**, **JS** — select all, delete, and paste the corresponding block below.
3. **Start backend** (or Save). Open the webapp.
4. Run the **Verification** steps at the bottom.

> The `email.py` and `spark.py` files in the repo are **not** used by this webapp — leave them alone.

---

## 1 · Python backend tab

Replace the entire **Python** tab with:

```python
import dataiku
import traceback
from flask import request, jsonify

# ============================================================
# ASTRO PYME - Pipeline Scenario Manager Backend
# ============================================================

PROJECT_KEY = dataiku.default_project_key()
client = dataiku.api_client()
project = client.get_project(PROJECT_KEY)

# --- Astro PyME pipeline stages (strict order) ---
ASTRO_STAGES = [
    {"key": "pivot",               "scenario": "ASTROPIVOT",              "label": "Pivot",        "step": "01", "job": "pivot",               "icon": "fa-users-viewfinder", "desc": "Build eligible PyME cohort universe (s16 n s500, 12-mo window)"},
    {"key": "datapull",            "scenario": "ASTRODATAPULL",          "label": "Data Pull",    "step": "02", "job": "datapull",            "icon": "fa-cloud-arrow-down",  "desc": "Pull 12-mo s500 txns, USD to MXN, ~70 wide features"},
    {"key": "outliers",            "scenario": "ASTROOUTLIERS",          "label": "Outliers",     "step": "03", "job": "outliers",            "icon": "fa-wave-square",       "desc": "fillna(0) + winsorize p1/p99 across 864 features"},
    {"key": "feature_engineering", "scenario": "ASTROFEATUREENGINEERING","label": "Feature Eng.", "step": "04", "job": "feature_engineering", "icon": "fa-diagram-project",   "desc": "12 temporal transforms -> assembled features_vector"},
    {"key": "score",               "scenario": "ASTROSCORE",             "label": "Score",        "step": "05", "job": "score",               "icon": "fa-rocket",            "desc": "GBC predict_proba -> growthprobabilityqty -> deciles -> Hive"},
]
ASTRO_BY_KEY = {s["key"]: s for s in ASTRO_STAGES}
ASTRO_ORDER = [s["key"] for s in ASTRO_STAGES]
ENV_CHOICES = ["uat", "sbx", "prod"]
DEFAULT_ENV = "uat"
DEFAULT_COHORT = "202308"


# ============================================================
# HELPERS
# ============================================================
def _resolve_scenario(scenario_id):
    """Resolve a scenario by id OR name (case-insensitive). Returns (resolved_id, DSSScenario) or (None, error_str)."""
    try:
        items = project.list_scenarios(as_type="listitems")
    except Exception as e:
        return None, "Cannot list scenarios (permissions?): %s" % e
    hit = next(
        (it for it in items
         if it.get("id") == scenario_id
         or str(it.get("name", "")).lower() == scenario_id.lower()),
        None,
    )
    if not hit:
        avail = ", ".join(it.get("id", "") for it in items) or "(none)"
        return None, "Scenario '%s' not found. Available: %s" % (scenario_id, avail)
    try:
        return hit["id"], project.get_scenario(hit["id"])
    except Exception as e:
        return None, "get_scenario failed: %s" % e


def _run_scenario_and_wait(scenario_id, timeout_s=120):
    """Trigger a scenario and block until it finishes. Kept for optional backend-driven pipeline runs."""
    resolved_id, sc = _resolve_scenario(scenario_id)
    if sc is None:
        return {"success": False, "error": resolved_id}
    try:
        sc.run_and_wait(no_fail=True)
        return {"success": True, "scenario": resolved_id, "waited": True}
    except AttributeError:
        import time
        sc.run()
        t0 = time.time()
        while time.time() - t0 < timeout_s:
            try:
                st = sc.get_status()
                if not getattr(st, "running", False):
                    break
            except Exception:
                pass
            time.sleep(1.5)
        return {"success": True, "scenario": resolved_id, "waited": True}
    except Exception as e:
        return {"success": False, "error": "run_and_wait failed: %s" % e}


def _trigger(sc, env, cohort):
    """Fire a scenario, passing env/cohort as scenario variables (modern DSS). Graceful fallbacks for older DSS."""
    try:
        return sc.run(variables={"env": env, "cohort": cohort})          # DSS 9+
    except TypeError:
        pass
    try:
        return sc.run(params={"env": env, "cohort": cohort})             # older alias
    except TypeError:
        pass
    return sc.run()                                                     # fallback: as-configured


def _extract_runs(sc, limit=5):
    """Return last N runs as [{start,end,outcome,trigger,run_id}], mirroring the guardian pattern."""
    runs = []
    try:
        for r in sc.get_last_runs(limit=limit):
            info = r.get_info()
            result = info.get("result") if isinstance(info.get("result"), dict) else {}
            runs.append({
                "start":   info.get("start"),
                "end":     info.get("end"),
                "outcome": result.get("outcome") or info.get("outcome") or "UNKNOWN",
                "trigger": (info.get("trigger") or {}).get("type", "manual")
                            if isinstance(info.get("trigger"), dict) else "manual",
                "run_id":  info.get("runId") or info.get("id"),
            })
    except Exception as e:
        print("[_extract_runs] failed: %s" % e)
    return runs


def _err_hint(err_str):
    hint = ""
    low = err_str.lower()
    if "permission" in low or "forbidden" in low or "403" in low:
        hint = " [hint: webapp backend user needs RUN_SCENARIOS permission - Project -> Security]"
    elif "disabled" in low:
        hint = " [hint: scenario is disabled - enable it / set active]"
    elif "already running" in low:
        hint = " [hint: this scenario is already running]"
    return hint


# ============================================================
# ROUTES
# ============================================================
@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "ok",
        "app": "astro_pyme",
        "project": PROJECT_KEY,
        "stages": [{"key": s["key"], "scenario": s["scenario"], "label": s["label"]} for s in ASTRO_STAGES],
        "env_choices": ENV_CHOICES,
        "default_env": DEFAULT_ENV,
        "default_cohort": DEFAULT_COHORT,
    })


@app.route('/astro/pipeline', methods=['GET'])
def astro_pipeline():
    return jsonify({
        "success": True,
        "stages": ASTRO_STAGES,
        "order": ASTRO_ORDER,
        "env_choices": ENV_CHOICES,
        "default_env": DEFAULT_ENV,
        "default_cohort": DEFAULT_COHORT,
        "project": PROJECT_KEY,
    })


@app.route('/astro/scenarios', methods=['GET'])
def astro_scenarios_all():
    """One-shot status of every stage (running + last 5 runs)."""
    out = []
    for s in ASTRO_STAGES:
        resolved_id, sc = _resolve_scenario(s["scenario"])
        entry = {"key": s["key"], "label": s["label"], "step": s["step"],
                 "running": False, "last_runs": [], "warning": None}
        if sc is None:
            entry["warning"] = resolved_id
            out.append(entry)
            continue
        try:
            status = sc.get_status()
            entry["running"] = bool(getattr(status, "running", False))
        except Exception as e:
            entry["warning"] = "get_status failed: %s" % e
        entry["last_runs"] = _extract_runs(sc, limit=5)
        out.append(entry)
    return jsonify({"success": True, "stages": out})


@app.route('/astro/scenarios/<key>/run', methods=['POST'])
def astro_run(key):
    try:
        stage = ASTRO_BY_KEY.get(key)
        if not stage:
            return jsonify({"success": False, "error": "unknown stage '%s'" % key}), 400
        payload = request.get_json(force=True, silent=True) or {}
        env = str(payload.get("env") or DEFAULT_ENV).strip() or DEFAULT_ENV
        cohort = str(payload.get("cohort") or DEFAULT_COHORT).strip() or DEFAULT_COHORT

        resolved_id, sc = _resolve_scenario(stage["scenario"])
        if sc is None:
            return jsonify({"success": False, "error": resolved_id}), 404

        try:
            trigger = _trigger(sc, env, cohort)
            trigger_info = None
            try:
                trigger_info = str(trigger)
            except Exception:
                pass
            return jsonify({
                "success": True,
                "scenario": resolved_id,
                "key": key,
                "env": env,
                "cohort": cohort,
                "message": "Stage '%s' (%s) triggered" % (stage["label"], resolved_id),
                "trigger": trigger_info,
            })
        except Exception as e:
            return jsonify({"success": False, "error": "scenario.run() failed: %s%s" % (e, _err_hint(str(e)))}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route('/astro/scenarios/<key>/status', methods=['GET'])
def astro_status(key):
    try:
        stage = ASTRO_BY_KEY.get(key)
        if not stage:
            return jsonify({"success": False, "error": "unknown stage '%s'" % key}), 400
        resolved_id, sc = _resolve_scenario(stage["scenario"])
        if sc is None:
            return jsonify({"success": True, "key": key, "running": False, "last_runs": [], "warning": resolved_id})
        running = False
        try:
            status = sc.get_status()
            running = bool(getattr(status, "running", False))
        except Exception as e:
            print("[astro_status] get_status failed: %s" % e)
        return jsonify({
            "success": True,
            "key": key,
            "scenario": resolved_id,
            "running": running,
            "last_runs": _extract_runs(sc, limit=5),
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


@app.route('/astro/scenarios/<key>/logs', methods=['GET'])
def astro_logs(key):
    try:
        stage = ASTRO_BY_KEY.get(key)
        if not stage:
            return jsonify({"success": False, "error": "unknown stage '%s'" % key}), 400
        resolved_id, sc = _resolve_scenario(stage["scenario"])
        if sc is None:
            return jsonify({"success": False, "error": resolved_id}), 404

        try:
            last = sc.get_last_runs(limit=1)
        except Exception as e:
            return jsonify({"success": True, "key": key, "run_id": None, "outcome": None,
                             "steps": [], "warning": "get_last_runs failed: %s" % e})

        if not last:
            return jsonify({"success": True, "key": key, "run_id": None, "outcome": None,
                             "steps": [], "warning": "no runs yet"})

        info = last[0].get_info()
        result = info.get("result") if isinstance(info.get("result"), dict) else {}
        outcome = result.get("outcome") or info.get("outcome") or "UNKNOWN"
        run_id = info.get("runId") or info.get("id")

        steps = []
        step_src = result.get("steps") or result.get("pipeline") or []
        if isinstance(step_src, list):
            for st in step_src:
                if not isinstance(st, dict):
                    continue
                steps.append({
                    "name":     st.get("name") or st.get("step") or st.get("type") or "step",
                    "success":  st.get("success"),
                    "duration": st.get("duration"),
                    "errors":   st.get("errors") or st.get("error") or [],
                    "messages": st.get("messages") or st.get("logs") or [],
                })
        if not steps:
            steps.append({
                "name": stage["label"],
                "success": (outcome == "SUCCESS"),
                "duration": result.get("duration"),
                "errors": result.get("errors") or [],
                "messages": result.get("messages") or [],
            })

        return jsonify({
            "success": True,
            "key": key,
            "scenario": resolved_id,
            "run_id": run_id,
            "outcome": outcome,
            "start": info.get("start"),
            "end": info.get("end"),
            "steps": steps,
            "note": "step-level detail depends on DSS version; full stdout is available via sc.get_run_logs(run_id) if you want richer logs.",
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500


# ------------------------------------------------------------
# DIAGNOSTIC (kept from the guardian app)
# ------------------------------------------------------------
@app.route('/scenarios/list', methods=['GET'])
def list_scenarios():
    try:
        out = []
        for s in project.list_scenarios(as_type="listitems"):
            out.append({"id": s.get("id"), "name": s.get("name"),
                        "type": s.get("type"), "running": s.get("running", False)})
        return jsonify({"success": True, "scenarios": out})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500
```

What changed vs. the guardian backend: the project bootstrap is reused as-is; the `_resolve_scenario` helper consolidates the duplicated id-OR-name resolver; `_trigger` adds per-run `env`/`cohort` with version fallbacks; the error-hint block is reused verbatim; the HFS routes (`/overview`, `/tables/*`, `/exceptions/*`, `/hdfs/*`) are removed and replaced with the five `/astro/*` routes; `/health` and `/scenarios/list` are kept as diagnostics.

---

## 2 · HTML tab

Replace the entire **HTML** tab with:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Astro PyME</title>
    <link rel="stylesheet" href="/static/public/styles/1.0.0/dku-styles.css" />
    <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;500;700;900&family=Share+Tech+Mono&family=Rajdhani:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet">
</head>
<body>

<div class="cyber-bg"></div>
<div class="cyber-scanlines"></div>
<div class="cyber-noise"></div>

<div class="boot-overlay" id="boot-overlay">
    <div class="boot-content">
        <div class="boot-logo"><span class="glitch" data-text="Astro PyME">Astro PyME</span></div>
        <div class="boot-bar"><div class="boot-bar-fill"></div></div>
        <div class="boot-log" id="boot-log"></div>
    </div>
</div>

<div class="app" id="app" style="display:none;">

    <header class="hud">
        <div class="hud-left">
            <div class="hud-logo">
                <i class="fas fa-rocket"></i>
                <div>
                    <div class="hud-title glitch" data-text="Astro PyME">Astro PyME</div>
                    <div class="hud-sub">GBC GROWTH-PROBABILITY SCORING - v1.0</div>
                </div>
            </div>
        </div>
        <div class="hud-right">
            <label class="hud-field">
                <span class="hud-field-label">ENV</span>
                <select class="hud-select" id="astro-env">
                    <option value="uat">uat</option>
                    <option value="sbx">sbx</option>
                    <option value="prod">prod</option>
                </select>
            </label>
            <label class="hud-field">
                <span class="hud-field-label">COHORT</span>
                <input class="hud-input" id="astro-cohort" type="text" inputmode="numeric" maxlength="6" placeholder="202308" value="202308" />
            </label>
            <button class="hud-btn" id="refresh-all-btn" title="Reload all stage statuses"><i class="fas fa-sync-alt"></i></button>
        </div>
    </header>

    <main class="grid">

        <!-- PIPELINE FLOW -->
        <section class="panel panel-pipeline">
            <div class="panel-header">
                <h2><i class="fas fa-diagram-project"></i> PIPELINE</h2>
                <span class="panel-tag tag-gold">ASTRO PYME</span>
            </div>
            <div class="panel-scroll">
                <div class="pipeline-flow" id="pipeline-flow"></div>
                <div class="pipeline-controls">
                    <div class="pipeline-status" id="pipeline-status">idle - select a stage or run the full pipeline</div>
                    <div class="pipeline-buttons">
                        <button class="btn btn-pipeline" id="run-pipeline-btn"><i class="fas fa-play"></i> RUN FULL PIPELINE</button>
                        <button class="btn btn-ghost" id="reset-pipeline-btn"><i class="fas fa-rotate-left"></i> RESET</button>
                    </div>
                </div>
            </div>
        </section>

        <!-- STAGES -->
        <section class="panel panel-stages">
            <div class="panel-header">
                <h2><i class="fas fa-microchip"></i> STAGES</h2>
                <span class="panel-tag tag-violet">EXECUTE</span>
            </div>
            <div class="panel-scroll">
                <div class="stages-grid" id="stages-grid"></div>
            </div>
        </section>

        <!-- RUN LOG / HISTORY -->
        <section class="panel panel-log">
            <div class="panel-header">
                <h2><i class="fas fa-terminal"></i> RUN LOG</h2>
                <div class="panel-header-right">
                    <span class="panel-tag tag-cyan" id="log-stage-tag">-</span>
                    <button class="hud-btn" id="log-refresh-btn" title="Refresh log"><i class="fas fa-sync-alt"></i></button>
                </div>
            </div>
            <div class="panel-scroll">
                <div class="log-viewer" id="astro-log">
                    <div class="log-line log-empty">[ select a stage to view its run log ]</div>
                </div>
                <div class="mini-chart-title" style="margin:14px 0 8px;">LAST RUNS</div>
                <div class="table-box" style="max-height:200px;">
                    <table class="cyber-table">
                        <thead><tr><th>#</th><th>STAGE</th><th>START</th><th>END</th><th>OUTCOME</th><th>TRIGGER</th></tr></thead>
                        <tbody id="runs-history"></tbody>
                    </table>
                </div>
            </div>
        </section>

    </main>
</div>

<div class="toast-container" id="toast-container"></div>

<!-- Confirmation Modal -->
<div class="modal-overlay" id="modal-overlay">
    <div class="modal">
        <div class="modal-header">
            <h3 id="modal-title">CONFIRM</h3>
            <button class="btn-icon modal-close" id="modal-close"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body" id="modal-body"></div>
        <div class="modal-footer">
            <button class="btn btn-ghost" id="modal-cancel">ABORT</button>
            <button class="btn btn-danger" id="modal-confirm">PROCEED</button>
        </div>
    </div>
</div>

</body>
</html>
```

What changed vs. guardian HTML: title + boot glitch logo retitled to **Astro PyME**; HUD subtitle to the model line; HUD right side swapped from db/run chips to **ENV `<select>` + COHORT `<input>`**; the five HFS panels (Storage / Ops / Top10 / Keep / Drop) replaced by three panels (Pipeline flow / Stages / Run log); the exception-list and HFS-path modals removed (the generic confirm modal kept); Chart.js `<script>` tags removed (this UI is pure CSS, no charts).

---

## 3 · CSS tab

Replace the entire **CSS** tab with:

```css
:root {
    --bg-0:#0a0e1a; --bg-1:#111729; --bg-2:#1a2238; --bg-3:#243049;
    --ink:#e8edf7; --ink-dim:#8a97b4; --ink-mute:#54607e;
    --gold:#f5b840; --gold-d:#c8902a;
    --violet:#8b7bf0; --violet-d:#6355c4;
    --green:#4ade80; --green-d:#2f9e63;
    --amber:#fbbf24; --red:#f87171; --red-d:#c0474f;
    --glow-gold:0 0 20px rgba(245,184,64,.45),0 0 40px rgba(245,184,64,.2);
    --glow-violet:0 0 20px rgba(139,123,240,.45),0 0 40px rgba(139,123,240,.2);
    --glow-red:0 0 20px rgba(248,113,113,.45),0 0 40px rgba(248,113,113,.2);
    --font-display:'Orbitron','Rajdhani',sans-serif;
    --font-body:'Rajdhani','Inter',sans-serif;
    --font-mono:'Share Tech Mono',monospace;
}

*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
html,body{height:100vh;width:100vw;overflow:hidden;font-family:var(--font-body);background:var(--bg-0);color:var(--ink);font-size:14px;letter-spacing:.3px;}

/* ---------- BG ---------- */
.cyber-bg{position:fixed;inset:0;z-index:-3;background:
    radial-gradient(ellipse at 20% 0%,rgba(139,123,240,.16) 0%,transparent 55%),
    radial-gradient(ellipse at 80% 100%,rgba(245,184,64,.12) 0%,transparent 55%),
    radial-gradient(ellipse at 50% 50%,rgba(99,85,196,.08) 0%,transparent 60%),
    linear-gradient(180deg,#070b18 0%,#0a0e1f 100%);}
.cyber-bg::before{content:'';position:absolute;inset:0;
    background-image:linear-gradient(rgba(245,184,64,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(245,184,64,.05) 1px,transparent 1px);
    background-size:48px 48px;mask-image:radial-gradient(ellipse at center,black 30%,transparent 80%);animation:gridDrift 40s linear infinite;}
@keyframes gridDrift{from{background-position:0 0,0 0}to{background-position:48px 48px,48px 48px}}
.cyber-scanlines{position:fixed;inset:0;z-index:-1;background:repeating-linear-gradient(0deg,rgba(255,255,255,.015) 0 1px,transparent 1px 3px);pointer-events:none;mix-blend-mode:overlay;}
.cyber-noise{position:fixed;inset:0;z-index:-2;opacity:.04;pointer-events:none;
    background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence baseFrequency='.9' numOctaves='2'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>");}

/* ---------- GLITCH ---------- */
.glitch{position:relative;display:inline-block;font-family:var(--font-display);font-weight:900;color:var(--ink);letter-spacing:2px;}
.glitch::before,.glitch::after{content:attr(data-text);position:absolute;inset:0;clip-path:inset(0 0 0 0);}
.glitch::before{color:var(--gold);transform:translate(-2px,0);animation:glitchA 3s infinite linear alternate-reverse;mix-blend-mode:screen;}
.glitch::after{color:var(--violet);transform:translate(2px,0);animation:glitchB 2.3s infinite linear alternate-reverse;mix-blend-mode:screen;}
@keyframes glitchA{0%,100%{clip-path:inset(0 0 80% 0)}20%{clip-path:inset(30% 0 40% 0)}50%{clip-path:inset(60% 0 10% 0)}80%{clip-path:inset(10% 0 70% 0)}}
@keyframes glitchB{0%,100%{clip-path:inset(70% 0 10% 0)}25%{clip-path:inset(10% 0 60% 0)}55%{clip-path:inset(40% 0 30% 0)}85%{clip-path:inset(80% 0 5% 0)}}

/* ---------- BOOT ---------- */
.boot-overlay{position:fixed;inset:0;z-index:10000;background:var(--bg-0);display:flex;align-items:center;justify-content:center;flex-direction:column;animation:fadeOut .3s ease 1.8s forwards;}
.boot-content{text-align:center;max-width:600px;width:90%;}
.boot-logo{font-size:clamp(24px,4vw,36px);margin-bottom:30px;}
.boot-bar{height:4px;background:var(--bg-2);border:1px solid var(--gold-d);border-radius:2px;overflow:hidden;margin-bottom:20px;box-shadow:var(--glow-gold);}
.boot-bar-fill{height:100%;background:linear-gradient(90deg,var(--gold),var(--violet));width:0;animation:boot 1.5s ease forwards;}
@keyframes boot{to{width:100%}}
.boot-log{font-family:var(--font-mono);font-size:11px;color:var(--green);text-align:left;height:100px;overflow:hidden;opacity:.8;}
@keyframes fadeOut{to{opacity:0;visibility:hidden}}

/* ---------- APP SHELL ---------- */
.app{display:flex;flex-direction:column;height:100vh;width:100vw;overflow:hidden;}

/* ---------- HUD ---------- */
.hud{height:64px;min-height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;
    background:rgba(10,14,26,.75);backdrop-filter:blur(10px);
    border-bottom:1px solid rgba(245,184,64,.25);box-shadow:0 4px 24px rgba(245,184,64,.08);
    position:relative;z-index:10;flex-shrink:0;}
.hud::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;
    background:linear-gradient(90deg,transparent,var(--gold),var(--violet),transparent);animation:hudScan 4s linear infinite;}
@keyframes hudScan{0%{opacity:.3}50%{opacity:1}100%{opacity:.3}}

.hud-logo{display:flex;align-items:center;gap:12px;}
.hud-logo>i{font-size:24px;color:var(--gold);filter:drop-shadow(0 0 10px var(--gold));}
.hud-title{font-size:clamp(13px,1.4vw,18px);font-family:var(--font-display);font-weight:900;}
.hud-sub{font-size:9px;color:var(--ink-dim);font-family:var(--font-mono);letter-spacing:2px;}

.hud-right{display:flex;gap:10px;align-items:center;flex-wrap:wrap;}
.hud-field{display:inline-flex;align-items:center;gap:6px;}
.hud-field-label{font-family:var(--font-mono);font-size:9px;color:var(--ink-dim);letter-spacing:1.5px;}
.hud-select,.hud-input{background:rgba(0,0,0,.4);border:1px solid rgba(245,184,64,.3);color:var(--gold);padding:5px 8px;font-family:var(--font-mono);font-size:11px;letter-spacing:1px;border-radius:3px;outline:none;transition:.2s;}
.hud-select:focus,.hud-input:focus{border-color:var(--gold);box-shadow:var(--glow-gold);}
.hud-input{width:84px;}
.hud-select option{background:var(--bg-1);color:var(--ink);}
.hud-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;background:rgba(245,184,64,.06);border:1px solid rgba(245,184,64,.3);border-radius:3px;font-family:var(--font-mono);font-size:10px;color:var(--gold);letter-spacing:1px;text-transform:uppercase;}
.hud-btn{width:32px;height:32px;border:1px solid rgba(245,184,64,.3);background:transparent;color:var(--gold);border-radius:3px;cursor:pointer;font-size:13px;transition:.2s;}
.hud-btn:hover{background:rgba(245,184,64,.12);box-shadow:var(--glow-gold);transform:rotate(90deg);}

/* ---------- GRID ---------- */
.grid{flex:1;overflow-y:auto;overflow-x:hidden;padding:16px;display:grid;gap:16px;grid-template-columns:repeat(12,1fr);grid-auto-rows:minmax(220px,auto);}
.panel-pipeline{grid-column:span 12;grid-row:span 1;min-height:220px;}
.panel-stages  {grid-column:span 12;grid-row:span 1;}
.panel-log    {grid-column:span 12;grid-row:span 1;min-height:360px;}
@media (max-width:900px){.hud-sub{display:none;} .hud-field-label{display:none;}}

/* ---------- PANELS ---------- */
.panel{
    background:linear-gradient(180deg,rgba(26,34,56,.85),rgba(17,23,41,.85));
    border:1px solid rgba(245,184,64,.18);border-radius:6px;position:relative;
    backdrop-filter:blur(8px);box-shadow:0 4px 24px rgba(0,0,0,.4),inset 0 0 40px rgba(245,184,64,.02);
    display:flex;flex-direction:column;min-height:0;overflow:hidden;}
.panel::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,var(--gold),transparent);opacity:.5;}
.panel::after{content:'';position:absolute;top:8px;right:8px;width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 10px var(--green);animation:livePulse 2s ease infinite;}
@keyframes livePulse{50%{opacity:.4;transform:scale(.9);}}
.panel-log::after{background:var(--violet);box-shadow:0 0 10px var(--violet);}

.panel-header{display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:1px solid rgba(245,184,64,.15);background:rgba(245,184,64,.02);flex-shrink:0;min-height:52px;}
.panel-header h2{font-family:var(--font-display);font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;display:flex;align-items:center;gap:10px;color:var(--ink);}
.panel-header h2 i{color:var(--gold);filter:drop-shadow(0 0 6px var(--gold));}
.panel-header-right{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.panel-tag{font-family:var(--font-mono);font-size:9px;letter-spacing:1.5px;padding:3px 8px;border-radius:2px;text-transform:uppercase;border:1px solid currentColor;}
.tag-gold{color:var(--gold);background:rgba(245,184,64,.08);}
.tag-violet{color:var(--violet);background:rgba(139,123,240,.08);}
.tag-cyan{color:var(--gold);background:rgba(245,184,64,.08);}
.tag-green{color:var(--green);background:rgba(74,222,128,.08);}

.panel-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:16px;}

/* ---------- PIPELINE FLOW (signature) ---------- */
.pipeline-flow{display:flex;align-items:flex-start;justify-content:center;flex-wrap:wrap;row-gap:16px;padding:12px 0;}
.stage-node{display:flex;flex-direction:column;align-items:center;gap:10px;width:132px;padding:10px 8px;cursor:pointer;transition:transform .2s;}
.stage-node-circle{position:relative;width:60px;height:60px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-family:var(--font-display);font-weight:900;font-size:18px;color:var(--ink);border:1px solid rgba(245,184,64,.3);background:rgba(17,23,41,.8);transition:.25s;}
.stage-node-circle i{font-size:20px;}
.stage-node-step{position:absolute;top:-8px;left:-8px;font-family:var(--font-mono);font-size:9px;color:var(--gold);background:var(--bg-0);border:1px solid rgba(245,184,64,.4);border-radius:3px;padding:1px 5px;letter-spacing:1px;}
.stage-node-label{font-family:var(--font-display);font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink);text-align:center;}
.stage-node-dot{width:8px;height:8px;border-radius:50%;background:var(--ink-mute);box-shadow:0 0 6px var(--ink-mute);transition:.25s;}
.stage-link{width:40px;height:2px;margin:39px 4px 0;border-radius:2px;background:rgba(245,184,64,.18);position:relative;align-self:flex-start;flex-shrink:0;}
.stage-link::after{content:'';position:absolute;inset:0;border-radius:2px;opacity:0;}
.stage-link.flowing::after{opacity:1;background:linear-gradient(90deg,var(--gold),var(--violet),var(--gold));background-size:200% 100%;animation:flowDash 1s linear infinite;}
.stage-link.done::after{opacity:.6;background:var(--green);}
@keyframes flowDash{to{background-position:200% 0}}

.stage-node.running .stage-node-circle{border-color:var(--amber);box-shadow:var(--glow-gold),0 0 0 2px rgba(251,191,36,.25);color:var(--amber);}
.stage-node.running .stage-node-dot{background:var(--amber);box-shadow:0 0 10px var(--amber);animation:statusBlink 1.2s ease infinite;}
.stage-node.success .stage-node-circle{border-color:var(--green);box-shadow:0 0 16px rgba(74,222,128,.3);color:var(--green);}
.stage-node.success .stage-node-dot{background:var(--green);box-shadow:0 0 10px var(--green);}
.stage-node.failed .stage-node-circle{border-color:var(--red);box-shadow:var(--glow-red);color:var(--red);}
.stage-node.failed .stage-node-dot{background:var(--red);box-shadow:0 0 10px var(--red);}
.stage-node:hover .stage-node-circle{transform:translateY(-2px);border-color:var(--gold);box-shadow:var(--glow-gold);}
.stage-node.active .stage-node-circle{outline:1px dashed var(--gold);outline-offset:4px;}
@keyframes statusBlink{50%{opacity:.5}}

@media (max-width:760px){
    .pipeline-flow{flex-direction:column;}
    .stage-link{width:2px;height:28px;margin:0 auto 2px;}
    .stage-link.flowing::after{background:linear-gradient(180deg,var(--gold),var(--violet));animation:none;opacity:.7;}
    .stage-link.done::after{background:var(--green);}
}

.pipeline-controls{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:18px;padding-top:14px;border-top:1px dashed rgba(245,184,64,.12);}
.pipeline-status{font-family:var(--font-mono);font-size:11px;color:var(--ink-dim);letter-spacing:1px;}
.pipeline-buttons{display:flex;gap:10px;}

/* ---------- STAGES GRID ---------- */
.stages-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;}
@media (max-width:1200px){.stages-grid{grid-template-columns:repeat(3,1fr);}}
@media (max-width:760px){.stages-grid{grid-template-columns:repeat(2,1fr);}}
@media (max-width:480px){.stages-grid{grid-template-columns:1fr;}}

/* ---------- OP CARDS (reused pattern) ---------- */
.op-card{--accent:var(--gold);padding:14px;background:rgba(17,23,41,.7);border:1px solid rgba(245,184,64,.18);border-radius:6px;position:relative;transition:.2s;display:flex;flex-direction:column;}
.op-card:hover{border-color:var(--accent);box-shadow:0 0 18px rgba(245,184,64,.18);}
.op-head{display:flex;gap:12px;align-items:center;margin-bottom:10px;}
.op-icon{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;border:1px solid var(--accent);color:var(--accent);box-shadow:0 0 15px rgba(245,184,64,.25);background:rgba(245,184,64,.06);flex-shrink:0;}
.op-title{font-family:var(--font-display);font-size:13px;font-weight:700;letter-spacing:1.5px;color:var(--ink);}
.op-desc{font-size:11px;color:var(--ink-dim);margin-top:2px;line-height:1.4;}

.op-status{font-family:var(--font-mono);font-size:9px;letter-spacing:2px;padding:3px 9px;border:1px dashed var(--ink-mute);display:inline-block;border-radius:2px;margin-bottom:10px;color:var(--ink-dim);width:fit-content;}
.op-status.running{color:var(--amber);border-color:var(--amber);border-style:solid;animation:statusBlink 1.2s ease infinite;}
.op-status.success{color:var(--green);border-color:var(--green);border-style:solid;}
.op-status.failed{color:var(--red);border-color:var(--red);border-style:solid;}

.op-runs{font-family:var(--font-mono);font-size:10px;color:var(--ink-dim);margin-bottom:10px;max-height:70px;overflow-y:auto;flex:1;}
.op-run{display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px dotted rgba(255,255,255,.04);gap:10px;}
.op-run .r-out{font-weight:700;}
.op-run .r-out.SUCCESS{color:var(--green);}
.op-run .r-out.FAILED{color:var(--red);}
.op-run .r-out.ABORTED{color:var(--amber);}

.op-btn{width:100%;padding:10px;font-family:var(--font-display);font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;border:1px solid currentColor;background:transparent;cursor:pointer;border-radius:4px;transition:.2s;position:relative;overflow:hidden;}
.op-btn i{margin-right:8px;}
.op-btn::before{content:'';position:absolute;inset:0;background:linear-gradient(120deg,transparent,currentColor,transparent);opacity:0;transition:.4s;}
.op-btn:hover::before{opacity:.15;transform:translateX(100%);}
.op-btn-gold{color:var(--accent);}
.op-btn-gold:hover{background:rgba(245,184,64,.12);box-shadow:0 0 18px rgba(245,184,64,.25);}
.op-btn:disabled{opacity:.4;cursor:not-allowed;}

/* ---------- LOG VIEWER ---------- */
.log-viewer{font-family:var(--font-mono);font-size:11px;line-height:1.6;color:var(--ink-dim);background:rgba(3,6,16,.6);border:1px solid rgba(245,184,64,.12);border-radius:4px;padding:12px;max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word;}
.log-line{padding:1px 0;}
.log-line.ok{color:var(--green);}
.log-line.warn{color:var(--amber);}
.log-line.err{color:var(--red);}
.log-line.dim{color:var(--ink-mute);}
.log-line.log-empty{font-style:italic;color:var(--ink-mute);}

/* ---------- TABLES ---------- */
.table-box{border:1px solid rgba(245,184,64,.15);border-radius:4px;background:rgba(3,6,16,.6);overflow:auto;max-height:400px;}
.cyber-table{width:100%;border-collapse:collapse;font-size:12px;background:transparent;}
.cyber-table thead{position:sticky;top:0;z-index:2;background:linear-gradient(180deg,rgba(245,184,64,.12),rgba(245,184,64,.04));backdrop-filter:blur(6px);}
.cyber-table th{background:rgba(245,184,64,.08);color:var(--gold);padding:9px 12px;text-align:left;font-family:var(--font-mono);font-weight:500;letter-spacing:1.5px;font-size:10px;text-transform:uppercase;border-bottom:1px solid rgba(245,184,64,.3);white-space:nowrap;}
.cyber-table th.num{text-align:right;}
.cyber-table td{padding:7px 12px;color:var(--ink);background:transparent;border-bottom:1px solid rgba(245,184,64,.05);font-family:var(--font-mono);font-size:11px;white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis;}
.cyber-table tbody tr:nth-child(odd) td{background:rgba(245,184,64,.015);}
.cyber-table tbody tr:hover td{background:rgba(139,123,240,.08);color:var(--violet);text-shadow:0 0 6px rgba(139,123,240,.4);}
.cyber-table td.num{text-align:right;font-variant-numeric:tabular-nums;}
.cyber-table .t-name{color:var(--ink);font-weight:600;}
.cyber-table .t-idx{color:var(--ink-mute);font-weight:700;}
.cyber-table .r-out.SUCCESS{color:var(--green);}
.cyber-table .r-out.FAILED{color:var(--red);}
.cyber-table .r-out.ABORTED{color:var(--amber);}
.cyber-table tbody tr:empty,.cyber-table td.empty{text-align:center;color:var(--ink-mute);font-style:italic;padding:20px;}
.mini-chart-title{font-family:var(--font-mono);font-size:10px;color:var(--ink-dim);letter-spacing:2px;text-transform:uppercase;}

/* ---------- BUTTONS ---------- */
.btn{padding:8px 18px;border-radius:4px;cursor:pointer;font-family:var(--font-display);font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;border:1px solid currentColor;background:transparent;transition:.2s;}
.btn i{margin-right:6px;}
.btn-ghost{color:var(--ink-dim);}
.btn-ghost:hover{color:var(--ink);border-color:var(--ink);}
.btn-danger{color:var(--red);}
.btn-danger:hover{background:rgba(248,113,113,.12);box-shadow:var(--glow-red);}
.btn-icon{width:28px;height:28px;border:none;background:transparent;color:var(--ink-dim);cursor:pointer;transition:.2s;font-size:14px;}
.btn-icon:hover{color:var(--gold);}
.btn-pipeline{color:#1a1206;background:linear-gradient(90deg,var(--gold),#ffd97a);border:1px solid var(--gold);box-shadow:var(--glow-gold);}
.btn-pipeline:hover{box-shadow:var(--glow-gold),0 0 30px rgba(245,184,64,.35);transform:translateY(-1px);}
.btn-pipeline:disabled{opacity:.45;cursor:not-allowed;transform:none;}

/* ---------- TOAST ---------- */
.toast-container{position:fixed;top:80px;right:20px;z-index:1000;display:flex;flex-direction:column;gap:10px;max-width:calc(100vw - 40px);}
.toast{display:flex;align-items:center;gap:12px;min-width:260px;padding:12px 16px;background:rgba(17,23,41,.95);backdrop-filter:blur(10px);border-left:3px solid var(--gold);font-family:var(--font-mono);font-size:12px;color:var(--ink);animation:slideIn .3s ease;box-shadow:0 4px 20px rgba(245,184,64,.2);}
.toast i{color:var(--gold);}
.toast.success{border-color:var(--green);box-shadow:0 4px 20px rgba(74,222,128,.2);}
.toast.success i{color:var(--green);}
.toast.error{border-color:var(--red);box-shadow:0 4px 20px rgba(248,113,113,.2);}
.toast.error i{color:var(--red);}
.toast.warning{border-color:var(--amber);box-shadow:0 4px 20px rgba(251,191,36,.2);}
.toast.warning i{color:var(--amber);}
@keyframes slideIn{from{transform:translateX(120%);opacity:0}to{transform:translateX(0);opacity:1}}

/* ---------- MODAL ---------- */
.modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);z-index:9999;display:none;align-items:center;justify-content:center;padding:20px;}
.modal-overlay.active{display:flex;}
.modal{width:100%;max-width:480px;background:linear-gradient(180deg,rgba(26,34,56,.98),rgba(17,23,41,.98));border:1px solid var(--gold);border-radius:6px;box-shadow:var(--glow-gold),0 20px 60px rgba(0,0,0,.6);animation:modalIn .25s ease;}
@keyframes modalIn{from{transform:translateY(-20px);opacity:0}to{transform:translateY(0);opacity:1}}
.modal-header{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid rgba(245,184,64,.25);}
.modal-header h3{font-family:var(--font-display);font-size:13px;font-weight:700;letter-spacing:2px;color:var(--gold);text-transform:uppercase;}
.modal-body{padding:20px;font-family:var(--font-mono);font-size:12px;line-height:1.7;color:var(--ink);}
.modal-body code{color:var(--gold);background:rgba(245,184,64,.06);padding:1px 5px;border-radius:2px;}
.modal-body b{color:var(--ink);}
.modal-footer{display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;border-top:1px solid rgba(245,184,64,.15);}

/* ---------- SCROLLBARS ---------- */
::-webkit-scrollbar{width:8px;height:8px;}
::-webkit-scrollbar-track{background:rgba(0,0,0,.4);}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--gold-d),var(--violet-d));border-radius:4px;border:1px solid rgba(0,0,0,.3);}
::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--gold),var(--violet));box-shadow:0 0 8px var(--gold);}
::-webkit-scrollbar-corner{background:transparent;}
.panel-scroll,.table-box,.op-runs,.log-viewer{scrollbar-width:thin;scrollbar-color:var(--gold-d) rgba(0,0,0,.4);}

@media (prefers-reduced-motion: reduce){
    .glitch::before,.glitch::after,.cyber-bg::before,.stage-link.flowing::after{animation:none !important;}
}
```

What changed vs. guardian CSS: `:root` swapped to the Astro Console palette; every hardcoded `rgba(0,240,255,..)` (cyan) re-tinted to gold and `rgba(255,46,136,..)` (pink) re-tinted to violet (backgrounds, grid, glitch layers, boot bar, HUD, panel borders, table header/hover, scrollbars, modal); status pill states remapped (running→amber, failed→red); the HFS-only styles (gauge cards, split bar, exception widget/modal, HDFS path picker, chart wrappers) removed; new components added — `.pipeline-flow`/`.stage-node`/`.stage-link` with the `flowDash` signature animation, `.stages-grid` (5→3→2→1 responsive), `.log-viewer`/`.log-line` states, `.hud-field`/`.hud-select`/`.hud-input`, `.btn-pipeline`, and the `--accent` per-card token (gold→violet interpolated across the 5 stages). Glassmorphism, scanlines, noise, glitch, boot, toasts, modal, fonts, and the reduced-motion guard are all kept.

---

## 4 · JS tab

Replace the entire **JS** tab with:

```javascript
// ============ ASTRO PYME - Pipeline Scenario Manager ============
window.addEventListener('unhandledrejection', function (e) {
    console.warn('[unhandledrejection]', e.reason);
    e.preventDefault();
});

(function main() {
    'use strict';

    const ASTRO_KEYS = ["pivot", "datapull", "outliers", "feature_engineering", "score"];

    // gold -> violet interpolated per stage (encodes pipeline progression)
    const GOLD = [245, 184, 64];
    const VIOLET = [139, 123, 240];
    function lerpColor(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }

    const state = {
        stages: [],
        env: "uat",
        cohort: "202308",
        selectedKey: null,
        stageRunning: {},
        stageWasRunning: {},
        stageOutcome: {},
        pipelineMode: false,
        pipelineIndex: 0,
        lastRuns: {},
        triggerTime: {},
        polls: {},
    };
    ASTRO_KEYS.forEach(k => { state.stageRunning[k] = false; state.stageWasRunning[k] = false; state.stageOutcome[k] = null; state.lastRuns[k] = []; });

    const $  = (id) => document.getElementById(id);
    const $$ = (sel) => document.querySelectorAll(sel);

    // ---------- API helper (reused) ----------
    async function api(endpoint, options) {
        options = options || {};
        const url = getWebAppBackendUrl(endpoint);
        const response = await fetch(url, {
            headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {}),
            ...options
        });
        let data;
        try { data = await response.json(); }
        catch (e) { throw new Error('HTTP ' + response.status + ' (non-json)'); }
        if (!response.ok || data.success === false) {
            throw new Error((data && data.error) || 'HTTP ' + response.status);
        }
        return data;
    }

    // ---------- toast (reused) ----------
    function toast(msg, type) {
        type = type || 'info';
        const icons = { success: 'fa-check-circle', error: 'fa-skull-crossbones', warning: 'fa-triangle-exclamation', info: 'fa-circle-info' };
        const el = document.createElement('div');
        el.className = 'toast ' + type;
        el.innerHTML = '<i class="fas ' + (icons[type] || icons.info) + '"></i><span>' + msg + '</span>';
        $('toast-container').appendChild(el);
        setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 300); }, 5500);
    }

    // ---------- modal (reused) ----------
    function showModal(title, body, onConfirm) {
        $('modal-title').textContent = title;
        $('modal-body').innerHTML = body;
        $('modal-overlay').classList.add('active');
        const confirmBtn = $('modal-confirm');
        const hide = () => $('modal-overlay').classList.remove('active');
        const fresh = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(fresh, confirmBtn);
        fresh.addEventListener('click', () => { hide(); if (onConfirm) onConfirm(); });
        $('modal-cancel').onclick = hide;
        $('modal-close').onclick = hide;
    }

    // ---------- BOOT ----------
    const bootLines = [
        '[OK] astro_pyme kernel :: initializing',
        '[OK] spark session :: local[*]',
        '[OK] model :: gbc_astro.json [38 trees]',
        '[OK] vars :: 17 final',
        '[OK] deciles :: dev_probabilities.json',
        '[OK] env :: uat',
        '[OK] pipeline :: pivot -> datapull -> outliers -> fe -> score',
        '> ready.'
    ];
    (function boot() {
        const logEl = $('boot-log');
        let idx = 0;
        const iv = setInterval(() => {
            if (idx >= bootLines.length) { clearInterval(iv); return; }
            logEl.innerHTML += bootLines[idx] + '<br>';
            logEl.scrollTop = logEl.scrollHeight;
            idx++;
        }, 140);
        setTimeout(() => {
            $('boot-overlay').style.display = 'none';
            $('app').style.display = 'flex';
            loadPipeline().catch(e => { console.warn('loadPipeline', e); toast('load failed: ' + e.message, 'error'); });
            startStagePolling();
        }, 1800);
    })();

    // ---------- LOAD ----------
    async function loadPipeline() {
        const p = await api('/astro/pipeline');
        state.stages = p.stages || [];
        state.env = p.default_env || state.env;
        state.cohort = p.default_cohort || state.cohort;
        $('astro-env').value = state.env;
        $('astro-cohort').value = state.cohort;
        renderPipelineFlow();
        renderStageCards();
        try {
            const s = await api('/astro/scenarios');
            (s.stages || []).forEach(applyStageStatus);
            const running = (s.stages || []).find(st => st.running);
            selectStage(running ? running.key : 'score').catch(() => {});
        } catch (e) { console.warn('seed status', e); }
    }

    // ---------- RENDER: pipeline flow ----------
    function renderPipelineFlow() {
        const flow = $('pipeline-flow');
        flow.innerHTML = '';
        state.stages.forEach((st, i) => {
            const node = document.createElement('div');
            node.className = 'stage-node';
            node.dataset.key = st.key;
            node.innerHTML =
                '<div class="stage-node-circle">' +
                    '<i class="fas ' + (st.icon || 'fa-circle') + '"></i>' +
                    '<span class="stage-node-step">' + st.step + '</span>' +
                '</div>' +
                '<div class="stage-node-label">' + st.label + '</div>' +
                '<div class="stage-node-dot"></div>';
            node.addEventListener('click', () => selectStage(st.key));
            flow.appendChild(node);
            if (i < state.stages.length - 1) {
                const link = document.createElement('div');
                link.className = 'stage-link';
                link.dataset.from = st.key;
                flow.appendChild(link);
            }
        });
    }

    // ---------- RENDER: stage cards ----------
    function renderStageCards() {
        const grid = $('stages-grid');
        grid.innerHTML = '';
        state.stages.forEach((st, i) => {
            const t = state.stages.length > 1 ? i / (state.stages.length - 1) : 0;
            const c = lerpColor(GOLD, VIOLET, t);
            const accent = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
            const card = document.createElement('div');
            card.className = 'op-card';
            card.style.setProperty('--accent', accent);
            card.innerHTML =
                '<div class="op-head">' +
                    '<i class="fas ' + (st.icon || 'fa-microchip') + ' op-icon"></i>' +
                    '<div>' +
                        '<div class="op-title">' + st.step + ' . ' + st.label + '</div>' +
                        '<div class="op-desc">' + (st.desc || '') + '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="op-status" id="status-' + st.key + '">IDLE</div>' +
                '<div class="op-runs" id="runs-' + st.key + '"></div>' +
                '<button class="op-btn op-btn-gold" data-scenario="' + st.key + '">' +
                    '<i class="fas fa-play"></i> EXECUTE . ' + st.label +
                '</button>';
            grid.appendChild(card);
        });
        $$('.op-btn').forEach(btn => {
            btn.addEventListener('click', () => onStageButtonClick(btn.dataset.scenario));
        });
    }

    // ---------- stage button -> confirm for destructive stages ----------
    function onStageButtonClick(key) {
        if (key === 'score') {
            showModal('RUN SCORE STAGE?',
                '<p>Execute <code>ASTROSCORE</code> with env <b>' + state.env + '</b>, cohort <b>' + state.cohort + '</b>.</p>' +
                '<p style="color:var(--red); margin-top:10px;">Re-running the same cohort/day appends a duplicate <code>processdate</code> partition to <code>a_wlthmgt_wlmn_pyme_scoreastro_h_m</code>.</p>' +
                '<p style="margin-top:10px; color:var(--ink-dim);">Confirm to dispatch.</p>',
                () => triggerStage(key));
        } else if (key === 'feature_engineering') {
            showModal('RUN FEATURE ENGINEERING?',
                '<p>Execute <code>ASTROFEATUREENGINEERING</code> with env <b>' + state.env + '</b>, cohort <b>' + state.cohort + '</b>.</p>' +
                '<p style="color:var(--amber); margin-top:10px;">This stage deletes <code>{general_root}/0_raw/trash/</code> cluster-wide (cross-cohort).</p>',
                () => triggerStage(key));
        } else {
            triggerStage(key);
        }
    }

    // ---------- trigger one stage ----------
    async function triggerStage(key) {
        state.triggerTime[key] = Date.now();
        try {
            setStatus(key, 'running');
            toast('> dispatching ' + key + ' (env=' + state.env + ', cohort=' + state.cohort + ')', 'info');
            const r = await api('/astro/scenarios/' + key + '/run', {
                method: 'POST',
                body: JSON.stringify({ env: state.env, cohort: state.cohort })
            });
            toast('> ' + r.message, 'success');
            pollStage(key);
        } catch (e) {
            setStatus(key, 'failed');
            toast(key + ' failed: ' + e.message, 'error');
            if (state.pipelineMode && key === currentPipelineKey()) abortPipeline(key + ' failed: ' + e.message);
        }
    }

    // ---------- full pipeline ----------
    function currentPipelineKey() { return ASTRO_KEYS[state.pipelineIndex]; }

    function runFullPipeline() {
        showModal('RUN FULL PIPELINE?',
            '<p>This will execute all 5 stages in order with env <b>' + state.env + '</b>, cohort <b>' + state.cohort + '</b>:</p>' +
            '<p style="margin-top:8px;"><code>pivot -> datapull -> outliers -> feature_engineering -> score</code></p>' +
            '<p style="color:var(--amber); margin-top:10px;"><b>score</b> appends a Hive partition (duplicates on re-run of same cohort/day). <b>feature_engineering</b> deletes <code>trash/</code> cluster-wide.</p>' +
            '<p style="margin-top:10px; color:var(--ink-dim);">Closing this tab stops the chaining; in-flight stages keep running on the server.</p>',
            () => startPipeline());
    }

    function startPipeline() {
        state.pipelineMode = true;
        state.pipelineIndex = 0;
        $('run-pipeline-btn').disabled = true;
        setPipelineStatus('running stage 1/5 . pivot');
        toast('> pipeline started :: stage 1/5 pivot', 'info');
        triggerStage('pivot');
    }

    function advancePipeline() {
        state.pipelineIndex += 1;
        if (state.pipelineIndex >= ASTRO_KEYS.length) { finishPipeline(); return; }
        const next = currentPipelineKey();
        const st = state.stages.find(s => s.key === next);
        toast('> advancing :: ' + (state.pipelineIndex + 1) + '/5 ' + next, 'info');
        setPipelineStatus('running stage ' + (state.pipelineIndex + 1) + '/5 . ' + (st ? st.label : next));
        setTimeout(() => triggerStage(next), 800);
    }

    function finishPipeline() {
        state.pipelineMode = false;
        $('run-pipeline-btn').disabled = false;
        setPipelineStatus('pipeline complete . all 5 stages succeeded');
        toast('> pipeline complete :: all 5 stages succeeded', 'success');
    }

    function abortPipeline(reason) {
        state.pipelineMode = false;
        $('run-pipeline-btn').disabled = false;
        setPipelineStatus('pipeline aborted . ' + reason);
        toast('> pipeline aborted :: ' + reason, 'error');
    }

    function setPipelineStatus(msg) { const el = $('pipeline-status'); if (el) el.textContent = msg; }

    // ---------- status ----------
    function setStatus(key, s) {
        const el = $('status-' + key);
        if (el) { el.className = 'op-status ' + s; el.textContent = s.toUpperCase(); }
        const node = document.querySelector('.stage-node[data-key="' + key + '"]');
        if (node) { node.classList.remove('idle', 'running', 'success', 'failed'); node.classList.add(s); }
        const link = document.querySelector('.stage-link[data-from="' + key + '"]');
        if (link) {
            link.classList.remove('flowing', 'done');
            if (s === 'running') link.classList.add('flowing');
            else if (s === 'success') link.classList.add('done');
        }
    }

    function applyStageStatus(st) {
        const key = st.key;
        state.lastRuns[key] = st.last_runs || [];
        const lastOutcome = st.last_runs && st.last_runs[0] && st.last_runs[0].outcome;
        state.stageOutcome[key] = lastOutcome || null;
        const s = st.running ? 'running' : (lastOutcome === 'SUCCESS' ? 'success' : lastOutcome === 'FAILED' ? 'failed' : 'idle');
        setStatus(key, s);
        state.stageRunning[key] = !!st.running;
        renderRuns(key, st.last_runs, st.warning);
    }

    function renderRuns(key, runs, warning) {
        const el = $('runs-' + key);
        if (!el) return;
        if (warning) { el.innerHTML = '<div style="color:var(--amber); padding:4px 0;">! ' + warning + '</div>'; return; }
        if (!runs || runs.length === 0) { el.innerHTML = '<div style="color:var(--ink-mute); padding:4px 0;">[ no runs yet ]</div>'; return; }
        el.innerHTML = runs.slice(0, 3).map(run => {
            const t = run.start ? new Date(run.start).toLocaleString() : '-';
            const out = (run.outcome || '-').toUpperCase();
            return '<div class="op-run"><span>' + t + '</span><span class="r-out ' + out + '">' + out + '</span></div>';
        }).join('');
    }

    // ---------- poll one stage ----------
    async function pollStage(key) {
        try {
            const r = await api('/astro/scenarios/' + key + '/status');
            state.lastRuns[key] = r.last_runs || [];
            const lastOutcome = r.last_runs && r.last_runs[0] && r.last_runs[0].outcome;
            const s = r.running ? 'running' : (lastOutcome === 'SUCCESS' ? 'success' : lastOutcome === 'FAILED' ? 'failed' : 'idle');
            setStatus(key, s);
            renderRuns(key, r.last_runs, r.warning);
            if (state.selectedKey === key) renderRunHistory(key);

            const wasRunning = state.stageWasRunning[key];
            if (r.running) state.stageWasRunning[key] = true;

            if (!r.running && wasRunning) {
                state.stageWasRunning[key] = false;
                toast('> ' + key + ' finished :: ' + (s === 'success' ? 'SUCCESS' : (lastOutcome || 'STOPPED')), s === 'success' ? 'success' : 'error');
                if (state.selectedKey === key) loadLogs(key);
                if (state.pipelineMode && key === currentPipelineKey()) {
                    if (s === 'success') advancePipeline();
                    else abortPipeline(key + ' did not succeed (' + (lastOutcome || 'unknown') + ')');
                }
            } else if (state.pipelineMode && key === currentPipelineKey() && !r.running && !wasRunning) {
                // never observed running; the run may have finished between polls
                const last = r.last_runs && r.last_runs[0];
                const tStart = last && last.start ? new Date(last.start).getTime() : 0;
                const trig = state.triggerTime[key] || 0;
                if (last && tStart >= trig && last.outcome && last.outcome !== 'UNKNOWN') {
                    if (last.outcome === 'SUCCESS') advancePipeline();
                    else abortPipeline(key + ' finished (' + last.outcome + ') before running-state was observed');
                }
            }
            state.stageOutcome[key] = lastOutcome || null;
        } catch (e) { console.warn('poll', key, e); }
    }

    function startStagePolling() {
        ASTRO_KEYS.forEach(key => { state.polls[key] = setInterval(() => pollStage(key), 4000); });
    }

    // ---------- logs ----------
    async function selectStage(key) {
        state.selectedKey = key;
        const tag = $('log-stage-tag');
        if (tag) tag.textContent = key;
        document.querySelectorAll('.stage-node').forEach(n => n.classList.remove('active'));
        const node = document.querySelector('.stage-node[data-key="' + key + '"]');
        if (node) node.classList.add('active');
        await loadLogs(key);
        renderRunHistory(key);
    }

    async function loadLogs(key) {
        const el = $('astro-log');
        if (!el) return;
        el.innerHTML = '<div class="log-line dim">[ fetching log for ' + key + ' ]</div>';
        try {
            const r = await api('/astro/scenarios/' + key + '/logs');
            renderLog(r, key);
        } catch (e) {
            el.innerHTML = '<div class="log-line err">[ log error: ' + escapeHtml(e.message) + ' ]</div>';
        }
    }

    function renderLog(r, key) {
        const el = $('astro-log');
        const lines = [];
        if (r.warning) lines.push(line(r.warning, 'warn'));
        lines.push(line('run_id  : ' + (r.run_id || '-'), 'dim'));
        lines.push(line('outcome : ' + (r.outcome || '-'), r.outcome === 'SUCCESS' ? 'ok' : (r.outcome === 'FAILED' ? 'err' : 'dim')));
        if (r.start) lines.push(line('start   : ' + r.start, 'dim'));
        if (r.end)   lines.push(line('end     : ' + r.end, 'dim'));
        (r.steps || []).forEach(st => {
            const ok = st.success === true || st.success === 'SUCCESS';
            const head = '  - ' + (st.name || 'step') + (st.duration != null ? '  (' + st.duration + ' ms)' : '');
            lines.push(line(head, ok ? 'ok' : (st.success === false ? 'err' : 'dim')));
            (st.errors || []).forEach(er => lines.push(line('      ERR: ' + (typeof er === 'string' ? er : JSON.stringify(er)), 'err')));
            (st.messages || []).forEach(m => lines.push(line('      ' + (typeof m === 'string' ? m : JSON.stringify(m)), 'warn')));
        });
        if (!r.steps || r.steps.length === 0) lines.push(line('[ no step-level detail available for this DSS version ]', 'dim'));
        el.innerHTML = lines.map(l => l.html).join('');
    }

    function line(text, kind) {
        return { html: '<div class="log-line ' + (kind || '') + '">' + escapeHtml(text) + '</div>' };
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function renderRunHistory(key) {
        const tbody = $('runs-history');
        if (!tbody) return;
        const runs = (state.lastRuns && state.lastRuns[key]) || [];
        if (!runs.length) { tbody.innerHTML = '<tr><td colspan="6" class="empty">[ no runs yet ]</td></tr>'; return; }
        tbody.innerHTML = runs.slice(0, 12).map((run, i) => {
            const out = (run.outcome || '-').toUpperCase();
            return '<tr>' +
                '<td class="t-idx">' + String(i + 1).padStart(2, '0') + '</td>' +
                '<td class="t-name">' + key + '</td>' +
                '<td>' + (run.start ? new Date(run.start).toLocaleString() : '-') + '</td>' +
                '<td>' + (run.end ? new Date(run.end).toLocaleString() : '-') + '</td>' +
                '<td class="r-out ' + out + '">' + out + '</td>' +
                '<td>' + (run.trigger || 'manual') + '</td>' +
                '</tr>';
        }).join('');
    }

    // ---------- env / cohort / refresh ----------
    $('astro-env').addEventListener('change', e => { state.env = e.target.value; toast('> env set to ' + state.env, 'info'); });
    $('astro-cohort').addEventListener('change', e => {
        const v = (e.target.value || '').trim();
        if (/^\d{6}$/.test(v)) { state.cohort = v; toast('> cohort set to ' + v, 'info'); }
        else { toast('cohort must be YYYYMM (6 digits)', 'warning'); e.target.value = state.cohort; }
    });

    $('refresh-all-btn').addEventListener('click', async () => {
        toast('> reloading stage statuses', 'info');
        try {
            const s = await api('/astro/scenarios');
            (s.stages || []).forEach(applyStageStatus);
            if (state.selectedKey) { await loadLogs(state.selectedKey); renderRunHistory(state.selectedKey); }
            toast('> statuses refreshed', 'success');
        } catch (e) { toast('refresh failed: ' + e.message, 'error'); }
    });

    $('log-refresh-btn').addEventListener('click', () => { if (state.selectedKey) loadLogs(state.selectedKey); });

    $('run-pipeline-btn').addEventListener('click', runFullPipeline);
    $('reset-pipeline-btn').addEventListener('click', () => {
        state.pipelineMode = false;
        state.pipelineIndex = 0;
        $('run-pipeline-btn').disabled = false;
        setPipelineStatus('idle - select a stage or run the full pipeline');
        toast('> pipeline reset', 'info');
    });

})();
```

What changed vs. guardian JS: the `api()`/`toast()`/`showModal()` helpers and the `setStatus` pattern are reused; Chart.js is gone (no charts); the HFS loaders and exception/HDFS modal code are removed; boot lines rewritten to real pipeline artifacts; new flow renders the pipeline strip + stage cards (with a gold→violet per-card `--accent`), drives per-stage polling (`pollStage` every 4s), and **frontend-driven sequential orchestration** for RUN FULL PIPELINE (trigger N → poll → on success trigger N+1), with a robustness branch that catches a stage finishing between polls via the run's start-time vs. trigger-time. The `data-scenario` delegation now calls `triggerStage(key)` with env/cohort in the POST body; destructive stages (`score`, `feature_engineering`) gate behind the confirm modal with their caveats.

---

## Caveats surfaced in the UI

- **Hive append duplicates** — re-running the same `(cohort, processdate)` for `score` duplicates the partition in `a_wlthmgt_wlmn_pyme_scoreastro_h_m`. The score confirmation modal warns about this.
- **`feature_engineering` deletes `trash/` cluster-wide** (cross-cohort) — noted in its card and confirmation modal.
- **`score` real-data run** needs the user-owned reporting Hive DB (`gcgdlkmxurp_inf_db`); the webapp runs the scenario regardless and surfaces any failure in the run log.

## Optional 6th stage (target)

A `target` job exists (builds the supervised label from the score Hive table, runs *after* `score`). It's not in your 5-scenario list. If you later create an `ASTROTARGET` scenario, add one entry to `ASTRO_STAGES` in the Python tab (step `"06"`, scenario `"ASTROTARGET"`, job `"target"`) and to `ASTRO_KEYS` in the JS tab — no other change needed; the flow, cards, polling, and pipeline chaining all derive from those lists.

---

## Verification (end-to-end, on the server)

1. Paste the 4 files into the webapp tabs, Start backend. `GET /health` returns `app: astro_pyme` + the 5 stages.
2. Open the webapp → boot animation shows **"Astro PyME"** (gold glitch on indigo) with the pipeline boot-log lines, then fades to the console.
3. Pipeline-flow shows 5 idle (slate) nodes; HUD selectors default to `uat` / `202308`; the run-log defaults to the `score` stage (or whatever is running).
4. **Single stage:** click a stage card's EXECUTE → its node + status go amber (running), the link to the next stage starts flowing, it polls, → green on success; last-runs + log populate. Failure path: the node/card go red and the log shows the step error.
5. **Full pipeline:** RUN FULL PIPELINE → confirm → pivot lights amber, link 01→02 flows; on success it advances datapull → outliers → FE → score, each lighting in turn; final gold "pipeline complete" toast, all 5 nodes green, `score` in the run history. If a stage fails, the pipeline stops at the red node with a toast.
6. **Parameterization:** set env `sbx`, cohort `202312`, run pivot → confirm the recipe log shows `ENV=sbx; COHORT=202312`.
7. **Error hints:** trigger a disabled scenario / while already running / without permission → the toast shows the backend hint.