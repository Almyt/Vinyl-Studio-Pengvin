# Vinyl Studio Pengvin

An unofficial Linux port of [Vinyl Studio](https://github.com/drdredd007/VinylStudio) by drdredd007 and Vinyl Studio contributors, for the PengVIn native mod loader.

Create vehicle liveries from images, text and shapes in a local browser-based 3D editor. Inspect the vehicle from any angle, import an exact UV atlas or export a painting template. Publish your design to Vice Auto Customs using Vinyl Studio's original exporter.

## Requirements

- Linux x86-64, glibc 2.35 or later.
- PengVIn with native mod ABI 1.8 or later.
- A supported local game installation configured in PengVIn.
- Python 3.11+, FUSE 3, ImageMagick, a systemd user session, and a WebGL 2-capable browser.

Use your distribution's package manager to install missing runtime dependencies. For example:

| Distribution | Packages |
| --- | --- |
| Debian / Ubuntu | `sudo apt install python3 fuse3 imagemagick zenity` |
| Fedora | `sudo dnf install python3 fuse3 imagemagick zenity` |
| Arch Linux | `sudo pacman -S python fuse3 imagemagick zenity` |

Zenity is optional; it provides the game-folder picker if automatic detection fails. On distributions with Python 3.10 or earlier, install Python 3.11 or newer separately. Non-systemd and musl distributions are not supported by this release.

## Install from PengVIn

Open **Mods → Browse → Sources** and add the public repository URL containing the release catalog. Select **Vinyl Studio Pengvin**, install it and enable it when ready. Close the game and launcher before opening the editor for the first time.

Run the included `start.sh` from the installed mod directory. With the default PengVIn mods folder:

```bash
bash "${XDG_DATA_HOME:-$HOME/.local/share}/PengVIn/mods/vinyl-studio/start.sh"
```

If you selected a custom mods directory in PengVIn, run that installation's `vinyl-studio/start.sh` instead. The editor detects the game directory from PengVIn's configuration. If needed, use `start.sh --game "/path/to/Game"` or select a folder when prompted.

The first run also creates a **Vinyl Studio Pengvin** application-menu shortcut for subsequent launches. The editor listens only on localhost. No accounts or external services are required.

### Manual installation

Extract the Linux release's `vinyl-studio/` directory into the active PengVIn mods directory. Do not mix files from different release versions. Launch the editor as described above.

## Create and publish

1. Close the game and PengVIn. Open the editor.
2. Select a vehicle. Add an image, text or shapes. Use **UV atlas** to import a complete texture designed for that exact model; **Export UV template** saves the vehicle's painting guide.
3. Save an editable project if desired. Linux editor projects use the `.vinyl-linux` format.
4. Choose **Add to game**. Wait for verification and activation.
5. Launch PengVIn with Vinyl Studio Pengvin enabled. Visit **Vice Auto Customs → Customizable Liveries → Vinyl Studio**. Cycle between published styles and purchase with the game's normal shop prompts.

The base paint shows through transparent regions. Fully opaque wraps hide paint changes. The stock template's color and pattern choices are retained. The original exporter supports up to 16 simultaneous published designs and determines vehicle compatibility from your local installation. Some vehicles only support preview and PNG export.

## Storage and removal

Your generated library, archive layers and service state are stored separately from the replaceable package, in the mod's `.pengvin/data/vinyl-studio` directory. The game's original files and saves are not modified by the installer or exporter. Back up your editable projects and library before updating or removing a mod.

To stop the archive view permanently, close the game and launcher, run the installed `uninstall.sh`, then remove the mod through PengVIn. This preserves the library. Disable other mods that overlay the same archives; the native loader does not merge conflicting overlays.

If the title cannot find the archive view after logging in or mounting an external game drive, reopen the editor. For troubleshooting, use the PengVIn run log and `journalctl --user -u vinyl-studio-view.service -n 40`.

## Source and build

The native exporter is based on upstream Vinyl Studio v1.3.2 (commit `f6f1f2bdf11169207c9cc9ac0ef4e45f4ec9c71d`). Its catalog, texture encoding, shop registration and pricing logic are retained. The Linux port adds a verifier command, a browser editor and a PengVIn native archive overlay. The Windows WPF editor and its ASI plugin are not included. The Linux editor currently supports body liveries, not the upstream separate body-part painting workflow.

To build from source, install Rust stable (with Cargo), Python 3.11+, a C++17 compiler, pkg-config and FUSE 3 development headers. Run `bash build.sh`. The upstream preparation script retrieves and checks the pinned OpenRage inputs. The build does not require game files. A clean runtime package is placed under `package/vinyl-studio`. Run `bash install.sh` for local installation.

See [RELEASING.md](RELEASING.md) in the source repository for release and catalog generation.

## License

MIT. Original Vinyl Studio by drdredd007 and Vinyl Studio contributors. The PengVIn ABI header and OpenRage reader retain their own copyright and license notices. See LICENSE, ThirdParty.txt, the included SDK header and OpenRage license.

No game assets, saves, textures, models, personal artwork or generated game archives are distributed. Preview and exports are generated locally from the user's own installation and artwork.
