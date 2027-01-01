# Asset and licence register

Every third-party asset in the build is listed here. Nothing outside this list was downloaded into `public/assets`.

## Third-party sources

| Source | Used for | Files | Licence |
| --- | --- | --- | --- |
| [MakeHuman](https://static.makehumancommunity.org) base mesh, body and face targets, system assets (Stage 4 adds `signaller.glb`, built from the same sources: `young_asian_male` skin, `eyebrow009`, `short04` hair) | Body and head shape, skin bases (repainted), eyes, teeth, brows, lashes, short hair, base shapes of shirt, trousers and boots | `characters/*.glb`, `characters/shared/` | CC0 |
| MakeHuman, for Mission 02: `dar.glb`, `karan.glb`, `pema.glb`, `gonbo.glb`, built with `tools/characters` from the same base mesh, targets, skins, hair and clothes; faces, builds and repainted skins are our own settings in `people.py` | The four new people | `characters/*.glb` | CC0 |
| MakeHuman, for Missions 03 to 06: `pant.glb`, `sarita.glb`, `joshi.glb`, `sanyal.glb`, `suri.glb`, `meher.glb`, `arvind.glb`, `lepcha.glb`, `tara.glb`, `padma.glb`, `balbir.glb`, `karim.glb`, built with `tools/characters` in the same way; faces, builds and repainted skins are our own settings in `people.py` | Twelve new people | `characters/*.glb` | CC0 |
| MakeHuman community items: `cutoff3d_indian_female_skin` (pack skins 01), `rehmanpolanski_hair_bun_brown` (pack hair 01) | Nandita's skin base (repainted) and hair | same | CC0, checked on the pack pages |
| MakeHuman face units 01 (Mika Suominen) | ARKit-named face shapes | same | CC0 |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Motion capture only | `characters/anims_*.glb`, `emotes_*.glb` | MIT, text in `public/assets/characters/` |
| [Poly Haven](https://polyhaven.com) props | Crates, barrels, rocks, tools, furniture | `models/*.glb`, list in `tools/fetch-polyhaven.mjs` | CC0 |
| Poly Haven props added for Mission 02: `ammo_box`, `binder_notebook`, `brass_pot_01`, `cardboard_box_01`, `clipboard`, `medical_box`, `metal_jug`, `modified_thermos`, `namaqualand_boulder_02`, `namaqualand_boulder_05`, `old_bed_frame`, `painted_wooden_bench`, `painted_wooden_cabinet`, `picke_dirty_01`, `plastic_jerrycan`, `portable_cassette_player`, `pot_enamel_01`, `power_box_01`, `retro_multimeter`, `rock_moss_set_01`, `russian_food_cans_01`, `small_wooden_table_01`, `stone_fire_pit`, `vintage_crutches_01`, `vintage_flashlight`, `wooden_lantern_01`, `wooden_stool_01` | Kuhasa Meadow: camp, relay hut, health post, boulders | `models/*.glb` | CC0 |
| Poly Haven HDRI `qwantani_dawn` | Soft light of Mission 02 before sunrise | `env/qwantani_dawn_1k.hdr` | CC0 |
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

## State at the end of Stage 5

Version 0.11.1 adds no asset. Everything in the build is CC0, MIT, OFL or made for this project, and every sound is synthesised.

What Stage 6 would need from outside, and what to check first, is listed in [STAGE6_READINESS.md](STAGE6_READINESS.md#what-has-to-come-from-outside). One more rule follows from being a browser game:

4. The files are handed to everybody who plays. Before buying, get it in writing that converted files may be served on the web. A licence that only allows "embedded" or "not extractable" use does not cover this.
