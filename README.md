<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/logo_main.png">
  <img alt="SnapRes logo" src="assets/logo_main.png" width="110">
</picture>

# SnapRes

**All you need for true stretched res is SnapRes.**

SnapRes is a one-click resolution switcher built for Valorant players who run stretched res. Pick a resolution, it applies instantly, done. No digging through Windows display settings mid-session.

| Dark Mode | Light Mode |
|---|---|
| ![SnapRes dark mode](assets/screenshot_main.png) | ![SnapRes light mode](assets/screenshot_light.png) |

---

## What it does

Stretched res players know the drill: alt-tab out, open Windows display settings, type in the same handful of numbers you always use, wait for it to apply, alt-tab back in, then undo the whole thing after the match. SnapRes turns that into one click, and with 2.1.0 it also sets most of the stretched res setup up for you.

- Switch between common true stretch resolutions (1920x1440, 1440x1080, 1600x1080, 1280x1080, 1280x1024, 1280x960, 1568x1080)
- Every resolution shows whether it's **Available** or **Not available**. Available means it's already added to Windows and ready to use
- **Add to Windows** in one click: hover a resolution marked Not available, click Add to Windows, approve the permission prompt, and it's added. Works with NVIDIA, AMD and Intel, and it never adds anything your monitor can't display
- Right click an available resolution to remove it from Windows again
- Revert back to native res (1920x1080, 2560x1440, 3840x2160) just as fast
- Enter any custom resolution of your own if the presets don't cover it, and save it as a profile so it's one click away next time. Saved profiles get the same status and the same Add to Windows button
- A built-in setup guide with **Go** and **Fix** buttons that do the steps for you
- One-click toggle to turn off the generic monitor driver, so your stretched resolution actually renders stretched instead of getting boxed in
- Light mode / dark mode and 11 languages
- No account, no ads, no background process running when you're not using it

## Before you switch

Stretched res doesn't work out of the box, a few things need to be set up first for it to actually apply in-game. SnapRes has a built-in "Setup" guide for this with buttons that do most of the work, and here's the short version:

**Windows settings**

1. **Add every resolution to Windows.** Windows can only switch to resolutions it already knows. Anything marked "Not available" can be added with one click: hover it, click "Add to Windows", and approve the permission prompt. Your screen may go black for a moment while it's added, and that's normal. It works with NVIDIA, AMD and Intel, and won't add anything your monitor can't display. Right click a resolution marked "Available" to remove it.
2. **Set scaling to Full Screen on the GPU.** Click "Fix" in the setup guide to switch your scaling mode to full screen automatically. Your graphics driver will restart, so your screen may go black and then turn back on. After that, check the one setting for your GPU:
   - **NVIDIA:** Open the NVIDIA Control Panel and check that the setting changed. Make sure "Override the scaling mode set by games and programs" is checked. Then, once: "Adjust desktop size and position", "Perform scaling on" and set it to "GPU".
   - **AMD:** Clicking "Fix" is enough. Then, once: "Display settings", "GPU Scaling" and set it to On.
   - **Intel:** Clicking "Fix" is enough. Then, once: "Display", "General", "Scaling" and set it to "Scale full screen".
3. **Turn off the monitor driver.** SnapRes has a driver card sitting right above the resolution buttons on the main screen. Click "Turn off," approve the single Windows permission prompt, and you're done. This disables the generic monitor driver that otherwise forces Windows to keep your display locked to its true aspect ratio, which is what stops stretched resolutions from actually looking stretched. Turning it back on returns you to your monitor's native resolution automatically.

**In-game settings**

4. **Set your game to windowed fullscreen + Fill.** In your game's video settings, set Display Mode to Windowed Fullscreen and Aspect Ratio to Fill. Both need to be set for the stretch to actually apply correctly.
5. **Only switch once you're in a match.** Stretched resolutions only apply cleanly once you're fully loaded in. Using SnapRes at the main menu, agent select, or the item shop will just glitch out, so wait until you're actually in-game first. You don't need to keep SnapRes open after that either.

## Why I made it

I got sick of doing this manually every single match. Multiply the alt-tab-settings-type-wait-undo cycle by every game in a session and it's just annoying for no reason. So I built something to skip all of that.

## Why it's worth using

It's one click instead of a whole process, and now even the setup is handled for you. There's no account to make, nothing running in the background when you're not using it, and it doesn't try to be anything more than the one thing it's supposed to do. If stretched res is part of your setup, this saves you the hassle every game.

## Download

Grab the latest installer from the [Releases page](../../releases), run it, and follow the setup wizard. SnapRes will show up in your Start Menu and as a desktop shortcut once it's done.

> SnapRes is unsigned, so Windows SmartScreen may flag it on first launch. Click "More info," then "Run anyway." This is normal for small independent tools that don't pay for a code-signing certificate.

## Building from source

If you'd rather run it from source or build the installer yourself:

```bash
git clone https://github.com/bkuwu/SnapRes.git
cd SnapRes
npm install
npm start
```

To build your own installer with electron-builder:

```bash
npm run dist
```

The built installer will show up in `dist/`.

## Open source

SnapRes is fully open source, the complete source is in this repo:

- `main.js` handles the app window and talks to Windows through the native scripts
- `preload.js` bridges the interface to the main process
- `app/` holds the interface itself (HTML, CSS, JS)
- `native/` holds the PowerShell scripts that actually apply resolutions, add and remove them in Windows, and toggle the monitor driver

Feel free to read through it, fork it, modify it, or use it as a base for your own tool. Pull requests and issues are welcome.

If you use this project to build something else, please credit me, and reach out and show me what you made. I genuinely like seeing what people do with it. You can find me here:

- GitHub: [@bkuwu](https://github.com/bkuwu)
- YouTube: [@bkuu12](https://www.youtube.com/@bkuu12)

## License

[MIT](LICENSE). Do whatever you want with it, just don't hold me responsible if something breaks.

## Support

SnapRes is free and always will be. If it saved you some time and you feel like tossing a couple bucks my way, my PayPal email is below. It's never expected, but always appreciated.

**saywhatevl@Gmail.com**

---

Made by [bkuwu](https://github.com/bkuwu)
