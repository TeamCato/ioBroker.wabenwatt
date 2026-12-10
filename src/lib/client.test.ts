import { expect } from 'chai';
import { InvalidTokenError, WabenwattClient, WabenwattError, parseWhoami, userAgent, type FetchFn } from './client';

interface Call {
    url: string;
    init: RequestInit;
}

function fakeFetch(status: number, body?: unknown): { fetch: FetchFn; calls: Call[] } {
    const calls: Call[] = [];
    return {
        calls,
        fetch: async (url, init) => {
            calls.push({ url, init });
            return new Response(body === undefined ? null : JSON.stringify(body), { status });
        },
    };
}

describe('WabenwattClient.report', () => {
    it('posts the payload with token and client marker', async () => {
        const { fetch, calls } = fakeFetch(204);
        await new WabenwattClient({ token: 'tok', marker: 'wabenwatt-iobroker/0.1.0', fetch }).report({ powerW: 5 });
        expect(calls[0].url).to.equal('https://reports.wabenwatt.de/v1');
        const headers = calls[0].init.headers as Record<string, string>;
        expect(headers.Authorization).to.equal('Bearer tok');
        expect(headers['X-Wabenwatt-Client']).to.equal('wabenwatt-iobroker/0.1.0');
        expect(headers['Content-Type']).to.equal('application/json');
        expect(headers['User-Agent']).to.equal('wabenwatt-iobroker/0.1.0');
        expect(calls[0].init.body).to.equal('{"powerW":5}');
    });

    it('turns 401 into InvalidTokenError', async () => {
        const { fetch } = fakeFetch(401, { error: { code: 'PLANT_TOKEN_INVALID', message: 'x' } });
        await expect(new WabenwattClient({ token: 't', marker: 'm', fetch }).report({ powerW: 1 })).to.be.rejectedWith(
            InvalidTokenError,
        );
    });

    it('reads code and message from the error envelope', async () => {
        const { fetch } = fakeFetch(422, { error: { code: 'REPORT_NIGHT_POWER', message: 'night' } });
        const err = await new WabenwattClient({ token: 't', marker: 'm', fetch })
            .report({ powerW: 1 })
            .catch((e: unknown) => e);
        expect(err).to.be.instanceOf(WabenwattError);
        expect((err as WabenwattError).code).to.equal('REPORT_NIGHT_POWER');
        expect((err as WabenwattError).message).to.equal('night');
    });

    it('maps 429 and network failures to retryable codes', async () => {
        const limited = await new WabenwattClient({ token: 't', marker: 'm', fetch: fakeFetch(429).fetch })
            .report({ powerW: 1 })
            .catch((e: WabenwattError) => e.code);
        expect(limited).to.equal('RATE_LIMITED');
        const down = await new WabenwattClient({
            token: 't',
            marker: 'm',
            fetch: () => Promise.reject(new Error('ECONNREFUSED')),
        })
            .report({ powerW: 1 })
            .catch((e: WabenwattError) => e.code);
        expect(down).to.equal('CANNOT_CONNECT');
    });
});

describe('parseWhoami', () => {
    // The API calls a PV plant "plant"; the adapter calls it "pv". This test
    // pins the translation (Home Assistant integration v0.3.1 lesson).
    it('translates the API vocabulary into the adapter types', () => {
        expect(parseWhoami({ deviceType: 'plant', plantId: 'p1', name: 'Balkon' })).to.deep.equal({
            type: 'pv',
            id: 'p1',
            name: 'Balkon',
        });
        expect(parseWhoami({ deviceType: 'battery', batteryId: 'b1', name: 'Akku' }).type).to.equal('battery');
        expect(parseWhoami({ deviceType: 'meter', meterId: 'm1', name: 'Zähler' }).type).to.equal('meter');
        expect(parseWhoami({ deviceType: 'site', name: 'Zuhause' }).type).to.equal('site');
    });

    it('treats a missing deviceType as a plant (older API)', () => {
        expect(parseWhoami({ plantId: 'p1', name: 'Dach' }).type).to.equal('pv');
    });

    it('rejects unknown types and malformed bodies', () => {
        expect(() => parseWhoami({ deviceType: 'wallbox', name: 'x' })).to.throw(WabenwattError);
        expect(() => parseWhoami({ deviceType: 'plant', name: 'x' })).to.throw(WabenwattError);
        expect(() => parseWhoami('nope')).to.throw(WabenwattError);
    });
});

describe('userAgent', () => {
    it('starts with the marker and names the host', () => {
        expect(userAgent('wabenwatt-iobroker/0.1.0', '7.2.5', '22.12.0')).to.equal(
            'wabenwatt-iobroker/0.1.0 (ioBroker js-controller/7.2.5; node/22.12.0)',
        );
        expect(userAgent('wabenwatt-iobroker/0.1.0', undefined, '22.12.0')).to.equal(
            'wabenwatt-iobroker/0.1.0 (ioBroker; node/22.12.0)',
        );
    });
});
