# SarvamVerse agent

Legal and scam help in Indian languages: understand a document, learn your rights, spot a scam and take the next step. It can also use an English website or a few desktop apps for you, and **asks before it submits anything**.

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
| Solve a problem | Tell it what happened. It reads the party, amount and date, then shows where to complain and in what order, what evidence to keep, the relevant sections, a draft letter and reminders. The route comes from a fixed table, not the model. |
| Know the law | Answers from a copy of 8 central Acts, with the words quoted. Optionally lists court judgments. |
| My document | Reads a PDF, Word file or photo of up to 20 pages. Ask in your language and see the exact words that answer you. |
| Listen live | Listens while someone explains a document, by microphone or from a browser tab. Marks what is different or not in it, and suggests what to say back. |
| Scam help | Spots signs of "digital arrest" and similar scams, alerts someone you trust if you ask, and prepares a cybercrime complaint for you to file. |
| Write a document | Fills in a rent agreement, a deposit letter or a complaint to a company, and saves it as PDF and Word. |

More tools on **My document**:

- **Check for traps** goes through the document clause by clause and marks harsh, one-sided or vague terms, with fairer wording to ask for.
- **What is missing?** checks for protections a rent, insurance, loan, job or flat-purchase document usually has.
- **Compare with a newer version** finds added, removed and changed clauses and figures. Code finds them, and the model explains them.
- **What if?** Ask "How much do I get if I stop after 3 years?" The model picks the rule. Code checks every figure and shows each step.
- **Find deadlines** finds every date and time limit, asks you about unclear ones, and saves calendar reminders.

Also: **Get it in writing** (from Listen live), **Got a notice or summons?** (warning signs and how to check it, never "this is real") and **Case file** (story, papers and screenshots in one PDF).

Screens are in Hindi, Tamil and English. Under **Other languages**, answers and voice can also be Bengali, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi or Odia. Fixed safety warnings stay in English for those, and they have not been tried with Sarvam.

**This is not legal advice.** For free legal aid in India, call 15100 (NALSA). If you lost money to fraud, call 1930 at once.

- Every quote is checked against its source by code. An answer without a real quote is shown as "not found". A real quote can still be the wrong one, so read it.
- Anything that couldn't be compared is marked, never shown as a match.
- Warnings, safety steps and complaint routes are fixed text, not written by the model. Sources are listed in `src/legal/guidance.ts` and `src/legal/routes.ts`.
- It never says a call is safe, and it can't hear a phone call unless the phone is on speaker.
- It never submits a complaint or sends a message. You do that yourself.

### The copy of the law

`corpus/` holds the Consumer Protection Act 2019, Bharatiya Nyaya Sanhita, Bharatiya Nagarik Suraksha Sanhita, IT Act 2000, RERA 2016, Contract Act, Transfer of Property Act and Registration Act, taken from India Code on 28 December 2026. `npm run corpus` refreshes it; it cuts each section's full wording from the official PDF of the Act, and needs `pdftotext`. About 50 of the 1,708 sections may have only their first paragraph, mostly in the IT Act and Transfer of Property Act, and a few keep a stray footnote. State laws, rules, notifications and judgments are not in it.

Court judgments need your own paid `INDIANKANOON_TOKEN` in `.env`. It has only been tested against a stand-in. Indian Kanoon requires attribution with its logo; the app shows the words "Powered by IKanoon" only, so add the logo before publishing.

### On a phone

`npm run phone` serves the legal screens over HTTPS to your own Wi-Fi. The browser agent and desktop apps are off there. The phone warns about the self-made certificate. Anyone with the link can use your key while it runs, and files are saved on the computer. It has not been tried on a real phone.

### What leaves this computer

The document's text, your questions, your story and live sound go to Sarvam. Aadhaar, PAN, phone and account numbers are hidden in text first. Names after titles such as Shri or Mrs, and labelled addresses, are also hidden; **other names and addresses are not**, and speech is sent as sound. Scans, photos and Word files are sent whole, only after you agree, and Sarvam's document service keeps them for 8 days. Your trusted person's number stays in `.data/`.

Needs `poppler-utils` for PDFs, and LibreOffice for Word files.

In long documents, the app first finds the parts that match your question. **Listen live** still compares with the whole document, so use a short one there.

### Newer tools, 28 December 2026

`npm run eval` tries these on made-up inputs with the real API.

| Test | Result |
|---|---|
| The 4 law questions in `npm run eval` (English, Hindi, Tamil, one with no answer), 3 runs | 12 of 12 |
| 13 more law questions, last run. All were later used to tune the search | 12 of 13; "Can a minor make a valid contract?" quoted the wrong section |
| Reading party, amount and date from a story, 2 stories, 3 runs | 6 of 6 |
| Comparing two versions of a made-up gym contract, 3 runs | 3 of 3 |
| Missing protections in a made-up lease, 8 runs | 8 of 8 |

These inputs were used to tune the code, so expect worse on new ones. No lawyer has checked the routes, the trap list or the protection lists.

### Live results so far

Measured on 25 December 2026 with made-up claims and calls.

| Test | Result |
|---|---|
| Live transcription of 8 synthetic sentences in Hindi, Tamil and English | 8 of 8 correct |
| Scam or not, 12 made-up calls | 11 of 12. The miss, a false alarm on scam news, passed when retested alone. |
| False claims caught, 8 made-up | 8 of 8, after fixes. Two earlier runs caught 5 of 8. |
| False alarms on other claims | 0 of 8, after fixes. 4 more were not retested. |
| Questions about a 17-page report, in 3 languages | 5 of 6. The miss, "tell me about the project" in Hindi, then worked in 2 of 3 tries. The third got no usable reply. |
| Traps in a made-up unfair lease, Hindi | 7 of 7, after fixes. The first two versions found none. |
| Traps in a made-up fair lease | No false alarms |
| Sum from the sample policy, English | Correct: ₹1,25,000 |
| Sum from the sample policy, Hindi | Not working yet in 4 tries. Changed since, not retested. |
| Made-up CBI scam notice, and a harmless court summons | The scam was flagged and the summons wasn't |
| Deadlines in the court summons, Hindi | 2 of 2, after a fix. The first version missed the court date. |
| Timeline from a Hindi story | 4 of 4 events, dates correct |

These new tools were each tried on one or two made-up documents only. No lawyer has checked the trap list or the notice advice yet.

The app was improved using these same claims and documents, so expect lower results on new ones.

The questions about the sample policy have not been fully retested. Real voices, scanned documents and drafting by voice have not been tested with Sarvam yet.

## Explainer videos

Choose a website, then say "इस वेबसाइट का एक मिनट का वीडियो बनाओ" or press **Make a video**. Say what you want in it, for example "Explain this website in 90 seconds and show how the data flows".

1. It splits your request into parts and lists the buttons it wants to press. Nothing is pressed until you say yes.
2. It uses the website while filming, and presses Reset or Stop afterwards if it started something.
3. If you asked about data flow, it watches what the page sends and receives, and draws it.
4. You check the parts, the script and the diagram's words. You can edit them.
5. Sarvam's voice reads the script. The video is saved in `Videos/SarvamVerse`, in 1920×1080.

- **The script is compared with your request by code.** Every part has to be covered, nothing may be added, and numbers have to be on the website. Videos can last up to 3 minutes.
- **The diagram shows only what can be proven:** seen in the traffic, written on the website, or written in your notes.
- **How it works (optional)** is for what a browser can't see, such as a database. You can type it or add a README or a typed PDF.
- Only the *names* of message types and fields are kept from the traffic, never the values. The names, the words on the screens and your notes are sent to Sarvam.
- It never submits, buys, deletes, edits, saves or logs in. **Some websites do more than the button says**, for example starting a server when a tab is opened, so read the list before you agree.

It needs `ffmpeg`, and a graphics card for smooth 3D. There is no music and no generated footage.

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
| Hindi video of the demo form | Made by the older video maker: 28 seconds when 40 was asked |
| New video maker, 90 seconds asked | 90.5 seconds, but it missed the buttons and the data flow. Fixed since, not yet retested from start to finish with Sarvam. |
| Wikipedia answer written in a note | 0 of 4 in early versions, then 2 of 2 after fixes |

The wrong size was fixed afterwards and has only been tested offline. These were run on 25 December 2026. The voices were computer-generated, so real voices may do worse. The demo form usually takes 3 model calls and about 2,100 to 2,500 tokens.

```bash
npm test          # free: uses saved replies
npm run eval      # uses your key: tries the legal tools
npm run check     # uses your key: one plan and one speech round trip
```

## Known limits

- It can make mistakes on unfamiliar websites. Read the approval card before saying yes.
- It blocks ordinary form submissions you haven't approved, but can't stop a page's own scripts from sending what is typed. Use websites you trust.
- Websites with CAPTCHAs won't work. For a login or OTP, turn on "Show the browser in its own window" and type it yourself.
- A Wikipedia question with a note takes about 13,000 to 20,000 tokens, far more than a form.
- Receipts and desktop apps need a GNOME desktop.
