// @vitest-environment node
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyBlockHeaders,
  buildAgenda,
  fillTemplate,
  runQualityTest,
} from './quality-test.mjs';

const contract = {
  objective: { statement: 'Mapează stakeholderii.', bloomLevel: 'APPLY', bloomVerb: 'mapează' },
  blocks: [
    { id: 'b1', phase: 'ACTIVATION', title: 'Un caz trăit', durationMinutes: 15, keyPoints: ['a', 'b'] },
    { id: 'b2', phase: 'DEMONSTRATION', title: 'Exemplu lucrat', durationMinutes: 20, keyPoints: ['a', 'b'] },
    {
      id: 'b3', phase: 'APPLICATION', title: 'Harta ta', durationMinutes: 25, keyPoints: ['a', 'b'],
      exerciseSpec: {
        format: 'Perechi', scenarioSeed: 'Sponsorul schimbă prioritatea.', characters: ['sponsor'],
        evidenceOfLearning: 'Matrice completată.', debriefBloomVerb: 'mapează',
      },
    },
  ],
  transitions: ['t1', 't2'],
};

/** Fake Anthropic endpoint: answers by recognizing which prompt skeleton was sent. */
function fakeFetch({ prompts = [], manualStopReason = 'end_turn', failOn } = {}) {
  return async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[0].content;
    prompts.push(prompt);
    let text;
    let stop_reason = 'end_turn';
    if (prompt.includes('professional translator')) {
      const input = JSON.parse(prompt.slice(prompt.indexOf('{', prompt.indexOf('INPUT (')), prompt.indexOf('}', prompt.indexOf('INPUT (')) + 1));
      text = JSON.stringify(Object.fromEntries(Object.keys(input).map(key => [key, `RO-${key}`])));
    } else if (prompt.includes('participant manuals')) {
      text = '{{BLOCK_HEADER_TOKEN b1}}\n\nProză.\n\n{{BLOCK_HEADER_TOKEN b2}}\n\nSinergie.\n\n{{BLOCK_HEADER_TOKEN b3}}\n\nPunte.';
      stop_reason = manualStopReason;
    } else if (prompt.includes('experiential learning')) {
      text = '# Fișa';
    } else if (prompt.includes('facilitation guides')) {
      text = '{{BLOCK_HEADER_TOKEN b1}}\nSpui.\n{{BLOCK_HEADER_TOKEN b2}}\nSpui.';
    } else if (prompt.includes('master facilitator')) {
      text = '| tabel |';
    } else {
      throw new Error(`unexpected prompt: ${prompt.slice(0, 80)}`);
    }
    if (failOn && prompt.includes(failOn)) {
      return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 529 });
    }
    return new Response(JSON.stringify({
      content: [{ type: 'text', text }],
      stop_reason,
      usage: { input_tokens: 1000, output_tokens: 2000 },
    }), { status: 200 });
  };
}

describe('fillTemplate', () => {
  it('fills placeholders but keeps block header tokens for the renderer', () => {
    expect(fillTemplate('{{language}} {{BLOCK_HEADER_TOKEN block.id}}', { language: 'Romanian' }))
      .toBe('Romanian {{BLOCK_HEADER_TOKEN block.id}}');
  });

  it('refuses to send a prompt with an unfilled placeholder', () => {
    expect(() => fillTemplate('{{label_script}}', {})).toThrow(/label_script/);
  });
});

describe('applyBlockHeaders', () => {
  it('builds headers from the contract and reports blocks without one', () => {
    const result = applyBlockHeaders('{{BLOCK_HEADER_TOKEN b1}}\ntext', contract, ['b1', 'b2']);
    expect(result.text).toBe('### 1. Un caz trăit (15 min)\ntext');
    expect(result.missing).toEqual(['b2']);
  });
});

describe('buildAgenda', () => {
  it('computes continuous clock times from the contract durations', () => {
    const agenda = buildAgenda(contract, '09:00', { timing: 'Orar', activity: 'Activitate', duration: 'Durată' });
    expect(agenda).toContain('| Orar | Activitate | Durată |');
    expect(agenda).toContain('| 09:00–09:15 | Un caz trăit | 15 min |');
    expect(agenda).toContain('| 09:35–10:00 | Harta ta | 25 min |');
  });
});

describe('runQualityTest', () => {
  let outputDir;

  beforeEach(async () => {
    outputDir = await mkdtemp(join(tmpdir(), 'coursecopilot-quality-'));
  });
  afterEach(async () => {
    await rm(outputDir, { recursive: true, force: true });
  });

  const read = name => readFile(join(outputDir, name), 'utf8');

  it('renders the four deliverables of one module from an existing contract', async () => {
    const prompts = [];
    const result = await runQualityTest({
      apiKey: 'test', language: 'ro', moduleIndex: 0, contract, outputDir,
      fetchImpl: fakeFetch({ prompts }),
    });

    expect(await readdir(outputDir)).toEqual(expect.arrayContaining([
      '1-manual-participant.md', '2-fisa-exercitiu-1.md', '3-ghid-trainer.md',
      '4-trainer-flow.md', 'contract.json', 'RAPORT.md',
    ]));
    // labels + manual + 1 exercise + guide + flow; the contract is reused
    expect(result.calls).toBe(5);
    expect(result.costUsd).toBeCloseTo(5 * (1000 * 2 + 2000 * 10) / 1_000_000, 10);
    expect(await read('1-manual-participant.md')).toContain('### 1. Un caz trăit (15 min)');
    for (const prompt of prompts) {
      expect(prompt).not.toMatch(/\{\{(?!BLOCK_HEADER_TOKEN)/);
    }
    expect(prompts[1]).toContain('RO-reflection');
  });

  it('reports truncation, forbidden words and missing block sections', async () => {
    const result = await runQualityTest({
      apiKey: 'test', language: 'ro', moduleIndex: 0, contract, outputDir,
      fetchImpl: fakeFetch({ manualStopReason: 'max_tokens' }),
    });

    const problems = result.problems.join('\n');
    expect(problems).toMatch(/1-manual-participant\.md.*max_tokens/);
    expect(problems).toMatch(/1-manual-participant\.md.*sinergie/);
    expect(problems).toMatch(/3-ghid-trainer\.md.*b3/);
    expect(await read('RAPORT.md')).toContain('max_tokens');
  });

  it('keeps the files already generated when a later call fails', async () => {
    await expect(runQualityTest({
      apiKey: 'test', language: 'ro', moduleIndex: 0, contract, outputDir,
      fetchImpl: fakeFetch({ failOn: 'facilitation guides' }),
    })).rejects.toThrow(/529.*overloaded/);

    const files = await readdir(outputDir);
    expect(files).toContain('1-manual-participant.md');
    expect(files).not.toContain('3-ghid-trainer.md');
  });
});
