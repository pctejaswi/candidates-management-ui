# Candidates Management UI (Trek Check-in)

Light, fast, mobile-first attendance manager for a camping / trekking event.

- **Frontend:** React 18 (no build step, CDN + service-worker cached) hosted on GitHub Pages
- **Backend:** Google Apps Script Web App
- **Database:** Google Sheet `1IK5CLMZLkEccjYG7BKGtqyRIGsJPhW2yjuEHGSUxJbQ` → tab `Registrations`

```
candidates-management-ui/
├── .github/workflows/deploy.yml   # publishes /frontend to GitHub Pages
├── backend/Code.gs                # paste into Google Apps Script
└── frontend/
    ├── index.html
    ├── sw.js                      # offline / low-network caching
    ├── manifest.webmanifest       # "Add to Home Screen"
    ├── css/styles.css
    ├── js/{config,store,api,app}.js
    └── images/
```

## 1. Backend (Google Apps Script) – 5 minutes

1. Open the Google Sheet → **Extensions → Apps Script** (or go to <https://script.new>).
2. Replace the contents of `Code.gs` with `backend/Code.gs` from this repo. Save.
3. Select the `authorize` function → **Run** → grant permissions (one time).
4. *(Recommended)* **Project Settings → Script properties → Add** `ACCESS_KEY` = a shared passcode.
   The UI asks for it once per device. Without it, anyone who knows the URL can read the data.
5. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the **Web app URL** (ends with `/exec`).

> After any later change to `Code.gs`: **Deploy → Manage deployments → Edit → New version → Deploy**.

### Sheet columns the script expects (header row 1, case-insensitive)

`Status`, `Full Name`, `Mobile Number`, `District`, `Internal Status`
(`Internal Status` is created automatically if missing; rename the constants at the top of `Code.gs` if your headers differ.)

Rows whose `Status` is **Registration In-Progress** are never sent to the UI.

## 2. Frontend (GitHub Pages)

1. Edit `frontend/js/config.js` and paste the Web app URL into `API_URL`.
2. Create the repo **`candidates-management-ui`** on GitHub, then:
   ```bash
   unzip candidates-management-ui.zip && cd candidates-management-ui
   git init -b main && git add . && git commit -m "Initial commit"
   git remote add origin https://github.com/<your-user>/candidates-management-ui.git
   git push -u origin main
   ```
3. Repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
   The included workflow publishes the `frontend` folder on every push to `main`.
4. Open `https://<your-user>.github.io/candidates-management-ui/`

> Releasing an update: change `VERSION` in `frontend/sw.js` (e.g. `cm-1.0.1`) so devices pick up the new files.

## How it behaves

| Need | How it is handled |
|---|---|
| Fast first paint | System fonts, ~25 KB of own code, React from CDN, inline critical CSS |
| Repeat visits / weak network | Service worker serves the app instantly; last candidate list is cached in `localStorage` and shown immediately while fresh data loads in the background |
| Non-blocking updates | Present/Absent updates the UI **instantly**, then syncs in the background. Rapid taps are coalesced into one batched request (one in flight at a time) |
| 3–4 users at once | Backend serialises writes with a script lock, writes only the single `Internal Status` cell, and re-verifies each row by Name+Mobile so a sorted/shifted sheet can't mark the wrong person |
| Offline / flaky signal | Changes stay queued (survive reload) and retry with back-off; header pill shows `Saving…`, `Offline · N pending`, or `Synced` |
| See others' changes | Background refresh every 30 s (and when the tab regains focus). Your un-synced taps are never overwritten |
| Search | Any word, across every column (name, mobile digits, email, district…); all words must match |
| Pagination | 25 / 50 / 100 per page (remembered per device) |

## Optional: self-host React (no CDN)

```bash
cd frontend/js
curl -LO https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js
curl -LO https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js
```
Then point the `REACT` / `DOM` arrays in `index.html` to `js/react.production.min.js` / `js/react-dom.production.min.js` and add them to `CORE` in `sw.js`.

## Privacy note

The sheet holds personal data. Keep the `ACCESS_KEY` set, share the site link only with volunteers, and rotate the key after the event.
