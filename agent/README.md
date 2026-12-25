# SarvamVerse agent

Speak in Hindi or Tamil, and the agent uses an English website for you. It fills in forms, answers questions from a page, uses a few desktop apps, and **asks before it submits anything**.

![The app asking for approval in Hindi, with the website shown below](../docs/screenshot.png)

## How it works

1. **Saaras** (`saaras:v4`) turns your speech into text.
2. The agent lists the page's fields and buttons as short text. **`sarvam-105b`** picks up to 5 actions.
3. Code on your computer checks each action, runs it in Chromium and confirms the result.
4. Before a form is submitted, you see the exact values. Say "हाँ" or "ஆம்", or press the button.
5. **Bulbul** (`bulbul:v4-flash`) speaks the replies.

## Run it

You need Node 22.18 or newer and a [Sarvam API key](https://docs.sarvam.ai/).

```bash
cd agent
npm install
npx playwright install chromium
cp .env.example .env     # then add your key
npm start
```

Open the link it prints and allow the microphone. Tap the blue button and say:

- **Demo form:** "मेरी माँ के लिए यह फ़ॉर्म भर दो"
- **Wikipedia, then a note:** "ताजमहल किसने बनवाया था? नोट में लिख दो"
- **Calculator:** "125 गुणा 18 कितना होता है?"
- **Clocks:** "स्टॉपवॉच शुरू करो"

It starts with made-up details from `profile.example.json`. To use your own, copy that file to `.data/profile.json`, which git ignores.

## Legal and scam help

| Section | What it does |
|---|---|
| My document | Reads a PDF, Word file or photo of up to 20 pages. Ask in your language and see the exact words that answer you. |
| Listen live | Listens while someone explains a document, by microphone or from a browser tab. Marks what is different from the document or not in it. |
| Scam help | Spots signs of "digital arrest" and similar scams, and prepares a cybercrime complaint for you to file. |
| Write a document | Fills in a rent agreement, a deposit letter or a complaint to a company, and saves it as PDF and Word. |

Try it with the made-up policy in `samples/policy.pdf`.

**This is not legal advice.** For free legal aid in India, call 15100 (NALSA). If you lost money to fraud, call 1930 at once.

- Every quote is checked against the document by code. An answer without a real quote is shown as "not found".
- Anything that couldn't be compared is marked, never shown as a match.
- Warnings and safety steps are fixed text based on official advice (sources in `src/legal/guidance.ts`), not written by the model.
- It never says a call is safe, and it can't hear a phone call unless the phone is on speaker.
- It never submits a complaint. You do that yourself on cybercrime.gov.in.

What goes to Sarvam: the document's text, your questions and live sound. Aadhaar, PAN, phone and account numbers are hidden in text first, but names and addresses are not. Scans, photos and Word files are sent whole, only after you agree, and Sarvam's document service keeps them for 8 days.

Needs `poppler-utils` for PDFs, and LibreOffice for Word files.

### Live results so far

| Test | Result |
|---|---|
| Live transcription of 8 synthetic sentences in Hindi, Tamil and English | 8 of 8 correct |
| Scam or not, 12 made-up calls | 11 of 12. A chat about scam news raised a false alarm. Fixed, not yet retested. |
| False claims caught, 8 made-up | 5 of 8. Fixes made, not yet retested. |
| False alarms on 12 other claims | 2. Fixes made, not yet retested. |

Real voices, scanned documents and drafting by voice have not been tested with Sarvam yet.

## Explainer videos

Choose a website, then say "इस वेबसाइट का एक मिनट का वीडियो बनाओ" or press **Make a video**.

1. It looks at the page and up to 3 tabs or buttons you mention.
2. It writes a script. You can edit it, and nothing is recorded until you say yes.
3. Sarvam's voice reads the script while the screen is recorded, with captions and highlights.
4. The video plays in the app and is saved in `Videos/SarvamVerse`.

This is a narrated screen recording, not an animated advert. Pages that need a login, and games that need real play, show only what a few clicks reveal. It needs `ffmpeg`.

If you ask for something it can't do, such as a phone call or a song, it says so before touching the page.

## Desktop apps

| App | What the agent can do |
|---|---|
| Calculator | Enter a sum and read the answer. It checks the sum on screen before solving it. |
| Text Editor | Write a new note, saved in `Documents/SarvamVerse notes`. It never changes existing files. |
| Clocks | Press buttons such as Stopwatch and Start. |
| Files, Calendar | Open them for you. It never reads them. |

No other app can be read or controlled. This needs GNOME, with Python's GObject library and AT-SPI, which Fedora Workstation includes.

## Safety

- Code decides what needs approval, not the model. Submit buttons and unfamiliar buttons always ask. Simple search boxes don't.
- An unclear reply never counts as yes. If the page changes after you approve, nothing is clicked.
- The agent stays on the website you chose, and never fills passwords, OTPs or card details.

## Privacy

- The model sees names such as `{{mother.dob}}`, not your saved values. Your computer fills them in.
- Your speech, your typed instructions and the page's text go to Sarvam.
- "Read details aloud" is off by default, because it sends saved values to Sarvam to create the voice.
- Video scripts are sent to Sarvam to create the voice. Saved details are hidden from the script writer.
- From desktop apps, only the current sum, the time and button names go to Sarvam. Past calculations and your location don't.
- The live website picture stays on your computer. Receipts are saved in `.data/receipts/`.

## Test results

| Test | Result |
|---|---|
| Demo form, typed Hindi | 20 of 20 |
| Demo form, Hindi voice | 3 of 3 |
| Demo form, Tamil voice | 2 of 3; the failure was fixed, then 2 of 2 |
| Public [test form](https://httpbin.org/forms/post) with optional choices, typed Hindi | 1 of 3; one picked the wrong size and one got stuck |
| Two sums, one note and the stopwatch | 3 of 4; the stopwatch was fixed, then passed |
| Requests sorted into possible and impossible, 3 languages | 15 of 16, then 5 of 5 new ones after a fix |
| Hindi video of the demo form | Made with sound, but 28 seconds when 40 was asked |
| Wikipedia answer written in a note | 0 of 4 in early versions, then 2 of 2 after fixes |

The wrong size was fixed afterwards and has only been tested offline. These were run on 25 December 2026. The voices were computer-generated, so real voices may do worse. The demo form usually takes 3 model calls and about 2,100 to 2,500 tokens.

```bash
npm test          # free: uses saved replies
npm run check     # uses your key: one plan and one speech round trip
```

## Known limits

- It can make mistakes on unfamiliar websites. Read the approval card before saying yes.
- It blocks ordinary form submissions you haven't approved, but can't stop a page's own scripts from sending what is typed. Use websites you trust.
- Websites with CAPTCHAs won't work. For a login or OTP, turn on "Show the browser in its own window" and type it yourself.
- A Wikipedia question with a note takes about 13,000 to 20,000 tokens, far more than a form.
- Receipts and desktop apps need a GNOME desktop.
