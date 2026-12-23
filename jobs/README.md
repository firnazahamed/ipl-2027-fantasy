# Scoring job (2027)

`jobs/ingest.py` scores finished matches, carries lineups over for owners who didn't send
one, applies bench subs once a week's matches are in (skipping any the admin undid),
works out owner points and refreshes the website. Each run is safe to repeat.

## Before the season

1. **Fixtures** (once ESPNcricinfo lists the season; re-run if matches move):
   `python3 scripts/load_fixtures.py 2027 <ESPN 'Fixtures and results' URL> --dry-run`, then without `--dry-run`.
   Weeks run Saturday to Friday on Indian dates, the playoffs are their own week (a last league
   week of fewer than 5 matches joins the week before, as in 2026), and each
   week locks when its first match starts.
2. **Draft** (after the draft): export the sheet to CSV and run
   `python3 scripts/load_draft.py 2027 --draft draft.csv --unsold unsold.csv --owners owners.csv --dry-run`,
   check the warnings, then run without `--dry-run`. `owners.csv` holds each owner's Google
   account email, which is how sign-in knows who is who.
   Then `python3 scripts/load_draft_order.py 2027 <draft-day .xlsx>` records who picked whom in which round
   (the Retentions page uses it for the following year).
3. **Team logos**: `python3 scripts/load_crests.py` gives each team its league crest (teams keep last season's logo
   otherwise; owners can upload their own on My team). A new team name has no crest until one is drawn in
   `scripts/make_crests.py`.
4. **Player photos**: `python3 scripts/load_player_images.py <ESPN series URL>` once ESPN lists the 2027 squads
   (about 11 ScraperAPI requests). The job adds photos for anyone it meets later.
5. **Open the season**: in Supabase > SQL Editor, `update seasons set status = 'live' where year = 2027;`

## Try it on your Mac

```bash
python3 jobs/ingest.py --dry-run     # fetches and computes, writes nothing, prints what it would change
```

## Run it on Google Cloud (free tier)

Cloud Run jobs and Cloud Scheduler stay within the free tier at this size (a few seconds of
CPU per run). One-time setup, from the repo root, with `gcloud` signed in to the project:

```bash
REGION=us-central1   # project cricinfo-273202, next to the 2026 job
# Keys go in Secret Manager, never in the image.
printf %s "$SUPABASE_SECRET_KEY" | gcloud secrets create sic-supabase-secret --data-file=-
printf %s "$SCRAPER_API_KEY"     | gcloud secrets create sic-scraper-key --data-file=-
printf %s "$REVALIDATE_SECRET"   | gcloud secrets create sic-revalidate --data-file=-

gcloud run jobs deploy sic-ingest --source . --region $REGION --max-retries 1 --task-timeout 600 \
  --set-env-vars SUPABASE_URL=https://gkmhshotikgfwpcezqzg.supabase.co,SITE_URL=https://summer-is-coming.vercel.app \
  --set-secrets SUPABASE_SECRET_KEY=sic-supabase-secret:latest,SCRAPER_API_KEY=sic-scraper-key:latest,REVALIDATE_SECRET=sic-revalidate:latest

# Every 20 minutes from 13:00 to 21:40 UTC (6:30 pm to 3:10 am in India): after afternoon and evening games.
gcloud scheduler jobs create http sic-ingest-schedule --location $REGION --schedule "*/20 13-21 * * *" \
  --uri "https://$REGION-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/$(gcloud config get project)/jobs/sic-ingest:run" \
  --http-method POST --oauth-service-account-email "$(gcloud projects describe $(gcloud config get project) --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
```

The job's service account also needs `roles/secretmanager.secretAccessor` on the three secrets and
`roles/run.invoker` on the job. `.gcloudignore` keeps the upload to the job's own folders (never `.env`).

**Deployed (December 2026)**: job `sic-ingest` and schedule `sic-ingest-schedule` in us-central1. The
schedule is **paused** until the 2027 season; resume it then with
`gcloud scheduler jobs resume sic-ingest-schedule --location us-central1`. Redeploy after changing the job
with the same `gcloud run jobs deploy` line. Run it by hand: `gcloud run jobs execute sic-ingest --region us-central1`.

Each run is logged in the `ingest_runs` table (Supabase > Table Editor), including any
match it couldn't read and any fielder name it couldn't match.

ScraperAPI's free plan (1,000 requests a month) covers a season: about one request per
match, plus a few retries while a match is still going.
