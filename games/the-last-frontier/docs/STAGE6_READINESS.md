# Stage 6 technical readiness plan

Animation, audio and visual presentation. This is a plan from reading the code of 0.11.1. **None of it has been built.**

## Short answer

The architecture can carry Stage 6 without a rewrite. Rules and presentation are separate, so animation, sound, light and scenes can change without touching mission logic, saves or tests of the rules.

What limits quality is mostly content, not code:

- Every sound is synthesised and no voice is recorded.
- There is no captured motion for weapons, first aid, climbing, sitting, kneeling or falling.
- Faces, weapons, vehicles and buildings are generated or built in code.

Code alone can bring a clear step forward in lighting, blending of motion, sound in rooms, scene control and loading. It cannot bring performances, and it will not make the game photorealistic.

## Where each area stands

| Area | Ready | Main gap | Blocked by assets? |
| --- | --- | --- | --- |
| Character animation | Mostly | One motion on the whole body at a time | Partly |
| First-person arms and weapons | Partly | Poses are calculated, models are built in code | Mostly |
| Facial animation | Yes, for recorded data | Left and right always move together | Mostly |
| Dialogue presentation | Yes | Voices share the effects volume, nothing is loaded ahead | Yes, recordings |
| Audio | Partly | Footsteps, ambience, music and interface sounds are written in code | Yes, recordings |
| Scene control | Partly | No cues for motion, light or objects | No |
| Lighting and post-processing | Yes | One shadow map, one fixed colour grade | No |
| Asset loading | Partly | Textures are uncompressed in graphics memory | No |
| Rig compatibility | Yes | New motion must be retargeted to this skeleton | Partly |

## Area by area

### Character animation

**Today.** `AnimationController` blends 12 core clips (idle, crouch, walking speeds, run, sprint, turns, breathing, talk, listen) and 22 gestures, all motion capture from Microsoft Rocketbox (MIT). Lean, gaze and foot placement are added on top, and `ArmRig` places arms on a weapon. Jump, crouch-walk, fall, sit, kneel, first aid and climbing are poses made in code.

**With the existing architecture**

1. Masks for the upper body, so somebody can gesture or reload while walking. The bone names already allow it.
2. Additive layers for breathing, recoil and flinching.
3. A small table of states and transitions in data, in place of conditions in code.
4. Starts, stops and turns on the spot, as far as the existing clips allow.

**Needs licensed motion:** rifle and pistol sets (hold, aim, fire, reload, switch), crouch-walk, falling and getting up, sitting, kneeling, first aid, carrying, climbing a ladder.

### First-person arms and weapons

**Today.** `ViewModel` uses the character's own arms and sleeves, posed by functions in `gestures.ts` and `handling.ts`. Weapons are geometry from code. The scope is a mask over a narrowed view. Looking down shows no body.

**With the existing architecture**

1. Poses as keyframed data with easing, edited without touching code.
2. Finger poses for each weapon and object.
3. A real picture inside the scope. It draws the scene a second time, so it belongs on High and Ultra only.
4. The player's own legs, from the model that casts the shadow today.
5. Slots on weapon models (magazine, bolt, sight, muzzle), so that a bought model fits without new code.

**Needs licensed assets:** three weapon models of original or generic design, with separate moving parts, and first-person reload and inspection motion. Real product names and trademarks stay out.

### Facial animation

**Today.** 22 face shapes, eight expressions, blinking and gaze. The mouth is estimated from the letters of the line. `VoiceTrack` can already take a recording, mouth shapes over time, emotions and ARKit curves for each line.

**With the existing architecture**

1. Split the symmetric shapes into left and right. The MakeHuman source (CC0) has them; the files grow.
2. Emphasis and brow movement from punctuation and the line's tone.
3. Wrinkles from the strength of an expression, using normal maps that we paint ourselves.

**Needs licensed work:** captured or Audio2Face performances, which need recorded voices first. Close-to-real faces need sculpted or scanned heads.

### Dialogue presentation

**Today.** Conversations turn and lean the view and light the speaker. Recordings are looked up by the exact text of the line.

**With the existing architecture**

1. A stable id for every line. Today, correcting a comma would lose the recording. This must come before any recording session.
2. A voice volume of its own, with other sound lowered under speech.
3. Load the recordings of a conversation before it starts.
4. Place voices in space, and give the radio its own filter.
5. An export of every line with speaker, mission and mood, as a script for actors.

**Needs licensed work:** actors with a written agreement that covers games and any synthetic use of the voice.

### Audio and sound effects

**Today.** Everything is made with Web Audio. Up to 26 sounds play at once, with panning, muffling by distance and the delay of sound. Entries in `data/audio/sounds.ts` accept a recording through `sample`.

**With the existing architecture**

1. Move footsteps, ambience, music and interface sounds into the same table, so that they can be replaced too.
2. Rooms: short generated reverberation by place, and muffling through walls with the ray casts that perception already uses.
3. Headphone positioning with the browser's own HRTF panner for near sounds, as an option.
4. Music in layers that follow calm, attention and danger. The states already exist.

**Needs licensed assets:** weapon and door recordings, footsteps on eight or so surfaces, wind, rain, water, tunnels, cloth, and a composed score. CC0 recordings can cover part of it. Each needs a row in ASSETS.md.

### Cinematic scene control

**Today.** `SceneDirector` runs beats: say, wait, look, go. The view may be led and the player can always take it back or skip.

**With the existing architecture**

1. New beats: play a motion, set an expression, change a light, start a sound, move an object.
2. Beats that run side by side, with marks to wait for.
3. Framing by field of view and focus. The camera stays at the player's eyes.
4. A test that walks every scene with skipping at every beat, as exists for conversations.

The work that is now hidden in black (winding Door Four, climbing the shaft) can be shown once motion for it exists.

**Needs assets:** only the motion named above.

### Lighting and post-processing

**Today.** One sun with one shadow map, sky light from HDR pictures, up to seven lamps without shadows, height fog by formula. On High and Ultra, ambient occlusion and bloom; on all presets with post-processing, one colour grade.

**With the existing architecture,** in order of value for cost:

1. A colour grade for each mission and hour, in the level's data.
2. Better smoothing of edges (SMAA) on Medium and above.
3. Two or three shadow cascades on High and Ultra. This costs draw calls, so it comes after the savings below.
4. Shadow for the one nearest lamp or the torch.
5. Light shafts where a tunnel or window calls for them, as an approximation and named as such.
6. Windows that can be seen through from inside.

Reflections, ray tracing and temporal smoothing are not proposed. Their cost in a browser cannot be judged without real hardware.

### Asset loading

**Today.** Models are compressed with Meshopt, textures are WebP. WebP is small to download, but every texture is unpacked to full size in graphics memory: a 2048 skin takes 21 MB.

**With the existing architecture**

1. KTX2 textures. Graphics memory for them falls to about a quarter or less, and a busy level holds roughly 1 GB of textures today. This is the most useful single step for Stage 6. Three.js has the loader; the encoder is free and runs offline.
2. Load by level and by distance, with a limit on memory for each preset.
3. Sound in short files, loaded with the level they belong to.

### Character rig

**Today.** All 23 character models share one skeleton with `b_` bone names and three joints for each finger. Every garment is skinned to it and has a lighter version. A unit test checks the contract.

**With the existing architecture**

1. Motion from other skeletons, through a mapping table in `tools/build-animations.mjs`.
2. Helper bones for forearm twist, and a few for straps and scarves, with simple spring motion.
3. Joining a person's pieces that share a material, which lowers draw calls for everybody in view.

**Needs assets:** bought characters only if they come in, or can be moved to, this skeleton. Otherwise every gesture and garment would have to be made twice.

## What has to come from outside

| Wanted | Kind of source | Check before use |
| --- | --- | --- |
| Weapon, reload, fall, first-aid, climbing motion | Commercial animation library, or a capture session | May the converted files be served to browsers? |
| Three weapon models | Commissioned, original designs | Full rights, no real brands |
| Voices for every speaking part | Actors | Games, all regions, synthetic use named |
| Facial performances | Capture, or software run on the voices | Terms of the software |
| Sound effects | Recordings, CC0 or bought libraries | Shipping inside a game is allowed |
| Score | Composer | Loops and layers delivered separately |
| Hero heads, vehicles, main buildings | Artists or bought models | Redistribution in a web build is allowed |

**A browser game hands its files to everybody who plays it.** Many asset licences forbid files that can be taken out again. That question decides which shops can be used and has to be answered first, in writing.

## Proposed order

| Step | Content | Needs assets |
| --- | --- | --- |
| 6.1 | Real hardware measurements; KTX2; joined character pieces; a budget for each preset | No |
| 6.2 | Line ids, voice volume, all sounds as data, rooms and muffling | No |
| 6.3 | Upper-body masks, additive layers, poses as data, weapon slots | No |
| 6.4 | Scene cues, colour grade by mission, edge smoothing, cascades | No |
| 6.5 | Own legs, scope picture, left and right face shapes | No |
| 6.6 | Licensed motion, weapon models, sound, music | Yes |
| 6.7 | Voices and facial performances | Yes |

6.1 comes first because the later steps spend what it saves, and because nobody has yet seen the game run on a graphics card.

## Risks

- **Unknown frame rates.** No step that adds cost should be accepted without numbers from at least one weak and one middling graphics card.
- **Mission 04.** It is the heaviest level and has the most people. New cost for each person is felt there first.
- **Saves and the locked reference of Mission 01.** Stage 6 must stay on the presentation side. The recorded playthroughs will show it if it does not.
- **Mixed quality.** A few captured motions or bought models beside generated ones can look worse than either. Replace by group: all weapons, all footsteps, one whole conversation.
- **Download size.** It is 84 MB now, with a limit of 160 MB. Voices and music will need most of the rest.
