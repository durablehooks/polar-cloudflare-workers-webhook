# Polar webhooks with Cloudflare Workers

Record product entitlements for paid orders in D1. This template accepts `order.paid` at `POST /webhook`, verifies the signature and writes one row per `order_id` to `entitlements`.

## Run the signed HTTP test

Use Node.js 26 and npm on macOS or Linux. Choose **Use this template** or clone the example.

```sh
git clone https://github.com/durablehooks/polar-cloudflare-workers-webhook.git
cd polar-cloudflare-workers-webhook
npm ci
npm test
```

After installation the test runs locally. No login, provider credentials, tunnel or deployment is needed. [test.js](test.js) starts Wrangler with local D1 on a free loopback port. It uses the pinned Durablehooks CLI (`dh dev --as polar` and `dh trigger --dev`) to sign [fixture.json](fixture.json) with a disposable key.

| Request | Expected result |
| --- | --- |
| Body changed after signing | 401, rejected |
| First valid event | 201, row inserted |
| Repeat and fresh delivery of the same resource | 200, existing row preserved |

The test reads back the row, checks its values and removes the temporary state. To try a different payload, edit the synthetic fixture and the corresponding expectation in test.js, then rerun `npm test`.

## Adapt the handler

Start with [the route](worker.js) and [handler.js](handler.js). Configure `POLAR_WEBHOOK_SECRET` as a server-side secret binding. Never commit the key. Use Raw format and a Standard Webhooks signing secret. Legacy Polar secrets need rotation. The all-zero D1 ID is a local placeholder. Apply schema.sql to your chosen database and add customer ownership and refund handling before granting access.

D1 enforces uniqueness at insert time, including when two deliveries race. Keep that constraint when migrating the schema. If you add external work, enqueue it transactionally and make the consumer idempotent.

[Provider documentation](https://polar.sh/docs/integrate/webhooks/endpoints) · [Local webhook testing](https://durablehooks.com/docs/local-development) · [Durablehooks CLI](https://durablehooks.com/docs/cli) · [Apache 2.0](LICENSE)
