// Runs Google's Lighthouse on this computer, using Chrome, Edge or Brave.
// Each test gets its own process so a heavy page can't freeze the site.
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { env } = process;
const BROWSERS = [
  env.CHROME_PATH,
  ...[env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [`${d}\\Google\\Chrome\\Application\\chrome.exe`, `${d}\\Microsoft\\Edge\\Application\\msedge.exe`, `${d}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
const browser = BROWSERS.find((p) => p && existsSync(p));

let queue = Promise.resolve();

const run = (url, strategy, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new Error('Cancelled'));
  const child = fork(fileURLToPath(new URL('./lighthouse-run.js', import.meta.url)), [url, strategy, browser], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  // Asks the process to close its browser first. Killing it outright would leave the browser running.
  const stop = () => { if (child.connected) child.send('stop'); setTimeout(() => child.kill(), 5_000).unref(); };
  const timer = setTimeout(stop, 150_000);
  signal?.addEventListener('abort', stop, { once: true });
  child.once('message', (m) => (m.error ? reject(new Error(m.error)) : resolve(m)));
  child.once('error', reject);
  child.once('exit', () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); reject(new Error('Lighthouse stopped early')); });
});

// One at a time: two tests at once would slow each other down and spoil the numbers.
export const lighthouse = !browser ? undefined : (url, strategy, signal) => {
  const job = queue.then(() => run(url, strategy, signal));
  queue = job.catch(() => {});
  return job;
};
