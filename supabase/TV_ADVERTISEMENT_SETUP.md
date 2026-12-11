# Akshaya PKP TV Advertisement Manager

This feature is isolated from billing, wallet, customer records, attendance, and the existing homepage/login UI.

## Included routes

- Admin settings: `/dashboard/settings/tv-management`
- Poster Studio: `/dashboard/settings/tv-management/poster-studio`
- Smart TV display: `/tv/<private-token>`
- Admin API: `/api/tv-admin`
- Public token-validated playlist API: `/api/tv-playlist?token=<private-token>`
- Expiry cleanup: `/api/cron/tv-expiry`

## Database and Storage

Migration: `supabase/migrations/202612120001_tv_advertisements.sql`

The migration creates the isolated `tv_displays`, `tv_display_settings`, and `tv_advertisements` tables and the `tv-advertisements` public-media bucket. The tables have RLS enabled and no browser-role policies. Admin operations use the existing signed HttpOnly session plus a server-only Supabase service-role client.

The playlist function is executable only by `service_role`. The public TV page never receives a Supabase service key; it calls the Next.js API, which validates the high-entropy token through the server-only function.

## Required Vercel environment variables

The existing app login/session and Supabase integration are reused:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-only; never add a `NEXT_PUBLIC_` prefix.
- `RESUME_SESSION_SECRET` — existing signed HttpOnly admin session secret, at least 32 characters.
- `CRON_SECRET` — new random secret used by the scheduled expiry-cleanup endpoint.

Do not put secret values in GitHub, source code, or chat. Configure secrets in Vercel Project Settings → Environment Variables for the environments where the feature is tested/deployed.

## Expiry behavior

- Unlimited: no expiry and never auto-deleted.
- Days: expires exactly N × 24 hours after upload.
- Date: remains valid until 11:59:59 PM India Standard Time on the selected date.
- At expiry the playlist RPC excludes the poster immediately, even if the scheduled cleanup has not run.
- Delete: mark for deletion, then delete Storage objects after the configured recovery period.
- Hide / Archive: remove from TV and retain the image.
- The recovery period is set per TV display (default 3 days).

The Vercel Cron entry runs daily at 06:00 IST. Cron jobs are applied to production deployments; preview deployments can be used to test the UI/API, but the scheduled cleanup should be verified after production deployment.

## TV image fit and cache

The display layers the same poster twice: a blurred cover layer fills the screen and the original image uses contain, preserving its full aspect ratio without cropping or stretching. Original uploaded bytes are retained in Storage. Browser HTTP caching is enabled for media; Smart TV browser cache retention is controlled by the TV browser/OS and cannot be guaranteed permanently.

## Manual verification checklist

1. Sign in as admin and open Settings → TV Management.
2. Create a display and scan its QR code using the TV browser.
3. Upload one landscape and one portrait poster; confirm both display without cropping.
4. Check each poster's individual duration and validity.
5. Pause/resume a poster and confirm the TV playlist updates within the configured sync interval.
6. Use a short validity test in a non-production test display; confirm it disappears at expiry.
7. Confirm a delete-action poster remains recoverable during its grace period and is removed from Storage after cleanup.
8. Verify Unlimited posters remain active until manually paused/deleted.
