# Menu Leak Fix

A small GNOME Shell 50 extension that frees destroyed popup menus.

## The problem

GNOME Shell turns most extensions off when the screen locks and on again when it unlocks. Every time, the menus they
destroy stay in memory: the shell connects to them with `connectObject()`, which only cleans up after GObjects, and
`PopupMenu` is not one. A destroyed menu keeps its items, its panel button and often the whole extension alive.

Garbage collection has to walk all of it, on the thread that draws the desktop. The longer the session, the longer the
pauses. On a real desktop with 19 extensions, after 33 hours, the desktop froze for 66 to 133 ms every 10 seconds.

GNOME Shell 50.5 and later fix part of this, and [!4509] is open for the rest. Ubuntu 26.04 ships 50.1, which has all of
it. See [docs/upstream.md](docs/upstream.md).

Objects leaked by one screen lock on GNOME Shell 50.1, measured in a headless shell over 17 locks:

| Extension | Without | With Menu Leak Fix |
|---|---|---|
| Clipboard Indicator, 15 entries | 234 | 5 (a separator it never adds to its menu, its own bug) |
| Vitals | 133 | 0 |
| Space Bar | 106 | 0 |

## What it does

- Half a second after extensions are turned on or off, or the screen is locked or unlocked, it looks through GNOME
  Shell's table of tracked signals. It drops the connections of menus whose actor is already destroyed.
- It does the same once the user has been idle for 10 seconds, for extensions that rebuild their menus while you work.
- It destroys the menus of Quick Settings toggles that no longer exist. Quick Settings never does.

It replaces no GNOME Shell function, so it cannot conflict with other extensions. On a GNOME Shell that has no such leak
it finds nothing and changes nothing. It cannot free what an extension itself holds on to.

It also runs on the lock screen (`unlock-dialog`), because that is when the menus are destroyed. It shows nothing there
and reads no input.

## Install

You need Node.js 22.18 or newer.

```sh
git clone https://github.com/hotamago/menu-leak-fix.git
cd menu-leak-fix
npm ci
npm run install:local
```

Log out and back in, then:

```sh
gnome-extensions enable menu-leak-fix@hotamago.github.io
```

To remove it, disable it and delete `~/.local/share/gnome-shell/extensions/menu-leak-fix@hotamago.github.io`.

## License

GPL-2.0-or-later

[!4509]: https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/4509
