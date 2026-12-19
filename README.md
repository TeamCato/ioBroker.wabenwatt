![Logo](admin/wabenwatt.png)

# ioBroker.wabenwatt

[![NPM version](https://img.shields.io/npm/v/iobroker.wabenwatt.svg)](https://www.npmjs.com/package/iobroker.wabenwatt)
![Number of Installations](https://iobroker.live/badges/wabenwatt-installed.svg)
**Tests:** ![Test and Release](https://github.com/TeamCato/ioBroker.wabenwatt/workflows/Test%20and%20Release/badge.svg)

Reports the live power of your PV plant, home battery and grid meter to [wabenwatt.de](https://wabenwatt.de) once a minute. wabenwatt is a community map for solar power: it shows PV output live and anonymised on a honeycomb map, with public profiles, awards and rankings. A German guide is in [docs/de/README.md](docs/de/README.md).

## Setup

1. Create the device on [wabenwatt.de](https://wabenwatt.de) and copy its token from the device page.
2. Add one instance of this adapter **per device**: one for the PV plant, one for the home battery, one for the grid meter.
3. In the instance settings pick the device type, paste the token and press **Check token**. The name shown is the device's name on wabenwatt.
4. Pick the data points:
   - **PV plant:** for a plug-in plant the AC power, for a hybrid inverter the DC power of the strings (its AC value also contains what the battery delivers). Several data points are added up.
   - **Home battery:** either one data point with sign (positive = discharging, otherwise turn on "Invert sign") or charge and discharge power separately. With separate values the sign does not matter. If wabenwatt shows charging instead of discharging, swap the two data points. Optionally the state of charge in percent.
   - **Grid meter:** either one data point with sign (positive = import, negative = export) or import and export power separately.

Units are read from the data point: `W`, `kW`, `MW` and `mW` are converted, no unit counts as watts. Any other unit (`kWh`, `%` for power …) is a wrongly picked data point and stops the report with an error.

## What the adapter sends

Every 60 seconds one value per device, nothing else: `powerW`, `batteryPowerW` (+ `socPercent`) or `gridPowerW`. If a data point has no value, a bad quality code or is older than "Maximum age of a value" (default 15 minutes), nothing is sent and the device turns inactive on wabenwatt. A stopped source adapter therefore does not keep reporting its last value.

## States

| State | Meaning |
|---|---|
| `info.connection` | Last report was accepted |
| `info.status` | `ok`, `sensor_unavailable` or `error` |
| `info.lastReport` | Time of the last accepted report |
| `info.lastError`, `info.lastErrorMessage` | Code and text of the last error, cleared by the next accepted report |
| `info.blockingDataPoint` | Data point that kept the last report from being sent |
| `info.device` | Name of the device on wabenwatt |
| `reported.*` | The values last sent |

A revoked token stops the instance from reporting. Enter the current token from wabenwatt.de, the instance restarts with it.

## Changelog
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**

- The German guide is linked in ioBroker
- Changing the device type keeps states that have custom settings such as history
- The state of charge uses the role `value.battery`

### 0.1.2 (2026-12-19)

- Settings explain what to do when charging and discharging are mixed up
- Requires admin 7.6.20 or newer

### 0.1.1 (2026-12-13)

- Releases are built and signed by GitHub Actions (npm provenance)
- Without a data point configured the instance stays inactive and logs one line
- A source that keeps switching between fresh and stale logs each change at most once an hour

### 0.1.0 (2026-12-10)

- First version: PV plant, home battery and grid meter

## License

MIT License

Copyright (c) 2026 Dominik Heußen <github@dominikheussen.de>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
