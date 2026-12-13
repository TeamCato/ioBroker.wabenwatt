/**
 * Keeps a flapping source from filling the ioBroker log: a source that is
 * fresh one minute and stale the next would otherwise log every change.
 * Each kind of message is logged at its own level at most once per window;
 * repeats inside the window go to debug.
 */
export class LogThrottle {
    private readonly lastLogged = new Map<string, number>();

    constructor(private readonly windowMs: number) {}

    /** Whether a message of this kind may be logged at its own level now. */
    allow(kind: string, now: number): boolean {
        const last = this.lastLogged.get(kind);
        if (last !== undefined && now - last < this.windowMs) {
            return false;
        }
        this.lastLogged.set(kind, now);
        return true;
    }
}
