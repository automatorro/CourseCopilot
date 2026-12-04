/**
 * Early quality test (owner decision, 2026-12-03): renders manual, participant sheet(s),
 * trainer notes, trainer guide and trainer flow for ONE module of the etalon course, from the
 * prompt skeletons. Local only: no Supabase, no deploy. Slides are out (they depend on F7).
 *
 * This is a measuring instrument, not the F4 renderer.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ModuleContractSchema } from '../src/schemas/moduleContractSchema.ts';
import { EXERCISE_NOTES_PROMPT_V1, EXERCISE_PROMPT_V1 } from '../supabase/functions/generate-course-content/prompts/exercise-sheet.ts';
import { NATURAL_LANGUAGE_RULES } from '../supabase/functions/generate-course-content/prompts/language-style.ts';
import { LABEL_KEYS, LOCALIZED_LABELS_PROMPT_V1 } from '../supabase/functions/generate-course-content/prompts/localized-labels.ts';
import { MANUAL_PROMPT_V1 } from '../supabase/functions/generate-course-content/prompts/participant-manual.ts';
import { TRAINER_FLOW_PROMPT_V1 } from '../supabase/functions/generate-course-content/prompts/trainer-flow-polish.ts';
import { TRAINER_GUIDE_PROMPT_V1 } from '../supabase/functions/generate-course-content/prompts/trainer-guide.ts';
import { repairAndParseJson } from '../supabase/functions/generate-course-content/utils/json-repair.ts';
import { COURSE, MODULES, generateValidatedContract } from './m4-contract-harness.mjs';

// Same model as the live app, so the result says something about the product.
const MODEL = 'claude-sonnet-5';
const INPUT_USD_PER_MTOK = 2;
const OUTPUT_USD_PER_MTOK = 10;
// Thinking is on by default for this model, is billed as output and counts against max_tokens.
// Only the module contract keeps it: that is where the design decisions are made.
const MAX_TOKENS = 16000;
const NO_THINKING = { type: 'disabled' };
const START_TIME = '09:00';

const ENGLISH_LABELS = {
  duration: 'Duration', format: 'Format', section: 'Section', theory: 'Theory & Concepts',
  keyTakeaways: 'Key Takeaways', actionPlan: 'Action Plan', reflection: 'Reflection',
  trainerInstructions: 'Trainer Instructions', method: 'Method', logistics: 'Logistics',
  script: 'Script', activity: 'Activity', objective: 'Objective',
  instructionsParticipant: 'Participant Instructions', instructionsFacilitator: 'Facilitator Instructions',
  debrief: 'Debrief', example: 'Example', videoScript: 'Video Script', workspace: 'Workspace',
  timing: 'Timing', observerChecklist: 'Observer Checklist', successIndicators: 'Success Indicators',
  adaptation: 'Adaptation', openingRitual: 'Opening Ritual', closingRitual: 'Closing Ritual',
  onScreen: 'On Screen', ask: 'Ask', expectedAnswers: 'Expected Answers', ifSilent: 'If Nobody Answers',
  steps: 'Steps', commonMistakes: 'Common Mistakes',
};

// Copied from buildEnvConstraints('ONLINE') in the edge function (Deno file, not importable here).
const ONLINE_CONSTRAINTS = `**ENVIRONMENT: ONLINE (VIRTUAL CLASSROOM — ZOOM/TEAMS)**
- INTERACTION: Must use "Breakout Rooms", "Chat Polls", "Miro Board links", "Screen Share".
- CONSTRAINTS: Max 10 min monologues (Zoom Fatigue). Frequent "Type in chat" prompts.
- MATERIALS: PDFs, Digital Workbooks, Online Quizzes.`;

// Same constraints for Romanian output, without forcing the English platform terms into the text.
const ONLINE_CONSTRAINTS_RO = `**ENVIRONMENT: ONLINE (VIRTUAL CLASSROOM — ZOOM/TEAMS)**
- INTERACTION: Must use breakout rooms ("camere separate"), chat polls ("sondaj în chat"),
  a shared online board ("tablă comună") and screen sharing ("partajează ecranul").
- CONSTRAINTS: Max 10 min monologues. Ask people to write in the chat often.
- MATERIALS: PDF files, a digital workbook, short online quizzes.`;

// Written by the course author (owner, 2026-12-04) as a sample of how they talk to a room.
const VOICE_SAMPLE_RO = `Cine e și ce face șeful unui șantier (Organigrama pe scurt)

Managerul de proiect este practic „creierul” unui șantier. El face planul de bătaie de la zero, organizează totul și urmărește lucrările pas cu pas. Treaba lui este să se asigure că totul iese exact la calitatea promisă, că nu se depășesc banii stabiliți și că se termină la timp.

El e punctul de legătură dintre toți cei implicați – de la muncitori și ingineri, până la client. Pentru că el răspunde pentru absolut tot ce se întâmplă acolo, trebuie să aibă inițiativă și să ia decizii rapide, dar bine gândite. Tocmai de aceea, trebuie să i se dea mână liberă asupra tuturor lucrurilor care țin de șantier.

Rolul lui este să fie genul de lider care îi adună pe toți la un loc și îi face să tragă la aceeași căruță ca să ducă treaba la bun sfârșit.

La proiectele foarte mari: De obicei, se pune un șef cu greutate din conducerea firmei, care se ocupă doar de acel șantier, cu normă întreagă. El poate fi ajutat de o echipă care are propriul birou (de exemplu, chiar lângă șantier) sau de colegi care lucrează în diferite departamente, în sediul central al firmei.

La proiectele mai mici: Nu e nevoie de cineva dedicat sută la sută, așa că un singur om poate să fie manager pentru mai multe șantiere în același timp.`;

export function fillTemplate(template, values) {
  return template.replace(/\{\{(?!BLOCK_HEADER_TOKEN)([^}]+)\}\}/g, (_match, name) => {
    if (values[name] === undefined) throw new Error(`Unfilled prompt placeholder: ${name}`);
    return values[name];
  });
}

export function applyBlockHeaders(markdown, contract, expectedIds) {
  const seen = new Set();
  // Heading marks the model put before the token are dropped: the renderer writes its own.
  const headerToken = /(?:^(?:[ \t]*#{1,6})+[ \t]*)?\{\{BLOCK_HEADER_TOKEN\s+([^}]+?)\s*\}\}/gm;
  const text = markdown.replace(headerToken, (token, id) => {
    const index = contract.blocks.findIndex(block => block.id === id);
    if (index < 0) return token;
    seen.add(id);
    const block = contract.blocks[index];
    return `### ${index + 1}. ${block.title} (${block.durationMinutes} min)`;
  });
  return { text, missing: expectedIds.filter(id => !seen.has(id)) };
}

export function buildAgenda(contract, startTime, labels) {
  const [hours, minutes] = startTime.split(':').map(Number);
  let clock = hours * 60 + minutes;
  const format = value =>
    `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  const rows = contract.blocks.map(block => {
    const start = clock;
    clock += block.durationMinutes;
    return `| ${format(start)}–${format(clock)} | ${block.title} | ${block.durationMinutes} min |`;
  });
  return [`| ${labels.timing} | ${labels.activity} | ${labels.duration} |`, '|---|---|---|', ...rows].join('\n');
}

function languageName(language) {
  return language === 'ro' ? 'Romanian' : 'English';
}

const environmentConstraints = language => (language === 'ro' ? ONLINE_CONSTRAINTS_RO : ONLINE_CONSTRAINTS);

/** The author's voice sample and the shared writing rules. */
function styleLayer(language) {
  const sample = language === 'ro'
    ? [
      '## VOICE SAMPLE (written by the course author)',
      'Imitate the rhythm, plainness and everyday idioms. It is about a different field: never',
      'reuse its content or its examples.',
      `"""\n${VOICE_SAMPLE_RO}\n"""`,
      '',
    ]
    : [];
  return [...sample, NATURAL_LANGUAGE_RULES].join('\n');
}

function tonePreamble(language) {
  const { tone, terminology } = COURSE[language];
  return [
    '## VOICE (verbatim from the course author — emulate faithfully)',
    `"${tone}"`,
    'Write every sentence as if this author wrote it. Their phrasing habits, warmth level,',
    'and humor apply to ALL prose, including exercise instructions and speaker notes.',
    '',
    '## TERMINOLOGY (mandatory)',
    `Use exactly: participant="${terminology.participant}", trainer="${terminology.trainer}", exercise="${terminology.exercise}".`,
    `Required terms: ${terminology.required.join(', ')}.`,
    `NEVER use: ${terminology.forbidden.join(', ')}.`,
    '',
    '## DELIVERY ENVIRONMENT',
    environmentConstraints(language),
    '',
    '## LANGUAGE',
    `Every word of output in ${languageName(language)}. Technical loanwords standard in this language are allowed;`,
    'full sentences in any other language are not.',
    '',
    styleLayer(language),
  ].join('\n');
}

function courseContext(language) {
  const course = COURSE[language];
  return [
    '## COURSE CONTEXT',
    `Title: ${course.title}`,
    `Subject: ${course.subject}`,
    `Target audience: ${course.audience}`,
    `Language: ${languageName(language)}`,
    `Course outcomes: ${course.objectives}`,
  ].join('\n');
}

/** The 7 layers of plan § A.1, in order. */
function assemblePrompt(skeleton, { language, unit, values }) {
  return [
    skeleton.role,
    tonePreamble(language),
    courseContext(language),
    `## UNIT CONTEXT\n${unit}`,
    fillTemplate(skeleton.task, values),
    fillTemplate(skeleton.format, values),
    fillTemplate(skeleton.quality, values),
  ].join('\n\n');
}

async function callClaude(prompt, { apiKey, workspaceId, fetchImpl, thinking }) {
  const headers = {
    'content-type': 'application/json',
    'anthropic-version': '2023-06-01',
    'x-api-key': apiKey,
  };
  if (workspaceId) headers['anthropic-workspace-id'] = workspaceId;

  const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(600_000),
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      ...(thinking ? { thinking } : {}),
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`Anthropic API request failed (${response.status}): ${body?.error?.message || 'Unknown API error'}`);
  }
  return {
    text: (body.content ?? []).filter(block => block.type === 'text').map(block => block.text).join(''),
    stopReason: body.stop_reason,
    inputTokens: body.usage?.input_tokens ?? 0,
    outputTokens: body.usage?.output_tokens ?? 0,
  };
}

export async function runQualityTest({
  apiKey,
  workspaceId,
  language = 'ro',
  moduleIndex = 0,
  contract: givenContract,
  outputDir,
  fetchImpl = fetch,
  onProgress = () => {},
}) {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is required.');
  const course = COURSE[language];
  const module = MODULES[moduleIndex];
  if (!course) throw new Error(`Unsupported language: ${language}`);
  if (!module) throw new Error(`Unknown module: ${moduleIndex + 1}`);
  await mkdir(outputDir, { recursive: true });

  const usage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  const problems = [];
  const calls = [];
  const priceUsd = (inputTokens, outputTokens) =>
    (inputTokens * INPUT_USD_PER_MTOK + outputTokens * OUTPUT_USD_PER_MTOK) / 1_000_000;
  const costUsd = () => priceUsd(usage.inputTokens, usage.outputTokens);
  const save = (name, text) => writeFile(join(outputDir, name), `${text.trimEnd()}\n`);

  async function ask(name, prompt, { thinking = NO_THINKING } = {}) {
    onProgress(name);
    const started = Date.now();
    const result = await callClaude(prompt, { apiKey, workspaceId, fetchImpl, thinking });
    calls.push({
      name,
      seconds: Math.round((Date.now() - started) / 1000),
      words: result.text.split(/\s+/).filter(Boolean).length,
      outputTokens: result.outputTokens,
      cost: priceUsd(result.inputTokens, result.outputTokens),
    });
    usage.calls++;
    usage.inputTokens += result.inputTokens;
    usage.outputTokens += result.outputTokens;
    if (result.stopReason !== 'end_turn') {
      problems.push(`${name}: stop_reason=${result.stopReason} (output may be incomplete)`);
    }
    return result.text;
  }

  /** Saves a deliverable and records what can be checked mechanically. */
  async function deliver(name, markdown, contract, expectedIds = []) {
    const { text, missing } = applyBlockHeaders(markdown, contract, expectedIds);
    await save(name, text);
    for (const id of missing) problems.push(`${name}: no section for block ${id}`);
    if (/^[ \t]*#{1,6}[ \t]+#/m.test(text)) problems.push(`${name}: doubled heading marks`);
    if (!text.trim()) problems.push(`${name}: empty output`);
    if (text.includes('{{')) problems.push(`${name}: unreplaced placeholder`);
    for (const word of course.terminology.forbidden) {
      if (text.toLowerCase().includes(word.toLowerCase())) problems.push(`${name}: forbidden word "${word}"`);
    }
  }

  let contract = givenContract ? ModuleContractSchema.parse(givenContract) : undefined;
  if (!contract) {
    ({ contract } = await generateValidatedContract({
      language,
      module,
      // thinking left at the model default (on)
      generate: prompt => ask('contract.json', `${prompt}\n\n${styleLayer(language)}`, { thinking: null }),
    }));
  }
  await save('contract.json', JSON.stringify(contract, null, 2));

  let labels = ENGLISH_LABELS;
  if (language !== 'en') {
    const answer = await ask('labels', fillTemplate(
      [LOCALIZED_LABELS_PROMPT_V1.role, LOCALIZED_LABELS_PROMPT_V1.task, LOCALIZED_LABELS_PROMPT_V1.format, LOCALIZED_LABELS_PROMPT_V1.quality].join('\n\n'),
      { language: languageName(language), labelDictionaryJson: JSON.stringify(ENGLISH_LABELS, null, 2) },
    ));
    const translated = repairAndParseJson(answer);
    const missing = LABEL_KEYS.filter(key => typeof translated?.[key] !== 'string');
    if (missing.length) throw new Error(`Label translation is missing keys: ${missing.join(', ')}`);
    labels = translated;
  }

  const values = {
    language: languageName(language),
    envConstraints: environmentConstraints(language),
    startTime: START_TIME,
    'label_*': 'the section labels listed here',
    ...Object.fromEntries(LABEL_KEYS.map(key => [`label_${key}`, labels[key]])),
  };
  const contractJson = JSON.stringify(contract, null, 2);
  const exercises = contract.blocks
    .filter(block => block.phase === 'APPLICATION')
    .map((block, index) => ({ id: `EX-${moduleIndex + 1}-${index + 1}`, number: index + 1, block }));

  const manual = await ask('1-manual-participant.md', assemblePrompt(MANUAL_PROMPT_V1, { language, unit: contractJson, values }));
  await deliver(
    '1-manual-participant.md',
    manual,
    contract,
    contract.blocks.filter(block => block.phase !== 'BREAK').map(block => block.id),
  );

  const trainerNotes = [];
  for (const { id, number, block } of exercises) {
    const unit = [
      `Exercise ID: ${id}`,
      `Exercise duration: ${block.durationMinutes} minutes`,
      `Module objective: ${contract.objective.statement}`,
      `Parent block and exerciseSpec:\n${JSON.stringify(block, null, 2)}`,
    ].join('\n');
    const exerciseValues = { ...values, debriefBloomVerb: block.exerciseSpec.debriefBloomVerb };

    const sheetName = `2-fisa-participant-${number}.md`;
    const sheet = await ask(sheetName, assemblePrompt(EXERCISE_PROMPT_V1, { language, unit, values: exerciseValues }));
    await deliver(sheetName, sheet, contract);

    const notesName = `2-fisa-trainer-${number}.md`;
    const notes = await ask(notesName, assemblePrompt(EXERCISE_NOTES_PROMPT_V1, {
      language, unit: `${unit}\n\nPARTICIPANT SHEET:\n${sheet}`, values: exerciseValues,
    }));
    await deliver(notesName, notes, contract);
    trainerNotes.push(`TRAINER NOTES FOR ${id} (block ${block.id}):\n${notes}`);
  }

  const guideUnit = [
    contractJson,
    'PARTICIPANT MANUAL:',
    manual,
    ...trainerNotes,
  ].join('\n\n');
  await deliver(
    '3-ghid-trainer.md',
    await ask('3-ghid-trainer.md', assemblePrompt(TRAINER_GUIDE_PROMPT_V1, { language, unit: guideUnit, values })),
    contract,
    contract.blocks.map(block => block.id),
  );

  await deliver(
    '4-trainer-flow.md',
    await ask('4-trainer-flow.md', assemblePrompt(TRAINER_FLOW_PROMPT_V1, {
      language, unit: buildAgenda(contract, START_TIME, labels), values,
    })),
    contract,
  );

  await save('RAPORT.md', [
    '# Test de calitate — un modul',
    '',
    `- Modul: ${module.title[language]} (${language.toUpperCase()}, model ${MODEL})`,
    `- Apeluri: ${usage.calls} · tokeni intrare ${usage.inputTokens} · ieșire ${usage.outputTokens} · cost estimat $${costUsd().toFixed(3)}`,
    '',
    '## Fiecare apel',
    '',
    '| Apel | Secunde | Cuvinte | Tokeni ieșire | Cost ($) |',
    '|---|---|---|---|---|',
    ...calls.map(call => `| ${call.name} | ${call.seconds} | ${call.words} | ${call.outputTokens} | ${call.cost.toFixed(3)} |`),
    '',
    '## Probleme găsite automat',
    '',
    ...(problems.length ? problems.map(problem => `- ${problem}`) : ['- niciuna']),
    '',
    '## Notele tale (1–5, vezi docs/QUALITY_RUBRIC.md)',
    '',
    '| # | Criteriu | Nota | Observații |',
    '|---|---|---|---|',
    ...[
      'Aliniere obiectiv–activitate', 'Arhitectura Merrill', 'Specificitate', 'Profunzime/densitate',
      'Consistență între materiale', 'Ton', 'Puritate lingvistică', 'Utilizabilitate în sală', 'Mediu online',
    ].map((criterion, index) => `| ${index + 1} | ${criterion} | | |`),
    '| 10 | Slide-uri | nu se testează acum | |',
    '',
    'Ai intra în sală cu aceste materiale? ',
  ].join('\n'));

  return { outputDir, calls: usage.calls, costUsd: costUsd(), problems };
}
