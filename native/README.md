# Vinyl Studio PengVIn

![Find a livery or share your own on our website](banner.jpg)

### [Visit gtavinylstudios.com](https://gtavinylstudios.com)

**Design your own car liveries in 3D and drive them in the game.** Start from scratch, edit an existing design or use one made by someone else.

## Required software

- Python 3.11 or newer
- Pillow
- Fontconfig
- FUSE 3
- ImageMagick
- Zenity

**Ubuntu, Linux Mint, Pop!_OS or Debian**

```
sudo apt install python3 python3-pil fontconfig fuse3 imagemagick zenity
```

**Fedora or Nobara**

```
sudo dnf install python3 python3-pillow fontconfig fuse3 imagemagick zenity
```

**Arch, CachyOS, EndeavourOS or Manjaro**

```
sudo pacman -S python python-pillow fontconfig fuse3 imagemagick zenity
```

## First start

With the game and PengVIn closed, run:

```
bash ~/.local/share/PengVIn/mods/vinyl-studio/start.sh
```

The editor opens in your web browser. After that, start **Vinyl Studio PengVIn** from your applications menu.

## Get a design

- **Make your own:** pick a car, then add images, text and shapes.
- **Download one:** find a design at [gtavinylstudios.com](https://gtavinylstudios.com), then click the **Open project** icon and choose the `.vinyl` file.

## Fine-tuning

For fine-tuning, use the UV template: a flat picture of the whole car that you can paint yourself or with AI help.

1. Pick your car and click **Export UV template**.
2. Paint over it in an image editor such as GIMP, Krita or Photoshop, or use an AI image tool. Keep the picture square and every car part in the same place.
3. Save it as a PNG, click **UV atlas** in the editor and choose your picture.
4. Turn the car around in 3D and check the edges.

## Put it in the game

1. With the game and PengVIn closed, click **Add to game** and wait for it to finish.
2. Turn this mod on in PengVIn and start the game.
3. Drive the same car model to **Vice Auto Customs**, then open **Appearance → Customizable Liveries → Vinyl Studio**.

## Share it

Click **Save** to get your `.vinyl` file, take a few pictures of the car and [upload them to the website](https://gtavinylstudios.com/#upload).

## Notes

- The first start adds a background service (`vinyl-studio-view.service`) that makes your liveries available to the game, and an applications menu entry.
- Mods that also replace `packs.rpf` can conflict with this one.

## Remove

With the game and PengVIn closed, run this before removing the mod:

```
bash ~/.local/share/PengVIn/mods/vinyl-studio/uninstall.sh
```

It removes the service and the menu entry. Your liveries are kept.

## Need help?

- [Ask a question or suggest a feature](https://gtavinylstudios.com/#feedback)
- [Source code and technical details](https://github.com/Almyt/Vinyl-Studio-Pengvin)

Original Vinyl Studio by drdredd007 and contributors. Ported to Linux for PengVIn.
