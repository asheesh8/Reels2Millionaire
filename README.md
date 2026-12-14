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

## Sign-in (owner only)

Only `OWNER_EMAIL` can get in, and every page needs all three:
1. **Email.** The first time (or after a forgotten password), "Email me a link" sends a one-time sign-in link.
2. **Password.** Set on first sign-in (12+ characters); after that, email + password.
3. **Authenticator app (TOTP).** Set up right after the password and asked for at every sign-in.

`src/proxy.ts` enforces the order on every request; `src/lib/auth/steps.ts` has the rules.
Auth runs on Supabase (the arkitech-portal project). In Supabase → Authentication → URL Configuration,
add `https://<your-studio-domain>/auth/callback` to Redirect URLs, or the emailed link opens the CRM instead.

## Run it

```bash
pnpm install
cp .env.example .env.local   # fill in the values
pnpm dev                     # http://localhost:3000
```
