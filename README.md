# TigerX — Step 2 CK Exam Planner

A calm, high-clarity study schedule planner tailored for USMLE Step 2 CK preparation.

## Features

- **Broadcast Schedule Views**: Switch between weekly, full-wall, and agenda layouts across your study window.
- **Auto-Spread Engine**: Automatically distributes CMS forms, AMBOSS blocks, and multi-day Self Assessments around leave days and pinned dates.
- **Custom Day Types & Rules**: Customize study day templates, rotation cycles, SA placement strategy, and overflow handling.
- **Local-First & Themeable**: Persists state in `localStorage` with warm alabaster light mode and serene deep charcoal dark mode.

## Development

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Type-check and build for production
- `npm run preview` — Preview the production build locally
- `npm test` — Run unit tests with Vitest
- `npm run test:watch` — Run Vitest in watch mode

## Deployment

Pushes to `main` automatically build and deploy to GitHub Pages via `.github/workflows/deploy.yml` with Vite `base: '/tigerx/'`.
