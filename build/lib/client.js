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
var client_exports = {};
__export(client_exports, {
  CLIENT_HEADER: () => CLIENT_HEADER,
  InvalidTokenError: () => InvalidTokenError,
  REPORT_URL: () => REPORT_URL,
  WHOAMI_URL: () => WHOAMI_URL,
  WabenwattClient: () => WabenwattClient,
  WabenwattError: () => WabenwattError,
  parseWhoami: () => parseWhoami,
  userAgent: () => userAgent
});
module.exports = __toCommonJS(client_exports);
var import_device_types = require("./device-types");
const REPORT_URL = "https://reports.wabenwatt.de/v1";
const WHOAMI_URL = "https://api.wabenwatt.de/api/v1/report/whoami";
const CLIENT_HEADER = "X-Wabenwatt-Client";
const REQUEST_TIMEOUT_MS = 15e3;
class WabenwattError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "WabenwattError";
  }
}
class InvalidTokenError extends WabenwattError {
  constructor() {
    super("PLANT_TOKEN_INVALID", "device token unknown or revoked");
    this.name = "InvalidTokenError";
  }
}
function userAgent(marker, controllerVersion, nodeVersion) {
  const host = [
    controllerVersion ? `ioBroker js-controller/${controllerVersion}` : "ioBroker",
    `node/${nodeVersion}`
  ];
  return `${marker} (${host.join("; ")})`;
}
class WabenwattClient {
  constructor(options) {
    this.options = options;
    var _a, _b, _c;
    this.fetchFn = (_a = options.fetch) != null ? _a : ((input, init) => fetch(input, init));
    this.reportUrl = (_b = options.reportUrl) != null ? _b : REPORT_URL;
    this.whoamiUrl = (_c = options.whoamiUrl) != null ? _c : WHOAMI_URL;
  }
  fetchFn;
  reportUrl;
  whoamiUrl;
  get headers() {
    var _a;
    return {
      Authorization: `Bearer ${this.options.token}`,
      [CLIENT_HEADER]: this.options.marker,
      "User-Agent": (_a = this.options.userAgent) != null ? _a : this.options.marker
    };
  }
  /**
   * Sends one report; the API answers 204 without body on success.
   */
  async report(payload) {
    const response = await this.request(this.reportUrl, {
      method: "POST",
      headers: { ...this.headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (response.status === 204 || response.status === 200) {
      return;
    }
    throw await errorFrom(response);
  }
  /** The device this token reports for. */
  async whoami() {
    const response = await this.request(this.whoamiUrl, { method: "GET", headers: this.headers });
    if (response.status !== 200) {
      throw await errorFrom(response);
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new WabenwattError("CANNOT_CONNECT", "malformed whoami response");
    }
    return parseWhoami(body);
  }
  async request(url, init) {
    try {
      return await this.fetchFn(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      throw new WabenwattError("CANNOT_CONNECT", err.message || "network error");
    }
  }
}
function parseWhoami(body) {
  if (typeof body !== "object" || body === null) {
    throw new WabenwattError("CANNOT_CONNECT", "malformed whoami response");
  }
  const record = body;
  const apiValue = typeof record.deviceType === "string" && record.deviceType ? record.deviceType : "plant";
  const type = import_device_types.DEVICE_TYPE_BY_API_VALUE[apiValue];
  if (type === void 0) {
    throw new WabenwattError("UNKNOWN_DEVICE_TYPE", `unknown device type ${JSON.stringify(apiValue)}`);
  }
  const id = record[import_device_types.ID_FIELD_BY_TYPE[type]];
  if (typeof record.name !== "string" || type !== "site" && typeof id !== "string") {
    throw new WabenwattError("CANNOT_CONNECT", "malformed whoami response");
  }
  return { type, id: typeof id === "string" ? id : "", name: record.name };
}
async function errorFrom(response) {
  if (response.status === 401) {
    return new InvalidTokenError();
  }
  if (response.status === 429) {
    return new WabenwattError("RATE_LIMITED", "too many requests");
  }
  let code = "UNKNOWN";
  let message = "";
  try {
    const body = await response.json();
    if (body && typeof body.error === "object" && body.error) {
      if (typeof body.error.code === "string") {
        code = body.error.code;
      }
      if (typeof body.error.message === "string") {
        message = body.error.message;
      }
    }
  } catch {
  }
  if (response.status >= 500) {
    return new WabenwattError("CANNOT_CONNECT", `unexpected status ${response.status} ${code}`);
  }
  return new WabenwattError(code, message || `status ${response.status}`);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CLIENT_HEADER,
  InvalidTokenError,
  REPORT_URL,
  WHOAMI_URL,
  WabenwattClient,
  WabenwattError,
  parseWhoami,
  userAgent
});
//# sourceMappingURL=client.js.map
