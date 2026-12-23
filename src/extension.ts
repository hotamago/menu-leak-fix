import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
// Namespace imports: a name that a later GNOME Shell drops becomes undefined instead of breaking the extension.
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SignalTracking from 'resource:///org/gnome/shell/misc/signalTracker.js';

import {sweep, type SignalTracker} from './sweep.ts';

/** Locking disables extensions one by one. One sweep after the burst is enough. */
const SETTLE_MS = 500;
/** Menus rebuilt while the session is unlocked are swept once the user pauses, so a sweep never costs a frame. */
const USER_IDLE_MS = 10_000;

interface Menu {
    actor?: GObject.Object | null;
    sourceActor?: GObject.Object | null;
    destroy(): void;
}

const {debugGetSignalTrackers, disconnectObject} = SignalTracking as unknown as {
    debugGetSignalTrackers?: () => Map<object, SignalTracker>;
    disconnectObject?: (emitter: object, tracked: object) => void;
};
const {PopupMenuBase, PopupDummyMenu} = PopupMenu as unknown as Record<string, (new () => Menu) | undefined>;

/** GJS has no public test for a destroyed wrapper, but its toString() tells, and without logging a warning. */
function isDisposed(object: GObject.Object): boolean {
    return /^\[object \((?:DISPOSED|FINALIZED)\)/.test(GObject.Object.prototype.toString.call(object));
}

function isMenu(object: unknown): object is Menu {
    return Boolean(PopupMenuBase && object instanceof PopupMenuBase) ||
        Boolean(PopupDummyMenu && object instanceof PopupDummyMenu);
}

export default class MenuLeakFix extends Extension {
    private _sweepId = 0;
    private _idleWatchId = 0;
    private _stateId = 0;
    private _modeId = 0;

    override enable(): void {
        if (!debugGetSignalTrackers || !disconnectObject || !PopupMenuBase) {
            console.warn(`[${this.uuid}] this GNOME Shell has no signal trackers to inspect, nothing to do`);
            return;
        }
        // connectObject() is not used on purpose: it is what leaks.
        this._stateId = Main.extensionManager.connect('extension-state-changed', () => this._scheduleSweep());
        this._modeId = Main.sessionMode.connect('updated', () => this._scheduleSweep());
        this._idleWatchId = global.backend.get_core_idle_monitor().add_idle_watch(USER_IDLE_MS, () => this._sweep());
        // GNOME Shell turns this extension off and on again whenever one enabled before it is disabled, and menus are
        // destroyed in between. Sweeping after every enable() catches those.
        this._scheduleSweep();
    }

    override disable(): void {
        if (this._sweepId)
            GLib.source_remove(this._sweepId);
        if (this._idleWatchId)
            global.backend.get_core_idle_monitor().remove_watch(this._idleWatchId);
        if (this._stateId)
            Main.extensionManager.disconnect(this._stateId);
        if (this._modeId)
            Main.sessionMode.disconnect(this._modeId);
        this._sweepId = this._idleWatchId = this._stateId = this._modeId = 0;
    }

    private _scheduleSweep(): void {
        this._sweepId ||= GLib.timeout_add(GLib.PRIORITY_LOW, SETTLE_MS, () => {
            this._sweepId = 0;
            this._sweep();
            return GLib.SOURCE_REMOVE;
        });
    }

    private _sweep(): void {
        try {
            const errors = this._destroyOrphanedToggleMenus();
            const result = sweep({
                trackers: debugGetSignalTrackers!(),
                isDeadMenu: object => isMenu(object) && Boolean(object.actor) && isDisposed(object.actor!),
                disconnect: disconnectObject!,
            });
            errors.push(...result.errors);
            if (result.released)
                console.debug(`[${this.uuid}] released ${result.released} connections of destroyed menus`);
            if (errors.length)
                console.warn(`[${this.uuid}] ${errors.length} errors while releasing menus, first: ${errors[0]}`);
        } catch (e) {
            // GNOME Shell changed its internals: leave everything alone rather than fail over and over.
            this.disable();
            console.warn(`[${this.uuid}] stopped: ${e}`);
        }
    }

    /**
     * Quick Settings puts the menu of a toggle in its own overlay and never destroys it. An extension that destroys
     * only its toggle leaves the menu there, unreachable, after every lock.
     */
    private _destroyOrphanedToggleMenus(): unknown[] {
        const errors: unknown[] = [];
        const quickSettings = Main.panel.statusArea.quickSettings as unknown as
            {menu?: {_overlay?: {get_children(): {_delegate?: unknown}[]}}} | undefined;
        for (const {_delegate: menu} of quickSettings?.menu?._overlay?.get_children() ?? []) {
            if (!isMenu(menu) || !menu.sourceActor || !isDisposed(menu.sourceActor))
                continue;
            try {
                menu.destroy();
            } catch (e) {
                errors.push(e);
            }
        }
        return errors;
    }
}
