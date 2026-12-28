# 100% Free Real 3D Rigged Character Upgrade Guide

`src/fighter3d.js` now includes a built-in **`GLTFLoader` + `AnimationMixer` auto-loader**!
Whenever you drop a free `.glb` character file into `assets/models/` and set `modelUrl` in `src/roster.js`, **DESI FIGHTERS** automatically switches that fighter to a real rigged 3D model with skeletal animations, shadows, aura rings, and combat hit detection.

## Option A: Free Custom-Face 3D Avatars (`$0`)
1. **Ready Player Me** (https://readyplayer.me) or **Avaturn** (https://avaturn.me) — upload each friend's selfie (`jeet_photo.png`, `sumit_photo.png`, `durgesh_photo.png`, `adarsh_photo.png`), pick their outfit, and download the free **`.glb`** avatar.
2. **Mixamo** (https://www.mixamo.com — free Adobe account):
   - Upload your avatar (`.fbx`/`.obj`) or convert in free **Blender** (https://www.blender.org).
   - Pick real fighting-game animations: `Boxing Idle`, `Jab`, `Hook`, `Roundhouse Kick`, `Block`, `Hit Reaction`, `Knocked Out`, `Victory`.
   - Download as `.fbx` → export/merge clips as one **`.glb`** in free Blender (`File → Export → glTF 2.0 (.glb)`).
3. Put the `.glb` files in:
   - `clash-arena-3d/assets/models/jeet.glb`
   - `clash-arena-3d/assets/models/sumit.glb`
   - `clash-arena-3d/assets/models/durgesh.glb`
   - `clash-arena-3d/assets/models/adarsh.glb`
4. Add `modelUrl: 'assets/models/jeet.glb'` to the character entry in `src/roster.js` and refresh!

## Option B: Free Full-Body High-Res Cutout Sprites (Already Active for Jeet & Sumit!)
- **Jeet** (`jeet_idle.png`, `jeet_bullet.png`) and **Sumit** (`sumit_idle.png`, `sumit_beast.png`) already use crisp high-res full-body arcade sprites with zero cost.
- Once our image generator quota resets (or if you drop free full-body PNGs for **Durgesh** & **Adarsh**), drop them into `assets/sprites/` and run `tools/cutout.py` to add them to `src/roster.js`!
