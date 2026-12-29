import type { VoiceTrack } from '../../game/narrative/DialoguePerformance';

/** Recorded voice, keyed by the exact line text. Empty for now: no voice has been recorded, so timing and lip movement are estimated. See docs/VOICE_PIPELINE.md. */
export const VOICE: Record<string, VoiceTrack> = {};
