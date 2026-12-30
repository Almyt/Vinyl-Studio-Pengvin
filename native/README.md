# Vinyl Studio PengVIn

![Find a livery or share your own on our website](banner.jpg)

### [Visit gtavinylstudios.com](https://gtavinylstudios.com)

**Design your own car liveries in 3D and drive them in the game.** Start from scratch, edit an existing design or use one made by someone else.

## 1. Install the required software

Do this first. The editor won't work without these free programs.

1. Open the **Terminal** app on your computer.
2. Find your Linux system below and copy its line.
3. Paste it with **Ctrl+Shift+V** and press **Enter**.
4. Type your computer password and press **Enter**. Nothing shows while you type, and that's normal.
5. If it asks to continue, type **y** and press **Enter**.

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

If you already have some of them, that's fine. Run the line anyway.

## 2. Open the editor for the first time

1. Close the game and PengVIn.
2. Open the **Terminal** app again.
3. Copy this line, paste it with **Ctrl+Shift+V** and press **Enter**:

```
bash ~/.local/share/PengVIn/mods/vinyl-studio/start.sh
```

The editor opens in your web browser. You only need to do this once. Next time, open **Vinyl Studio PengVIn** from your applications menu.

## Get a design

Choose whichever you like:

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

## Need help?

- [Ask a question or suggest a feature](https://gtavinylstudios.com/#feedback)
- [Source code and technical details](https://github.com/Almyt/Vinyl-Studio-Pengvin)

Original Vinyl Studio by drdredd007 and contributors. Ported to Linux for PengVIn.
