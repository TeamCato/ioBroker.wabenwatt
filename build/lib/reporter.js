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
var reporter_exports = {};
__export(reporter_exports, {
  STATUS_ERROR: () => STATUS_ERROR,
  STATUS_OK: () => STATUS_OK,
  STATUS_SENSOR_UNAVAILABLE: () => STATUS_SENSOR_UNAVAILABLE,
  configProblems: () => configProblems,
  runCycle: () => runCycle,
  tokenTypeProblem: () => tokenTypeProblem
});
module.exports = __toCommonJS(reporter_exports);
var import_client = require("./client");
var import_device_types = require("./device-types");
var import_readings = require("./readings");
const STATUS_OK = "ok";
const STATUS_SENSOR_UNAVAILABLE = "sensor_unavailable";
const STATUS_ERROR = "error";
async function runCycle(settings, deps) {
  let payload;
  try {
    payload = await (0, import_readings.readDevice)(settings.type, deps.source, settings.config, {
      now: deps.now(),
      maxAgeMs: settings.maxAgeMs
    });
  } catch (err) {
    if (err instanceof import_readings.DataPointUnavailableError) {
      return { status: STATUS_SENSOR_UNAVAILABLE, blockingId: err.id };
    }
    if (err instanceof import_readings.WrongUnitError) {
      return {
        status: STATUS_ERROR,
        error: { code: "WRONG_UNIT", message: err.message },
        blockingId: err.id
      };
    }
    return { status: STATUS_ERROR, error: { code: "READ_FAILED", message: err.message } };
  }
  try {
    await deps.send(payload);
  } catch (err) {
    if (err instanceof import_client.InvalidTokenError) {
      return { status: STATUS_ERROR, error: { code: err.code, message: err.message }, stop: true };
    }
    if (err instanceof import_client.WabenwattError) {
      return { status: STATUS_ERROR, error: { code: err.code, message: err.message } };
    }
    return { status: STATUS_ERROR, error: { code: "CANNOT_CONNECT", message: err.message } };
  }
  return { status: STATUS_OK, payload };
}
function configProblems(type, token, config) {
  const problems = [];
  if (!token.trim()) {
    problems.push("no token configured");
  }
  if (!(0, import_device_types.isDeviceType)(type)) {
    problems.push(`unknown device type ${JSON.stringify(type)}`);
    return problems;
  }
  if ((0, import_readings.requiredDataPoints)(type, config).some((id) => !id.trim())) {
    problems.push(`a data point for the device type "${type}" is missing`);
  }
  return problems;
}
function tokenTypeProblem(configured, device) {
  if (device.type === configured) {
    return null;
  }
  if (device.type === "site") {
    return `the token belongs to the site "${device.name}", which cannot report; use the token of a device`;
  }
  return `the token belongs to a ${device.type} ("${device.name}"), but the instance is set up for a ${configured}`;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  STATUS_ERROR,
  STATUS_OK,
  STATUS_SENSOR_UNAVAILABLE,
  configProblems,
  runCycle,
  tokenTypeProblem
});
//# sourceMappingURL=reporter.js.map
