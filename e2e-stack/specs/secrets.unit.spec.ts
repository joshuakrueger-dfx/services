/**
 * Keys and recovery words stay out of what a test leaves behind (fixtures/secrets.ts). It reads the spec files as text and
 * needs no stack and no browser, so it runs in the project `coverage-gate` with the light checks.
 *
 * Covered: a spec file that makes, enters or shows a key or recovery words keeps no recording of its pages; no spec file
 * hands one to `fill`, which writes it into the report; no message of an assertion names one.
 */

import * as fs from 'fs';
import * as path from 'path';
import { expect, test } from '@playwright/test';

const files = fs.readdirSync(__dirname, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts'));
const source = (name: string): string => fs.readFileSync(path.join(__dirname, name), 'utf8');
const having = (pattern: RegExp, names = files): string[] => names.filter((name) => pattern.test(source(name)));

const SHOWS_A_SECRET =
  /\b(randomRegtestWif|randomMnemonic|enterWallet|enterRefused|shownWords|recoveryWords|showWordsButton)\(/;

test('a spec file with a key or recovery words on its pages keeps no recording of them', () => {
  // The shared files run in the worker of the run's wallet, which a recording option of their own would replace.
  const specs = files.filter((name) => name.endsWith('.spec.ts') && !name.startsWith('shared') && !/unit/.test(name));
  const shown = having(SHOWS_A_SECRET, specs);
  expect(shown).toContain('passkey-wallets-recognition.spec.ts');
  expect(shown.filter((name) => !/^keepSecretsOutOfArtifacts\(\);$/m.test(source(name)))).toEqual([]);
});

test('no key and no recovery words are handed to fill', () => {
  expect(having(/\.fill\((input\.words|words|mnemonic|eleven|secret|[\w.()]*\.?wif)\)/)).toEqual([]);
  expect(source('fixtures/further-wallets.ts')).not.toContain('.fill(text)');
});

test('no message of an assertion names a key or a recovery word', () => {
  const named = /`[^`\n]*(a request carried|the ciphertext holds|the shown word)[^`\n]*\$\{(secret|plain|word)\b/;
  expect(having(named)).toEqual([]);
});
