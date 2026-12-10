import { DEVICE_TYPE_BY_API_VALUE, ID_FIELD_BY_TYPE, type DeviceType } from './device-types';
import type { ReportPayload } from './readings';

export const REPORT_URL = 'https://reports.wabenwatt.de/v1';
// Setup lookups go to the general API host, not the ingest host (docs/04-reporting.md).
export const WHOAMI_URL = 'https://api.wabenwatt.de/api/v1/report/whoami';
export const CLIENT_HEADER = 'X-Wabenwatt-Client';
const REQUEST_TIMEOUT_MS = 15_000;

/** Base class for everything the API or the network can answer with. */
export class WabenwattError extends Error {
    public constructor(
        public readonly code: string,
        message: string,
    ) {
        super(message);
        this.name = 'WabenwattError';
    }
}

/** 401: the device token is unknown or revoked. */
export class InvalidTokenError extends WabenwattError {
    public constructor() {
        super('PLANT_TOKEN_INVALID', 'device token unknown or revoked');
        this.name = 'InvalidTokenError';
    }
}

export interface DeviceInfo {
    /** Already in the adapter's vocabulary; 'site' tokens cannot report. */
    type: DeviceType | 'site';
    id: string;
    name: string;
}

/**
 * "wabenwatt-iobroker/0.1.0 (ioBroker js-controller/7.2.5; node/22.12.0)": our
 * marker first, so the platform recognises the adapter from the User-Agent
 * alone, then what it runs on.
 */
export function userAgent(marker: string, controllerVersion: string | undefined, nodeVersion: string): string {
    const host = [
        controllerVersion ? `ioBroker js-controller/${controllerVersion}` : 'ioBroker',
        `node/${nodeVersion}`,
    ];
    return `${marker} (${host.join('; ')})`;
}

export type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export interface ClientOptions {
    token: string;
    /** Sent as X-Wabenwatt-Client, e.g. "wabenwatt-iobroker/0.1.0". */
    marker: string;
    /** Sent as User-Agent; defaults to the marker. */
    userAgent?: string;
    fetch?: FetchFn;
    reportUrl?: string;
    whoamiUrl?: string;
}

export class WabenwattClient {
    private readonly fetchFn: FetchFn;
    private readonly reportUrl: string;
    private readonly whoamiUrl: string;

    public constructor(private readonly options: ClientOptions) {
        this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
        this.reportUrl = options.reportUrl ?? REPORT_URL;
        this.whoamiUrl = options.whoamiUrl ?? WHOAMI_URL;
    }

    private get headers(): Record<string, string> {
        return {
            Authorization: `Bearer ${this.options.token}`,
            [CLIENT_HEADER]: this.options.marker,
            'User-Agent': this.options.userAgent ?? this.options.marker,
        };
    }

    /**
     * Sends one report; the API answers 204 without body on success.
     */
    public async report(payload: ReportPayload): Promise<void> {
        const response = await this.request(this.reportUrl, {
            method: 'POST',
            headers: { ...this.headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (response.status === 204 || response.status === 200) {
            return;
        }
        throw await errorFrom(response);
    }

    /** The device this token reports for. */
    public async whoami(): Promise<DeviceInfo> {
        const response = await this.request(this.whoamiUrl, { method: 'GET', headers: this.headers });
        if (response.status !== 200) {
            throw await errorFrom(response);
        }
        let body: unknown;
        try {
            body = await response.json();
        } catch {
            throw new WabenwattError('CANNOT_CONNECT', 'malformed whoami response');
        }
        return parseWhoami(body);
    }

    private async request(url: string, init: RequestInit): Promise<Response> {
        try {
            return await this.fetchFn(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        } catch (err) {
            throw new WabenwattError('CANNOT_CONNECT', (err as Error).message || 'network error');
        }
    }
}

export function parseWhoami(body: unknown): DeviceInfo {
    if (typeof body !== 'object' || body === null) {
        throw new WabenwattError('CANNOT_CONNECT', 'malformed whoami response');
    }
    const record = body as Record<string, unknown>;
    // An API from before batteries existed answers without deviceType: a plant.
    const apiValue = typeof record.deviceType === 'string' && record.deviceType ? record.deviceType : 'plant';
    const type = DEVICE_TYPE_BY_API_VALUE[apiValue];
    if (type === undefined) {
        // Guessing would put the wrong data points on a device we cannot name.
        throw new WabenwattError('UNKNOWN_DEVICE_TYPE', `unknown device type ${JSON.stringify(apiValue)}`);
    }
    const id = record[ID_FIELD_BY_TYPE[type]];
    if (typeof record.name !== 'string' || (type !== 'site' && typeof id !== 'string')) {
        throw new WabenwattError('CANNOT_CONNECT', 'malformed whoami response');
    }
    return { type, id: typeof id === 'string' ? id : '', name: record.name };
}

async function errorFrom(response: Response): Promise<WabenwattError> {
    if (response.status === 401) {
        return new InvalidTokenError();
    }
    if (response.status === 429) {
        return new WabenwattError('RATE_LIMITED', 'too many requests');
    }
    let code = 'UNKNOWN';
    let message = '';
    try {
        const body = (await response.json()) as { error?: { code?: unknown; message?: unknown } };
        if (body && typeof body.error === 'object' && body.error) {
            if (typeof body.error.code === 'string') {
                code = body.error.code;
            }
            if (typeof body.error.message === 'string') {
                message = body.error.message;
            }
        }
    } catch {
        // Any body is tolerated; the status alone is reported then.
    }
    if (response.status >= 500) {
        return new WabenwattError('CANNOT_CONNECT', `unexpected status ${response.status} ${code}`);
    }
    return new WabenwattError(code, message || `status ${response.status}`);
}
