# Rowlight

[Open the live demo](https://amanmeghrajani.github.io/rowlight/) · [Watch the 26-second walkthrough](docs/booking.mp4) · [Check CI](https://github.com/amanmeghrajani/rowlight/actions/workflows/verify.yml)

Two buyers want the same seats. One gets the whole group. The other needs a usable alternative, even if a confirmation disappears after the database commits.

Rowlight is a fictional box office for *Afterglow*, with 168 seats, three performances and no payments. The React and TypeScript seat map supports keyboard navigation, zoom, a [touch-friendly row picker](docs/rows.png) and contiguous suggestions that respect aisles.

[![Afterglow seating plan with E9 and E10 selected](docs/seats.png)](https://amanmeghrajani.github.io/rowlight/)

## Run locally

Use Node.js 22.13+ and npm. From a fresh clone run

```sh
npm run demo
```

Open [127.0.0.1:4316](http://127.0.0.1:4316/). This installs the locked dependencies, builds the UI and runs a loopback Node.js API. SQLite stores synthetic bookings under `.local/`. Node 22 may print an experimental SQLite warning. Use Ctrl+C to stop.

The public build uses IndexedDB. **Race demo → Open another buyer tab** shares a performance between tabs in the same browser profile. To compare different browsers, run the Node version and copy the entire room URL between them. A fresh root URL starts an isolated room.

## Two-minute walkthrough

- **0:00** Start on Friday with E9 and E10 suggested. Use the arrow keys and Space on the map, or try [By row](docs/mobile.png). Selection alone never reserves inventory.
- **0:25** Choose **Race demo**, then **Run seat race**. [Two separate buyers request both seats](docs/race.png). One gets a 30-second hold. Inspect the [conflict](docs/conflict.png) and accept D8 and D9 before that hold expires.
- **0:55** Choose **Hold 2 seats**. The [two-minute timer](docs/hold.png) reflects a deadline checked inside the transaction. A rival cannot confirm someone else's hold.
- **1:20** Check **Simulate lost reply** and confirm. [Retry confirmation](docs/retry.png) reuses the hold ID. Reload and compare the [same ticket reference](docs/tickets.png).

## Why the race is safe

```mermaid
flowchart TD
  UI[React seat map and ticket panel] -->|Local HTTP| API[Node.js and Zod]
  UI -->|Public demo| IDB[IndexedDB readwrite transaction]
  API --> SQL[SQLite BEGIN IMMEDIATE]
  SQL --> Engine[TypeScript booking rules]
  IDB --> Engine
  Engine -->|Expire, validate, apply entire group| Ledger[Commit one performance ledger]
  Ledger -->|Buyer-specific result and revision| UI
```

Both adapters take the lock **before** sampling the clock and reading availability. [The engine](core/office.ts) checks every seat before appending a hold. An accepted attempt is tied to its buyer, performance, room and seat set. Repeating it cannot extend the lease. A confirmation stamps one serial on the original record. Late releases cannot undo a sale. The UI discards old reads and pauses polling across an uncertain write until it can replay that exact request.

## Reproduce the checks

After installation, run the following commands.

```sh
npm run check
npm run race
npx playwright install chromium
npm run e2e
```

In the local [HTTP race](server/race.ts), 32 buyers requested overlapping pairs. One acquired a hold, 31 received conflicts and a new buyer could take the unused seat. Eight confirmations produced one receipt and seven replays. This exercises correctness under contention. It does not estimate production throughput.

Tests include six separate SQLite writers, a database restart, exact expiry boundaries, an HTTP response dropped after commit, competing tabs, keyboard focus and axe accessibility checks. CI exercises both builds. A manual run on the owner's main branch deploys the tested browser build.

## Trade-offs and limits

- A single ledger per room and show keeps atomic transitions easy to audit. SQLite serializes writers. Polling checks availability every 1.25 seconds. Higher traffic would call for partitioned inventory, bounded retention and push updates.
- The hosted demo relies on IndexedDB and the browser clock. A private window, another device or clearing site data creates separate inventory. Browser storage can be unavailable.
- Buyer IDs are demo capabilities held in tab storage. There is no account authentication, payment processing, event admission or automatic pruning. The poster and all performances are fictional.
