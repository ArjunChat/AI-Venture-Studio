# Asset and licence register

Every third-party asset in the build is listed here. Nothing outside this list was downloaded into `public/assets`.

## Third-party sources

| Source | Used for | Files | Licence |
| --- | --- | --- | --- |
| [MakeHuman](https://static.makehumancommunity.org) base mesh, body and face targets, system assets (Stage 4 adds `signaller.glb`, built from the same sources: `young_asian_male` skin, `eyebrow009`, `short04` hair) | Body and head shape, skin bases (repainted), eyes, teeth, brows, lashes, short hair, base shapes of shirt, trousers and boots | `characters/*.glb`, `characters/shared/` | CC0 |
| MakeHuman community items: `cutoff3d_indian_female_skin` (pack skins 01), `rehmanpolanski_hair_bun_brown` (pack hair 01) | Nandita's skin base (repainted) and hair | same | CC0, checked on the pack pages |
| MakeHuman face units 01 (Mika Suominen) | ARKit-named face shapes | same | CC0 |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Motion capture only | `characters/anims_*.glb`, `emotes_*.glb` | MIT, text in `public/assets/characters/` |
| [Poly Haven](https://polyhaven.com) props | Crates, barrels, rocks, tools, furniture | `models/*.glb`, list in `tools/fetch-polyhaven.mjs` | CC0 |
| Poly Haven surfaces and HDRI | Buildings, terrain, sky light | `textures/`, `env/` | CC0 |
| Poly Haven plants: `fir_tree_01`, `fir_sapling_medium`, `searsia_lucida`, `fern_02`, `shrub_02`, `grass_medium_01`, `grass_medium_02` | Trees, bushes and grass, baked to cards | `vegetation/` | CC0 |
| Barlow, Barlow Condensed | Interface type | npm `@fontsource` | SIL OFL 1.1 |

MakeHuman packs offered under CC-BY were looked at and not downloaded.

## Original to this project

Camouflage patterns, equipment (vests, pouches, packs, headgear, headsets, belts), the unit patch and flag, all buildings, wire, nets and signs, terrain shape, sky, interface, sound, story and dialogue. Also, from Stage 3: the three weapons (Varuna R5, Shikhar L2, Nila P3; shapes and names are invented and copy no real product), face wraps, range plates, the junction's equipment, and every weapon sound, which is synthesised in the browser. Stage 3 added no third-party files. The first-person build added none either: the gloves, clipboard, radio handset, binoculars in hand, doors and torch are original, and the portraits in `portraits/` are pictures of the game's own characters. The unit, its emblem and rank marks are fictional and are not based on any real formation.

## Rules for adding assets

1. Accept CC0, MIT, OFL or purchased assets with written terms. If the licence is unclear, do not use the asset.
2. Do not add real insignia, brands, or anything taken from another game or film.
3. Add a row here in the same commit.
