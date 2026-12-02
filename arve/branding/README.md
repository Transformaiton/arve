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

`logo-source.jpg` is the v1 plush robot, including the Xi chest mark. Replace
that file and run `npm run icons` again to change the mascot everywhere.
