import { expect } from 'chai';
import { InvalidTokenError, WabenwattError } from './client';
import type { DataPointSource, ReadingConfig, ReportPayload } from './readings';
import { configProblems, runCycle, tokenTypeProblem } from './reporter';

const NOW = 1_800_000_000_000;

const pvConfig: ReadingConfig = {
    pvStates: ['pv.0'],
    batteryMode: 'signed',
    batteryState: '',
    batteryInvert: false,
    batteryChargeState: '',
    batteryDischargeState: '',
    socState: '',
    meterMode: 'signed',
    gridState: '',
    gridInvert: false,
    gridImportState: '',
    gridExportState: '',
};

function src(val: unknown, unit = 'W'): DataPointSource {
    return { read: async () => ({ val, unit, ts: NOW, q: 0 }) };
}

describe('runCycle', () => {
    const settings = { type: 'pv' as const, config: pvConfig, maxAgeMs: 0 };

    it('sends the reading and reports ok', async () => {
        const sent: ReportPayload[] = [];
        const result = await runCycle(settings, {
            source: src(250),
            send: async p => {
                sent.push(p);
            },
            now: () => NOW,
        });
        expect(result).to.deep.equal({ status: 'ok', payload: { powerW: 250 } });
        expect(sent).to.deep.equal([{ powerW: 250 }]);
    });

    it('sends nothing while a data point has no value', async () => {
        let sent = false;
        const result = await runCycle(settings, {
            source: src(null),
            send: async () => {
                sent = true;
            },
            now: () => NOW,
        });
        expect(result.status).to.equal('sensor_unavailable');
        expect(result.blockingId).to.equal('pv.0');
        expect(sent).to.equal(false);
    });

    it('stops for good on a revoked token only', async () => {
        const revoked = await runCycle(settings, {
            source: src(1),
            send: () => Promise.reject(new InvalidTokenError()),
            now: () => NOW,
        });
        expect(revoked.stop).to.equal(true);
        const limited = await runCycle(settings, {
            source: src(1),
            send: () => Promise.reject(new WabenwattError('RATE_LIMITED', 'too many requests')),
            now: () => NOW,
        });
        expect(limited).to.deep.include({
            status: 'error',
            error: { code: 'RATE_LIMITED', message: 'too many requests' },
        });
        expect(limited.stop).to.equal(undefined);
    });

    it('reports a wrong unit as an error with the data point', async () => {
        const result = await runCycle(settings, { source: src(3, 'kWh'), send: async () => {}, now: () => NOW });
        expect(result.status).to.equal('error');
        expect(result.error?.code).to.equal('WRONG_UNIT');
        expect(result.blockingId).to.equal('pv.0');
    });
});

describe('configProblems', () => {
    it('names a missing token and a missing data point', () => {
        expect(configProblems('pv', '', { ...pvConfig, pvStates: [] })).to.have.length(2);
        expect(configProblems('pv', 'tok', pvConfig)).to.deep.equal([]);
        expect(configProblems('wallbox', 'tok', pvConfig)).to.have.length(1);
    });
});

describe('tokenTypeProblem', () => {
    it('accepts the matching type and explains a mismatch', () => {
        expect(tokenTypeProblem('pv', { type: 'pv', id: '1', name: 'Dach' })).to.equal(null);
        expect(tokenTypeProblem('pv', { type: 'battery', id: '1', name: 'Akku' })).to.contain('battery');
        expect(tokenTypeProblem('meter', { type: 'site', id: '', name: 'Zuhause' })).to.contain('site');
    });
});
