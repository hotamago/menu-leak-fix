import assert from 'node:assert/strict';
import {test} from 'node:test';

import {sweep, type SignalTracker} from '../src/sweep.ts';

// Same bookkeeping as GNOME Shell's signalTracker.js: a global map of emitters, each with the objects it tracks.
class Fake {
    readonly trackers = new Map<object, {_map: Map<object, unknown>}>();
    readonly dead = new Set<object>();
    calls = 0;

    connect(emitter: object, tracked: object): void {
        const tracker = this.trackers.get(emitter) ?? {_map: new Map<object, unknown>()};
        tracker._map.set(tracked, {});
        this.trackers.set(emitter, tracker);
    }

    disconnect(emitter: object, tracked: object): void {
        this.calls++;
        const tracker = this.trackers.get(emitter);
        tracker?._map.delete(tracked);
        if (tracker?._map.size === 0)
            this.trackers.delete(emitter);
    }

    sweep(disconnect = this.disconnect.bind(this)): ReturnType<typeof sweep> {
        return sweep({
            trackers: this.trackers as Map<object, SignalTracker>,
            isDeadMenu: object => this.dead.has(object),
            disconnect,
        });
    }

    holds(object: object): boolean {
        return this.trackers.has(object) || [...this.trackers.values()].some(t => t._map.has(object));
    }
}

test('a destroyed menu that the panel listens to is released', () => {
    const shell = new Fake(), panel = {}, menu = {};
    shell.connect(menu, panel);
    shell.dead.add(menu);
    assert.equal(shell.sweep().released, 1);
    assert.equal(shell.holds(menu), false);
});

test('a destroyed section is released from the parent menu and the session mode that outlive it', () => {
    const shell = new Fake(), parent = {}, section = {}, sessionMode = {}, other = {};
    shell.connect(section, parent);
    shell.connect(parent, section);
    shell.connect(parent, other);
    shell.connect(sessionMode, section);
    shell.connect(sessionMode, parent);
    shell.dead.add(section);
    assert.equal(shell.sweep().released, 3);
    assert.equal(shell.holds(section), false);
    assert.deepEqual([...shell.trackers.get(parent)!._map.keys()], [other]);
    assert.deepEqual([...shell.trackers.get(sessionMode)!._map.keys()], [parent]);
});

test('live menus are left alone, and a second sweep finds nothing', () => {
    const shell = new Fake(), panel = {}, live = {}, gone = {};
    shell.connect(live, panel);
    shell.connect(gone, panel);
    shell.dead.add(gone);
    shell.sweep();
    assert.equal(shell.holds(live), true);
    shell.calls = 0;
    assert.deepEqual(shell.sweep(), {released: 0, errors: []});
    assert.equal(shell.calls, 0);
});

test('one connection that cannot be dropped does not stop the others', () => {
    const shell = new Fake(), panel = {}, broken = {}, menu = {}, sessionMode = {};
    shell.connect(broken, panel);
    shell.connect(menu, panel);
    shell.connect(sessionMode, broken);
    shell.dead.add(broken).add(menu);
    const result = shell.sweep((emitter, tracked) => {
        if (emitter === broken)
            throw new Error('no signal connection 3 found');
        shell.disconnect(emitter, tracked);
    });
    assert.equal(result.errors.length, 1);
    assert.equal(shell.holds(broken), false);
    assert.equal(shell.holds(menu), false);
});
