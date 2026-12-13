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
var log_throttle_exports = {};
__export(log_throttle_exports, {
  LogThrottle: () => LogThrottle
});
module.exports = __toCommonJS(log_throttle_exports);
class LogThrottle {
  constructor(windowMs) {
    this.windowMs = windowMs;
  }
  lastLogged = /* @__PURE__ */ new Map();
  /** Whether a message of this kind may be logged at its own level now. */
  allow(kind, now) {
    const last = this.lastLogged.get(kind);
    if (last !== void 0 && now - last < this.windowMs) {
      return false;
    }
    this.lastLogged.set(kind, now);
    return true;
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  LogThrottle
});
//# sourceMappingURL=log-throttle.js.map
