/*
 * Reports the live power of one wabenwatt device (PV plant, home battery or
 * grid meter) once a minute. One instance per device.
 */

import * as utils from '@iobroker/adapter-core';
import { InvalidTokenError, WabenwattClient, userAgent } from './lib/client';
import { hasCustomSettings } from './lib/custom-settings';
import { LogThrottle } from './lib/log-throttle';
import { isDeviceType, type DeviceType } from './lib/device-types';
import type { DataPoint, DataPointSource, ReadingConfig, ReportPayload } from './lib/readings';
import {
    STATUS_ERROR,
    STATUS_OK,
    configProblems,
    runCycle,
    tokenTypeProblem,
    type CycleResult,
    type Status,
} from './lib/reporter';

const REPORT_INTERVAL_MS = 60_000;
const REVOKED_MESSAGE = 'The token is unknown or was revoked. Enter the current token from wabenwatt.de.';

// The reported value states per device type; when the type changes, the others are
// removed unless the user attached custom settings to them.
const REPORTED_STATES: Readonly<Record<DeviceType, { id: string; name: string; unit: string; role: string }[]>> = {
    pv: [{ id: 'powerW', name: 'Reported PV power', unit: 'W', role: 'value.power' }],
    battery: [
        {
            id: 'batteryPowerW',
            name: 'Reported battery power (positive = discharging)',
            unit: 'W',
            role: 'value.power',
        },
        { id: 'socPercent', name: 'Reported state of charge', unit: '%', role: 'value.battery' },
    ],
    meter: [{ id: 'gridPowerW', name: 'Reported grid power (positive = import)', unit: 'W', role: 'value.power' }],
};

// A source that keeps switching between fresh and stale logs each kind of
// change at most once an hour; the states always show the current condition.
const LOG_WINDOW_MS = 60 * 60_000;

class Wabenwatt extends utils.Adapter {
    private timer: ioBroker.Interval | undefined;
    private running = false;
    private stopped = false;
    private lastStatus: Status | undefined;
    private readonly logThrottle = new LogThrottle(LOG_WINDOW_MS);
    private controllerVersion: string | undefined;

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({ ...options, name: 'wabenwatt' });
        this.on('ready', this.onReady.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    private get marker(): string {
        return `wabenwatt-iobroker/${this.version ?? '0.0.0'}`;
    }

    private createClient(token: string): WabenwattClient {
        return new WabenwattClient({
            token,
            marker: this.marker,
            userAgent: userAgent(this.marker, this.controllerVersion, process.versions.node),
            // Not in the admin UI: only for tests against a local wabenwatt.
            reportUrl: this.config.reportUrl || undefined,
            whoamiUrl: this.config.whoamiUrl || undefined,
        });
    }

    private readingConfig(): ReadingConfig {
        const c = this.config;
        return {
            pvStates: (c.pvStates ?? []).map(row => String(row?.id ?? '').trim()),
            batteryMode: c.batteryMode === 'pair' ? 'pair' : 'signed',
            batteryState: (c.batteryState ?? '').trim(),
            batteryInvert: Boolean(c.batteryInvert),
            batteryChargeState: (c.batteryChargeState ?? '').trim(),
            batteryDischargeState: (c.batteryDischargeState ?? '').trim(),
            socState: (c.socState ?? '').trim(),
            meterMode: c.meterMode === 'pair' ? 'pair' : 'signed',
            gridState: (c.gridState ?? '').trim(),
            gridInvert: Boolean(c.gridInvert),
            gridImportState: (c.gridImportState ?? '').trim(),
            gridExportState: (c.gridExportState ?? '').trim(),
        };
    }

    private async onReady(): Promise<void> {
        await this.setState('info.connection', false, true);
        this.controllerVersion = await this.readControllerVersion();

        const token = (this.config.token ?? '').trim();
        const config = this.readingConfig();
        const type = this.config.deviceType;
        const problems = configProblems(type, token, config);
        if (problems.length > 0 || !isDeviceType(type)) {
            // Inactive until configured: one line, and no report cycle runs.
            await this.fail(
                'CONFIG_INCOMPLETE',
                `Not active until the configuration is complete: ${problems.join('; ')}`,
                'warn',
            );
            return;
        }
        const client = this.createClient(token);

        try {
            const device = await client.whoami();
            await this.setState('info.device', device.name, true);
            const problem = tokenTypeProblem(type, device);
            if (problem) {
                await this.fail('TOKEN_TYPE_MISMATCH', `Not reporting: ${problem}`);
                return;
            }
            this.log.info(`Reporting as ${type} "${device.name}"`);
        } catch (err) {
            if (err instanceof InvalidTokenError) {
                await this.fail(err.code, REVOKED_MESSAGE);
                return;
            }
            // whoami is a convenience; the report itself validates the token.
            this.log.warn(`Could not look up the device: ${(err as Error).message}`);
        }

        await this.ensureReportedStates(type);

        const maxAgeMinutes = Number(this.config.maxAgeMinutes);
        const settings = {
            type,
            config,
            maxAgeMs: Number.isFinite(maxAgeMinutes) && maxAgeMinutes > 0 ? maxAgeMinutes * 60_000 : 0,
        };
        const deps = {
            source: this.dataPointSource(),
            send: (payload: ReportPayload) => client.report(payload),
            now: () => Date.now(),
        };
        const tick = async (): Promise<void> => {
            // A slow request must not overlap the next minute's.
            if (this.running || this.stopped) {
                return;
            }
            this.running = true;
            try {
                await this.apply(await runCycle(settings, deps));
            } catch (err) {
                this.log.error(`Report cycle failed: ${(err as Error).message}`);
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
    private async readControllerVersion(): Promise<string | undefined> {
        try {
            const host = await this.getForeignObjectAsync(`system.host.${this.host}`);
            const version =
                host?.common && 'installedVersion' in host.common ? host.common.installedVersion : undefined;
            return typeof version === 'string' ? version : undefined;
        } catch {
            return undefined;
        }
    }

    private dataPointSource(): DataPointSource {
        return {
            read: async (id: string): Promise<DataPoint | null> => {
                const [obj, state] = await Promise.all([this.getForeignObjectAsync(id), this.getForeignStateAsync(id)]);
                if (!obj || !state) {
                    return null;
                }
                const unit = obj.type === 'state' ? obj.common.unit : undefined;
                return { val: state.val, unit, ts: state.ts, q: state.q ?? 0 };
            },
        };
    }

    private async ensureReportedStates(type: DeviceType): Promise<void> {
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
                if (hasCustomSettings(obj)) {
                    this.log.warn(
                        `Keeping ${this.namespace}.${id}: it has custom settings (e.g. history), but is no longer updated`,
                    );
                    continue;
                }
                await this.delObjectAsync(id);
            }
        }
        for (const state of REPORTED_STATES[type]) {
            await this.extendObject(`reported.${state.id}`, {
                type: 'state',
                common: {
                    name: state.name,
                    type: 'number',
                    role: state.role,
                    unit: state.unit,
                    read: true,
                    write: false,
                },
                native: {},
            });
        }
    }

    private async apply(result: CycleResult): Promise<void> {
        await this.setState('info.status', result.status, true);
        await this.setState('info.blockingDataPoint', result.blockingId ?? '', true);

        if (result.status === STATUS_OK && result.payload) {
            await this.setState('info.lastReport', Date.now(), true);
            // Cleared on success, like the server's own last-error key.
            await this.setState('info.lastError', '', true);
            await this.setState('info.lastErrorMessage', '', true);
            for (const [key, value] of Object.entries(result.payload)) {
                await this.setState(`reported.${key}`, value, true);
            }
            // Last, so whoever watches the connection sees the other states already updated.
            await this.setState('info.connection', true, true);
            if (this.lastStatus !== STATUS_OK) {
                this.logAt('accepted', 'info', 'Report accepted by wabenwatt');
            }
        } else if (result.error) {
            await this.setState('info.connection', false, true);
            await this.setState('info.lastError', result.error.code, true);
            await this.setState('info.lastErrorMessage', result.error.message, true);
            // Warn once per outage; the states carry the ongoing condition.
            const message = `Report failed with ${result.error.code}: ${result.error.message}`;
            if (this.lastStatus === STATUS_ERROR) {
                this.log.debug(message);
            } else {
                this.logAt('failed', 'warn', message);
            }
        } else if (this.lastStatus !== result.status) {
            this.logAt(
                'unavailable',
                'info',
                `Not reporting: ${result.blockingId ?? 'a data point'} has no current value`,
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
    private logAt(kind: string, level: 'info' | 'warn', message: string): void {
        if (this.logThrottle.allow(kind, Date.now())) {
            this.log[level](message);
        } else {
            this.log.debug(message);
        }
    }

    private async fail(code: string, message: string, level: 'warn' | 'error' = 'error'): Promise<void> {
        this.log[level](message);
        this.lastStatus = STATUS_ERROR;
        await this.setState('info.status', STATUS_ERROR, true);
        await this.setState('info.lastError', code, true);
        await this.setState('info.lastErrorMessage', message, true);
    }

    private stopTimer(): void {
        if (this.timer !== undefined) {
            this.clearInterval(this.timer);
            this.timer = undefined;
        }
    }

    /**
     * "Check token" button in the settings: names the device behind a token.
     */
    private async onMessage(obj: ioBroker.Message): Promise<void> {
        if (obj.command !== 'checkToken' || !obj.callback) {
            return;
        }
        const message = (obj.message ?? {}) as { token?: unknown; deviceType?: unknown };
        const token = typeof message.token === 'string' ? message.token.trim() : '';
        const reply = (body: { result?: string; error?: string }): void => {
            this.sendTo(obj.from, obj.command, body, obj.callback);
        };
        if (!token) {
            reply({ error: 'No token entered' });
            return;
        }
        try {
            const device = await this.createClient(token).whoami();
            const problem = isDeviceType(message.deviceType) ? tokenTypeProblem(message.deviceType, device) : null;
            reply(problem ? { error: problem } : { result: `${device.name} (${device.type})` });
        } catch (err) {
            reply({ error: err instanceof InvalidTokenError ? REVOKED_MESSAGE : (err as Error).message });
        }
    }

    private onUnload(callback: () => void): void {
        try {
            this.stopped = true;
            this.stopTimer();
        } finally {
            callback();
        }
    }
}

if (require.main !== module) {
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Wabenwatt(options);
} else {
    (() => new Wabenwatt())();
}
