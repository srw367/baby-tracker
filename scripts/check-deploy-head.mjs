// An older build must never replace a newer one on Pages (#144). The deploy job
// runs this inside the `pages` concurrency group: it publishes only when its own
// commit is still the head of main. No token: the repo is public.
// Writes `current=true|false` to GITHUB_OUTPUT; exits 1 if the head can't be read.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// This repository has SHA-256 (64 character) commit ids; SHA-1 ones are 40.
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REF = 'refs/heads/main';

const lsRemoteOrigin = () =>
  execFileSync('git', ['ls-remote', 'origin', REF], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });

// Returns the exit code. `lsRemote` returns `git ls-remote` output or throws.
export function checkDeployHead(env, lsRemote = lsRemoteOrigin) {
  const { GITHUB_SHA: own, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } = env;
  const report = (message) => {
    console.log(message);
    if (summary) appendFileSync(summary, `${message}\n`);
  };
  const fail = (reason) => {
    report(`Nothing published: ${reason}`);
    return 1;
  };

  if (!SHA.test(own ?? '')) return fail('GITHUB_SHA is not a commit id.');
  if (!output) return fail('GITHUB_OUTPUT is not set.');

  let head;
  try {
    // ls-remote also matches longer names ending in REF, so compare exactly.
    head = lsRemote()
      .split('\n')
      .map((line) => line.split('\t'))
      .find(([, ref]) => ref === REF)?.[0];
  } catch {
    // Same message as a missing ref, below.
  }
  if (!SHA.test(head ?? '')) return fail('could not read the head of main.');

  const current = head === own;
  appendFileSync(output, `current=${current}\n`);
  if (current) {
    report(`Publishing ${own}: it is the head of main.`);
  } else {
    // Both ids passed SHA above, so the workflow command holds nothing else.
    const message = `Nothing published: ${own} is no longer the head of main (${head}).`;
    report(message);
    console.log(`::warning::${message}`);
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(checkDeployHead(process.env));
}
