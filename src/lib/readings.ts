import type { DeviceType } from './device-types';

/** What the adapter knows about one data point at read time. */
export interface DataPoint {
    /** The state's value; null when the state does not exist. */
    val: unknown;
    /** common.unit of the object, if any. */
    unit: string | undefined;
    /** Last update in ms since epoch. */
    ts: number;
    /** ioBroker quality code; 0 = good. */
    q: number;
}

/** Reads data points by id. Narrow on purpose: the reading logic needs nothing else. */
export interface DataPointSource {
    read(id: string): Promise<DataPoint | null>;
}

/** The data point exists but has no usable value right now. No report is sent. */
export class DataPointUnavailableError extends Error {
    public constructor(
        public readonly id: string,
        public readonly reason: 'missing' | 'not-numeric' | 'bad-quality' | 'too-old',
    ) {
        super(`${id}: no usable value (${reason})`);
        this.name = 'DataPointUnavailableError';
    }
}

/** The data point has a unit that does not fit (e.g. kWh where W is expected). */
export class WrongUnitError extends Error {
    public constructor(
        public readonly id: string,
        public readonly unit: string | undefined,
        public readonly expected: 'power' | 'percent',
    ) {
        super(`${id}: unit ${JSON.stringify(unit ?? '')} is not a ${expected} unit`);
        this.name = 'WrongUnitError';
    }
}

// A data point without unit is taken as watts (script states often have none);
// the API's plausibility check still catches a kW value sent as W.
const WATT_FACTORS: Readonly<Record<string, number>> = {
    '': 1,
    mW: 0.001,
    W: 1,
    kW: 1_000,
    MW: 1_000_000,
};

export interface ReadOptions {
    now: number;
    /** Values older than this are treated as missing; 0 disables the check. */
    maxAgeMs: number;
}

async function readNumber(
    source: DataPointSource,
    id: string,
    opts: ReadOptions,
): Promise<{ value: number; unit: string }> {
    const point = await source.read(id);
    if (!point || point.val === null || point.val === undefined || point.val === '') {
        throw new DataPointUnavailableError(id, 'missing');
    }
    if (point.q !== 0) {
        throw new DataPointUnavailableError(id, 'bad-quality');
    }
    // A stopped source adapter keeps its last value forever; without an age
    // limit that value would be reported for days.
    if (opts.maxAgeMs > 0 && opts.now - point.ts > opts.maxAgeMs) {
        throw new DataPointUnavailableError(id, 'too-old');
    }
    const value =
        typeof point.val === 'number' ? point.val : typeof point.val === 'string' ? Number(point.val.trim()) : NaN;
    if (!Number.isFinite(value)) {
        throw new DataPointUnavailableError(id, 'not-numeric');
    }
    return { value, unit: (point.unit ?? '').trim() };
}

export async function readPowerW(source: DataPointSource, id: string, opts: ReadOptions): Promise<number> {
    const { value, unit } = await readNumber(source, id, opts);
    const factor = WATT_FACTORS[unit];
    if (factor === undefined) {
        throw new WrongUnitError(id, unit, 'power');
    }
    return value * factor;
}

export async function readPercent(source: DataPointSource, id: string, opts: ReadOptions): Promise<number> {
    const { value, unit } = await readNumber(source, id, opts);
    if (unit !== '%') {
        throw new WrongUnitError(id, unit, 'percent');
    }
    // Clamp rather than reject: 100.4 % is a rounding artefact of the BMS.
    return Math.min(100, Math.max(0, value));
}

/** The report body for one device type, exactly as the API takes it. */
export type ReportPayload =
    { powerW: number } | { batteryPowerW: number; socPercent?: number } | { gridPowerW: number };

export interface PvConfig {
    pvStates: string[];
}

export interface BatteryConfig {
    batteryMode: 'signed' | 'pair';
    batteryState: string;
    batteryInvert: boolean;
    batteryChargeState: string;
    batteryDischargeState: string;
    socState: string;
}

export interface MeterConfig {
    meterMode: 'signed' | 'pair';
    gridState: string;
    gridInvert: boolean;
    gridImportState: string;
    gridExportState: string;
}

export type ReadingConfig = PvConfig & BatteryConfig & MeterConfig;

/**
 * Every configured PV data point has to deliver a value: summing only the
 * available ones would under-report silently, sending nothing lets the plant
 * turn inactive, which is the honest signal.
 */
async function readPv(source: DataPointSource, config: ReadingConfig, opts: ReadOptions): Promise<ReportPayload> {
    let total = 0;
    for (const id of config.pvStates) {
        total += await readPowerW(source, id, opts);
    }
    // A few negative watts at night are the inverter's standby draw; the API requires powerW >= 0.
    return { powerW: Math.max(0, Math.round(total)) };
}

/**
 * EITHER one signed data point (positive = discharging, sign option applies)
 * OR charge and discharge separately; for the pair the absolute values are
 * used, because sources disagree on the sign of charge power.
 */
async function readBattery(source: DataPointSource, config: ReadingConfig, opts: ReadOptions): Promise<ReportPayload> {
    let power: number;
    if (config.batteryMode === 'pair') {
        const discharge = await readPowerW(source, config.batteryDischargeState, opts);
        const charge = await readPowerW(source, config.batteryChargeState, opts);
        power = Math.abs(discharge) - Math.abs(charge);
    } else {
        power = await readPowerW(source, config.batteryState, opts);
        if (config.batteryInvert) {
            power = -power;
        }
    }
    const payload: { batteryPowerW: number; socPercent?: number } = { batteryPowerW: Math.round(power) || 0 };
    if (config.socState) {
        payload.socPercent = Math.round(await readPercent(source, config.socState, opts));
    }
    return payload;
}

/**
 * Positive = import, negative = export. Not clamped: negative is the export.
 */
async function readMeter(source: DataPointSource, config: ReadingConfig, opts: ReadOptions): Promise<ReportPayload> {
    let power: number;
    if (config.meterMode === 'pair') {
        power =
            (await readPowerW(source, config.gridImportState, opts)) -
            (await readPowerW(source, config.gridExportState, opts));
    } else {
        power = await readPowerW(source, config.gridState, opts);
        if (config.gridInvert) {
            power = -power;
        }
    }
    return { gridPowerW: Math.round(power) || 0 };
}

const READERS: Readonly<
    Record<DeviceType, (source: DataPointSource, config: ReadingConfig, opts: ReadOptions) => Promise<ReportPayload>>
> = {
    pv: readPv,
    battery: readBattery,
    meter: readMeter,
};

export function readDevice(
    type: DeviceType,
    source: DataPointSource,
    config: ReadingConfig,
    opts: ReadOptions,
): Promise<ReportPayload> {
    return READERS[type](source, config, opts);
}

const REQUIRED: Readonly<Record<DeviceType, (config: ReadingConfig) => string[]>> = {
    pv: c => (c.pvStates.length > 0 ? c.pvStates : ['']),
    battery: c => (c.batteryMode === 'pair' ? [c.batteryChargeState, c.batteryDischargeState] : [c.batteryState]),
    meter: c => (c.meterMode === 'pair' ? [c.gridImportState, c.gridExportState] : [c.gridState]),
};

/**
 * Data point ids a type's configuration must name; an empty string marks a missing one.
 */
export function requiredDataPoints(type: DeviceType, config: ReadingConfig): string[] {
    return REQUIRED[type](config);
}
