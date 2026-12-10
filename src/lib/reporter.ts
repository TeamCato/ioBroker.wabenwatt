import { InvalidTokenError, WabenwattError, type DeviceInfo } from './client';
import { isDeviceType, type DeviceType } from './device-types';
import {
    DataPointUnavailableError,
    WrongUnitError,
    readDevice,
    requiredDataPoints,
    type DataPointSource,
    type ReadingConfig,
    type ReportPayload,
} from './readings';

export const STATUS_OK = 'ok';
export const STATUS_SENSOR_UNAVAILABLE = 'sensor_unavailable';
export const STATUS_ERROR = 'error';
export type Status = typeof STATUS_OK | typeof STATUS_SENSOR_UNAVAILABLE | typeof STATUS_ERROR;

export interface CycleResult {
    status: Status;
    /** What was sent, on success. */
    payload?: ReportPayload;
    /** Code and message of the failure; absent on success and on a merely unavailable value. */
    error?: {
        code: string;
        message: string;
    };
    /** The data point that blocked the report, if one did. */
    blockingId?: string;
    /** True when retrying is pointless until the configuration changes (revoked token). */
    stop?: boolean;
}

/** What one cycle needs; the adapter hands in its own implementations. */
export interface ReporterDeps {
    source: DataPointSource;
    send(payload: ReportPayload): Promise<void>;
    now(): number;
}

export interface ReporterSettings {
    type: DeviceType;
    config: ReadingConfig;
    maxAgeMs: number;
}

/**
 * Reads the configured data points and sends one report. Never throws.
 */
export async function runCycle(settings: ReporterSettings, deps: ReporterDeps): Promise<CycleResult> {
    let payload: ReportPayload;
    try {
        payload = await readDevice(settings.type, deps.source, settings.config, {
            now: deps.now(),
            maxAgeMs: settings.maxAgeMs,
        });
    } catch (err) {
        if (err instanceof DataPointUnavailableError) {
            return { status: STATUS_SENSOR_UNAVAILABLE, blockingId: err.id };
        }
        if (err instanceof WrongUnitError) {
            return {
                status: STATUS_ERROR,
                error: { code: 'WRONG_UNIT', message: err.message },
                blockingId: err.id,
            };
        }
        return { status: STATUS_ERROR, error: { code: 'READ_FAILED', message: (err as Error).message } };
    }

    try {
        await deps.send(payload);
    } catch (err) {
        if (err instanceof InvalidTokenError) {
            return { status: STATUS_ERROR, error: { code: err.code, message: err.message }, stop: true };
        }
        if (err instanceof WabenwattError) {
            return { status: STATUS_ERROR, error: { code: err.code, message: err.message } };
        }
        return { status: STATUS_ERROR, error: { code: 'CANNOT_CONNECT', message: (err as Error).message } };
    }
    return { status: STATUS_OK, payload };
}

/**
 * Problems that keep the adapter from starting; empty when the configuration is complete.
 */
export function configProblems(type: unknown, token: string, config: ReadingConfig): string[] {
    const problems: string[] = [];
    if (!token.trim()) {
        problems.push('no token configured');
    }
    if (!isDeviceType(type)) {
        problems.push(`unknown device type ${JSON.stringify(type)}`);
        return problems;
    }
    if (requiredDataPoints(type, config).some(id => !id.trim())) {
        problems.push(`a data point for the device type "${type}" is missing`);
    }
    return problems;
}

/**
 * Whether a token fits the configured type. A token of another type must not
 * report: its payload would be rejected anyway, and the message here says why.
 */
export function tokenTypeProblem(configured: DeviceType, device: DeviceInfo): string | null {
    if (device.type === configured) {
        return null;
    }
    if (device.type === 'site') {
        return `the token belongs to the site "${device.name}", which cannot report; use the token of a device`;
    }
    return `the token belongs to a ${device.type} ("${device.name}"), but the instance is set up for a ${configured}`;
}
