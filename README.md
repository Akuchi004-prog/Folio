# Folio — Personal Library

A personal, offline-first digital bookshelf. The application is a static Next.js/React/TypeScript PWA; the reader uses a 920×640 logical spread, custom layouts, physical page gestures, local autosave, images and callouts, drawing, checklists, undo/redo, and independent paper choices.

## Run locally

1. Install a current Node.js LTS release.
2. Run `npm ci`.
3. Run `npm test` and `npm run build`.
4. Run `npm start` and open the advertised localhost URL.
5. Deploy the generated `out/` directory to any HTTPS static host. Rebuild after changing client configuration. The site origin determines the browser's IndexedDB library and service worker scope. Export JSON before changing hosts or clearing website data.

## Optional cloud setup (Supabase)

Use a dedicated project under your ownership. Folio works without a cloud project; do not enable sync until the project has been configured and tested.

1. Open the project's **SQL Editor**, create a new query, and run `supabase/001_folio.sql`. It creates the owner-scoped books table, authenticated-only policies, and a private image bucket. Run it only on the intended dedicated Folio project.
2. Under **Authentication → URL Configuration**, set the **Site URL** to the deployed Folio HTTPS origin. Add that exact origin as an allowed redirect URL; add the appropriate localhost origin only for local testing. Keep email confirmation enabled. Configure a suitable email provider before inviting real users.
3. Copy the Project URL and **publishable** API key from the project's Connect dialog. Copy `.env.example` to `.env.local` and set both values. A publishable key is intentionally client-visible and relies on RLS; never put a database password, secret or service-role key in client code, ZIPs, Git or chat.
4. Build and deploy again. Open Profile → Your cloud library, create/confirm an account or sign in. Signing in enables account sync by default on each device; it can be turned off in Profile. Starter books appear in each account without uploading untouched examples. The account shelf is separate from the existing device-only library. If indicated, use **Copy device-only books** to copy personal books; existing guest books remain intact. Unmodified example books are not uploaded.
5. Verify a small notebook before importing irreplaceable work. Test actual sign-in and confirmation, writing and reopening while offline, restoring network and syncing on another signed-in browser, images, simultaneous edits, and denied access from a different account. Export a backup first.

## Data boundaries

- Guest books use the original IndexedDB database. Each authenticated account has a separate local database and preferences. Account data remains on the device for offline access; sign out before handing the browser to someone else. Local storage is not encrypted and direct browser/device access can expose it.
- `folio_books` stores owner-scoped book documents and remote revisions. An owner can read and update their own records only. A compare-and-set update prevents one device overwriting a later revision. The private `folio-media` bucket contains immutable images under the owner's account ID. No public image URLs or privileged client credentials are used.
- Local autosave remains independent of network sync. Content changes upload after a short idle interval, when online, and periodically. Remote changes are applied only with the writer closed. When concurrent edits differ, Folio preserves a separate conflict copy instead of silently replacing local writing.
- The local JSON export and atomic restore-as-copies remain available. Display name and profile photo follow the signed-in account when sync is enabled. Name and an opaque avatar reference live in editable Auth user metadata; image bytes remain in the private owner-prefixed media bucket. Metadata never grants permissions. Local version snapshots and writing-view preferences remain device-local. Archive/Deleted status syncs as part of the book; the original book remains recoverable. Backups are separate from cloud sync and should be retained.
- Optional read-only link sharing requires supabase/002_folio_sharing.sql. Sharing creates immutable snapshots of explicitly selected pages and images (8 MB maximum); links can have passwords and expiry and owners can revoke them. Only token-checked read and optional status RPCs are accessible anonymously; private books and media keep their prior RLS. Shared content is not persisted for offline access. Revocation prevents subsequent online reads and visible recipients are checked periodically. Run optional `supabase/003_folio_share_status.sql` for lightweight five-second online access checks (otherwise existing reader RPC revalidates about every 15 seconds). Revocation cannot retrieve saved copies. Live collaborative editing and per-book passphrase encryption are not implemented. The hosting platform's site-audience settings are independent of Supabase account permissions. Do not change the existing private site audience until a sharing design has been authorized and tested.

## Verification

`npm test` covers local persistence, gesture logic, backup recovery, media layout, edit history, account isolation, explicit migration and mock-backed cloud synchronization/conflicts. These tests do not replace live project security-policy and two-device tests.
