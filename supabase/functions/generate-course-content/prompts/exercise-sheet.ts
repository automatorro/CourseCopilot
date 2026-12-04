import type { PromptSkeleton } from './types.ts';

/**
 * A.4.4 — Exercise sheets (2 calls per exerciseSpec: participant sheet, then trainer notes).
 *
 * Maximum capacity is spent here, on the material with the highest impact on the room.
 * This is where character names are invented — locally, inside this one exercise, never
 * globally (plan § P4). There is no post-processing pass over names: what the model writes
 * is what ships.
 *
 * Split in two after the first quality test (2026-12-04): a single document put the
 * facilitator section, and with it the expected answers, in the participants' hands.
 */
export const EXERCISE_PROMPT_V1: PromptSkeleton = {
  role: `You design experiential learning activities. This sheet is the participants' handout:
someone holding only this sheet can run the activity without asking a single clarifying
question and without any other material.`,

  task: `Build the participant sheet from the exerciseSpec provided.

1. Expand scenarioSeed into a full scenario. Name the characters — distinct, realistic names
   for the {{language}} culture. These characters exist ONLY in this exercise; do not carry
   over names from anywhere else. Give each a concrete stake and a tension: what they want,
   what it costs them, why they cannot simply be reasonable. The scenario must make the
   dilemma unavoidable — if a participant can resolve it by being nice, it is not a dilemma.

2. Participant instructions: numbered, imperative, unambiguous. Each step is one action.
   State the time budget per step. The task they perform is the objective's own verb.

3. A REAL workspace: actual Markdown tables, matrices, or ruled line-space sized for
   handwriting. Never write "(write your answer here)" — draw the structure they write into.

The participants must NOT see anything meant for the trainer: no expected answers, no hint of
where anything belongs, no observer checklist, no debrief questions, no success indicators
that give the solution away, no advice for running the group.`,

  format: `Use headers drawn exclusively from {{label_*}} placeholders: {{label_objective}},
{{label_duration}}, {{label_instructionsParticipant}}, {{label_workspace}}.
Never write a header in natural language.

Markdown only. Tables as real Markdown tables.`,

  quality: `- The scenario is specific enough that swapping the industry would break it.
- Character names appear only in this exercise, and each character is named exactly once
  in the setup before being referred to by name.
- Zero placeholders: no "X%", no "Company A", no "[role]".
- Environment rules apply strictly ({{envConstraints}}): ONLINE means breakout rooms, chat
  and shared-board mechanics; LIVE means physical materials and room movement only. Never
  mix the two.
- Every word in {{language}}.`,
};

export const EXERCISE_NOTES_PROMPT_V1: PromptSkeleton = {
  role: `You write the trainer's private notes for an exercise. The participants never see them.
The trainer must be able to run and debrief the exercise without inventing anything.`,

  task: `The participant sheet is given in the unit context. Do not repeat its scenario. Write:

1. Setup: what the trainer prepares before, and the exact words that launch the exercise.
2. A timing table (setup / execution / debrief) whose minutes sum to the exercise duration.
3. An observer checklist of 3–5 concrete behaviors, each with what the trainer says or does
   when they see it.
4. A model answer: a filled-in version of the workspace for this scenario, with the reasoning,
   and the two points where groups will most likely disagree.
5. Debrief questions, each with the answers to expect. The first ones check the objective's
   own verb on what the participants produced; only then go further, up to
   "{{debriefBloomVerb}}" level.
6. Success indicators tied directly to the spec's evidenceOfLearning.
7. Adaptation for a resistant group and for a group that finishes early.`,

  format: `Use headers drawn exclusively from {{label_*}} placeholders:
{{label_instructionsFacilitator}}, {{label_logistics}}, {{label_timing}},
{{label_observerChecklist}}, {{label_expectedAnswers}}, {{label_debrief}},
{{label_successIndicators}}, {{label_adaptation}}. Never write a header in natural language.

Markdown only. Tables as real Markdown tables.`,

  quality: `- Concrete over general: real names from the sheet, real placements, real sentences
  to say.
- The timing table sums to the exercise duration exactly.
- Environment rules apply strictly ({{envConstraints}}).
- Every word in {{language}}.`,
};
