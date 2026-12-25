# Facility · uinmgm workplace

The Facility Management platform for the GA team, served at https://uinmgmapp.github.io/facility/ (same site as the Application Portal, so the sign-in carries over). Open to admins and people with Facility access (given in Admin).

Part 1, equipment and maintenance:
- Sites: every site with its equipment, open and past-due jobs, the next maintenance due and the last one done.
- Equipment: the assets in the Assets platform's "Building and facility assets" group (GA). Add and edit them in Assets.
- Maintenance plans and checklists (moved here from Admin). Due plans become jobs each day; "Make due PM jobs now" runs it at once.
- Jobs: create, assign to people with the field app, check finished jobs (close, or send back with what to redo), cancel. The field app does the jobs; closed jobs still update each site's last maintenance date in eGRC.

Next: site security (visitors, key cards and keys, patrols), stock, archive boxes, then floor plans.

Data lives in the core Supabase project (uinmgm-core). `src/shared` is copied from `packages/shared` in uinmgmapp/uinmgmapp.github.io. Build: `npm ci && npm run build`. Pushing to main publishes through GitHub Actions (Pages needs the repository to be public).
