import { spawn } from 'node:child_process';

/** Runs a shell command with the input on stdin and returns its stdout. */
export function runAgentCommand(
  command: string,
  input: string,
  signal: AbortSignal,
) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, {
      shell: true,
      signal,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const chunks: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    // Commands may exit before reading all of their input.
    child.stdin.on('error', () => undefined);
    child.on('error', (error) =>
      reject(
        signal.aborted
          ? new Error('The agent was stopped before it finished.')
          : error,
      ),
    );
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(chunks).toString('utf8'));
        return;
      }

      reject(new Error(`The agent command exited with code ${code}.`));
    });
    child.stdin.end(input);
  });
}

/** Agents often wrap the document in an explanation or a code fence. */
export function extractHtmlDocument(output: string) {
  const html = /(?:<!doctype html[^>]*>\s*)?<html[\s\S]*<\/html>/i.exec(
    output,
  )?.[0];

  if (!html) {
    throw new Error('The agent did not return a complete HTML document.');
  }

  return html;
}
