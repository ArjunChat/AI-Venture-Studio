# Voice and lip sync

No voice has been recorded. The game estimates speech from the text: a line's length sets its duration and its letters choose mouth shapes. It looks like talking but does not match real speech.

## Adding a recorded line

1. Put the audio file in `public/assets/voice/`.
2. Add an entry to `src/data/dialogue/voice.ts`, keyed by the exact text of the line. Fields are defined by `VoiceTrack` in `src/game/narrative/DialoguePerformance.ts`: audio path, duration, timed mouth shapes, timed emotions, or full face curves.

Nothing else changes. Recorded timing replaces the estimate, `onAudio` starts the file, `onEmotion` changes the expression mid-line and `onEnd` lets the hands settle. A line without an entry keeps working.

## NVIDIA Audio2Face

Assessed, not integrated. It produces good facial curves from audio, but it needs an NVIDIA GPU or a hosted service, and there is no audio to feed it yet. It is an authoring tool, so the game should never depend on it.

What is ready: `VoiceTrack.curves` accepts curves on ARKit blendshape names, the naming Audio2Face and several other tools can export, and maps them to the game's face units. The mapping is unit tested with sample data. It has not been tried with a real Audio2Face export.
