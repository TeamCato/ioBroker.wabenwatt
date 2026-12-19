import { expect } from 'chai';
import { hasCustomSettings } from './custom-settings';

function state(custom?: unknown): ioBroker.Object {
    return {
        _id: 'wabenwatt.0.reported.powerW',
        type: 'state',
        common: { name: 'x', type: 'number', role: 'value.power', read: true, write: false, custom },
        native: {},
    } as ioBroker.Object;
}

describe('hasCustomSettings', () => {
    it('finds settings of another adapter', () => {
        expect(hasCustomSettings(state({ 'history.0': { enabled: true } }))).to.equal(true);
    });

    it('is false without or with emptied settings', () => {
        expect(hasCustomSettings(state())).to.equal(false);
        expect(hasCustomSettings(state({}))).to.equal(false);
        expect(hasCustomSettings(state({ 'history.0': null }))).to.equal(false);
    });
});
