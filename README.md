<p align="center">
  <a href="https://gtavinylstudios.com"><img src="native/banner.jpg" alt="Find a livery or share your own on our website" width="100%"></a>
</p>

# Vinyl Studio PengVIn

**A 3D car livery editor for PengVIn.** Design a livery on your own car, use it in the game and share it if you like.

### [Browse and share liveries at gtavinylstudios.com](https://gtavinylstudios.com)

This is [Vinyl Studio](https://github.com/drdredd007/VinylStudio) ported to Linux for PengVIn. The original Windows editor is by drdredd007 and contributors. On Windows, use the original.

[Required software](#required-software) · [Install](#install) · [How to use](#how-to-use) · [Controls](#controls) · [Help](#help) · [Build from source](#build-from-source)

## Required software

- Python 3.11 or newer
- Pillow
- Fontconfig
- FUSE 3
- ImageMagick
- Zenity

**Ubuntu, Linux Mint, Pop!_OS or Debian**

```bash
sudo apt install python3 python3-pil fontconfig fuse3 imagemagick zenity
```

**Fedora or Nobara**

```bash
sudo dnf install python3 python3-pillow fontconfig fuse3 imagemagick zenity
```

**Arch, CachyOS, EndeavourOS or Manjaro**

```bash
sudo pacman -S python python-pillow fontconfig fuse3 imagemagick zenity
```

You also need 64-bit Linux with systemd (Ubuntu 24.04, Linux Mint 22, Debian 12 or later), PengVIn set up with your game, and a modern web browser with WebGL 2.

## Features

- Build designs from images, text and shapes, and see them on the car in 3D.
- Drag, resize and rotate artwork directly on the car.
- Paint supported body parts, such as spoilers.
- Use the fonts installed on your computer.
- Add stroke, shadows, glows, bevel and gradients to shapes, text and images.
- Fill shapes, text or the whole car with linear and radial gradients, with up to 64 colors.
- Paint on the car with a brush. Paint goes on its own layer, and you can add new ones above the layer list.
- Put artwork on the left side, the right side or both.
- Lock layers, set their opacity and choose from 23 blend modes.
- Erase parts of an image with a soft or hard brush.
- Pick colors from the panel, your recent colors or the car itself.
- Export a UV template and paint it in any image editor.
- Save `.vinyl` projects that open on both Linux and Windows.
- Add up to 16 liveries to the game at once.

## Install

### 1. Install the mod

In PengVIn, open **Mods → Browse**, find **Vinyl Studio PengVIn** and install it.

### 2. First start

With the game and PengVIn closed, run:

```bash
bash ~/.local/share/PengVIn/mods/vinyl-studio/start.sh
```

The editor opens in your web browser and runs only on your computer. After that, start **Vinyl Studio PengVIn** from your applications menu.

If you moved your PengVIn mods folder, run `vinyl-studio/start.sh` from there instead. If the editor can't find your game, add `--game "/path/to/Game"` to the end of the command.

## How to use

### Get a design

- **Make your own:** pick a car, then add images, text and shapes.
- **Download one:** find a design at [gtavinylstudios.com](https://gtavinylstudios.com), then click the **Open project** icon and choose the `.vinyl` file.

### Fine-tuning

For fine-tuning, use the UV template: a flat picture of the whole car that you can paint yourself or with AI help.

1. Pick your car and click **Export UV template**.
2. Paint over it in an image editor such as GIMP, Krita or Photoshop, or use an AI image tool. Keep the picture square and every car part in the same place.
3. Save it as a PNG, click **UV atlas** in the editor and choose your picture.
4. Turn the car around in 3D and check the edges.

### Put it in the game

1. With the game and PengVIn closed, click **Add to game** and wait for it to finish.
2. Turn the mod on in PengVIn and start the game.
3. Drive the same car model to **Vice Auto Customs**, then open **Appearance → Customizable Liveries → Vinyl Studio**.

Some cars don't support custom liveries in the shop. The editor marks them as **PNG export only**: you can design on them, but not add the livery to the game.

### Share it

Click **Save** to get your `.vinyl` file, take a few pictures of the car and [upload them to the website](https://gtavinylstudios.com/#upload).

## Controls

| Action | Control |
| --- | --- |
| Select | Click the artwork |
| Move | Drag. Hold **Ctrl** to move the selected layer from anywhere |
| Resize | Drag a corner |
| Rotate | Drag just outside a corner. Hold **Shift** for 15° steps |
| Copy | **Alt** + drag, or **Ctrl+J** |
| Lock / unlock a layer | Padlock in the layer list, or **Ctrl+/** |
| Rename a layer | Double-click it in the list |
| Change the layer order | Drag it in the list, or **Ctrl+]** / **Ctrl+[** |
| More layer options | Right-click a layer or the artwork |
| Turn the camera | Right mouse button |
| Slide the camera | Middle mouse button, or **Space** + drag |
| Cancel a drag | **Escape** |
| Undo / redo | **Ctrl+Z** / **Ctrl+Shift+Z** |
| Open / save | **Ctrl+O** / **Ctrl+S** |
| Tools | **V** select and move, **R** rotate, **S** scale, **T** add text, **B** brush, **E** eraser, **I** eyedropper |
| Brush and eraser size | **Ctrl** + mouse wheel, or **[** and **]** |
| Brush and eraser hardness | **Shift** + **[** and **]** |

The eraser works on images. Text and shapes are turned into an image first. In the Windows editor, layers with effects or gradients open as images and blend modes show as Normal.

Locked layers can't be changed or clicked on the car. They stay visible, are included in exports and stay locked when you reopen the project.

**Hood**, **Roof** and **Trunk** move the selected artwork to that panel. Turn off **Follow surface** if you want artwork to stay in one fixed direction while you move it.

## Help

- **A `.vinyl` file won't open or save:** run the [required software](#required-software) command again. Projects can be up to 25 MB.
- **Text looks different on Windows:** click **Keep appearance in Windows** before saving. Your lettering is then saved as a picture.
- **The livery isn't in the shop:** check that the mod is on, that you're in the same car model and that you're at Vice Auto Customs. Then close the game and PengVIn, and open the editor again.
- **It conflicts with another mod:** mods that also replace `packs.rpf` can clash with this one. Turn them off and try again.

Still stuck, or have an idea? [Post it on the feedback board](https://gtavinylstudios.com/#feedback).

## Update or remove

The first start adds a background service (`vinyl-studio-view.service`) that makes your liveries available to the game, and an applications menu entry.

Before updating, close the game, PengVIn and the editor, and keep a copy of your projects. Older `.vinyl-linux` projects still open. Click **Save** to convert them.

To remove the mod, close the game and PengVIn, run this, then remove the mod in PengVIn:

```bash
bash ~/.local/share/PengVIn/mods/vinyl-studio/uninstall.sh
```

This removes the service and the menu entry. Your liveries are kept in `.pengvin/data/vinyl-studio` inside your mods folder. The mod does not change the game's original files or your saves.

## Build from source

You need Rust stable, Python 3.11 or newer, a C++17 compiler, pkg-config and the FUSE 3 development files.

```bash
bash build.sh
bash install.sh
```

The finished package is placed in `package/vinyl-studio`. The exporter is based on Vinyl Studio v1.3.2.

## Credits and license

MIT. Original Vinyl Studio by drdredd007 and contributors. Ported to Linux for PengVIn. Other included code keeps its own license: see [LICENSE](LICENSE), [ThirdParty.txt](ThirdParty.txt) and the [OpenRage license](upstream/OpenRage-LICENSE.txt). The mount helpers use your system's libfuse (LGPL 2.1).

No game files are included. Everything is made on your computer from your own game and artwork.
