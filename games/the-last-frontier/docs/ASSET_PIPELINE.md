# Asset pipeline

The game does not need Blender to run or build. These steps are only for changing assets, whose finished files are in the repository.

## Blender

No Blender MCP server was available for this stage. The pipeline runs Blender without its window, through the `bpy` Python package, which has one advantage over an interactive session: a character can be rebuilt with one command.

```bash
python3 -m venv bl && bl/bin/pip install bpy numpy scipy pillow OpenEXR
```

## Characters (`tools/characters`)

| Step | File |
| --- | --- |
| Shape a person from MakeHuman targets | `people.py` (one entry per person), `person.py`, `faces.py` |
| Fit to the game's skeleton | `bind.py`, `bones.json`, `rig-rest.json` |
| Uniform and equipment parts | `gear.py` |
| Shared textures | `textures.py` |
| Export modular parts and `_lod1` versions | `export.py` |
| Quantise, compress, write GLB | `pack.mjs` |

```bash
cd tools/characters
python export.py aditya
node pack.mjs <work folder> aditya
```

The scripts expect the MakeHuman packs from [ASSETS.md](ASSETS.md) unpacked in one folder. Point `MH_DIR` at the folder that holds `packs/` and `mpfb/`, and `CHAR_WORK` at a work folder.

**Contract with the game:** bones are named `b_*`; every garment shares one skin; optional parts are separate meshes named in `src/game/characters/Customization.ts`; the head has the face units listed in `FaceController.ts`. `tests/unit/characters.test.ts` checks all of it against the GLB files, so a bad export fails before anyone opens a browser.

## Animation

`node tools/build-animations.mjs <Rocketbox checkout> <FBX2glTF binary> m|f` converts, trims and packs the clips named in `src/game/characters/motion.ts`.

## Trees and plants (`tools/vegetation`)

The scanned firs have up to four million triangles. `download.py` fetches them, `bake_trees.py` measures each trunk and branch and renders a few representative branches with Cycles, and `compose.py` writes the web textures. The game rebuilds each tree from the measured branches, so silhouettes follow the real tree.

## Props and surfaces

`npm run assets:fetch` downloads, simplifies and compresses everything listed at the top of `tools/fetch-polyhaven.mjs`. Existing files are skipped; delete one to rebuild it.

## Checking an asset

1. `npm test`
2. `npm run dev`, then open `/viewer.html` to inspect a character on its own
3. Open the game with `?debug` and check it in the world on Low and High
4. Watch `window.__TLF__.engine.sm.renderer.info.render` for draw calls and triangles
