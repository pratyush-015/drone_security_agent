# Perch

A drone security analyst for a simulated logistics park.

I started with a counting problem. There are 15 frames of a blue pickup in the night patrol. How many times did it enter? Perch can point to the first entry, the exit, and the return. The other sightings stay searchable without turning into more visits.

## Try it

The dashboard opens paused at **00:01:00 IST**. Open the two alerts in the activity feed. Click a supporting frame to read the caption that caused the decision. Closing that frame takes you back to the alert.

- Open **Night patrol → Replay from start**. A step is 15 seconds of site time and takes two seconds at 1×.
- In **Frame index**, search for `truck` or `T1`. Try the range 23:58:45 to 00:01:00. Time filters include both ends and can cross midnight.
- In **Ask analyst**, try “When did the truck enter?” followed by “Where was it?” Answers include frame links.
- Run **Safety incident** to see a possible fire and a low battery, or **Routine patrol** for a clean run.
- **Add frame** makes a custom copy through the playhead. Try the smoke preset or enter `Red truck [T2] enters.` Add `Red truck [T2] exits.` and repeat the entry. The last custom run stays in this browser.

## Local setup

Use Node 24 or newer.

```sh
npm ci
npm run dev
```

No login, database server or paid services required. For optional Groq summaries and free-form questions, copy `.env.example` to `.env.local`, set `GROQ_API_KEY` and restart Vite. You can override `GROQ_MODEL` with a Groq chat model supporting JSON mode. Ask analyst → Summarize this patrol requests one sentence. Answers are labelled with their source.

For a static deployment, publish the **contents** of `dist/` after `npm run build`. GitHub Pages runs the local analyst by default. Settings accepts an optional personal Groq session key. That mode calls Groq directly from your browser, keeps the key in React memory and forgets it on reload. Never put a shared key in client code. For a server-held key, run the included Node endpoint with a Vite deployment on Vercel and set the key in server environment variables. Only simulated data belongs in this demo. The server's per-instance limit is for a small demo, not a production quota.

## Checks

```sh
npm test
npm run evaluate
npm run build
npx playwright install chromium
npm run test:ui
```

If Chromium is already installed, set `CHROMIUM_PATH` to its executable instead of downloading a browser. The Groq tests use mocked responses and exercise the fallback.

## How it works

- `src/patrols.ts` supplies captions, site time, position by zone, altitude, speed and battery. The images are generated illustrations. The boxes are anchored to those illustrations. No pixels are classified.
- `src/engine.ts` recognises a small vocabulary in English captions. Use one subject per sentence and stable bracketed IDs like `[P1]`. Track IDs are simulated observations, not guesses from clothing or vehicle colour.
- A gate visit needs an entry. A repeat visit also needs a matching exit. After-hours gate presence needs a continuous ID from 22:00 to 06:00 with at most 20 seconds between samples. Smoke, fire, a person in the utility yard and low battery have separate rules. Acknowledgement is a local review action only.
- `src/indexer.ts` stores frames in IndexedDB with time and object indexes. The current replay bounds every lookup. `src/analyst.ts` builds a summary and resolves common questions locally. Groq receives a limited selection of evidence only when asked. The model cannot trigger alerts or control a drone.

This is a single-browser prototype. The captions are deliberately constrained, it cannot tell whether a visitor is authorised and it does not contact emergency services. I used Codex for implementation, synthetic scenarios and tests, and image generation for the site illustrations.
