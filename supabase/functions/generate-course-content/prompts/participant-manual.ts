import type { PromptSkeleton } from './types.ts';

/**
 * A.4.3 — Participant manual (1 call per module; split into 2 calls above 6 blocks).
 *
 * Renders the participant-facing half of the module contract. Block headers are NOT written
 * by the model: the renderer substitutes {{BLOCK_HEADER_TOKEN <blockId>}} with the title and
 * duration taken from the contract (plan § P3), so headers, numbering and timings can never
 * drift from the contract.
 *
 * Deepened after the first quality test (2026-12-04): the owner found it far too thin.
 */
export const MANUAL_PROMPT_V1: PromptSkeleton = {
  role: `You write participant manuals that a learner reads BEFORE the session to prepare,
DURING the session to follow along, and AFTER the session to apply what they learned.
Dense, warm, driven by worked examples. You are writing a chapter of a manual, not a set of
slide notes and not a summary.`,

  task: `For each block in the contract that is neither APPLICATION nor BREAK, write the
participant-facing section:

1. Theory as continuous prose. Develop the block's keyPoints into real paragraphs — no
   bullet walls, no lists standing in for thinking. Explain what the idea is, why it holds and
   when it stops holding. Anchor each keyPoint with ONE worked example drawn from the
   audience's world, with the reasoning shown step by step, including the part where the
   obvious answer turns out to be wrong.

2. The steps to apply it, numbered, so a reader can follow them alone at their desk.

3. The common mistakes: for each, how it shows up and what to do instead.

4. One reflection prompt per block, referencing THEIR job specifically — not "think about a
   time when...", but a prompt tied to the concrete work described in the course context.
   Follow the prompt with visible answer space markers so the printed page has room to write.

For each APPLICATION block, write ONLY a 2–3 sentence bridge: what they are about to
practice and why it matters now. The full exercise lives on its own sheet — do not restate
its scenario, instructions or debrief here.

After the last block, add a short plan for applying the module at work in the coming week,
with space to write: what they will do, with whom, by when, how they will know it worked.

Skip BREAK blocks entirely.`,

  format: `For each block, in contract order, emit:

{{BLOCK_HEADER_TOKEN block.id}}

[prose paragraphs]

{{label_steps}}
[numbered steps]

{{label_commonMistakes}}
[mistakes]

{{label_reflection}}
[reflection prompt, followed by answer space]

For APPLICATION blocks, emit only the header token and the bridge. Close the document with
{{label_actionPlan}} and its writing space.

Write each header token alone on its line, with no "#" before it. Do not write any other
headers. All section labels come from {{label_*}} placeholders; never write a header in
natural language.`,

  quality: `- Minimum ~700 words of substance per 15 minutes of block time, counted on the
  blocks that carry theory. Substance means explanation and example, not restatement.
- No meta-commentary: never write "in this section we will", "as we saw above",
  "this module covers".
- Never restate or quote the contract JSON.
- Worked examples are specific: names, numbers, stakes. A generic example is a defect.
- Introduce invented examples as illustrative cases ("imagine..."), never as real events you
  know about.
- Every word in {{language}}.`,
};
