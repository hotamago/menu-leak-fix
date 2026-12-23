# State of the bug in GNOME Shell

Checked on 2026-12-23 against `main` (119761e5), the `gnome-50` branch, and the sources inside Ubuntu's 50.1-0ubuntu1.5.

| Where | What stays in memory | `main` | 50.x |
|---|---|---|---|
| `popupMenu.js`, `addMenuItem()` with a section | The section and its parent menu | Fixed, [!4398] | 50.5 |
| `popupMenu.js`, `addMenuItem()` with a submenu | Every submenu | Fixed, [!4426] | 50.5 |
| `popupMenu.js`, a section inside another actor | The section, because only its actor is destroyed | Fixed, [!4444] | 50.6 |
| `panel.js`, `_onMenuSet()` | The menu and button of every panel indicator | Open: issue [#9163], [!4509] | Not fixed in 50.7 |
| `quickSettings.js`, `_completeAddItem()` | The menu of a destroyed toggle, still in the overlay | Open: [#9600] | Not fixed in 50.7 |

Sent on 2026-12-23:

- the comment below on [!4509]
- the Quick Settings report, as [#9600]

The Launchpad request in section 3 has not been sent. The 5 objects that Clipboard Indicator still leaks are a separator that
it creates but never adds to its menu, so that part is its own bug.

## 1. Comment for !4509 (or #9163)

> I can confirm this on GNOME Shell 50.1 (Ubuntu 26.04), with numbers.
>
> With 19 extensions, a session that had been up for 33 hours stalled for 66 to 133 ms every 10 seconds. The stalls are
> major GCs on the main thread. The heap held 1998 `PopupSubMenuMenuItem`s of destroyed menus.
>
> In a headless shell, pushing and popping the `unlock-dialog` session mode 17 times and comparing `dumpHeap()` output
> with a shell without extensions gives this many objects leaked per lock, over all classes that keep growing:
>
> | Extension | Leaked per lock | Of these | After dropping the trackers of destroyed menus |
> |---|---|---|---|
> | clipboard-indicator, 15 entries | 234 | 76 `St.Button`, 15 `ClipboardEntry` | 5 |
> | Vitals | 133 | 30 `St.Icon`, 10 `PopupSubMenu` | 0 |
> | space-bar | 106 | 59 `SettingsSubject`, 9 `Gio.Settings` | 0 |
>
> The submenu and section parts are fixed in 50.5 and 50.6. The one in `Panel._onMenuSet()` is still in 50.7, and it alone
> keeps the whole indicator alive. Would you consider this merge request for `gnome-50` too?

## 2. New issue: Quick Settings keeps the menu of a destroyed toggle

> **Affected version:** 50.1, and `main` at 119761e5 by reading the code.
>
> `QuickSettingsMenu._completeAddItem()` moves `item.menu.actor` into its own overlay. When the item is destroyed, nothing
> destroys that menu. It stays in the overlay, connected to `Main.sessionMode`, and can never be opened again.
>
> The usual teardown in extensions is `indicator.quickSettingsItems.forEach(item => item.destroy())`. So an extension with a
> `QuickMenuToggle` leaks one menu, and through it the whole extension, on every screen lock.
>
> **Steps:** enable an extension that has a `QuickMenuToggle` and tears down as above. Lock and unlock a few times. In Looking
> Glass, `Main.panel.statusArea.quickSettings.menu._overlay.get_n_children()` grows by one each time.
>
> **Possible fix:**
>
> ```diff
> --- a/js/ui/quickSettings.js
> +++ b/js/ui/quickSettings.js
> @@ _completeAddItem(item, colSpan) {
>          if (item.menu) {
> -            this._overlay.add_child(item.menu.actor);
> +            const {menu} = item;
> +            this._overlay.add_child(menu.actor);
>
> -            item.menu.connect('open-state-changed', (m, isOpen) => {
> +            // The menu is not a child of the item, so it has to follow it explicitly
> +            const destroyId = item.connect('destroy', () => menu.destroy());
> +            menu.connect('destroy', () => item.disconnect(destroyId));
> +
> +            menu.connect('open-state-changed', (m, isOpen) => {
>                  this._setDimmed(isOpen);
> -                this._activeMenu = isOpen ? item.menu : null;
> +                this._activeMenu = isOpen ? menu : null;
>              });
>          }
> ```
>
> I tried this patch on 50.1 with `G_RESOURCE_OVERLAYS` and six locks. The overlay had 14 children before. Without the patch
> it had 20 after, with the patch 14. Extensions that already destroy the menu before the item keep working. The ones that
> destroy the item first and the menu second still work too, but log "already disposed" warnings, because the menu is
> destroyed twice.

## 3. Launchpad bug for Ubuntu's `gnome-shell`

> **Title:** Please update gnome-shell to 50.7: destroyed menus leak on every screen lock, desktop stalls grow over time
>
> Ubuntu 26.04 ships 50.1. Every time the screen locks, the shell disables extensions and keeps their destroyed menus in
> memory. JavaScript garbage collection runs on the main thread and has to walk them, so the desktop stalls longer the
> longer the session lasts: 66 to 133 ms every 10 seconds after 33 hours with 19 extensions.
>
> Upstream fixed most of it in 50.5 and 50.6 ([!4398], [!4426], [!4444]). 50.7 is the current stable release and qualifies for
> the GNOME micro release exception.

[!4398]: https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/4398
[!4426]: https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/4426
[!4444]: https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/4444
[!4509]: https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/4509
[#9163]: https://gitlab.gnome.org/GNOME/gnome-shell/-/issues/9163
[#9600]: https://gitlab.gnome.org/GNOME/gnome-shell/-/issues/9600
