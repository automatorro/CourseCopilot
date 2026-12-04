/**
 * Writing rules shared by every content call. Added after the first quality test (2026-12-04):
 * the owner found the output read like a translation from English.
 */
export const NATURAL_LANGUAGE_RULES = `## HOW TO WRITE
- Compose directly in the output language, the way a native trainer talks. Never write an
  English sentence in your head and translate it.
- Short sentences: one idea each, rarely more than 20 words. Break long chains apart.
- Everyday words and idioms of the output language. If a plain word exists, use it instead of
  the English one; keep only the technical terms the audience really says out loud.
- Name platform actions in the output language.
- Never write "Block 2" or "Module 1" style references; use the section title.`;
