# Orbital Mechanics Engine

<p align="center">
  <img src="dashboard.gif" width="100%" alt="The solar system dashboard, flying from the full system to Saturn and then Earth">
  <img src="moon-mission.gif" width="100%" alt="Moon mission: hot staging, tanker docking, trans-lunar injection, lunar approach and landing">
  <img src="mars-mission.gif" width="100%" alt="Mars mission: hot staging, lunar departure, cruise, depot docking, atmospheric entry and landing">
</p>

<p align="center">
  <a href="https://github.com/Felixsavedra-1/orbital-mechanics/actions/workflows/ci.yml"><img src="https://raw.githubusercontent.com/Felixsavedra-1/orbital-mechanics/badges/ci.svg" alt="CI status"></a>
  <a href="https://github.com/Felixsavedra-1/orbital-mechanics/actions/workflows/ci.yml"><img src="https://raw.githubusercontent.com/Felixsavedra-1/orbital-mechanics/badges/tests.svg" alt="Test results"></a>
  <a href="requirements.txt"><img src="https://raw.githubusercontent.com/Felixsavedra-1/orbital-mechanics/badges/python.svg" alt="Python version"></a>
  <a href="LICENSE"><img src="https://raw.githubusercontent.com/Felixsavedra-1/orbital-mechanics/badges/license.svg" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://felixsavedra-1.github.io/orbital-mechanics/solar_system.html"><picture><source media="(prefers-color-scheme: dark)" srcset="launch.gif"><img src="launch-light.gif" width="64" alt="Launch the live dashboard"></picture></a><br>
  [click to launch]
</p>

- **A real launch window:** a Lambert solver searches departure dates and flight times, and finds 28 October 2026, a 310-day flight.
- **Flown, not animated:** ascent and landings are integrated from thrust, gravity, fuel use and, where there is air, drag.
- **Checked against NASA JPL:** Earth's position is within about 1,300 km, roughly a tenth of Earth's width.
- **Nothing to build:** open one HTML file, or run one Python command.

## Quick start

```bash
git clone https://github.com/Felixsavedra-1/orbital-mechanics.git
cd orbital-mechanics
open solar_system.html     # 3D dashboard (or double-click the file)
python3 main.py            # text report
```

The dashboard needs an internet connection to load Three.js and the planet textures.

## Details

<details>
<summary><b>Using the dashboard</b></summary>

<br>

- **Solar System:** the planets at their real positions for today's date. Click one for its orbit and physical data.
- **Moon:** launch, refueling, transfer and landing, in six phases.
- **Mars:** a nine-phase mission by way of the Moon, on the 2026 launch window.

On the Moon and Mars tabs, **Mission Plan** plays the full mission. The mission bar jumps between phases and exports the flight data as CSV or JSON.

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

</details>

<details>
<summary><b>Command-line reports</b></summary>

<br>

```bash
python3 main.py --section planets
python3 main.py --format json --output report.json

pip install -r requirements.txt      # numpy and scipy, for the mission section
python3 main.py --section mission    # Earth to Mars launch window
```

| Flag | Options |
|---|---|
| `--section` | `all` · `planets` · `earth` · `concepts` · `transfers` · `mission` |
| `--format` | `text` · `json` · `csv` |
| `--output` | File path. Prints to the terminal if omitted. |

`all` leaves out `mission`, so the default report needs no installs.

</details>

<details>
<summary><b>How it works</b></summary>

<br>

| Part | Role |
|---|---|
| `main.py`, `report.py` | Command line and report output |
| `calculations.py`, `propagator.py` | Orbit formulas and a simple numerical integrator |
| `constants.py`, `data.py` | Physical constants and orbit data |
| `astrodynamics/` | Launch windows, perturbed orbits and powered flight (numpy, scipy) |
| `generate_*.py` | Write the data files the dashboard reads |
| `solar_system.html`, `web/` | 3D dashboard (Three.js) |

Python solves the Mars transfer, the ascent and the landings, and saves them as data files. The dashboard plays those files back, so the ship and its telemetry come from the same numbers.

</details>

<details>
<summary><b>Physics and sources</b></summary>

<br>

| Quantity | Method |
|---|---|
| Orbital velocity | `v = √(GM / r)` |
| Orbital period | `T = 2π √(r³ / GM)` |
| Escape velocity | `v = √(2GM / r)` |
| Speed on an ellipse | `v = √(GM (2/r − 1/a))` |
| Launch window | Lambert solver over a grid of departure dates and flight times |
| Perturbed orbits | DOP853 integration with J2–J6 gravity, drag, solar pressure and third bodies |
| Launch and landing | DOP853 integration of thrust, gravity, drag, lift and mass flow |

| Data | Source |
|---|---|
| Gravitational constant | CODATA 2018 |
| Astronomical unit, solar mass | IAU 2012 B2, IAU 2015 B3 |
| Planet positions | JPL approximate elements (Standish), 1800–2050 |
| Planet, Earth and Moon data | NASA fact sheets |
| Planet textures | [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0), three.js and threex.planets |
| Stars | Hipparcos catalogue, via d3-celestial (BSD-3-Clause) |

</details>

<details>
<summary><b>Accuracy and limits</b></summary>

<br>

Compared with JPL Horizons on 1 January 2027:

| Check | Difference |
|---|---|
| Earth position | about 1,300 km |
| Mars position | about 10,300 km |
| Earth's orbit propagated for 7 days | about 14 km |

- The default report treats orbits as circular. The `mission` section uses full elliptical orbits.
- Mission Δv assumes instant burns. It leaves out launch, landing and gravity losses.
- Launch and landing are simulated in two dimensions, without wind, heating or engine transients.
- Starship figures are published or estimated values, not SpaceX data.
- Orbital scenes compress size, distance and time to fit the screen. Telemetry shows true-scale values.
- This is not flight software.

</details>

<details>
<summary><b>Tests</b></summary>

<br>

```bash
pip install -r requirements.txt
python3 -m unittest discover -s tests
```

The tests cover the formulas, report formats, orbit solvers and powered flight. Results are compared with textbook examples (Curtis) and saved JPL Horizons vectors.

</details>

---

<table align="center" width="100%">
<tr>
<td width="50%" align="center" valign="middle">
  <img src="VRcompany.png" width="92%" alt="Vedra Research" />
</td>
<td width="50%" align="center" valign="middle">
  <img src="vr03-orbit.gif" width="92%" alt="VR-03 — Orbital Mechanics Engine: Earth→Mars Hohmann transfer, spacecraft riding the minimum-energy ellipse past the Sun" />
</td>
</tr>
</table>
