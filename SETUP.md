# Put Store Marshal online for free

Once this is done, the site runs on Cloudflare's computers. Yours can be switched off.

| Part | What you get | Cost |
|---|---|---|
| 1. Google key | Speed tests and real visitor history | Free |
| 2. GitHub | A home for the code that Cloudflare can read | Free |
| 3. Cloudflare | The live site, with a free address | Free |
| 4. Test it | Proof that it works | Free |
| 5. Domain and ads | Your own address, then income from ads | A domain costs money each year |

Parts 1 to 4 are all you need to be live. Part 5 can wait.

## 1. Get the Google key

The online version can't run speed tests without this key, because there is no Chrome on Cloudflare.

1. Open https://console.cloud.google.com/projectcreate and create a project called `Store Marshal`.
2. With that project selected at the top of the page, open each link below and press **Enable**:
   - https://console.cloud.google.com/apis/library/pagespeedonline.googleapis.com
   - https://console.cloud.google.com/apis/library/chromeuxreport.googleapis.com
3. Open https://console.cloud.google.com/apis/credentials, then choose **Create credentials** and **API key**.
4. Limit the key, so it's no use to anyone who finds it. Under **API restrictions**, choose **Restrict key** and tick both
   **PageSpeed Insights API** and **Chrome UX Report API**. Leave **Application restrictions** on **None**,
   because Cloudflare doesn't call Google from one fixed address.
5. In this folder, copy `.env.example`, name the copy `.env`, and paste the key straight after `PSI_KEY=`.
6. Run `npm run setup`. Both Google lines should say OK. A new key can take a few minutes to start working.

Keep the key out of chats, screenshots and GitHub. `.env` is already ignored by Git.

## 2. Put the code on GitHub

1. In GitHub Desktop, choose **File**, then **Add local repository**, and pick this `store-marshal` folder.
2. It says this isn't a repository yet. Click **create a repository**, then **Create repository**.
3. Look at the **Changes** list if it shows files. `.env` and `node_modules` must not be there.
4. Click **Publish repository**. It can stay private.

## 3. Put it on Cloudflare

1. Make a free account at https://dash.cloudflare.com/sign-up and confirm your email address.
2. Open **Workers & Pages**, click **Create application** and choose **GitHub**.
3. When GitHub asks, give Cloudflare access to the `store-marshal` repository only.
4. Pick the repository and use these settings:

   | Setting | Value |
   |---|---|
   | Project name | `store-marshal` (it must match the name in `wrangler.jsonc`) |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |

5. Click **Save and Deploy**. When the build finishes, you get an address ending in `.workers.dev`. The site is now live.
6. Add the Google key: open the project, then **Settings**, then **Variables and Secrets**, and click **Add**.
   - Type: **Secret**. A plain text value would be wiped by the next deploy.
   - Name: `PSI_KEY`
   - Value: your key
   - Click **Deploy**.

From now on, every push from GitHub Desktop updates the live site by itself.

## 4. Test the live site

Run this with your own address at the end:

    npm run setup -- https://store-marshal.YOUR-NAME.workers.dev

It checks that the site opens, can read other websites and can reach Google. Then run a full check in your browser.

Some large sites, such as Amazon and Booking.com, block every tool like this. If a check says a site is blocking automated visits, try another one.

## 5. Later: your own domain and ads

1. Buy a domain anywhere, then add it under **Settings**, **Domains & Routes** in the Cloudflare project.
   Then put the new address in `site` in `public/js/config.js`, run `npm run build` and push, so link previews and search engines use it.
2. Wait until people use the site, then apply at https://adsense.google.com.
3. Once approved, fill in `adsense` in `public/js/config.js` (the client number and two slot numbers), run `npm run build` and push.
   This also writes `ads.txt` and updates the privacy page.
4. In AdSense, open **Privacy & messaging** and publish the European consent message.
   Google requires it for visitors in the EEA, UK and Switzerland.

To see where ads will go, run the site on your computer and open http://localhost:4600/?adpreview

## Free limits

Cloudflare's free plan allows 100,000 server requests a day, and pages, images and styles don't count towards that.
One check uses about 18. If you go over, checks stop until the next day. You aren't charged.
