# ARVE logo

`logo-source.jpg` is the only artwork the app is built from. The installer icon,
the window icon, the dashboard mark and the plugin icon are generated from it:

```bash
npm run icons
```

That writes `icon.ico`, `icon.png` and `icon-16.png` … `icon-512.png` in this
folder. Replace `logo-source.jpg` (a PNG named `logo-source.png` also works) and
run the command again. Nothing else hard-codes the mascot, so the chest mark can
change later without a code edit.

The file shipped here is a reconstruction of the v1 plush robot (headphones,
clapperboard, film ring, “ARVE by AdvertiseRobot”) made because the original
attachment was not on disk in the environment that produced this commit. Drop the
original v1 file on top of `logo-source.jpg` and rerun `npm run icons` to make
every surface match it exactly, including the Xi chest mark.
