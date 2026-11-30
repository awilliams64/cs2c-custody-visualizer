# CS2C Custody Visualizer

**UNCLASSIFIED · Prototype**

A browser-based missile custody visualizer for the **Cognitive Sensor Satellite Control (CS2C)** AI model, built by PatchPlus Consulting. It shows which sensor satellites (SVs) can see a launch, which SV has the best collection geometry, and whether a stereo pair holds custody of a ballistic re-entry vehicle (RV) or hypersonic glide vehicle (HGV) through impact.

The published page is a single self-contained HTML file (`index.html`): open it in a browser or serve it with GitHub Pages. It is built from TypeScript sources in `web/`. The CS2C model, written in Python, connects through the `cs2c_bridge` package in `bridge/`, either live over WebSocket or offline through JSON files.

## Repository layout

| Path | What it is |
|---|---|
| `index.html` | The built visualizer (what GitHub Pages serves). Do not edit by hand. |
| `web/` | TypeScript source (Vite). `npm run build` regenerates `index.html`. |
| `bridge/` | Python package `cs2c_bridge`: model interface, live WebSocket server, batch runner, stand-in demo model, tests. |
| `docs/protocol.md` | The JSON messages exchanged between the visualizer and CS2C. |

> All orbits, trajectories and sensor ranges are **notional and geometric**. Nothing here models real sensor performance. The custody picks shown by default come from a **simulated feed**, not CS2C output.

## What it shows

- **Sensor architecture (PWSA-based):** today's real satellites plus three build-outs drawn from public reporting:
  - **Today (real):** the sensor satellites on orbit now, propagated with SGP4 ([satellite.js](https://github.com/shashwatak/satellite-js)) from public element sets: SDA Tracking Layer Tranche 0 (4 SpaceX, 4 L3Harris) and 6 SBIRS GEO. SBIRS HEO hosts have no public elements, so 2 notional Molniya orbits stand in. A built-in snapshot (13–23 Nov 2026) is used until *Refresh elements from CelesTrak* pulls the latest (cached 2 h). T+00:00 is the scenario start time (see **Sun** below).
  - **T1 (~2027):** SDA Tracking Layer Tranche 1 (35 LEO SVs, 5 planes, 1,000 km) + MEO Epoch 1 (12 SVs, 2 planes) + OPIR GEO + Next-Gen OPIR Polar.
  - **T1+T2 (~2029):** adds Tranche 2 (54 SVs: 48 wide field of view + 6 fire-control) and MEO Epoch 2 (10 SVs).
  - **T1–T3 (FY29+):** adds Tranche 3 (72 SVs, about half missile-defense / fire-control).
- **Threats:** salvos of 1, 5, 10 or 20 from North Korea, Iran, China or Russia launch sites; ballistic RVs (boost, midcourse, re-entry) and HGVs (boost, 35–70 km glide with cross-range maneuver, terminal dive).
- **Custody:** each threat is tagged stereo (two SVs, ≥15° separation), mono (one SV) or gap (none), with per-threat custody bars over the whole flight and a salvo-level stereo-custody percentage.
- **IR band tasking:** each tasked SV shows the band it collects in (SWIR, MWIR or LWIR) on the globe, in the focus card and in the threat list. The simulated feed chooses band and geometry together; the summary reports *IR band fit* against SVs left on their default bands.
- **Sun:** the sensor model accounts for the Sun (toggle under Sensor architecture → Sun). *Solar exclusion:* an SV that is in sunlight cannot look within a notional 30° of the Sun, so it drops out of the candidates for that step; the focus card counts sun-blinded SVs, and a retask caused by one says so. Because the exclusion is predictable, remaining-access (dwell) already accounts for it, so both selectors tend to avoid SVs about to be blinded. *Target lighting:* in midcourse, a sunlit RV reflects enough sunlight to show in SWIR while a shadowed one does not (cylindrical Earth shadow, notional band fits), so band choice follows the lighting and the feed logs shadow entry and exit. Positions and the Sun follow the **scenario start (UTC)**, set under Sensor architecture or pinned in the address with `?t=2026-11-30T18:00Z` for a repeatable demo (default: page load, to the minute).
- **Why this pick:** for the focused threat, the simulated feed explains its choice in plain language (band, background, stereo angle, dwell, handover avoidance), shows how much geometry, dwell, band fit, fire-control and continuity each contributed, names the runner-up pair and its margin, and rates confidence.
- **Shared fields of view:** the simulated feed tasks all threats at once. One SV can hold custody of several threats when they fit inside its field of view and call for the same IR band (notional half-angles: LEO WFOV 62°, fire-control 8°, MEO 26°, GEO 9°, polar 10°). Labels show ×n for the number of threats an SV holds, dotted lines link it to the others, and the summary reports SVs tasked versus custody slots.
- **Calm tasking:** the simulated feed holds a valid pair for at least 2 minutes and only hands over for a 20%+ improvement; when one SV of a pair is lost it keeps the survivor if possible. Panels refresh only when something meaningful changes, numbers are rounded, the event feed shows the latest 3 events, and pulses mark only the focused threat.
- **Event-driven retasking:** an event feed in the right panel logs launches, phase changes (burnout, pull-up, re-entry, terminal dive), HGV cross-range maneuvers, and custody loss and regain as muted context, with CS2C's decisions highlighted under a CS2C badge: every task and retask with its cause, holds (a better-scoring pair was in view but fell below the 20% handover threshold or the 2-minute minimum hold), band-only switches with the band fit before and after, and where CS2C and the baseline rule differ on custody. Each decision carries a reasoning line (cause, stereo angle, score against the next-best option, and whether it differs from the baseline rule); hover for the runner-up and baseline pick by name. With picks from CS2C itself, the model's `reason` replaces the simulated cause. **Decisions only** filters the feed to CS2C's decisions. Rings pulse on the globe as events fire. **Knock out** the current custody SV to simulate a failure and watch CS2C retask; the outage is not foreseen. Restore it from the Custody selection section.
- **Track value and prioritization:** each threat has a track value V(q) = threat-type weight × impact-location weight (HGV 1.0, ICBM 0.8, other ballistic 0.75; CONUS 1.0, US territory 0.85, allied 0.75, open ocean 0.1), the V(q_k) term of the CS2C objective. The location comes from a predicted impact point (IPP) whose uncertainty ellipse, stretched along the flight path (downrange error dominates), shrinks after burnout. The simulated feed gives the highest-value threats first claim on SVs; once an RV's IPP is clearly in open ocean its value drops to 0.08 and it is watched by one shared SV, releasing its stereo pair. The headline is stereo custody weighted by track value. In salvos of 5+, one ballistic RV falls short into the ocean to show this (toggle under *Threat characterization*). The globe draws only the track each threat has flown so far, plus the focused threat's IPP and its uncertainty ellipse: the future path and true aimpoint are not known in flight, so the aimpoint (✕) appears only at impact, and labels name the predicted target ("IPP near Guam") until then. A threat that is shot down keeps its last estimate; the panel shows priority, the predicted impact and why it was deprioritized.
- **Named threat systems:** HGV threats can fly a named system instead of the generic glide model: Avangard, Kinzhal and Zircon (Russia), DF-ZF, DF-27 and FOBS (China), Hwasong-8 (North Korea) and Fattah-2 (Iran). Each has its own notional profile (boost-glide, ballistic midcourse then short glide, air-launched quasi-ballistic, scramjet cruise, fractional orbit), launch points and aimpoints inside its listed range, and a selectable maneuver (dogleg, weave, jinks, sharp turns, terminal-only, porpoising). Descriptive fields follow the HGV Data Comp (17 Jul 2025); flight parameters are notional.
- **Missile defense layer:** GMD, Aegis Ashore, THAAD, PAC-3, Aegis BMD ships (SM-3, SM-6, future GPI), UEWR/LRDR/Cobra Dane/TPY-2/SBX/SPY radars with sector fans, and C2BMC nodes, all at approximate public locations (ship positions notional, or placed by clicking the globe). **Custody drives the engagement:** a threat gets a fire-control space track once the custody selection holds stereo for 30 s; radars can track it too. The first track starts a C2BMC fire-control solution (base time plus raid load, co-located launches, glider classification and queue), then weapon-target assignment fires shoot-look-shoot or shoot-shoot-look against shared magazines, most urgent impact first, and holds fire on threats whose predicted impact is clear of every defended area. Outcome modes: first round kills, first misses, leaker, or probabilistic per-round Pk. Intercepts end a threat's custody; the panel and focus card show track source, solution time, rounds and result. Hover any element for details.
- **Day/night terminator** (drawn from the scenario start time) and a **light/dark toggle** (◐).
- **Selection source:** *Simulated* (default placeholder feed) or *CS2C* (picks from the model: live link, file, or JavaScript API). A dashed ring marks the baseline geometry rule's pick wherever it differs.

## Controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Tumble globe | Drag | Arrow keys |
| Roll | Shift-drag or right-drag; two-finger twist | Q / E |
| Zoom | Scroll or pinch | + / − |
| Reset view | Double-click | |
| Play / pause | ⏸ / ▶ button | Space |
| Next / previous threat | ‹ › above the focus card | ] / [ |

**‹ ›** above the focus card step through the threats that are airborne now, in launch order (every threat before the first launch), and the camera follows the one you land on. **Orbit Earth / Orbit focus** switches the camera pivot between Earth's center and the selected threat or site. **N↑** levels the view, **Follow** keeps the camera on the focused object, and **↻** loops playback.

## Connecting CS2C (Python)

CS2C implements one method. The visualizer does the orbits, trajectories and visibility; CS2C decides which SVs hold custody of each target and in which IR band.

```python
from cs2c_bridge import CustodyModel, Observation, Pick

class CS2CModel(CustodyModel):
    name = "CS2C v0.1"

    def on_scenario(self, scenario):          # optional: reset per-scenario state
        ...

    def select(self, obs: Observation) -> list[Pick]:
        picks = []
        for tgt in obs.targets:               # threats and launch sites active at obs.t
            # tgt.candidates: SVs that can see it now, with range, elevation, background,
            # line-of-sight vector, predicted access time and per-band fit
            ...
            picks.append(Pick(t=obs.t, target=tgt.target, primary="T2-0304", primary_band="LWIR",
                              partner="E1-0102", partner_band="MWIR", reason="LWIR on cold RV vs space"))
        return picks
```

**Install** (Python 3.9+): `pip install -e ./bridge`

**Live:** run the bridge, then in the page choose *Custody selection → CS2C → Connect*. Each 10 s step is streamed to the model as playback reaches it and the picks come straight back. Knocking out an SV re-sends the scenario so the model sees the outage.

```bash
python -m cs2c_bridge --model my_pkg.cs2c:CS2CModel      # ws://127.0.0.1:8765
python -m cs2c_bridge                                    # stand-in demo model (not CS2C)
```

The live link works from GitHub Pages or a local copy of `index.html` (browsers allow pages to reach `ws://localhost`). Some embedded viewers block it; the page says so if that happens.

**Offline:** in the page choose *CS2C → Export observations (.json)*, then

```bash
python -m cs2c_bridge.batch cs2c-observations-nk-10-mixed-t2.json -o picks.json --model my_pkg.cs2c:CS2CModel
```

and load `picks.json` with *Load CS2C output (.json)*. The picks file looks like this:

```json
{
  "model": "CS2C v0.1",
  "selections": [
    { "t": 120, "target": "B-01", "primary": "T2-0304", "primaryBand": "LWIR",
      "partner": "E1-0102", "partnerBand": "MWIR",
      "reason": "LWIR on cold RV vs space; 104° stereo" },
    { "t": 130, "target": "Sohae", "primary": "T1-0205", "partner": null }
  ]
}
```

- `t`: seconds from scenario start (T+). Each pick holds until the next one for the same target.
- `target`: a threat ID (`B-01`, `H-03`) or a launch-site name.
- `primary` / `partner`: SV IDs as labeled on the globe (`T1-0101`, `T2-0304`, `E1-0102`, `GEO-1`, `NGP-2`). `partner` may be `null`.
- `primaryBand` / `partnerBand`: optional, `SWIR`, `MWIR` or `LWIR`. `reason`: optional, shown as the CS2C rationale.

A browser-side integration can call `window.CS2C.load(data)` with the same object. Picks that name an SV that can't see the target are flagged "not in view"; unknown SV IDs are listed in the status line. The full message format is in [docs/protocol.md](docs/protocol.md).

## Development

```bash
cd web
npm install
npm run dev        # http://localhost:5173 with live reload
npm run build      # typecheck, build, and copy the single-file page to ../index.html
```

```bash
pip install -e "./bridge[test]"
pytest bridge/tests
```

Source layout (`web/src`): `config.ts` (regions, PWSA build-outs, ranges, bands, fields of view), `orbits.ts`, `threats.ts`, `access.ts` (visibility and the baseline rule), `tasking.ts` (simulated CS2C feed and CS2C picks), `events.ts`, `observations.ts` and `live.ts` (the CS2C link), `camera.ts`, `render.ts`, `ui.ts`, `chart.ts`, `input.ts`, `main.ts`. `src/data/world-outlines.txt` holds the coastline and border outlines (Natural Earth 50m via the `world-atlas` package).

**Export control.** This repository is public and contains only public-source, notional values. Keep the real CS2C model, OPIR Tap Lab data and any real sensor parameters out of it.

## Model assumptions

| Notional slant range (km) | Boost | Midcourse | Re-entry | Glide |
|---|---|---|---|---|
| LEO wide field of view | 4,500 | 3,500 | 3,500 | 2,200 |
| LEO fire-control | 4,500 | 4,000 | 4,000 | 3,500 |
| MEO | 16,000 | 11,000 | 11,000 | — |
| GEO / Polar | line of sight | — | — | — |

IR bands (notional): LEO wide field of view SVs collect in SWIR (default) or MWIR; LEO fire-control in MWIR (default) or LWIR; MEO, GEO and polar in SWIR (default) or MWIR. Band fit by phase and background:

| Band fit | SWIR | MWIR | LWIR |
|---|---|---|---|
| Boost plume | 1.0 | 0.9 | 0.3 |
| Midcourse, against space | 0.25 | 0.55 | 1.0 |
| Midcourse, against Earth | 0.15 | 0.45 | 0.45 |
| Re-entry heating | 0.8 | 1.0 | 0.5 |
| Glide, against space | 0.55 | 1.0 | 0.75 |
| Glide, against Earth | 0.5 | 0.9 | 0.4 |

Assumed where no public figure exists: plane splits for Tranches 2 and 3, the 81° LEO inclination, the 8,000 km MEO altitude, and the GEO slot positions.

## Sources

- [SDA Tracking Layer fact sheet (Oct 2023)](https://www.sda.mil/wp-content/uploads/2023/11/Tracking-Layer-Fact-Sheet_FINAL_Oct-2023-1.pdf)
- [SDA: Tranche 2 Tracking Layer awards](https://www.sda.mil/space-development-agency-makes-awards-to-build-54-tranche-2-tracking-layer-satellites/)
- [Spaceflight Now: Tranche 3 Tracking awards](https://spaceflightnow.com/2025/12/20/space-development-agency-awards-roughly-3-5-billion-to-4-companies-for-72-missile-tracking-and-warning-satellites/)
- [Space Systems Command: MEO Epoch 2 design review](https://www.ssc.spaceforce.mil/Newsroom/Article/4428927/us-space-force-achieves-key-design-milestone-for-resilient-missile-warning-and)
- [Air & Space Forces: PWSA](https://www.airandspaceforces.com/weapons/pwsa/)
- [Next-Gen OPIR overview](https://en.wikipedia.org/wiki/Next-Generation_Overhead_Persistent_Infrared)

Visual concept inspired by Georgia Tech ESPL's [Optimizing Space-Based Missile Defense](https://espl.ae.gatech.edu/research/models/sbi/) model.
