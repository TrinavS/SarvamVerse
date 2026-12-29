# SarvamVerse

Legal and scam help for people who would rather speak an Indian language: understand a document, learn your rights, spot a scam and take the next step. It can also use English websites for you. Built with Sarvam AI for the Sarvam Year-End Hackathon.

- **[agent/](agent/README.md)**: the app, with setup steps and test results
- **[docs/](docs/)**: the project page and the demo form
- **[backend/](backend/)**: an earlier Phoenix API that the agent doesn't use

## Host on Render (Docker)

The root `Dockerfile` builds and runs the complete app (`agent/` UI, agent server, headless Chromium browser, demo form, PDF/Word tools and `ffmpeg`). `backend/` is not needed.

1. Push this repo to GitHub and on Render choose **New → Web Service → Build from a Dockerfile** (or connect the repo and pick the **Docker** runtime).
2. Leave **Root Directory** empty so the build context is the repo root (`Dockerfile` at `./Dockerfile`, Docker context `.`).
3. Add environment variable **`SARVAM_API_KEY`** (and optionally `INDIANKANOON_TOKEN`). `PORT` is set by Render automatically.
4. Choose an instance with at least **2 GB RAM** (e.g. Standard) — Chromium and LibreOffice do not fit comfortably in 512 MB.
5. Deploy, then share `https://<your-service>.onrender.com/app`.

### Public mode

On Render the app is open to anyone with the address. Set `PUBLIC_DEMO=0` to require the private `#token` link from the logs instead.

- Each browser gets its own session, usage allowance and temporary files. Files are deleted after 30 minutes away.
- Saved letters, reminders, case files, receipts and videos are downloaded through buttons on the page.
- Websites the browser agent opens must be public addresses. Its traffic goes through a filtering proxy.
- Nothing on the server's desktop can be opened, and the made-up example profile is used.

Limits, as environment variables (defaults in brackets):

| Variable | Limits |
| --- | --- |
| `GLOBAL_DAILY_TOKEN_LIMIT` (4000000), `GLOBAL_DAILY_CALL_LIMIT` (8000) | Sarvam use by everyone in one day |
| `IP_DAILY_TOKEN_LIMIT` (500000), `IP_DAILY_CALL_LIMIT` (1200) | One network in one day |
| `SESSION_TOKEN_LIMIT` (150000), `SESSION_CALL_LIMIT` (300), `SESSION_UPLOAD_LIMIT` (12) | One visitor |
| `IP_DAILY_UPLOAD_LIMIT` (60), `GLOBAL_DAILY_UPLOAD_LIMIT` (600) | Uploads by one network and by everyone in one day |
| `MAX_VISITORS` (40), `MAX_VISITORS_PER_IP` (8), `MAX_TASKS` (2), `LIVE_MAX_MINUTES` (10) | Load |
| `PUBLIC_CUSTOM_SITES=0` | Allows only the demo form and Wikipedia |

Counts are kept in memory, so a restart or redeploy resets them. Chromium runs without its sandbox in a container; set `PUBLIC_CUSTOM_SITES=0` if strangers should not be able to make it open websites of their choice.

Notes:
- Render's filesystem is temporary: generated files disappear on restart or redeploy.
- Desktop app control (Calculator, Clocks, GNOME) only works on a Linux desktop and stays unavailable on Render.
