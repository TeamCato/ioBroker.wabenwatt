// The device types a token can belong to, in the adapter's own vocabulary.
// whoami calls a PV plant "plant"; the translation lives here and nowhere else
// (lesson from the Home Assistant integration v0.3.1: comparing the two
// vocabularies directly rejected every plant token).
export const DEVICE_TYPES = ['pv', 'battery', 'meter'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

/** whoami's deviceType → adapter type. 'site' tokens report nothing. */
export const DEVICE_TYPE_BY_API_VALUE: Readonly<Record<string, DeviceType | 'site'>> = {
    plant: 'pv',
    battery: 'battery',
    meter: 'meter',
    site: 'site',
};

/** whoami's id field per type. */
export const ID_FIELD_BY_TYPE: Readonly<Record<DeviceType | 'site', string>> = {
    pv: 'plantId',
    battery: 'batteryId',
    meter: 'meterId',
    site: 'siteId',
};

export function isDeviceType(value: unknown): value is DeviceType {
    return typeof value === 'string' && (DEVICE_TYPES as readonly string[]).includes(value);
}
