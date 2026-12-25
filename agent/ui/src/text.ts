const hi = {
  hold: "दबाकर बोलिए", opening: "रुकिए, माइक चालू हो रहा है…", listening: "सुन रहे हैं… बोलकर छोड़ दीजिए", thinking: "समझ रहे हैं…",
  working: "काम चल रहा है", example: "जैसे: “मेरी माँ के लिए यह फ़ॉर्म भर दो”",
  type: "या यहाँ लिखिए", send: "भेजिए", stop: "रोकिए", site: "वेबसाइट",
  readBack: "जानकारी बोलकर सुनाएँ", readBackNote: "चालू होने पर सहेजी जानकारी आवाज़ बनाने के लिए Sarvam को भेजी जाती है।",
  approveTitle: "आपकी अनुमति चाहिए", yes: "हाँ, आगे बढ़ें", no: "नहीं", empty: "खाली", steps: "अब तक के कदम",
  completed: "काम पूरा हुआ", declined: "आगे नहीं बढ़ाया गया", cancelled: "रोक दिया गया", failed: "पूरा नहीं हो पाया",
  mic: "माइक्रोफ़ोन की अनुमति नहीं मिली। आप लिख भी सकते हैं।", short: "बटन दबाए रखकर बोलिए।",
  offline: "कनेक्शन टूट गया। टर्मिनल में प्रोग्राम देखकर पेज फिर से खोलिए।",
};
export type Text = typeof hi;

export const TEXT: Record<string, Text> = {
  "hi-IN": hi,
  "ta-IN": {
    hold: "அழுத்திப் பிடித்துப் பேசுங்கள்", opening: "காத்திருங்கள், மைக் தயாராகிறது…", listening: "கேட்கிறது… பேசி முடித்ததும் விடுங்கள்", thinking: "புரிந்துகொள்கிறது…",
    working: "வேலை நடக்கிறது", example: "எ.கா: “என் அம்மாவுக்கு இந்தப் படிவத்தை நிரப்பு”",
    type: "அல்லது இங்கே எழுதுங்கள்", send: "அனுப்பு", stop: "நிறுத்து", site: "இணையதளம்",
    readBack: "விவரங்களை வாசித்துக் காட்டு", readBackNote: "இயக்கினால், சேமித்த விவரங்கள் குரலாக மாற்ற Sarvam-க்கு அனுப்பப்படும்.",
    approveTitle: "உங்கள் அனுமதி தேவை", yes: "ஆம், தொடரவும்", no: "இல்லை", empty: "காலி", steps: "இதுவரை செய்தவை",
    completed: "வேலை முடிந்தது", declined: "தொடரவில்லை", cancelled: "நிறுத்தப்பட்டது", failed: "முடிக்க முடியவில்லை",
    mic: "மைக்ரோஃபோன் அனுமதி இல்லை. நீங்கள் எழுதலாம்.", short: "பொத்தானை அழுத்திப் பிடித்துப் பேசுங்கள்.",
    offline: "இணைப்பு துண்டிக்கப்பட்டது. டெர்மினலைச் சரிபார்த்து பக்கத்தை மீண்டும் திறக்கவும்.",
  },
  "en-IN": {
    hold: "Hold to talk", opening: "Wait, the microphone is starting…", listening: "Listening… release when done", thinking: "Understanding…",
    working: "Working", example: "Try: “Fill this form for my mother”",
    type: "Or type here", send: "Send", stop: "Stop", site: "Website",
    readBack: "Read details aloud", readBackNote: "When on, saved details are sent to Sarvam to create the voice.",
    approveTitle: "Your approval is needed", yes: "Yes, go ahead", no: "No", empty: "empty", steps: "Steps so far",
    completed: "Done", declined: "Not submitted", cancelled: "Stopped", failed: "Couldn't finish",
    mic: "Microphone access was not allowed. You can type instead.", short: "Keep holding the button while you speak.",
    offline: "Disconnected. Check the terminal, then reopen the page.",
  },
};
