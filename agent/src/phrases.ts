/** Fixed replies. They cost no model tokens and are always worded the same way. */
const PHRASES = {
  "hi-IN": {
    start: "ठीक है, शुरू कर रहे हैं।",
    check: "कृपया जानकारी जाँच लीजिए।",
    checkScreen: "कृपया स्क्रीन पर जानकारी जाँच लीजिए।",
    proceed: "क्या आगे बढ़ें? हाँ या नहीं कहिए।",
    unclear: "समझ नहीं आया। कृपया सिर्फ़ हाँ या नहीं कहिए।",
    unheard: "आवाज़ सुनाई नहीं दी। कृपया फिर से बोलिए।",
    seeQuestion: "कृपया स्क्रीन पर लिखा सवाल देखिए।",
    stuck: "यहाँ दिक्कत आ रही है। अब क्या करना चाहिए?",
    done: "काम पूरा हो गया।",
    declined: "ठीक है, आगे नहीं बढ़ाया गया।",
    cancelled: "काम रोक दिया गया।",
    unsupported: "माफ़ कीजिए, यह काम अभी नहीं हो सकता।",
    videoNeedsSite: "वीडियो सिर्फ़ वेबसाइट का बन सकता है। पहले वेबसाइट चुनिए।",
    videoDone: "वीडियो तैयार है। आप इसे यहीं देख सकते हैं।",
    scriptReady: "वीडियो की स्क्रिप्ट स्क्रीन पर है। चाहें तो बदल लीजिए।",
    notWeb: "यह वेब पता नहीं है। example.com जैसा पता लिखिए। कंप्यूटर की फ़ाइलें यहाँ नहीं खुलतीं।",
    failed: "काम पूरा नहीं हो पाया।",
  },
  "ta-IN": {
    start: "சரி, தொடங்குகிறேன்.",
    check: "விவரங்களைச் சரிபார்க்கவும்.",
    checkScreen: "திரையில் உள்ள விவரங்களைச் சரிபார்க்கவும்.",
    proceed: "தொடரலாமா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.",
    unclear: "புரியவில்லை. ஆம் அல்லது இல்லை என்று மட்டும் சொல்லுங்கள்.",
    unheard: "குரல் கேட்கவில்லை. மீண்டும் பேசுங்கள்.",
    seeQuestion: "திரையில் உள்ள கேள்வியைப் பாருங்கள்.",
    stuck: "இங்கே ஒரு சிக்கல் உள்ளது. இப்போது என்ன செய்ய வேண்டும்?",
    done: "வேலை முடிந்தது.",
    declined: "சரி, தொடரவில்லை.",
    cancelled: "வேலை நிறுத்தப்பட்டது.",
    unsupported: "மன்னிக்கவும், இதை இப்போது செய்ய முடியாது.",
    videoNeedsSite: "இணையதளத்திற்கு மட்டுமே வீடியோ உருவாக்க முடியும். முதலில் இணையதளத்தைத் தேர்ந்தெடுங்கள்.",
    videoDone: "வீடியோ தயார். இங்கேயே பார்க்கலாம்.",
    scriptReady: "வீடியோவின் உரை திரையில் உள்ளது. வேண்டுமானால் மாற்றலாம்.",
    notWeb: "இது இணைய முகவரி அல்ல. example.com போன்ற முகவரியை எழுதுங்கள். கணினியில் உள்ள கோப்புகளை இங்கே திறக்க முடியாது.",
    failed: "வேலையை முடிக்க முடியவில்லை.",
  },
  "en-IN": {
    start: "Okay, starting now.",
    check: "Please check these details.",
    checkScreen: "Please check the details on the screen.",
    proceed: "Shall I go ahead? Say yes or no.",
    unclear: "I didn't understand. Please say only yes or no.",
    unheard: "I couldn't hear anything. Please try again.",
    seeQuestion: "Please look at the question on the screen.",
    stuck: "I'm stuck here. What should I do?",
    done: "It's done.",
    declined: "Okay, I didn't go ahead.",
    cancelled: "Stopped.",
    unsupported: "Sorry, I can't do this.",
    videoNeedsSite: "I can only make a video of a website. Choose a website first.",
    videoDone: "The video is ready. You can watch it here.",
    scriptReady: "The video script is on the screen. You can change it.",
    notWeb: "That isn't a web address. Enter one like example.com. Files on this computer can't be opened here.",
    failed: "I couldn't finish this.",
  },
} as const;

type PhraseLanguage = keyof typeof PHRASES;
export type PhraseKey = keyof (typeof PHRASES)["en-IN"];

/** Languages without their own phrases get English ones. */
export function phraseLanguage(language: string): PhraseLanguage {
  return Object.hasOwn(PHRASES, language) ? (language as PhraseLanguage) : "en-IN";
}

export function phrase(language: string, key: PhraseKey): string {
  return PHRASES[phraseLanguage(language)][key];
}

/** For typed text. Romanised Hindi can't be told apart from English, so use the chosen language. */
export function languageOf(text: string, fallback: string): string {
  const scripts: [RegExp, string][] = [
    [/\p{Script=Tamil}/u, "ta-IN"], [/\p{Script=Bengali}/u, "bn-IN"], [/\p{Script=Telugu}/u, "te-IN"],
    [/\p{Script=Kannada}/u, "kn-IN"], [/\p{Script=Malayalam}/u, "ml-IN"], [/\p{Script=Gujarati}/u, "gu-IN"],
    [/\p{Script=Gurmukhi}/u, "pa-IN"], [/\p{Script=Oriya}/u, "od-IN"],
  ];
  const known = scripts.find(([script]) => script.test(text));
  if (known) return known[1];
  // Marathi uses the same letters as Hindi.
  if (/\p{Script=Devanagari}/u.test(text)) return fallback === "mr-IN" ? fallback : "hi-IN";
  return fallback;
}
