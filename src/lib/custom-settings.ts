/**
 * Whether the user attached settings of other adapters (history, InfluxDB, …)
 * to an object. Deleting such an object would lose them for good.
 */
export function hasCustomSettings(obj: ioBroker.Object): boolean {
    const custom: unknown = obj.common.custom;
    return typeof custom === 'object' && custom !== null && Object.values(custom).some(Boolean);
}
