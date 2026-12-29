# JEREBU / MY

A Malaysia air-quality site built with Next.js, TypeScript and MapLibre/mapcn. It opens with the air near you, in words and as a landscape whose haze follows the level. A map, a page for each of the 16 regions and their stations, and wind add the details. It has a light and a dark theme, and English and Bahasa Malaysia.

| Route | Content |
| --- | --- |
| `/` | The air at one place, or in Malaysia as a whole, a scale that shows how each level looks, places around it and wind |
| `/map` | National map with a list of regions, a key that picks out one level, wind, and replay in demo mode |
| `/places` | Saved places and all 16 regions. The one you choose becomes the place that Home shows |
| `/region/selangor`, `/station/...` | Reading, small map, stations, wind and source, with history in demo mode |
| `/about`, `/privacy`, `/support` | How the site works, sources, storage and location, optional support |

Without a chosen place, Home guesses your region from the country and region code that Cloudflare gives with the request. The guess is labelled "Probably near you" and is not stored. One button pauses everything that moves by itself, and nothing does when the device asks for reduced motion.

## Run locally

Use Node.js 22 or newer and npm:

```sh
npm ci
npm run dev:demo
```

Open http://localhost:3000. Explicit demo mode needs no credentials. Its fixed reference time is 21 September 2026, 12:00 MYT. Stations, readings and history in this mode are synthetic and never represent current conditions. Live failures never fall back to demo values.

For a production build:

```sh
npm run build
npm run start:demo
```

## Cloudflare Workers setup

Cloudflare Workers is the current hosting target. The OpenNext adapter preserves the existing Next.js server-rendered pages and API handlers. Start with `npm ci`, then `npm run build:cloudflare` and `npm run check:cloudflare`. Deployment uses live mode and requires `WAQI_API_TOKEN` as a Production runtime Secret; never configure it as a build variable. For local demo Worker preview, copy `.dev.vars.example` to `.dev.vars` before `npm run preview:cloudflare`. The owner has authorised live operation while WAQI's public donation-supported-use clarification remains pending; this is not provider approval. Use the sanitised public repository for deployment. See [Cloudflare setup](docs/CLOUDFLARE.md) for request limits, the count of wind requests, source semantics and rollback.

## Vercel setup (alternative)

Import this repository as a Next.js project. Use the repository root, the committed npm lockfile and the default `npm run build` command. Begin with `DATA_MODE=demo` in the project environment. No database, tile-service key or paid resource is required for demo mode. This repository does not create a deployment or paid service automatically.

Private live configuration uses `DATA_MODE=live` and a server-only `WAQI_API_TOKEN` in your local `.env.local` or the host's environment settings. Never prefix that token with `NEXT_PUBLIC_`, commit it or include it in screenshots. A token does not establish permission for public use: review [WAQI's terms](https://aqicn.org/api/) and the conditions applicable to your own operator/use before launch.

WAQI AQI is provider-reported and US-EPA-based, distinct from official Malaysian IPU. Source labels, originating-agency credit and observation times remain visible. Live historical storage/replay is not enabled; the project does not manufacture an archive from forecasts or failed requests. Real wind comes from Open-Meteo/ECMWF, with its model, height, valid time, resolution and attribution displayed separately. The wind tile asks for it when it comes into view. The live map asks only when a visitor chooses wind, unless `WIND_START` is `on`.

## Development checks

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
npm run geo:validate
```

After a change to the boundaries, `npm run geo:still` redraws the small still map.

`npm run test:e2e` runs Playwright scenarios after installing the desired Playwright browser binaries and its `ffmpeg`. Ordinary unit tests and explicit demo scenarios require no private provider credential. Browser output belongs in ignored test/evidence directories. Test helpers are not permission to query real providers.

## Source layout

- `src/app/`: routes and server API handlers.
- `src/components/`: pages, sky, tiles, map, wind, history, preferences and support UI.
- `src/lib/`: domain rules and deterministic fixtures.
- `src/server/`: server-side provider access and request controls.
- `public/data/`: licensed administrative boundaries and source metadata.
- `docs/licenses/` and `public/licenses/`: retained third-party notices.
- `tests/e2e/`: browser checks.

## Copyright, credits and support

Copyright 2026 CydBear. JEREBU / MY. The project's ownership notice is separate from the licences for third-party code, fonts, icons, geometry and provider data. See [attribution](docs/ATTRIBUTION.md), [source notes](docs/DATA_SOURCES.md) and the in-app Data & Credits page. No project-wide open-source licence is supplied by this repository.

The owner intentionally publishes the PayPal receiving link, original PayPal/Maybank receiving QR images and recipient name shown on `/support`. These are optional support details, not API credentials. Contributions unlock no features; payment processing happens in PayPal or the user's bank. The application does not confirm transfers. QR payload/payment-app scanning and successful transfers must be independently checked before relying on them.

Public support settings are in `src/lib/project-info.ts`. `supportInLive` controls visibility only; it does not represent provider approval. Core features remain available without contributing. `/privacy` describes browser storage, the rough location from the host, exact location on request and external links.

## Repository scope

This is the sanitised application source. Local secrets, browser profiles, internal build prompts, private correspondence and development evidence are excluded. Keep credentials in environment settings, preserve required attribution, and review deployment-specific privacy, provider limits and reuse conditions before publication of a live service.
