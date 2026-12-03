// Run with: npm run quality:test   (vite-node, because the shared .ts files use syntax
// that Node's built-in type stripping rejects).
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { runQualityTest } from './quality-test.mjs';

const DEFAULT_WORKSPACE_ID = 'wrkspc_01CfRoZ5D1KYnNSLd7i8C1Yz';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

try {
  const language = option('--language', 'ro');
  const moduleNumber = Number(option('--module', '1'));
  const contractPath = option('--contract');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const result = await runQualityTest({
    apiKey: process.env.ANTHROPIC_API_KEY,
    workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || DEFAULT_WORKSPACE_ID,
    language,
    moduleIndex: moduleNumber - 1,
    contract: contractPath ? JSON.parse(await readFile(resolve(contractPath), 'utf8')) : undefined,
    outputDir: resolve(join('quality-test-output', `${stamp}-${language}-m${moduleNumber}`)),
    onProgress: name => process.stderr.write(`Generez: ${name} (poate dura câteva minute)\n`),
  });
  process.stdout.write(
    `\nGata. ${result.calls} apeluri, cost estimat $${result.costUsd.toFixed(3)}, ` +
    `${result.problems.length} probleme găsite automat.\nFișiere: ${result.outputDir}\n`,
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
