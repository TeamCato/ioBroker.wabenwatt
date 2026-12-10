import { expect } from 'chai';
import {
    DataPointUnavailableError,
    WrongUnitError,
    readDevice,
    requiredDataPoints,
    type DataPoint,
    type DataPointSource,
    type ReadingConfig,
} from './readings';

const NOW = 1_800_000_000_000;
const OPTS = { now: NOW, maxAgeMs: 15 * 60_000 };

function source(points: Record<string, Partial<DataPoint> | null>): DataPointSource {
    return {
        read: async id => {
            const p = points[id];
            if (p === undefined || p === null) {
                return null;
            }
            return { val: null, unit: 'W', ts: NOW, q: 0, ...p };
        },
    };
}

function config(overrides: Partial<ReadingConfig> = {}): ReadingConfig {
    return {
        pvStates: [],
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
        ...overrides,
    };
}

describe('readDevice: PV plant', () => {
    it('adds up several data points and converts kW', async () => {
        const src = source({ a: { val: 1.2, unit: 'kW' }, b: { val: 300.4 } });
        expect(await readDevice('pv', src, config({ pvStates: ['a', 'b'] }), OPTS)).to.deep.equal({ powerW: 1500 });
    });

    it('takes a value without unit as watts and parses numeric strings', async () => {
        const src = source({ a: { val: '412.6', unit: undefined } });
        expect(await readDevice('pv', src, config({ pvStates: ['a'] }), OPTS)).to.deep.equal({ powerW: 413 });
    });

    it('clamps standby draw at night to 0', async () => {
        const src = source({ a: { val: -3 } });
        expect(await readDevice('pv', src, config({ pvStates: ['a'] }), OPTS)).to.deep.equal({ powerW: 0 });
    });

    it('sends nothing when one of several data points is missing', async () => {
        const src = source({ a: { val: 500 } });
        await expect(readDevice('pv', src, config({ pvStates: ['a', 'b'] }), OPTS)).to.be.rejectedWith(
            DataPointUnavailableError,
        );
    });

    it('rejects an energy data point', async () => {
        const src = source({ a: { val: 12, unit: 'kWh' } });
        await expect(readDevice('pv', src, config({ pvStates: ['a'] }), OPTS)).to.be.rejectedWith(WrongUnitError);
    });

    it('treats null, bad quality and old values as unavailable', async () => {
        for (const [point, reason] of [
            [{ val: null }, 'missing'],
            [{ val: 100, q: 0x42 }, 'bad-quality'],
            [{ val: 100, ts: NOW - 16 * 60_000 }, 'too-old'],
            [{ val: 'abc' }, 'not-numeric'],
        ] as const) {
            const err = await readDevice('pv', source({ a: point }), config({ pvStates: ['a'] }), OPTS).catch(
                (e: unknown) => e,
            );
            expect(err).to.be.instanceOf(DataPointUnavailableError);
            expect((err as DataPointUnavailableError).reason).to.equal(reason);
        }
    });

    it('reports a constant 0 at night when the age check is off', async () => {
        const src = source({ a: { val: 0, ts: NOW - 6 * 3_600_000 } });
        expect(await readDevice('pv', src, config({ pvStates: ['a'] }), { now: NOW, maxAgeMs: 0 })).to.deep.equal({
            powerW: 0,
        });
    });
});

describe('readDevice: home battery', () => {
    it('reads one signed data point and inverts it on request', async () => {
        const src = source({ p: { val: 800 } });
        expect(await readDevice('battery', src, config({ batteryState: 'p' }), OPTS)).to.deep.equal({
            batteryPowerW: 800,
        });
        expect(
            await readDevice('battery', src, config({ batteryState: 'p', batteryInvert: true }), OPTS),
        ).to.deep.equal({ batteryPowerW: -800 });
    });

    it('combines charge and discharge by absolute value', async () => {
        const src = source({ c: { val: -1200 }, d: { val: 0 } });
        const cfg = config({ batteryMode: 'pair', batteryChargeState: 'c', batteryDischargeState: 'd' });
        expect(await readDevice('battery', src, cfg, OPTS)).to.deep.equal({ batteryPowerW: -1200 });
    });

    it('adds the state of charge, clamped to 0-100', async () => {
        const src = source({ p: { val: 0 }, s: { val: 100.4, unit: '%' } });
        expect(await readDevice('battery', src, config({ batteryState: 'p', socState: 's' }), OPTS)).to.deep.equal({
            batteryPowerW: 0,
            socPercent: 100,
        });
    });

    it('rejects a state of charge without percent unit', async () => {
        const src = source({ p: { val: 0 }, s: { val: 5, unit: 'kWh' } });
        await expect(readDevice('battery', src, config({ batteryState: 'p', socState: 's' }), OPTS)).to.be.rejectedWith(
            WrongUnitError,
        );
    });
});

describe('readDevice: grid meter', () => {
    it('keeps negative values: that is the export', async () => {
        const src = source({ g: { val: -2.3, unit: 'kW' } });
        expect(await readDevice('meter', src, config({ gridState: 'g' }), OPTS)).to.deep.equal({ gridPowerW: -2300 });
    });

    it('inverts on request', async () => {
        const src = source({ g: { val: 500 } });
        expect(await readDevice('meter', src, config({ gridState: 'g', gridInvert: true }), OPTS)).to.deep.equal({
            gridPowerW: -500,
        });
    });

    it('subtracts export from import', async () => {
        const src = source({ i: { val: 100 }, e: { val: 900 } });
        const cfg = config({ meterMode: 'pair', gridImportState: 'i', gridExportState: 'e' });
        expect(await readDevice('meter', src, cfg, OPTS)).to.deep.equal({ gridPowerW: -800 });
    });
});

describe('requiredDataPoints', () => {
    it('names the data points of the chosen form only', () => {
        expect(requiredDataPoints('pv', config())).to.deep.equal(['']);
        expect(requiredDataPoints('battery', config({ batteryMode: 'pair' }))).to.have.length(2);
        expect(requiredDataPoints('meter', config({ gridState: 'g' }))).to.deep.equal(['g']);
    });
});
