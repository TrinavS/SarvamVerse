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
5. Deploy, then open **Logs** and copy the printed link (`https://<your-service>.onrender.com/#<token>`). The `#token` part logs you in; without it WebSockets and uploads are rejected.

Notes:
- Render's filesystem is temporary: saved contacts, receipts and generated files disappear on restart/redeploy unless you attach a **Persistent Disk** (e.g. mounted at `/app/agent/.data` for contact/receipt data).
- This is a single-user app: one active browser session at a time. Opening a second tab with the token takes over from the first.
- Desktop app control (Calculator, Clocks, GNOME) only works on a Linux desktop and stays unavailable on Render.
