# SarvamVerse agent

Speak in Hindi or Tamil, and the agent uses an English website for you. It fills in forms, answers questions from a page, and **asks before it submits anything**.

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
- **Wikipedia:** "ताजमहल किसने बनवाया था?"

It starts with made-up details from `profile.example.json`. To use your own, copy that file to `.data/profile.json`, which git ignores.

## Safety

- Code decides what needs approval, not the model. Submit buttons and unfamiliar buttons always ask. Simple search boxes don't.
- An unclear reply never counts as yes. If the page changes after you approve, nothing is clicked.
- The agent stays on the website you chose, and never fills passwords, OTPs or card details.

## Privacy

- The model sees names such as `{{mother.dob}}`, not your saved values. Your computer fills them in.
- Your speech, your typed instructions and the page's text go to Sarvam.
- "Read details aloud" is off by default, because it sends saved values to Sarvam to create the voice.
- The live website picture stays on your computer. Receipts are saved in `.data/receipts/`.

## Test results

| Test | Result |
|---|---|
| Demo form, typed Hindi | 20 of 20 |
| Demo form, Hindi voice | 3 of 3 |
| Demo form, Tamil voice | 2 of 3; the failure was fixed, then 2 of 2 |
| Public [test form](https://httpbin.org/forms/post) with optional choices, typed Hindi | 1 of 3; one picked the wrong size and one got stuck |

The wrong size was fixed afterwards and has only been tested offline. These were run on 25 December 2026. The voices were computer-generated, so real voices may do worse. The demo form usually takes 3 model calls and about 2,100 to 2,500 tokens.

```bash
npm test          # free: uses saved replies
npm run check     # uses your key: one plan and one speech round trip
```

## Known limits

- It can make mistakes on unfamiliar websites. Read the approval card before saying yes.
- It blocks ordinary form submissions you haven't approved, but can't stop a page's own scripts from sending what is typed. Use websites you trust.
- Websites with CAPTCHAs won't work. For a login or OTP, turn on "Show the browser in its own window" and type it yourself.
- Receipts open in GNOME Text Editor, so that button needs a GNOME desktop.
