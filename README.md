# GTAVInylStudios

**A 3D livery editor for GTA VI on Linux.** Design a livery on your own car, share it as a `.vinyl` file and use it in the game.

**[gtavinylstudios.com](https://gtavinylstudios.com)** · browse, download and upload liveries

In PengVIn and on GTAHub this mod is called **Vinyl Studio PengVIn**. It is a Linux port by Almyt of [Vinyl Studio](https://github.com/drdredd007/VinylStudio), the original Windows editor by drdredd007 and Vinyl Studio contributors. On Windows, use the original.

- Build designs from images, text and shapes, and check them from any angle in 3D.
- Save one `.vinyl` project that opens on both Linux and Windows.
- Pick from the fonts installed on your computer.
- Drag, scale and rotate artwork directly on the car.
- Add finished designs to **Vice Auto Customs** in the game.

[Install](#install-from-pengvin) · [How to use](#how-to-use) · [Requirements](#requirements) · [Build from source](#source-and-build)

## Use a livery from the website

1. Download a `.vinyl` file from [gtavinylstudios.com](https://gtavinylstudios.com).
2. Close the game and PengVIn, then open **Vinyl Studio PengVIn** and click the **Open project** icon (Ctrl+O).
3. Check the car in 3D and click **Add to game**. Wait for it to finish.
4. Start the game with the mod enabled and take the same car model to **Vice Auto Customs → Appearance → Customizable Liveries → Vinyl Studio**.

To share your own design, click **Save** to get the `.vinyl` file, take pictures of the car and upload both on the website. The **PNG** button only exports a flat texture.

## 1.3.2-pengvin.3 · Shared projects

Run `bash start.sh --preview-only` for a loopback session without installation, service setup or publishing. Use the existing PengVIn game path or supply `--game "/path/to/Game"`.

**Save** downloads a shared **.vinyl** for both editors. Open and drop also accept legacy Linux projects for import. Keep your original, especially if it has a published atlas snapshot or a local library binding. The shared file gets a new ID, stores WebP as PNG and has a 25 MiB limit on both the interchange data and the ZIP. A failed save leaves the design open.

**Direct .vinyl support** needs Pillow in the Python 3.11+ environment chosen by the launcher. Check with `bash python.sh -I -c 'from PIL import Image, features; print(Image.__version__, features.check("webp"))'`. A distribution package or an activated virtual environment works. Isolated mode ignores user-site packages. Install Fontconfig for the local font list.

**Move (W)** is active at startup. Select a layer in the list or use **Pointer (Q)** to pick it on the vehicle and then press W. Drag to move the selected layer. Drag a corner grip to scale proportionally. Move just outside any corner until the curved arrow appears and drag to rotate. The round handle also rotates. **Rotate (R)** and **Scale (T)** also work by dragging on the canvas. Shift snaps rotation to 15 degrees. Escape cancels a drag. Use the right button to orbit and middle button to pan. The frame is a projected guide, especially on curved surfaces. For atlas artwork, use **UV atlas** for exact placement. The guide never enters exported textures. Body parts are discovered from your vehicle. Select a supported finish and choose Apply. Click an applied part to remove it.

**Follow surface** is on by default for Move. Drag the selected artwork onto paintable panels in Orbit or a fixed vehicle view. Choose **Hood**, **Roof** or **Trunk** to move the layer to a clear spot near the panel center and see the car from above. **Top** alone changes the camera. Some vehicles have glass, trim or a covered roof without livery support. If the panel check fails, the layer stays in place. Turn off Follow surface to keep a fixed projection and move through empty space. UV atlas and Wrap layers keep their mapping during drags.

**Text** starts in system sans. Click the typeface name to search installed families and preview your words. Local lettering saves as a transparent PNG in the shared project. Linux can recover the text, family and style from this image. You can move, scale and rotate it in Windows. Editing the words on Linux needs the family installed or a replacement. Replacing or re-encoding the image in another editor can remove the lettering metadata.

**Editable in Windows** lists the five native choices. Select a face and use **Find installed** where supported or **Load font files** for a matching licensed TTF or OTF. A missing face blocks artwork export for visible text. Standard Windows text stays editable in both editors. **Keep appearance in Windows** captures the lettering as a portable image instead. Select the Windows face again to restore native text. A cached mask from an older Linux project also saves as an image. No font files are shared.

**Description** is optional and saved in the project. **Game library** controls publication. Add new wrap creates another item and Replace targets an existing wrap on that vehicle. Preview-only sessions hide this choice and disable Add to game. Save and PNG export are available without publication.

If a part cannot be previewed, the original choice stays in the project. Open **Body parts** to remove or replace it deliberately. Unavailable parts block template, PNG and game export. An unavailable font blocks rendering the affected visible layer and exporting the design. Saving editable fields is still possible. Check regular and italic lettering against Windows.

[Suggest a feature](https://gtavinylstudios.com/#feedback) on the website. The **Feedback** button in the editor opens the same page.

## Requirements

- Linux x86-64, glibc 2.35 or later.
- PengVIn with native mod ABI 1.8 or later.
- A supported local game installation configured in PengVIn.
- Python 3.11+ with Pillow, Fontconfig, FUSE 3 (library ABI 3 or 4), ImageMagick, a systemd user session, and a WebGL 2-capable browser.

Use your distribution's package manager to install missing runtime dependencies. For example:

| Distribution | Packages |
| --- | --- |
| Debian / Ubuntu | `sudo apt install python3 python3-pil fontconfig fuse3 imagemagick zenity` |
| Fedora | `sudo dnf install python3 python3-pillow fontconfig fuse3 imagemagick zenity` |
| Arch Linux | `sudo pacman -S python python-pillow fontconfig fuse3 imagemagick zenity` |

Zenity is optional; it provides the game-folder picker if automatic detection fails. On distributions with Python 3.10 or earlier, install Python 3.11 or newer separately. Non-systemd and musl distributions are not supported by this release.

## Install from PengVIn

Open **Mods → Browse → Sources** and add the public repository URL containing the release catalog. Select **Vinyl Studio PengVIn**, install it and enable it when ready. Close the game and launcher before opening the editor for the first time.

Run the included `start.sh` from the installed mod directory. With the default PengVIn mods folder:

```bash
bash "${XDG_DATA_HOME:-$HOME/.local/share}/PengVIn/mods/vinyl-studio/start.sh"
```

If you selected a custom mods directory in PengVIn, run that installation's `vinyl-studio/start.sh` instead. The editor detects the game directory from PengVIn's configuration. If needed, use `start.sh --game "/path/to/Game"` or select a folder when prompted.

The first run also creates a **Vinyl Studio PengVIn** application-menu shortcut for subsequent launches. The editor listens only on localhost. No accounts or external services are required.

### Manual installation

Extract the Linux release's `vinyl-studio/` directory into the active PengVIn mods directory. Do not mix files from different release versions. Launch the editor as described above.

## How to use

1. Close the game and PengVIn.
2. Open **Vinyl Studio PengVIn** from your Linux applications menu. On first use, run the command in the installation section above.
3. Select the car you want to customize.
4. Import images, add text or shapes, and preview your design in 3D.
5. Click **Add to game** and wait for the process to finish.
6. Launch PengVIn with the mod enabled.
7. Visit **Vice Auto Customs → Appearance → Customizable Liveries → Vinyl Studio** to purchase and equip your livery.

### Additional features

- Use **Export UV template** to create a wrap in Photoshop, GIMP or another image editor.
- Import a completed wrap using **+ UV atlas**.
- Use **Save** to continue editing a design later.
- Install up to 16 custom liveries at once.

### Notes

The game's default color and pattern options remain available. Fully opaque wraps cover the base paint, so those color choices may have no visible effect. Not every vehicle supports publication; the editor displays whether a selected model supports it. The current output texture resolution is 2048 × 2048.

## Storage and removal

Your generated library, archive layers and service state are stored separately from the replaceable package, in the mod's `.pengvin/data/vinyl-studio` directory. The game's original files and saves are not modified by the installer or exporter. Back up your editable projects and library before updating or removing a mod.

To stop the archive view permanently, close the game and launcher, run the installed `uninstall.sh`, then remove the mod through PengVIn. This preserves the library. Disable other mods that overlay the same archives; the native loader does not merge conflicting overlays.

If the title cannot find the archive view after logging in or mounting an external game drive, reopen the editor. For troubleshooting, use the PengVIn run log and `journalctl --user -u vinyl-studio-view.service -n 40`.

## Source and build

The native exporter is based on upstream Vinyl Studio v1.3.2 (commit `f6f1f2bdf11169207c9cc9ac0ef4e45f4ec9c71d`). Its catalog, texture encoding, shop registration and pricing logic are retained. The Linux port adds a verifier command, a browser editor and a PengVIn native archive overlay. The Windows WPF editor and its ASI plugin are not included. The editor now supports vehicle-specific Stock, Solid and Livery finishes where the bridge reports support. RC5 was manually approved, including a Linux-exported .vinyl project tested on Windows and in-game.

To build from source, install Rust stable (with Cargo), Python 3.11+, a C++17 compiler, pkg-config and FUSE 3 development headers. Run `bash build.sh`. The upstream preparation script retrieves and checks the pinned OpenRage inputs. The build does not require game files. A clean runtime package is placed under `package/vinyl-studio`. Run `bash install.sh` for local installation.

See [RELEASING.md](RELEASING.md) in the source repository for release and catalog generation.

## License

MIT. Original Vinyl Studio by drdredd007 and Vinyl Studio contributors; PengVIn port by Almyt. The PengVIn ABI header and OpenRage reader retain their own copyright and license notices. See LICENSE, ThirdParty.txt, the included SDK header and OpenRage license. The mount helpers dynamically link the operating system's libfuse (LGPL 2.1); the release includes the libfuse license and source reference.

No game assets, saves, textures, models, personal artwork or generated game archives are distributed. Preview and exports are generated locally from the user's own installation and artwork.
