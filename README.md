# Orbital Mechanics Engine

<p align="center">
  <img src="dashboard.gif" width="100%" alt="One tour of the dashboard's three tabs, each opening on the full interface before the close-ups. Solar System: the planets, Saturn and Earth. Moon: hot staging, tanker docking, departure burn and lunar landing. Mars: lunar liftoff, atmospheric entry, landing burn and touchdown.">
</p>

<p align="center">
  <a href="https://github.com/Felixsavedra-1/orbital-mechanics-engine/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Felixsavedra-1/orbital-mechanics-engine/ci.yml?branch=main&style=flat-square&label=tests&labelColor=0A0A0B" alt="Test status"></a>
  <a href="requirements.txt"><img src="https://img.shields.io/badge/Python_3.12-0A0A0B?style=flat-square&logo=python" alt="Python 3.12"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0A0A0B?style=flat-square&labelColor=0A0A0B" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://felixsavedra-1.github.io/orbital-mechanics-engine/solar_system.html"><picture><source media="(prefers-color-scheme: dark)" srcset="launch.gif"><img src="launch-light.gif" width="48" alt="Launch the live dashboard"></picture><br>
  <picture><source media="(prefers-color-scheme: dark)" srcset="launch-text.svg"><img src="launch-text-light.svg" width="220" alt="click to launch"></picture></a>
</p>

- **Mission design:** a Lambert solver searches the 2026 and 2028 windows for the lowest-energy flight to Mars. It leaves on 28 October 2026 and takes 310 days.
- **Flight:** ascent and landings are integrated from thrust, gravity, fuel use and, where there is air, drag.
- **Evidence:** checked against textbook examples and NASA JPL Horizons. Earth's position agrees within about 1,300 km, a tenth of its width.

## Quick start

Open the [live page](https://felixsavedra-1.github.io/orbital-mechanics-engine/solar_system.html), or run it yourself:

```bash
git clone https://github.com/Felixsavedra-1/orbital-mechanics-engine.git
cd orbital-mechanics-engine

open solar_system.html     # 3D dashboard, needs an internet connection
python3 main.py            # text report, needs no installs
```

## Details

<details>
<summary><b>Dashboard controls</b></summary>

<br>

- **Solar System:** the planets at their real positions for today's date. Click one for its orbit and physical data.
- **Moon:** launch, refueling, transfer and landing, in six phases.
- **Mars:** a nine-phase mission by way of the Moon, on the 2026 launch window.

| Control | Action |
|---|---|
| `1` `2` `3` or `←` `→` | Switch view |
| Drag / right-drag | Orbit / shift framing |
| Scroll | Zoom |
| Double-click | Reset camera |
| `C` | Next camera: Director, Chase, Side, Onboard, Free |
| `Space` | Pause or resume |
| `M` | Start the mission plan |
| `[` `]` | Previous or next phase |
| `?` | All shortcuts |

On the Moon and Mars tabs, the mission bar jumps between phases and exports the flight data as CSV or JSON.

</details>

<details>
<summary><b>Reports and code</b></summary>

<br>

```bash
python3 main.py --section planets
python3 main.py --format json --output report.json

pip install -r requirements.txt      # numpy and scipy, for the mission section
python3 main.py --section mission    # Earth to Mars launch window
```

| Flag | Options |
|---|---|
| `--section` | `all` (without `mission`) · `planets` · `earth` · `concepts` · `transfers` · `mission` |
| `--format` | `text` · `json` · `csv` |
| `--output` | File path. Prints to the terminal if omitted. |

| Part | Role |
|---|---|
| `main.py`, `report.py` | Command line and report output |
| `calculations.py`, `propagator.py` | Orbit formulas and a simple numerical integrator |
| `constants.py`, `data.py` | Physical constants and orbit data |
| `astrodynamics/` | Launch windows, perturbed orbits and powered flight (numpy, scipy) |
| `generate_*.py` | Write the data files the dashboard reads |
| `solar_system.html`, `web/` | 3D dashboard (Three.js) |

Python solves the Mars transfer, the ascent and the landings, and saves them as data files. The dashboard plays those files back.

Run the tests with `python3 -m unittest discover -s tests`, after installing the requirements.

</details>

<details>
<summary><b>Methods</b></summary>

<br>

| Question | Method |
|---|---|
| How fast is a circular orbit? | `v = √(GM / r)` |
| How long does one orbit take? | `T = 2π √(r³ / GM)` |
| How fast must a ship go to escape? | `v = √(2GM / r)` |
| How fast is it on an ellipse? | `v = √(GM (2/r − 1/a))` |
| When should it leave for Mars? | Lambert solver over departure dates and flight times in 10-day steps, choosing the lowest total v∞ |
| How do real orbits drift? | DOP853 integration with J2–J6 gravity, drag, solar pressure and third bodies |
| How does it launch and land? | DOP853 integration of thrust, gravity, drag, lift and mass flow |

v∞ is the speed left over after escaping a planet, summed here for departure and arrival. DOP853 is an eighth-order Runge–Kutta integrator with adaptive steps.

</details>

<details>
<summary><b>Accuracy, data and limits</b></summary>

<br>

| Compared with JPL Horizons, January 2027 | Difference |
|---|---|
| Earth position | about 1,300 km |
| Mars position | about 10,300 km |
| Earth's orbit propagated for 7 days | about 14 km |

| Data | Source |
|---|---|
| Gravitational constant | CODATA 2018 |
| Astronomical unit, solar mass | IAU 2012 B2, IAU 2015 B3 |
| Planet positions | JPL approximate elements (Standish), 1800–2050 |
| Planet, Earth and Moon data | NASA fact sheets |
| Textbook examples | Curtis, *Orbital Mechanics for Engineering Students* |
| Planet textures | [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0), three.js and threex.planets |
| Stars | Hipparcos catalogue, via d3-celestial (BSD-3-Clause) |

- The default report treats orbits as circular. The `mission` section uses full elliptical orbits.
- Mission Δv assumes instant burns. It leaves out launch, landing and gravity losses.
- Launch and landing are simulated in two dimensions, without wind, heating or engine transients.
- Starship figures are published or estimated values, not SpaceX data.
- Orbital scenes compress size, distance and time to fit the screen. Telemetry shows true-scale values.
- This is not flight software.

</details>

---

<p align="center">
  <img src="VRcompany.png" width="250" alt="Vedra Research">
</p>
