# Build a serverless Snowflake App Runtime app with React

In this tutorial you build **Sales Pulse**, a small React (Next.js) dashboard that reads live data from a Snowflake table and runs on **serverless compute** in Snowflake App Runtime.

Serverless compute starts your app when someone opens it and suspends it after an idle period, so you don't pay to keep it running between uses.

![The finished Sales Pulse app](images/app-deployed.png)

**What you will do**

1. Create a synthetic sales dataset with SQL.
2. Write a minimal React app (about 100 lines of your own code).
3. Configure it for serverless compute in `app.yml`.
4. Run it locally.
5. Deploy it, using either the **Snowflake CLI** (Path A) or **Snowsight Workspaces** (Path B).
6. Open, share, and monitor the app.

**Time:** about 30 minutes.

> Serverless compute for Snowflake App Runtime is a [Preview Feature](https://docs.snowflake.com/en/release-notes/preview-features). See [Serverless compute](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/serverless) for details.

---

## Why serverless

Many internal apps sit idle most of the day: a dashboard someone checks each morning, an approval tool used a few times a week, a report opened at month end. With serverless compute, an App Runtime app **runs only while people use it**. You don't size, start, or stop any infrastructure yourself.

What you get:

- **No idle cost.** Snowflake starts the app when a request arrives and suspends it after an idle period, so you don't pay to keep it running between uses.
- **Nothing to provision.** You don't create compute pools, build container images, or write Dockerfiles. You set one line in `app.yml` and deploy.
- **A stable URL you choose.** Set `url_prefix` and the app lives at `https://<url_prefix>-apps.<org>-<account>.<region>.<cloud>.snowflake.app`. The address stays the same across redeploys and suspend/resume cycles.
- **Per-app cost.** Each serverless app reports its own [credit usage](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/cost), so you can see what each app costs.
- **Built-in sign-in and governance.** Users sign in with their Snowflake credentials, and the app queries data inside Snowflake with no passwords or keys to store.
- **Scale when you need it.** Each instance has 2 vCPU and 4 GiB of memory. Raise `max_instances` to scale out under load, or set `min_instances` to `1` to keep the app warm. See [Scale a serverless app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/scale-and-suspend).

### Serverless or managed compute?

App Runtime also offers **managed compute**, which is always on and generally available. You choose the compute when you create the app, and you can't change it later.

| | Serverless (this tutorial) | Managed compute |
| --- | --- | --- |
| Status | Public Preview, opt in with `compute_resource: SERVERLESS` | Generally available, the default |
| Start and suspend | Starts on the first request and suspends when idle (unless `min_instances` ≥ 1) | Always on until you suspend it |
| Requests while suspended | The request waits while the app resumes, then gets its response | Requests fail until the app finishes resuming |
| Cost attribution | Credits reported per app | Credits reported for the account's compute |
| Observability | Event-table logs | Event-table logs, metrics, and lifecycle events |

Choose serverless for apps with intermittent traffic. Choose managed compute when the app must always be running or you need metrics and lifecycle events.

---

## How it works

![Animated example of a serverless app that starts on a request, serves it, waits through an idle timer, and scales to zero](https://docs.snowflake.com/static/images/screens/snowflake-app-runtime-serverless-idle-cycle.gif)

*Animation: Snowflake documentation.*

**The lifecycle of a serverless app**

1. **A request arrives.** If the app is suspended, Snowflake starts it. The request waits and then gets its response once the app is up.
2. **The app serves requests** while people use it.
3. **The app goes idle.** When no requests arrive for the idle period (3600 seconds, or 1 hour, by default), Snowflake suspends it and you stop paying for compute.
4. **The next request resumes it**, and the cycle repeats.

Only the running container suspends and resumes. The Application Service, its deployed package, its configuration, and its URL persist.

**What happens on each request**

```text
 Browser ──HTTPS──▶ Snowflake (TLS + sign-in) ──▶ Your app (Next.js) ──SQL──▶ Snowflake table
                    *.snowflake.app                serverless instance       SAR_TUTORIAL_DB.SALES
```

1. A user opens the app's `snowflake.app` URL.
2. Snowflake terminates TLS and **authenticates the user** before forwarding the request. Your app never handles passwords.
3. Your app runs a SQL query using credentials Snowflake gives it at runtime. This tutorial uses **owner's rights**: queries run as the role that deployed the app, so every viewer sees the same data. Apps that need per-user data can use [caller's rights](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/query-snowflake) instead.
4. The app renders the result and returns the page.

**What happens when you deploy**

When you run `snow app deploy` (or select **Deploy** in Workspaces), Snowflake uploads your source code, runs the `install` and `build` commands from `app.yml` **remotely**, stores the result as a new immutable version, and starts it. Before sending traffic to the new version, Snowflake checks your app's `health_check` route (`/status`). Your laptop never builds a container.

**Design for a fresh start**

Because a serverless app can suspend at any time, in-memory caches and files written to local disk don't survive a restart. Keep anything that must persist in Snowflake tables, and let the app rebuild disposable caches when they're missing. The Sales Pulse app queries Snowflake on every request, so it has no state to lose. See [Design for ephemeral compute](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/serverless#label-snowflake-app-runtime-serverless-state-caching).

---

## Prerequisites

- A **paid** Snowflake account in an AWS, Azure, or Google Cloud commercial region. Trial accounts and government regions aren't supported. See [Limitations](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/limitations).
- **Serverless compute enabled** for your account. If it isn't, contact your Snowflake account team.
- A role that can create a database, create Application Services in that schema, and use a warehouse. This tutorial uses `COMPUTE_WH`. See [Privileges](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/privileges).
- **Path A only:**
  - [Snowflake CLI](https://docs.snowflake.com/en/developer-guide/snowflake-cli/installation) 3.30.0 or later (run `snow --version`, then `snow upgrade` if needed), with a [connection](https://docs.snowflake.com/en/developer-guide/snowflake-cli/connecting/configure-connections) to your account.
  - [Node.js](https://nodejs.org/en/download) 22 or later.

> **Pick one role and use it for every step.** The role that first deploys an app owns it permanently, and the app's queries run as that role. That role must be able to read the table you create in Step 1.

---

## Step 1: Create the synthetic dataset

Open a SQL worksheet in Snowsight (or use `snow sql`) and run [`sql/01_create_dataset.sql`](sql/01_create_dataset.sql):

```sql
CREATE DATABASE IF NOT EXISTS SAR_TUTORIAL_DB;
CREATE SCHEMA IF NOT EXISTS SAR_TUTORIAL_DB.SALES;
USE SCHEMA SAR_TUTORIAL_DB.SALES;

CREATE OR REPLACE TABLE SALES_ORDERS AS
SELECT
    SEQ4() + 1                                                          AS ORDER_ID,
    DATEADD(day, -UNIFORM(0, 364, RANDOM()), CURRENT_DATE())            AS ORDER_DATE,
    ARRAY_CONSTRUCT('North','South','East','West')[UNIFORM(0,3,RANDOM())]::STRING           AS REGION,
    ARRAY_CONSTRUCT('Laptop','Monitor','Keyboard','Mouse','Headset')[UNIFORM(0,4,RANDOM())]::STRING AS PRODUCT,
    UNIFORM(1, 10, RANDOM())                                            AS QUANTITY,
    ROUND(UNIFORM(20, 1500, RANDOM()) + UNIFORM(0, 99, RANDOM()) / 100, 2) AS UNIT_PRICE,
    QUANTITY * UNIT_PRICE                                               AS AMOUNT
FROM TABLE(GENERATOR(ROWCOUNT => 5000));

SELECT REGION, COUNT(*) AS ORDERS, ROUND(SUM(AMOUNT), 0) AS REVENUE
FROM SALES_ORDERS
GROUP BY REGION
ORDER BY REVENUE DESC;
```

[`GENERATOR`](https://docs.snowflake.com/en/sql-reference/functions/generator) creates 5,000 rows, and [`UNIFORM`](https://docs.snowflake.com/en/sql-reference/functions/uniform) fills them with random regions, products, quantities, and prices.

**Expected result:** four rows, one per region, each with about 1,250 orders. The numbers are random, so yours will differ:

```text
| REGION | ORDERS | REVENUE |
|--------+--------+---------|
| West   | 1280   | 5256038 |
| North  | 1220   | 5143183 |
| South  | 1230   | 5133217 |
| East   | 1270   | 5070108 |
```

![Snowsight showing the query result: four rows, one per region](images/snowsight-01-dataset.png)

---

## Step 2: Create the React app

The app is a standard Next.js project. Create a folder named `sales-pulse` with the files below, or copy the [`sales-pulse/`](sales-pulse) folder from this repository.

```text
sales-pulse/
├── app.yml               # Snowflake App Runtime manifest (Step 3)
├── package.json
├── next.config.mjs
├── tsconfig.json
├── public/icon.svg       # icon shown for the app in Snowsight
├── lib/snowflake.ts      # Snowflake client
└── app/
    ├── layout.tsx
    ├── globals.css
    ├── page.tsx          # the dashboard
    └── status/route.ts   # health check for serverless
```

### `package.json`

The only Snowflake-specific packages are the [Snowflake App Runtime SDK for Node.js](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/nodejs-sdk) (`@snowflake/sar-sdk`) and the [Snowflake Node.js driver](https://docs.snowflake.com/en/developer-guide/node-js/nodejs-driver) (`snowflake-sdk`).

```json
{
  "name": "sales-pulse",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  },
  "dependencies": {
    "@snowflake/sar-sdk": "0.1.0",
    "next": "^16.4.6",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "snowflake-sdk": "^3.4.1"
  },
  "devDependencies": {
    "@types/node": "^26.6.11",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "typescript": "^7.0.2"
  }
}
```

### `next.config.mjs`

Snowflake App Runtime runs the Next.js **standalone** server.

```js
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output is what Snowflake App Runtime runs.
  output: "standalone",
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  // Load the Snowflake drivers from node_modules at runtime.
  serverExternalPackages: ["@snowflake/sar-sdk", "snowflake-sdk"],
};

export default nextConfig;
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "esnext"],
    "strict": true,
    "noEmit": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

### `lib/snowflake.ts`: the Snowflake client

There are no passwords or keys in this file. When deployed, the SDK uses the token that Snowflake gives the app. On your machine, it uses your default Snowflake CLI connection. See [Query Snowflake from an app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/query-snowflake).

```ts
// One Snowflake client per server process.
// Deployed: uses the token Snowflake mounts into the app (owner's rights).
// Local:    uses your default Snowflake CLI connection.
import { createSarClient, type SarClient } from "@snowflake/sar-sdk";
import { createConnectionOptions, fromDefault } from "@snowflake/sar-sdk/auth";
import { createConnectionManager } from "@snowflake/sar-sdk/connections";
import { createFetchClient } from "@snowflake/sar-sdk/http";
import { createQueryClient } from "@snowflake/sar-sdk/query";
import { createSecretsClient } from "@snowflake/sar-sdk/secrets";
import driver from "snowflake-sdk";

driver.configure({ logLevel: "ERROR" });

let client: SarClient | undefined;

export function snowflake(): SarClient {
  if (!client) {
    const connection = fromDefault();
    connection.clientStoreTemporaryCredential = true;
    const options = createConnectionOptions(connection);
    client = createSarClient({
      queryClient: createQueryClient(createConnectionManager(options, { driver })),
      fetchClient: createFetchClient(options),
      secretsClient: createSecretsClient(),
    });
  }
  return client;
}
```

### `app/page.tsx`: the dashboard

This is a React Server Component. It runs the query on the server for each request and renders the result as HTML, so no Snowflake credentials ever reach the browser.

```tsx
import { snowflake } from "@/lib/snowflake";

// Query Snowflake on every request (no build-time caching).
export const dynamic = "force-dynamic";

const TABLE = "SAR_TUTORIAL_DB.SALES.SALES_ORDERS";

type RegionRow = { REGION: string; ORDERS: string; REVENUE: string };

export default async function Home() {
  const { rows } = await snowflake().query<RegionRow>(`
    SELECT REGION, COUNT(*) AS ORDERS, ROUND(SUM(AMOUNT), 0) AS REVENUE
    FROM ${TABLE}
    GROUP BY REGION
    ORDER BY REVENUE DESC
  `);

  const totalRevenue = rows.reduce((sum, r) => sum + Number(r.REVENUE), 0);
  const totalOrders = rows.reduce((sum, r) => sum + Number(r.ORDERS), 0);
  const maxRevenue = Math.max(...rows.map((r) => Number(r.REVENUE)));
  const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

  return (
    <main>
      <h1>Sales Pulse</h1>
      <p className="subtitle">Live from Snowflake, served by a serverless App Runtime app.</p>

      <section className="kpis">
        <div className="card">
          <span>Total revenue</span>
          <strong>{usd(totalRevenue)}</strong>
        </div>
        <div className="card">
          <span>Total orders</span>
          <strong>{totalOrders.toLocaleString()}</strong>
        </div>
      </section>

      <section className="card">
        <h2>Revenue by region</h2>
        {rows.map((r) => (
          <div key={r.REGION} className="bar-row">
            <span className="label">{r.REGION}</span>
            <div className="bar" style={{ width: `${(Number(r.REVENUE) / maxRevenue) * 100}%` }} />
            <span className="value">{usd(Number(r.REVENUE))}</span>
          </div>
        ))}
      </section>
    </main>
  );
}
```

> Snowflake `NUMBER` values come back as strings, which is why the code wraps them in `Number(...)`.

### `app/status/route.ts`: the health check

On serverless compute, Snowflake calls this route to decide whether a new version is ready. It must answer immediately, so it doesn't query Snowflake. See [Health check](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/app-yml#label-snowflake-app-runtime-app-yml-health-check).

```ts
// Health check used by serverless compute. Must answer instantly (< ~100 ms).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok" });
}
```

### `app/layout.tsx`

```tsx
import "./globals.css";

export const metadata = { title: "Sales Pulse" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

### `app/globals.css`

```css
body { margin: 0; font-family: system-ui, sans-serif; background: #f4f7fb; color: #11243b; }
main { max-width: 760px; margin: 48px auto; padding: 0 20px; }
h1 { margin: 0; font-size: 32px; }
h2 { margin: 0 0 16px; font-size: 18px; }
.subtitle { color: #5b6b80; margin: 6px 0 28px; }
.kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
.card { background: #fff; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.card span { display: block; color: #5b6b80; font-size: 14px; }
.card strong { font-size: 28px; }
.bar-row { display: grid; grid-template-columns: 70px 1fr 120px; align-items: center; gap: 12px; margin: 10px 0; }
.bar-row .label, .bar-row .value { color: #11243b; font-size: 14px; }
.bar-row .value { text-align: right; }
.bar { height: 22px; background: #29b5e8; border-radius: 6px; }
```

### `public/icon.svg`

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#11243b"/><rect x="14" y="34" width="8" height="16" rx="2" fill="#29b5e8"/><rect x="28" y="24" width="8" height="26" rx="2" fill="#29b5e8"/><rect x="42" y="14" width="8" height="36" rx="2" fill="#29b5e8"/></svg>
```

---

## Step 3: Configure serverless compute in `app.yml`

`app.yml` tells Snowflake where to deploy the app, how to build and run it, and which compute to use. The CLI can generate the deployment fields for you. From the `sales-pulse` folder, run:

```bash
snow app setup --app-name SALES_PULSE --database SAR_TUTORIAL_DB --schema SALES --warehouse COMPUTE_WH
```

```text
Initialized Snowflake App Runtime project in app.yml.
  database: SAR_TUTORIAL_DB  (user input)
  schema: SALES  (user input)
  warehouse: COMPUTE_WH  (user input)
```

Then edit `app.yml` so it matches the following. The lines that make the app serverless are `compute_resource: SERVERLESS` and `health_check: /status`.

```yaml
version: 2

name: SALES_PULSE
database: SAR_TUTORIAL_DB
schema: SALES
query_warehouse: COMPUTE_WH

# Run on serverless compute: starts on the first request, suspends when idle.
compute_resource: SERVERLESS
url_prefix: sales-pulse

label: "Sales Pulse"
description: "Revenue by region, served from a serverless Snowflake App Runtime app."
icon: "public/icon.svg"

runtime: node

install:
  commands:
    - ["npm", "ci", "--include=dev"]

build:
  commands:
    - ["npm", "run", "build"]
    - ["cp", "-r", ".next/static", ".next/standalone/.next/static"]
    - ["cp", "-r", "public", ".next/standalone/public"]
    - ["rm", "-rf", "node_modules", ".next/node_modules", ".next/cache"]

run:
  command: ["node", ".next/standalone/server.js"]

# Serverless checks this path to decide whether a new version is ready.
health_check: /status

ignore:
  - node_modules
  - .env*
  - .next
  - .git
  - snowflake.log
```

| Key | What it does |
| --- | --- |
| `compute_resource: SERVERLESS` | Runs the app on serverless compute. You set this once, at the first deploy, and can't change it later. |
| `url_prefix` | Sets the app's address: `https://<url_prefix>-apps.<org>-<account>.<region>.<cloud>.snowflake.app`. It must be unique in your account. |
| `query_warehouse` | The warehouse the app's queries run on. |
| `install` / `build` / `run` | The commands Snowflake runs to build your app remotely and then start it. |
| `health_check` | The route Snowflake checks to confirm the app is up. |
| `label` / `description` / `icon` | How the app appears in Snowsight. |

Full reference: [app.yml reference](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/app-yml).

> **Defaults you get for free:** one instance (2 vCPU / 4 GiB), and a suspend after 3600 seconds (1 hour) with no requests. To keep the app warm or let it scale out, see [Scale a serverless app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/scale-and-suspend).

---

## Step 4: Run the app locally (optional)

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Locally, the app queries Snowflake through your **default** Snowflake CLI connection, so make sure that connection points at the account and role from Step 1. If the page shows an error like `Database 'SAR_TUTORIAL_DB' does not exist or not authorized`, your default connection is pointing somewhere else. See [Troubleshooting](#troubleshooting).

You should see the same dashboard as at the top of this page. Your numbers will differ, because the data is random.

---

## Step 5, Path A: Deploy with the Snowflake CLI

From the `sales-pulse` folder:

**1. Validate the manifest.**

```bash
snow app validate
```

```text
Bundling source files for 'SALES_PULSE'
Valid Snowflake App Runtime project.
```

**2. Deploy.** Snowflake uploads your source, builds it remotely, and starts the app. You don't need Docker or a compute pool.

```bash
snow app deploy
```

```text
Deploying application service SALES_PULSE.
Checking per-account URL certificate...
[14:47:11] Status: RUNNING
[14:47:26] Status: PENDING
[14:47:34] Status: DONE
App ready at https://sales-pulse-apps.<org>-<account>.<region>.<cloud>.snowflake.app
```

In our test, the deploy took under a minute.

> **First serverless deploy in your account?** The CLI may stop and report that Snowflake is issuing your account's TLS certificate. This can take up to three hours. Run `snow app deploy` again once it finishes. See [Troubleshooting](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/troubleshooting#label-snowflake-app-runtime-troubleshooting-serverless-certificate).

**3. Open the app.**

```bash
snow app open
```

Continue to [Step 6](#step-6-open-the-app).

---

## Step 5, Path B: Deploy from Snowsight Workspaces

You can build, preview, and deploy entirely in the browser, with nothing to install. See [Develop in Snowsight Workspaces](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/workspaces).

> Do **either** Path A or Path B with these exact names. If you already deployed with Path A, change `name` and `url_prefix` in `app.yml` before you deploy from Workspaces (for example `name: SALES_PULSE_WS` and `url_prefix: sales-pulse-ws`). Each `url_prefix` must be unique in your account.

> Use the same role you used in Step 1. Check the role selector at the top of the editor, or switch roles from your name at the bottom-left of Snowsight.

**1. Open Workspaces.** In the navigation menu, under **Work with data**, select **Workspaces**.

![Workspaces in the Snowsight navigation menu](images/snowsight-02-workspaces.png)

**2. Upload the project.** In the file explorer, select **+ Add new** » **Upload folder** and choose your `sales-pulse` folder from Step 2. Don't upload `node_modules` or `.next`. Snowsight recognizes the folder as an app because it contains `app.yml`.

![The + Add new menu, with Upload folder near the bottom](images/snowsight-03-add-new-menu.png)

> **Starting from scratch instead?** **+ Add new** » **Next.js App** creates a starter project. You can replace its files with the ones from Steps 2 and 3.

**3. Check `app.yml`.** Open `sales-pulse/app.yml` and confirm that it contains `compute_resource: SERVERLESS` and `health_check: /status`. The **Preview** and **Deploy** buttons appear at the top of the editor.

![The uploaded project with app.yml open](images/snowsight-04-project-files.png)

**4. Preview.** Select **Preview**. Snowflake installs dependencies, starts a private dev server, and shows the running app beside your code. The first start takes a minute or two, and later edits reload it in place.

![The app running in the Preview pane](images/snowsight-05-preview.png)

**5. Deploy.** Select **Deploy** and wait for it to finish, which takes about a minute or two. Snowsight then shows the app's page. On the **Info** tab, confirm **Compute resource: Serverless** and **Auto suspend seconds: 3,600**, and find the app's **URL**. Select **Launch app** to open it.

![The deployed app's Info tab: Serverless compute, auto suspend, and URL](images/snowsight-06-app-info.png)

To redeploy after changes, select **Deploy** again.

---

## Step 6: Open the app

Open the app URL in your browser. Snowflake checks who you are before the app sees the request, so you sign in with your normal Snowflake credentials:

![Snowflake sign-in page for the app](images/app-sign-in.png)

After you sign in, you see the dashboard at the app's own `snowflake.app` address:

![The deployed Sales Pulse dashboard](images/app-deployed.png)

If nobody has used the app recently, the first request starts it. That request waits a few seconds and then loads. The app's URL stays the same across redeploys.

You can also manage every app in Snowsight under **Apps** » **App Runtime admin**. Each card shows the app's status, compute resource, serverless credits used, and **Stop**, **Open**, and **Share** buttons:

![App Runtime admin listing Sales Pulse apps](images/snowsight-07-app-runtime-admin.png)

---

## Step 7: Share the app (optional)

To let another role use the app, grant `USAGE` on the database, schema, and Application Service ([`sql/02_share_app.sql`](sql/02_share_app.sql)):

```sql
GRANT USAGE ON DATABASE SAR_TUTORIAL_DB TO ROLE ANALYST;
GRANT USAGE ON SCHEMA SAR_TUTORIAL_DB.SALES TO ROLE ANALYST;
GRANT USAGE ON APPLICATION SERVICE SAR_TUTORIAL_DB.SALES.SALES_PULSE TO ROLE ANALYST;
```

You can also share from Snowsight: **Apps** » **App Runtime admin**, then **Share** on the app's card » **Add role**. Then send the URL to people who have that role.

This app uses **owner's rights**, so every viewer sees the same data, queried as the role that deployed the app. To show each user only their own data, use [caller's rights](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/query-snowflake). See [Share an app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/access-control) for more patterns.

---

## Step 8: Monitor the app

Check the service and its serverless settings:

```sql
SHOW APPLICATION SERVICES IN SCHEMA SAR_TUTORIAL_DB.SALES;
```

Look for `status = RUNNING`, `compute_resource = SERVERLESS`, `auto_suspend_secs = 3600`, `min_instances = 0`, and `max_instances = 1`.

Read live logs from the `sales-pulse` folder:

```bash
snow app events --last 50
```

```text
level=info msg="[RUN] Starting application" command="node .next/standalone/server.js"
level=info msg="Application started" pid=11
▲ Next.js 16.5.2
- Local:         http://localhost:8080
✓ Ready in 0ms
```

Serverless apps send **logs only** to the event table. Metrics and lifecycle events aren't available. See [Monitor an app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/observability) and [Cost](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/cost) to track per-app credit usage.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `compute_resource SERVERLESS is not enabled for this account.` | Serverless compute isn't enabled for your account. Contact your Snowflake account team. Also confirm you're on Snowflake CLI 3.30.0 or later. |
| The deploy stops while the TLS certificate is issued | This is normal for the first serverless deploy in an account and can take up to 3 hours. Re-run `snow app deploy` afterwards. |
| Locally: `Database 'SAR_TUTORIAL_DB' does not exist or not authorized` | Your **default** Snowflake CLI connection points to another account or role. Set `default_connection_name` in `~/.snowflake/config.toml` to the right connection. |
| Locally: `Snowflake configuration must not be accessible by other users` | Restrict permissions on your config files: `chmod 600 ~/.snowflake/*.toml`. |
| Deployed page shows an error, but the health check passes | The role that deployed the app can't read the table. Deploy with the role that ran Step 1, or grant it `SELECT` on `SAR_TUTORIAL_DB.SALES.SALES_ORDERS`. Check `snow app events` for the query error. |
| `app did not become healthy within 1m0s` | The `/status` route is missing, or `health_check` isn't set in `app.yml`. Keep `/status` fast, and never query Snowflake from it. |
| `url_prefix` conflict | Another app in your account already uses that prefix. Choose a different `url_prefix`. |

More fixes: [Troubleshoot Snowflake App Runtime apps](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/troubleshooting).

---

## Clean up

From the `sales-pulse` folder, remove the app. This can't be undone:

```bash
snow app teardown --force
```

If you deployed from Workspaces, drop that app with SQL instead (use the `name` from your `app.yml`). See [DROP APPLICATION SERVICE](https://docs.snowflake.com/en/sql-reference/sql/drop-application-service):

```sql
DROP APPLICATION SERVICE IF EXISTS SAR_TUTORIAL_DB.SALES.SALES_PULSE_WS;
```

Then drop the dataset ([`sql/99_cleanup.sql`](sql/99_cleanup.sql)):

```sql
DROP DATABASE IF EXISTS SAR_TUTORIAL_DB;
```

---

## What you built

- A synthetic dataset created with plain SQL.
- A React (Next.js) app that queries Snowflake with no stored credentials.
- A serverless deployment that starts on demand, suspends when idle, and has a stable URL and its own credit usage.

### Next steps

- [Scale a serverless app](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/scale-and-suspend): `min_instances`, `max_instances`, and idle timeout.
- [Query Snowflake](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/query-snowflake): add caller's rights for per-user data.
- [Snowflake App Runtime SDK for Node.js](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/nodejs-sdk)
- [Get started with Snowflake App Runtime](https://docs.snowflake.com/en/developer-guide/snowflake-app-runtime/getting-started)
