# MI 3D asset credits

## Rigged partner avatars
- Character models: Microsoft Rocketbox Avatar Library, distributed in the Avatar Studio project by Rohit Biradar.
- Avatar Studio repository: https://github.com/memoriesrohit/avatar-studio
- Character asset files used for the first MI preview: `aisha_formal.glb` and `daniel_formal.glb`.
- The Avatar Studio README identifies the Microsoft Rocketbox character assets and motion capture as MIT licensed; retain the Microsoft copyright and license notice when redistributing the assets.
- Avatar Studio code is MIT licensed by Rohit Biradar. MI uses the model assets only; it does not copy the Avatar Studio application.
- The character GLB files are currently loaded remotely for preview and are not bundled into MI.

## Mediterranean villa
- Model: Mediterranean white villa with courtyard and pool (GLB, 1.7 MB).
- Source page: https://www.innerscene.com/tools/library/3d-parts/mediterranean-white-villa-with-courtyard-and-pool-412b9433
- The source page states that the original Innerscene model is released under CC0 / public domain, and may be used, modified, and redistributed for any purpose, including commercial use, with no attribution required.
- The model is loaded by `world3d.js`; the self-contained courtyard-villa and pool fallback remains available if the remote model cannot load.

## Rendering
- Three.js 0.160.0, MIT license: https://github.com/mrdoob/three.js

## Notes
- These are starter assets for technical evaluation, not yet the final customized MI designs.
- Check source repositories' current third-party notices and license files again before a public/commercial release.
- Test model loading time, memory use, rendering quality, and Android compatibility before release.
