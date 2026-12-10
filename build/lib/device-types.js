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
var device_types_exports = {};
__export(device_types_exports, {
  DEVICE_TYPES: () => DEVICE_TYPES,
  DEVICE_TYPE_BY_API_VALUE: () => DEVICE_TYPE_BY_API_VALUE,
  ID_FIELD_BY_TYPE: () => ID_FIELD_BY_TYPE,
  isDeviceType: () => isDeviceType
});
module.exports = __toCommonJS(device_types_exports);
const DEVICE_TYPES = ["pv", "battery", "meter"];
const DEVICE_TYPE_BY_API_VALUE = {
  plant: "pv",
  battery: "battery",
  meter: "meter",
  site: "site"
};
const ID_FIELD_BY_TYPE = {
  pv: "plantId",
  battery: "batteryId",
  meter: "meterId",
  site: "siteId"
};
function isDeviceType(value) {
  return typeof value === "string" && DEVICE_TYPES.includes(value);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DEVICE_TYPES,
  DEVICE_TYPE_BY_API_VALUE,
  ID_FIELD_BY_TYPE,
  isDeviceType
});
//# sourceMappingURL=device-types.js.map
