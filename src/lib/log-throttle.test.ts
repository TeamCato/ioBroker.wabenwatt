import { expect } from 'chai';
import { LogThrottle } from './log-throttle';

describe('LogThrottle', () => {
    it('allows a kind once per window', () => {
        const throttle = new LogThrottle(60_000);
        expect(throttle.allow('unavailable', 0)).to.equal(true);
        expect(throttle.allow('unavailable', 30_000)).to.equal(false);
        expect(throttle.allow('unavailable', 59_999)).to.equal(false);
        expect(throttle.allow('unavailable', 60_000)).to.equal(true);
    });

    it('counts each kind on its own', () => {
        const throttle = new LogThrottle(60_000);
        expect(throttle.allow('unavailable', 0)).to.equal(true);
        expect(throttle.allow('accepted', 1)).to.equal(true);
        expect(throttle.allow('accepted', 2)).to.equal(false);
    });
});
