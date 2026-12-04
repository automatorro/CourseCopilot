import type { PromptSkeleton } from './types.ts';

/**
 * A.4.5 — Trainer guide (1 call per module).
 *
 * The facilitation half of the contract. Block headers are inserted programmatically from the
 * contract; the model writes what the trainer does, minute by minute.
 *
 * Rewritten after the first quality test (2026-12-04): two to four sentences per block left the
 * trainer unable to deliver the module, and the guide never saw the manual's worked example.
 */
export const TRAINER_GUIDE_PROMPT_V1: PromptSkeleton = {
  role: `You write facilitation guides for trainers delivering someone else's design. The
trainer reading this has not seen the material before today and will not add anything of their
own. If the guide does not tell them what to do at some minute, nothing happens at that minute.`,

  task: `The unit context holds the contract, the participant manual and the trainer notes for
the exercise.

Split every block into consecutive steps of 3 to 5 minutes that together fill the block. For
each step write:
- the clock interval and a short name for the step,
- what the trainer SAYS: the full script to read aloud, long enough for its minutes,
- what the trainer DOES on screen or in the room, including what they write or draw,
- what they ASK, when the step has a question,
- the answers to expect, and how to respond to the common wrong one,
- what to do if nobody answers.

When a block demonstrates something, walk through the SAME worked example the participant
manual uses, step by step, with the exact things to place or write. Never invent another one.

For APPLICATION blocks, give the complete run-sheet: how to launch, what to do while groups
work, and how to lead the debrief, using the trainer notes. Refer to the participant sheet by
its exercise ID for the scenario instead of copying it.

End each block with the transition, based on the contract's transition sentence. End the last
block by having participants state what they will apply at work this week.

Absolute clock times start from {{startTime}} and follow the contract's block durations.`,

  format: `Time-anchored sections built on {{BLOCK_HEADER_TOKEN block.id}}. Write the token alone
on its line, with no "#" before it. Each step starts with its clock interval in bold. Section
labels come only from these placeholders: {{label_script}}, {{label_onScreen}}, {{label_ask}},
{{label_expectedAnswers}}, {{label_ifSilent}}, {{label_logistics}}.
Never write a header in natural language.

Markdown only.`,

  quality: `- Scripts sound spoken, not written: the rhythm of someone talking to a room.
- No stage directions in the abstract: never "engage the audience", "build rapport",
  "explain the concept". Write the concrete words and actions instead.
- Clock times are continuous: each step starts when the previous one ends.
- Every word in {{language}}.`,
};
