@AGENTS.md

## Claude Code notes: running and testing

There is no test suite. Check a change with type check, lint, and a screenshot of the running app.

### Type check and lint

```bash
npm ci                 # once per fresh container
npx tsc --noEmit -p .
npx eslint <changed files>
```

### Running the app locally

Every route except `/login`, `/api/login` and `/api/shortcuts/*` sits behind a login (`proxy.ts`).
Start the dev server with a throwaway password:

```bash
DASHBOARD_PASSWORD=test npx next dev -p 3123   # run in the background
```

The auth cookie `infoskjerm_auth` is `HMAC-SHA256(key = DASHBOARD_PASSWORD, "authenticated")` as hex
(see `lib/auth.ts`). Add it to the browser context instead of going through the login page.

External services (SmartThings, Entur, met.no and so on) have no credentials in the cloud container,
so their `/api/*` routes return 401/503. Mock the routes you need with `page.route`, using the
types in `lib/types/` (for example `/api/lights` returns `LightRoom[]`).

### Screenshot with Playwright

Playwright and Chromium are already installed. Wait for `load`, not `networkidle`: the dashboard
polls constantly, so it never goes idle.

```js
const { chromium } = require("playwright");
const crypto = require("crypto");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1024, height: 768 } });
  const value = crypto.createHmac("sha256", "test").update("authenticated").digest("hex");
  await ctx.addCookies([{ name: "infoskjerm_auth", value, url: "http://localhost:3123" }]);
  const p = await ctx.newPage();
  await p.route("**/api/lights**", (r) => r.fulfill({ json: [/* LightRoom[] */] }));
  await p.goto("http://localhost:3123/", { waitUntil: "load" });
  await p.getByRole("button", { name: /^Lys$/ }).first().click(); // opens the lights modal
  await p.waitForTimeout(800);
  await p.screenshot({ path: "shot.png" });
  await b.close();
})();
```

Put scripts and screenshots in the scratchpad, not in the repository. Stop the dev server
afterwards (`pkill -f "next dev"`).
