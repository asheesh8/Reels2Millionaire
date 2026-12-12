# Faceless Studio (web)

The studio dashboard in the Arkitech look: same stack (Next.js 16, React 19, Tailwind 4) and the same UI kit
(glass panels, wave backdrop, serif numbers, light/dark), copied from ArkiSolCRM.

Screens: Overview, Review queue, Pipeline, Schedule, Analytics, Channels. Works on phones (glass dock).

Drag and drop (mouse, touch press-and-hold, or keyboard: Space, arrows, Space):
- Overview: rearrange the panels by their handle; the order is remembered.
- Schedule: drag approved videos from the tray onto a day in their channel's row; drop on a full day to swap; drag back to the tray to unschedule.
- Pipeline: drag tonight's videos up or down to change the order the Mac works in.

Today it runs on sample data kept in the browser (src/lib/studio/sample.ts, store.tsx).
Next: point the store at the real backend (Supabase or the Flask Faceless Studio API) and the official posting APIs.

## Run it

```bash
pnpm install
pnpm dev        # http://localhost:3000
```
