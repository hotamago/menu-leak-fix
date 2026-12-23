// Finds signal connections that keep destroyed menus alive and drops them.
// Pure logic with no GNOME imports, so Node can test it.

/** The part of GNOME Shell's SignalTracker that is read here. */
export interface SignalTracker {
    readonly _map: ReadonlyMap<object, unknown>;
}

export interface SweepTarget {
    /** Every live tracker, by the object that emits the signals. GNOME Shell holds this map forever. */
    readonly trackers: Map<object, SignalTracker>;
    /** True for a menu whose actor is gone. Such a menu can never be shown again. */
    isDeadMenu(object: object): boolean;
    /** GNOME Shell's own disconnectObject(emitter, tracked). */
    disconnect(emitter: object, tracked: object): void;
}

/**
 * Release every destroyed menu, both as the emitter of tracked signals and as the object tracked by another emitter.
 *
 * @returns the number of emitter and tracked pairs that were dropped, and the errors met on the way
 */
export function sweep({trackers, isDeadMenu, disconnect}: SweepTarget): {released: number; errors: unknown[]} {
    // Collect first: disconnecting edits the maps being walked.
    const stale: [emitter: object, tracked: object, emitterIsDead: boolean][] = [];
    for (const [emitter, tracker] of trackers) {
        const emitterIsDead = isDeadMenu(emitter);
        for (const tracked of tracker._map.keys()) {
            if (emitterIsDead || isDeadMenu(tracked))
                stale.push([emitter, tracked, emitterIsDead]);
        }
    }

    const errors: unknown[] = [];
    for (const [emitter, tracked, emitterIsDead] of stale) {
        try {
            disconnect(emitter, tracked);
        } catch (e) {
            // Someone already removed the handlers behind the tracker's back. A dead emitter has nothing left to
            // emit, so its tracker can go as a whole.
            errors.push(e);
            if (emitterIsDead)
                trackers.delete(emitter);
        }
    }
    return {released: stale.length, errors};
}
