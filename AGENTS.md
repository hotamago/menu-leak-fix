# AGENTS.md: working on Menu Leak Fix

The code runs inside `gnome-shell`. An error here hurts the whole desktop, so keep it small and let it fail quietly.

| Path | What it is |
|---|---|
| `src/sweep.ts` | Which connections to drop. Pure logic, tested with Node |
| `src/extension.ts` | When to sweep, and everything that touches GNOME Shell |
| `data/metadata.json` | Extension metadata |
| `docs/upstream.md` | State of the bug in GNOME Shell, and the texts to send upstream |

```sh
npm ci
npm run ci     # types, unit tests, build into dist/
npm run pack   # zip for extensions.gnome.org
```

## Decisions

- **No monkey patching.** Wrapping `PopupMenuBase.prototype.destroy` was tried first. GNOME Shell disables and
  re-enables every extension that was enabled after the one it disables, this one included. The patch is off at exactly
  the moment the other extension destroys its menus. A sweep afterwards does not care about the order.
- **A menu is dead when its actor is disposed.** This also covers sections that lost their actor with the parent and never
  got a `destroy()` call. GJS shows it only in `toString()`; if that text ever changes, the sweep finds nothing.
- **Private API** (`debugGetSignalTrackers()`, `SignalTracker._map`, `QuickSettingsMenu._overlay`): check that it exists,
  and stop on the first surprise.
- Do not use `connectObject()` here.
- Destroying an orphaned toggle menu makes Blur my Shell log two "no handler with id" warnings per lock. They come from
  its own cleanup and are harmless.
- Add a GNOME Shell version to `metadata.json` only after measuring on it.
