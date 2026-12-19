"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var utils = __toESM(require("@iobroker/adapter-core"));
var import_client = require("./lib/client");
var import_custom_settings = require("./lib/custom-settings");
var import_log_throttle = require("./lib/log-throttle");
var import_device_types = require("./lib/device-types");
var import_reporter = require("./lib/reporter");
const REPORT_INTERVAL_MS = 6e4;
const REVOKED_MESSAGE = "The token is unknown or was revoked. Enter the current token from wabenwatt.de.";
const REPORTED_STATES = {
  pv: [{ id: "powerW", name: "Reported PV power", unit: "W", role: "value.power" }],
  battery: [
    {
      id: "batteryPowerW",
      name: "Reported battery power (positive = discharging)",
      unit: "W",
      role: "value.power"
    },
    { id: "socPercent", name: "Reported state of charge", unit: "%", role: "value.battery" }
  ],
  meter: [{ id: "gridPowerW", name: "Reported grid power (positive = import)", unit: "W", role: "value.power" }]
};
const LOG_WINDOW_MS = 60 * 6e4;
class Wabenwatt extends utils.Adapter {
  timer;
  running = false;
  stopped = false;
  lastStatus;
  logThrottle = new import_log_throttle.LogThrottle(LOG_WINDOW_MS);
  controllerVersion;
  constructor(options = {}) {
    super({ ...options, name: "wabenwatt" });
    this.on("ready", this.onReady.bind(this));
    this.on("message", this.onMessage.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  get marker() {
    var _a;
    return `wabenwatt-iobroker/${(_a = this.version) != null ? _a : "0.0.0"}`;
  }
  createClient(token) {
    return new import_client.WabenwattClient({
      token,
      marker: this.marker,
      userAgent: (0, import_client.userAgent)(this.marker, this.controllerVersion, process.versions.node),
      // Not in the admin UI: only for tests against a local wabenwatt.
      reportUrl: this.config.reportUrl || void 0,
      whoamiUrl: this.config.whoamiUrl || void 0
    });
  }
  readingConfig() {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const c = this.config;
    return {
      pvStates: ((_a = c.pvStates) != null ? _a : []).map((row) => {
        var _a2;
        return String((_a2 = row == null ? void 0 : row.id) != null ? _a2 : "").trim();
      }),
      batteryMode: c.batteryMode === "pair" ? "pair" : "signed",
      batteryState: ((_b = c.batteryState) != null ? _b : "").trim(),
      batteryInvert: Boolean(c.batteryInvert),
      batteryChargeState: ((_c = c.batteryChargeState) != null ? _c : "").trim(),
      batteryDischargeState: ((_d = c.batteryDischargeState) != null ? _d : "").trim(),
      socState: ((_e = c.socState) != null ? _e : "").trim(),
      meterMode: c.meterMode === "pair" ? "pair" : "signed",
      gridState: ((_f = c.gridState) != null ? _f : "").trim(),
      gridInvert: Boolean(c.gridInvert),
      gridImportState: ((_g = c.gridImportState) != null ? _g : "").trim(),
      gridExportState: ((_h = c.gridExportState) != null ? _h : "").trim()
    };
  }
  async onReady() {
    var _a;
    await this.setState("info.connection", false, true);
    this.controllerVersion = await this.readControllerVersion();
    const token = ((_a = this.config.token) != null ? _a : "").trim();
    const config = this.readingConfig();
    const type = this.config.deviceType;
    const problems = (0, import_reporter.configProblems)(type, token, config);
    if (problems.length > 0 || !(0, import_device_types.isDeviceType)(type)) {
      await this.fail(
        "CONFIG_INCOMPLETE",
        `Not active until the configuration is complete: ${problems.join("; ")}`,
        "warn"
      );
      return;
    }
    const client = this.createClient(token);
    try {
      const device = await client.whoami();
      await this.setState("info.device", device.name, true);
      const problem = (0, import_reporter.tokenTypeProblem)(type, device);
      if (problem) {
        await this.fail("TOKEN_TYPE_MISMATCH", `Not reporting: ${problem}`);
        return;
      }
      this.log.info(`Reporting as ${type} "${device.name}"`);
    } catch (err) {
      if (err instanceof import_client.InvalidTokenError) {
        await this.fail(err.code, REVOKED_MESSAGE);
        return;
      }
      this.log.warn(`Could not look up the device: ${err.message}`);
    }
    await this.ensureReportedStates(type);
    const maxAgeMinutes = Number(this.config.maxAgeMinutes);
    const settings = {
      type,
      config,
      maxAgeMs: Number.isFinite(maxAgeMinutes) && maxAgeMinutes > 0 ? maxAgeMinutes * 6e4 : 0
    };
    const deps = {
      source: this.dataPointSource(),
      send: (payload) => client.report(payload),
      now: () => Date.now()
    };
    const tick = async () => {
      if (this.running || this.stopped) {
        return;
      }
      this.running = true;
      try {
        await this.apply(await (0, import_reporter.runCycle)(settings, deps));
      } catch (err) {
        this.log.error(`Report cycle failed: ${err.message}`);
      } finally {
        this.running = false;
      }
    };
    await tick();
    if (this.stopped) {
      return;
    }
    this.timer = this.setInterval(() => void tick(), REPORT_INTERVAL_MS);
  }
  /** Version of the js-controller this instance runs on, for the User-Agent. */
  async readControllerVersion() {
    try {
      const host = await this.getForeignObjectAsync(`system.host.${this.host}`);
      const version = (host == null ? void 0 : host.common) && "installedVersion" in host.common ? host.common.installedVersion : void 0;
      return typeof version === "string" ? version : void 0;
    } catch {
      return void 0;
    }
  }
  dataPointSource() {
    return {
      read: async (id) => {
        var _a;
        const [obj, state] = await Promise.all([this.getForeignObjectAsync(id), this.getForeignStateAsync(id)]);
        if (!obj || !state) {
          return null;
        }
        const unit = obj.type === "state" ? obj.common.unit : void 0;
        return { val: state.val, unit, ts: state.ts, q: (_a = state.q) != null ? _a : 0 };
      }
    };
  }
  async ensureReportedStates(type) {
    for (const [otherType, states] of Object.entries(REPORTED_STATES)) {
      if (otherType === type) {
        continue;
      }
      for (const state of states) {
        const id = `reported.${state.id}`;
        const obj = await this.getObjectAsync(id);
        if (!obj) {
          continue;
        }
        if ((0, import_custom_settings.hasCustomSettings)(obj)) {
          this.log.warn(
            `Keeping ${this.namespace}.${id}: it has custom settings (e.g. history), but is no longer updated`
          );
          continue;
        }
        await this.delObjectAsync(id);
      }
    }
    for (const state of REPORTED_STATES[type]) {
      await this.extendObject(`reported.${state.id}`, {
        type: "state",
        common: {
          name: state.name,
          type: "number",
          role: state.role,
          unit: state.unit,
          read: true,
          write: false
        },
        native: {}
      });
    }
  }
  async apply(result) {
    var _a, _b;
    await this.setState("info.status", result.status, true);
    await this.setState("info.blockingDataPoint", (_a = result.blockingId) != null ? _a : "", true);
    if (result.status === import_reporter.STATUS_OK && result.payload) {
      await this.setState("info.lastReport", Date.now(), true);
      await this.setState("info.lastError", "", true);
      await this.setState("info.lastErrorMessage", "", true);
      for (const [key, value] of Object.entries(result.payload)) {
        await this.setState(`reported.${key}`, value, true);
      }
      await this.setState("info.connection", true, true);
      if (this.lastStatus !== import_reporter.STATUS_OK) {
        this.logAt("accepted", "info", "Report accepted by wabenwatt");
      }
    } else if (result.error) {
      await this.setState("info.connection", false, true);
      await this.setState("info.lastError", result.error.code, true);
      await this.setState("info.lastErrorMessage", result.error.message, true);
      const message = `Report failed with ${result.error.code}: ${result.error.message}`;
      if (this.lastStatus === import_reporter.STATUS_ERROR) {
        this.log.debug(message);
      } else {
        this.logAt("failed", "warn", message);
      }
    } else if (this.lastStatus !== result.status) {
      this.logAt(
        "unavailable",
        "info",
        `Not reporting: ${(_b = result.blockingId) != null ? _b : "a data point"} has no current value`
      );
    }
    this.lastStatus = result.status;
    if (result.stop) {
      this.log.error(REVOKED_MESSAGE);
      this.stopped = true;
      this.stopTimer();
    }
  }
  /** Logs at the given level at most once per window and kind, otherwise at debug. */
  logAt(kind, level, message) {
    if (this.logThrottle.allow(kind, Date.now())) {
      this.log[level](message);
    } else {
      this.log.debug(message);
    }
  }
  async fail(code, message, level = "error") {
    this.log[level](message);
    this.lastStatus = import_reporter.STATUS_ERROR;
    await this.setState("info.status", import_reporter.STATUS_ERROR, true);
    await this.setState("info.lastError", code, true);
    await this.setState("info.lastErrorMessage", message, true);
  }
  stopTimer() {
    if (this.timer !== void 0) {
      this.clearInterval(this.timer);
      this.timer = void 0;
    }
  }
  /**
   * "Check token" button in the settings: names the device behind a token.
   */
  async onMessage(obj) {
    var _a;
    if (obj.command !== "checkToken" || !obj.callback) {
      return;
    }
    const message = (_a = obj.message) != null ? _a : {};
    const token = typeof message.token === "string" ? message.token.trim() : "";
    const reply = (body) => {
      this.sendTo(obj.from, obj.command, body, obj.callback);
    };
    if (!token) {
      reply({ error: "No token entered" });
      return;
    }
    try {
      const device = await this.createClient(token).whoami();
      const problem = (0, import_device_types.isDeviceType)(message.deviceType) ? (0, import_reporter.tokenTypeProblem)(message.deviceType, device) : null;
      reply(problem ? { error: problem } : { result: `${device.name} (${device.type})` });
    } catch (err) {
      reply({ error: err instanceof import_client.InvalidTokenError ? REVOKED_MESSAGE : err.message });
    }
  }
  onUnload(callback) {
    try {
      this.stopped = true;
      this.stopTimer();
    } finally {
      callback();
    }
  }
}
if (require.main !== module) {
  module.exports = (options) => new Wabenwatt(options);
} else {
  (() => new Wabenwatt())();
}
//# sourceMappingURL=main.js.map
