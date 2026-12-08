/** Lo que el main sabe del motor de voz local. Sin motor, `message` dice qué falta y cómo ponerlo. */
export type VoiceStatus = { ready: true; engine: 'whisper.cpp'; model: string } | { ready: false; message: string };
