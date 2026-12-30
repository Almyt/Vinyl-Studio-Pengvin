<p align="center">
  <a href="https://gtavinylstudios.com"><img src="native/banner.jpg" alt="GTAVInylStudios: find a livery or share your own at gtavinylstudios.com" width="100%"></a>
</p>

# GTAVInylStudios

**A 3D livery editor for GTA VI on Linux.** Design a livery on your own car, use it in the game and share it if you like.

### [Browse and share liveries at gtavinylstudios.com](https://gtavinylstudios.com)

In PengVIn and on GTAHub this mod is called **Vinyl Studio PengVIn**. It is a Linux port by Almyt of [Vinyl Studio](https://github.com/drdredd007/VinylStudio), the original Windows editor by drdredd007 and contributors. On Windows, use the original.

[Install](#install) · [How to use](#how-to-use) · [Controls](#controls) · [Help](#help) · [Build from source](#build-from-source)

## Features

- Build designs from images, text and shapes, and see them on the car in 3D.
- Drag, resize and rotate artwork directly on the car.
- Paint supported body parts, such as spoilers.
- Use the fonts installed on your computer.
- Export a UV template and paint it in any image editor.
- Save `.vinyl` projects that open on both Linux and Windows.
- Add up to 16 liveries to the game at once.

## Install

### 1. Install the required software

You need 64-bit Linux with systemd, PengVIn set up with your game, Python 3.11 or newer and a modern web browser with WebGL 2.

| Your system | Run this in a terminal |
| --- | --- |
| Ubuntu / Debian | `sudo apt install python3 python3-pil fontconfig fuse3 imagemagick zenity` |
| Fedora | `sudo dnf install python3 python3-pillow fontconfig fuse3 imagemagick zenity` |
| Arch Linux | `sudo pacman -S python python-pillow fontconfig fuse3 imagemagick zenity` |

### 2. Install the mod

In PengVIn, open **Mods → Browse**, find **Vinyl Studio PengVIn** and install it.

### 3. Open the editor for the first time

Close the game and PengVIn, then run this in a terminal:

```bash
bash ~/.local/share/PengVIn/mods/vinyl-studio/start.sh
```

The editor opens in your web browser and runs only on your computer. Next time, open **Vinyl Studio PengVIn** from your applications menu.

If you moved your PengVIn mods folder, run `vinyl-studio/start.sh` from there instead. If the editor can't find your game, add `--game "/path/to/Game"` to the end of the command.

## How to use

### Get a design

- **Make your own:** pick a car, then add images, text and shapes.
- **Edit one you have:** click the **Open project** icon and choose a `.vinyl` file.
- **Download one:** find a design at [gtavinylstudios.com](https://gtavinylstudios.com) and open it the same way.

### Best results: paint the UV atlas

The UV atlas is a flat picture of the whole car, like an unfolded paper model.

1. Pick your car and click **Export UV template**.
2. Paint over it in an image editor such as GIMP, Krita or Photoshop, or with help from an AI image tool. Keep the picture square and every car part in the same place.
3. Save it as a PNG, click **UV atlas** in the editor and choose your picture.
4. Turn the car around in 3D and check the edges.

### Put it in the game

1. With the game and PengVIn closed, click **Add to game** and wait for it to finish.
2. Turn the mod on in PengVIn and start the game.
3. Drive the same car model to **Vice Auto Customs**, then open **Appearance → Customizable Liveries → Vinyl Studio**.

Some cars don't support custom liveries. For those, the editor shows **PNG export only** under the car's name.

### Share it (optional)

Click **Save** to get your `.vinyl` file, take a few pictures of the car and [upload them to the website](https://gtavinylstudios.com/#upload). The **PNG** button only exports a flat texture.

## Controls

| Action | Control |
| --- | --- |
| Select artwork on the car | **Q**, then click |
| Move | **W**, then drag |
| Resize | Drag a corner |
| Rotate | Drag just outside a corner. Hold **Shift** for 15° steps |
| Turn the camera | Right mouse button |
| Slide the camera | Middle mouse button |
| Cancel a drag | **Escape** |
| Undo / redo | **Ctrl+Z** / **Ctrl+Shift+Z** |
| Open / save | **Ctrl+O** / **Ctrl+S** |

**Hood**, **Roof** and **Trunk** move the selected artwork to that panel. Turn off **Follow surface** if you want artwork to stay in one fixed direction while you move it.

## Help

- **A `.vinyl` file won't open or save:** check that Pillow is installed (`python3-pil`, `python3-pillow` or `python-pillow` in the table above). Projects can be up to 25 MB.
- **Text looks different on Windows:** click **Keep appearance in Windows** before saving. Your lettering is then saved as a picture.
- **The livery isn't in the shop:** check that the mod is on, that you're in the same car model and that you're at Vice Auto Customs. Then close the game and PengVIn, and open the editor again.
- **It conflicts with another mod:** turn off other mods that change the same game files.

Still stuck, or have an idea? [Post it on the feedback board](https://gtavinylstudios.com/#feedback).

## Update or remove

Before updating, close the game, PengVIn and the editor, and keep a copy of your projects. Older `.vinyl-linux` projects still open. Click **Save** to convert them.

To remove the mod, close the game and PengVIn, run `uninstall.sh` from the mod's folder, then remove it in PengVIn. Your liveries are kept in `.pengvin/data/vinyl-studio` inside your mods folder. The mod does not change the game's original files or your saves.

## Build from source

You need Rust stable, Python 3.11 or newer, a C++17 compiler, pkg-config and the FUSE 3 development files.

```bash
bash build.sh
bash install.sh
```

The finished package is placed in `package/vinyl-studio`. The exporter is based on Vinyl Studio v1.3.2. See [RELEASING.md](RELEASING.md) for how releases are made.

## Credits and license

MIT. Original Vinyl Studio by drdredd007 and contributors. PengVIn port by Almyt. Other included code keeps its own license: see [LICENSE](LICENSE), [ThirdParty.txt](ThirdParty.txt) and the [OpenRage license](upstream/OpenRage-LICENSE.txt). The mount helpers use your system's libfuse (LGPL 2.1).

No game files are included. Everything is made on your computer from your own game and artwork.
