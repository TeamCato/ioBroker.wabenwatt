"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var readings_exports = {};
__export(readings_exports, {
  DataPointUnavailableError: () => DataPointUnavailableError,
  WrongUnitError: () => WrongUnitError,
  readDevice: () => readDevice,
  readPercent: () => readPercent,
  readPowerW: () => readPowerW,
  requiredDataPoints: () => requiredDataPoints
});
module.exports = __toCommonJS(readings_exports);
class DataPointUnavailableError extends Error {
  constructor(id, reason) {
    super(`${id}: no usable value (${reason})`);
    this.id = id;
    this.reason = reason;
    this.name = "DataPointUnavailableError";
  }
}
class WrongUnitError extends Error {
  constructor(id, unit, expected) {
    super(`${id}: unit ${JSON.stringify(unit != null ? unit : "")} is not a ${expected} unit`);
    this.id = id;
    this.unit = unit;
    this.expected = expected;
    this.name = "WrongUnitError";
  }
}
const WATT_FACTORS = {
  "": 1,
  mW: 1e-3,
  W: 1,
  kW: 1e3,
  MW: 1e6
};
async function readNumber(source, id, opts) {
  var _a;
  const point = await source.read(id);
  if (!point || point.val === null || point.val === void 0 || point.val === "") {
    throw new DataPointUnavailableError(id, "missing");
  }
  if (point.q !== 0) {
    throw new DataPointUnavailableError(id, "bad-quality");
  }
  if (opts.maxAgeMs > 0 && opts.now - point.ts > opts.maxAgeMs) {
    throw new DataPointUnavailableError(id, "too-old");
  }
  const value = typeof point.val === "number" ? point.val : typeof point.val === "string" ? Number(point.val.trim()) : NaN;
  if (!Number.isFinite(value)) {
    throw new DataPointUnavailableError(id, "not-numeric");
  }
  return { value, unit: ((_a = point.unit) != null ? _a : "").trim() };
}
async function readPowerW(source, id, opts) {
  const { value, unit } = await readNumber(source, id, opts);
  const factor = WATT_FACTORS[unit];
  if (factor === void 0) {
    throw new WrongUnitError(id, unit, "power");
  }
  return value * factor;
}
async function readPercent(source, id, opts) {
  const { value, unit } = await readNumber(source, id, opts);
  if (unit !== "%") {
    throw new WrongUnitError(id, unit, "percent");
  }
  return Math.min(100, Math.max(0, value));
}
async function readPv(source, config, opts) {
  let total = 0;
  for (const id of config.pvStates) {
    total += await readPowerW(source, id, opts);
  }
  return { powerW: Math.max(0, Math.round(total)) };
}
async function readBattery(source, config, opts) {
  let power;
  if (config.batteryMode === "pair") {
    const discharge = await readPowerW(source, config.batteryDischargeState, opts);
    const charge = await readPowerW(source, config.batteryChargeState, opts);
    power = Math.abs(discharge) - Math.abs(charge);
  } else {
    power = await readPowerW(source, config.batteryState, opts);
    if (config.batteryInvert) {
      power = -power;
    }
  }
  const payload = { batteryPowerW: Math.round(power) || 0 };
  if (config.socState) {
    payload.socPercent = Math.round(await readPercent(source, config.socState, opts));
  }
  return payload;
}
async function readMeter(source, config, opts) {
  let power;
  if (config.meterMode === "pair") {
    power = await readPowerW(source, config.gridImportState, opts) - await readPowerW(source, config.gridExportState, opts);
  } else {
    power = await readPowerW(source, config.gridState, opts);
    if (config.gridInvert) {
      power = -power;
    }
  }
  return { gridPowerW: Math.round(power) || 0 };
}
const READERS = {
  pv: readPv,
  battery: readBattery,
  meter: readMeter
};
function readDevice(type, source, config, opts) {
  return READERS[type](source, config, opts);
}
const REQUIRED = {
  pv: (c) => c.pvStates.length > 0 ? c.pvStates : [""],
  battery: (c) => c.batteryMode === "pair" ? [c.batteryChargeState, c.batteryDischargeState] : [c.batteryState],
  meter: (c) => c.meterMode === "pair" ? [c.gridImportState, c.gridExportState] : [c.gridState]
};
function requiredDataPoints(type, config) {
  return REQUIRED[type](config);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DataPointUnavailableError,
  WrongUnitError,
  readDevice,
  readPercent,
  readPowerW,
  requiredDataPoints
});
//# sourceMappingURL=readings.js.map
