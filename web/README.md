# Summer is Coming: website

Next.js app on Vercel's free Hobby plan, reading from Supabase. Everything is public to read;
owners sign in with Google to send lineups and trades, and the admin approves trades and checks bench subs.

| Page | URL |
| --- | --- |
| Current season: table, latest matches, top scorers | `/` |
| Any season | `/2026` |
| Points: race, replay, ranks, head to head, every player | `/2026/points` (`/points` for the current season) |
| A week's squads, side by side, bench subs | `/2026/week/9` (`?view=compare` for the grid; `/squads` jumps to the current week) |
| Every match in a season | `/2026/matches` |
| A match: teams, scores, result, one-table scorecard with SIC points | `/matches/1527674` |
| Trades and their impact | `/2026/trades` |
| The unsold pool | `/2026/unsold` |
| Best and worst by price and role | `/2026/stats` |
| Player search | `/players` |
| A player across seasons | `/players/1070183` |
| An owner's record | `/owners/Srini` |
| Podiums, medal table, record book, every season | `/honours` |
| Points calculator | `/calculator` |
| My team: sign in, lineups by week, trades (owners) | `/me`, `/me/lineup?week=3`, `/me/trade` |
| Admin: approve trades, undo bench subs, pick for an owner | `/admin` |

Pages are rendered on the server and cached for 5 minutes, so visitors never query the database directly.

## Google sign-in (one-time setup)

1. **Google Cloud Console** (any project, e.g. the one the 2026 app used) > APIs & Services:
   - *OAuth consent screen*: External, app name "Summer is Coming", your email as support contact.
     Scopes: just the defaults (email, profile). While it says "Testing", add the 11 owners' Gmail
     addresses as test users, or press *Publish app* (email/profile need no Google review).
   - *Credentials* > Create credentials > OAuth client ID > Web application. Authorized redirect URI:
     `https://gkmhshotikgfwpcezqzg.supabase.co/auth/v1/callback`. Copy the client ID and secret.
2. **Supabase** > Authentication:
   - *Sign In / Providers* > Google: turn it on, paste the client ID and secret.
   - *URL Configuration*: Site URL `http://localhost:3000` for now; Redirect URLs `http://localhost:3000/**`
     (add `https://<your-site>.vercel.app/**` when you deploy).
3. **Owners' accounts**: each owner signs in with the Google account whose email is in `owners.email`.
   `scripts/load_draft.py --owners owners.csv` fills them, or in SQL Editor:
   `update owners set email = 'name@gmail.com' where handle = 'Srini';`
   Firi is the admin (`owners.is_admin`).

Signing in only links an account to an owner; what each owner may change is checked in the
database (migration 004), so a missing check on a page can't let anyone edit someone else's team.

## Run it on your Mac

Needs Node.js 20.9 or newer (`node -v`).

```bash
cd ~/Documents/CT/Summer-2027/sic-2027/web
cp .env.example .env.local        # then paste your publishable key into .env.local
npm install
npm run dev                       # open http://localhost:3000
```

`npm run build` makes a production build and type-checks it.

## Put it online (Vercel)

1. Push the repo to GitHub.
2. On vercel.com, sign in with GitHub, choose **Add New → Project** and import `sic-2027`.
3. Set **Root Directory** to `web`. Vercel detects Next.js.
4. Under **Environment Variables**, add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (same values as `.env.local`).
5. Click **Deploy**. You get a free `*.vercel.app` address to share with the group.

After that, every push to `main` deploys automatically.

## Design notes

- Floodlit-night palette, with gold reserved for leaders, champions and week wins.
- Barlow Condensed for numbers and headlines; IBM Plex Sans for everything else.
- Owner colours are the league's 2026 hues, adjusted for the dark background. Eleven colours can't all be told apart by colour alone, so each one always appears next to the owner's name.
