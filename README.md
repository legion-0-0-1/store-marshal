# Store Marshal

Checks any website's speed, accessibility, search listing and security, then shows what to fix first.
Fixed rules only: no AI and no database.

## Run it on your computer

You need Node 22.19 or newer, and Chrome, Edge or Brave for the speed test.

    npm install
    npm run dev

Open http://localhost:4600. Run `npm test` after changing a rule.

Speed is measured with Lighthouse in a hidden browser window on your computer, one test at a time.

## Add the Google key and put it online

See [SETUP.md](SETUP.md). Without a key, the Visitors floor and INP show as "Not measured", and an online copy can't test speed.

    npm run setup

tells you what is set up and what is left.

## Make it yours

Edit `public/js/config.js`, then run `npm run build`.

| Setting | What it does |
|---|---|
| `owner` | Your name, portfolio and contact page, used in the footer, About page and developer offers |
| `contactEmail` | Optional. Adds an email address beside the contact link |
| `adsense` | Turns ads on, writes `ads.txt` and updates the privacy page |

To see where ads will appear, open http://localhost:4600/?adpreview

## Where things are

| Path | Purpose |
|---|---|
| `public/js/engine/checks.js` | Every rule, limit and piece of advice |
| `public/js/engine/audit.js` | Collects a site's data and runs the rules |
| `public/js/job.js`, `dock.js` | The running check and its floating bar |
| `public/js/building.js` | The building, the lift and the waiting game |
| `public/js/hire.js` | The "Need a developer?" offer in reports |
| `public/js/main.js` | Moves between pages without stopping a check |
| `src/api.js` | Fetches public pages and Google's data safely, and counts visits for the private stats page |
| `src/lighthouse.js` | Runs the speed test on your computer |
| `src/stats.js` | The visit counter and the queries behind the private stats page |
| `server.js`, `worker.js` | Run it locally or on Cloudflare |
| `scripts/check-setup.js` | Checks the Google key and the live site |
| `scripts/build-pages.js` | Writes every HTML page. Edit this, not the pages |

It reads public pages only, identifies itself as StoreMarshal, and stops when a site blocks it.
