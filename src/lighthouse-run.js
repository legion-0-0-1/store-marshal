import run, { desktopConfig } from 'lighthouse';
import { launch } from 'chrome-launcher';

const [url, strategy, chromePath] = process.argv.slice(2);
const KEEP = ['requestedUrl', 'finalDisplayedUrl', 'lighthouseVersion', 'fetchTime', 'categories', 'audits', 'runtimeError'];
// Large raw dumps the report never uses.
const DROP = ['script-treemap-data', 'main-thread-tasks', 'full-page-screenshot', 'network-dependency-tree-insight'];

let chrome, message;
process.on('message', () => { try { chrome?.kill(); } catch { /* already closed */ } process.exit(); });
try {
  chrome = await launch({ chromePath, logLevel: 'silent', chromeFlags: ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio'] });
  const { lhr } = await run(url, { port: chrome.port, output: 'json', logLevel: 'silent', disableFullPageScreenshot: true }, strategy === 'desktop' ? desktopConfig : undefined);
  for (const id of DROP) delete lhr.audits[id];
  message = { local: true, lighthouseResult: Object.fromEntries(KEEP.map((k) => [k, lhr[k]])) };
} catch (e) {
  message = { error: e.message || 'Lighthouse failed' };
}
// Windows can hold the temporary profile open for a moment. That doesn't affect the result.
try { chrome?.kill(); } catch { /* ignore */ }
process.send(message, () => process.exit());
