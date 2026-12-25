const hi = {
  tabs: { home: "शुरुआत", document: "मेरा दस्तावेज़", listen: "साथ में सुनिए", scam: "धोखाधड़ी से बचाव", draft: "दस्तावेज़ लिखिए", tasks: "और काम" },
  about: {
    document: "पॉलिसी या समझौता जोड़िए और अपनी भाषा में सवाल पूछिए।", listen: "कोई समझा रहा हो तो हम सुनेंगे और बताएँगे कि क्या दस्तावेज़ से अलग है।",
    scam: "धमकी भरा कॉल आया या पैसे चले गए? यहाँ मदद लीजिए।", draft: "किराया समझौता, डिपॉज़िट का पत्र या कंपनी को शिकायत।", tasks: "वेबसाइट, कैलकुलेटर, नोट और वीडियो।",
  },
  homeTitle: "साइन करने से पहले समझिए। डरने से पहले पूछिए।", homeExample: "जैसे: “किराए का समझौता बनाना है”",
  documentExample: "जैसे: “बीच में बंद करूँ तो कितना पैसा मिलेगा?”", scamExample: "जैसे: “पुलिस वाला बोलकर कोई वीडियो कॉल पर पैसे माँग रहा है”", formExample: "एक साथ कई बातें भी बता सकते हैं।",
  add: "दस्तावेज़ चुनिए", types: "PDF, Word, JPG या PNG। 20 पन्नों तक।", reading: "दस्तावेज़ पढ़ रहे हैं…", another: "दूसरा जोड़िए", forget: "हटाइए",
  privacy: "सवालों के लिए दस्तावेज़ का टेक्स्ट Sarvam को जाता है। आधार, PAN, फ़ोन और खाता नंबर पहले छिपा दिए जाते हैं, नाम और पते नहीं।",
  sendTitle: "इस फ़ाइल को पढ़ने के लिए Sarvam को भेजना होगा", sendNote: "पूरी फ़ाइल भेजी जाएगी, जिसमें आधार जैसे नंबर भी दिखेंगे। Sarvam की दस्तावेज़ सेवा इसे 8 दिन रखती है। खर्च लगभग ₹0.50 प्रति पन्ना।",
  sendYes: "हाँ, भेजिए", no: "नहीं",
  problems: { type: "यह फ़ाइल नहीं खुल सकी। PDF, Word, JPG या PNG चुनिए।", size: "फ़ाइल 20 MB से बड़ी है।", pages: "दस्तावेज़ बहुत लंबा है। 20 पन्नों तक का चुनिए।", locked: "इस PDF पर पासवर्ड है। बिना पासवर्ड वाली फ़ाइल चुनिए।", empty: "इस फ़ाइल में कोई टेक्स्ट नहीं मिला।", scan: "" },
  points: "ज़रूरी बातें", pointsWait: "ज़रूरी बातें निकाल रहे हैं…", pointsNone: "ज़रूरी बातें नहीं निकल पाईं। आप सवाल पूछ सकते हैं।", whole: "पूरा दस्तावेज़", page: "पन्ना", thinking: "जवाब ढूँढ रहे हैं…",
  told: "मैंने सामने वाले को बता दिया है कि बातचीत सुनी जा रही है", mic: "माइक से (सामने बैठा व्यक्ति या स्पीकर पर फ़ोन)", tab: "ब्राउज़र टैब से (वॉइस बॉट)", start: "सुनना शुरू कीजिए", starting: "शुरू हो रहा है…", stop: "सुनना बंद कीजिए", speakEnd: "अंत में सारांश बोलकर सुनाइए",
  listenNote: "आवाज़ लिखने के लिए Sarvam को जाती है। यह ऐप रिकॉर्डिंग नहीं रखता। 30 मिनट बाद अपने आप बंद हो जाएगा।", listening: "सुन रहे हैं", nothing: "यहाँ बातचीत दिखेगी।",
  withDocument: "इससे मिलान होगा:", withoutDocument: "कोई दस्तावेज़ नहीं जोड़ा है, इसलिए सिर्फ़ धोखाधड़ी के संकेत देखे जाएँगे।",
  said: "कहा गया", written: "दस्तावेज़ में लिखा है", contradicts: "दस्तावेज़ से अलग", not_written: "दस्तावेज़ में नहीं है", agrees: "मेल खाता है", waiting: "मिलान हो रहा है…", failedCheck: "इसका मिलान नहीं हो पाया।", noTabSound: "टैब की आवाज़ नहीं मिली। टैब चुनते समय “टैब का ऑडियो शेयर करें” चालू कीजिए।", lost: "सुनना रुक गया। इंटरनेट जाँचकर फिर शुरू कीजिए।",
  threat: "कोई मुझे धमका रहा है", threatNote: "बोलकर या लिखकर बताइए कि कॉल पर क्या कहा जा रहा है। कॉल लंबा हो तो “साथ में सुनिए” भी चला सकते हैं।", lostMoney: "पैसे चले गए, शिकायत करनी है",
  close: "मैंने फ़ोन काट दिया", heardSigns: "ये संकेत मिले", portal: "cybercrime.gov.in खोलिए", chakshu: "चक्षु खोलिए", evidence: "ये सबूत संभालकर रखिए", next: "आगे क्या करें", first: "सबसे पहले",
  fields: "जानकारी", optional: "ज़रूरी नहीं", copy: "कॉपी", copied: "कॉपी हो गया", language: "दस्तावेज़ की भाषा", preview: "पढ़कर जाँचिए", previewNote: "आप यहाँ बदल सकते हैं। ऊपर की जानकारी बदलने पर यह टेक्स्ट फिर से बनेगा।", save: "PDF और Word में सहेजिए", saving: "सहेज रहे हैं…", saved: "सहेजा गया:", showFolder: "फ़ोल्डर में दिखाइए", back: "वापस", choose: "क्या लिखना है?",
};
export type LegalText = typeof hi;

const ta: LegalText = {
  tabs: { home: "தொடக்கம்", document: "என் ஆவணம்", listen: "கூடவே கேளுங்கள்", scam: "மோசடி உதவி", draft: "ஆவணம் எழுது", tasks: "மற்ற வேலைகள்" },
  about: {
    document: "பாலிசி அல்லது ஒப்பந்தத்தைச் சேர்த்து, உங்கள் மொழியில் கேளுங்கள்.", listen: "ஒருவர் விளக்கும்போது கேட்டு, ஆவணத்திலிருந்து வேறுபடுவதைக் காட்டும்.",
    scam: "மிரட்டல் அழைப்பா? பணம் போய்விட்டதா? இங்கே உதவி பெறுங்கள்.", draft: "வாடகை ஒப்பந்தம், வைப்புத்தொகைக் கடிதம் அல்லது நிறுவனப் புகார்.", tasks: "இணையதளங்கள், கால்குலேட்டர், குறிப்புகள், வீடியோ.",
  },
  homeTitle: "கையெழுத்திடும் முன் புரிந்துகொள்ளுங்கள். பயப்படும் முன் கேளுங்கள்.", homeExample: "உதாரணம்: “வாடகை ஒப்பந்தம் வேண்டும்”",
  documentExample: "உதாரணம்: “பாதியில் நிறுத்தினால் எவ்வளவு பணம் கிடைக்கும்?”", scamExample: "உதாரணம்: “போலீஸ் என்று சொல்லி வீடியோ காலில் பணம் கேட்கிறார்கள்”", formExample: "பல விவரங்களை ஒரே நேரத்தில் சொல்லலாம்.",
  add: "ஆவணத்தைத் தேர்ந்தெடு", types: "PDF, Word, JPG அல்லது PNG. 20 பக்கங்கள் வரை.", reading: "ஆவணத்தைப் படிக்கிறது…", another: "வேறொன்றைச் சேர்", forget: "நீக்கு",
  privacy: "கேள்விகளுக்காக ஆவணத்தின் உரை Sarvam-க்கு அனுப்பப்படும். ஆதார், PAN, தொலைபேசி, கணக்கு எண்கள் முதலில் மறைக்கப்படும். பெயர்களும் முகவரிகளும் மறைக்கப்படாது.",
  sendTitle: "இந்தக் கோப்பைப் படிக்க Sarvam-க்கு அனுப்ப வேண்டும்", sendNote: "ஆதார் போன்ற எண்கள் உட்பட முழுக் கோப்பும் அனுப்பப்படும். Sarvam ஆவணச் சேவை அதை 8 நாட்கள் வைத்திருக்கும். பக்கத்திற்கு சுமார் ₹0.50 செலவாகும்.",
  sendYes: "ஆம், அனுப்பு", no: "வேண்டாம்",
  problems: { type: "இந்தக் கோப்பைத் திறக்க முடியவில்லை. PDF, Word, JPG அல்லது PNG தேர்ந்தெடுங்கள்.", size: "கோப்பு 20 MB-க்கு மேல் உள்ளது.", pages: "ஆவணம் மிக நீளமானது. 20 பக்கங்கள் வரை தேர்ந்தெடுங்கள்.", locked: "இந்த PDF-க்கு கடவுச்சொல் உள்ளது. கடவுச்சொல் இல்லாத கோப்பைத் தேர்ந்தெடுங்கள்.", empty: "இந்தக் கோப்பில் உரை எதுவும் இல்லை.", scan: "" },
  points: "முக்கிய விஷயங்கள்", pointsWait: "முக்கிய விஷயங்களை எடுக்கிறது…", pointsNone: "முக்கிய விஷயங்களை எடுக்க முடியவில்லை. நீங்கள் கேள்வி கேட்கலாம்.", whole: "முழு ஆவணம்", page: "பக்கம்", thinking: "பதிலைத் தேடுகிறது…",
  told: "உரையாடல் கேட்கப்படுகிறது என்று எதிரில் இருப்பவரிடம் சொல்லிவிட்டேன்", mic: "மைக் (எதிரில் இருப்பவர் அல்லது ஸ்பீக்கரில் போன்)", tab: "பிரவுசர் டேப் (வாய்ஸ் பாட்)", start: "கேட்கத் தொடங்கு", starting: "தொடங்குகிறது…", stop: "கேட்பதை நிறுத்து", speakEnd: "முடிவில் சுருக்கத்தைச் சொல்",
  listenNote: "எழுத்தாக மாற்ற ஒலி Sarvam-க்கு அனுப்பப்படும். இந்தச் செயலி பதிவை வைத்திருக்காது. 30 நிமிடங்களுக்குப் பிறகு தானாக நின்றுவிடும்.", listening: "கேட்கிறது", nothing: "உரையாடல் இங்கே தோன்றும்.",
  withDocument: "இதனுடன் ஒப்பிடப்படும்:", withoutDocument: "ஆவணம் சேர்க்கப்படவில்லை. மோசடி அறிகுறிகள் மட்டுமே பார்க்கப்படும்.",
  said: "சொன்னது", written: "ஆவணத்தில் உள்ளது", contradicts: "ஆவணத்திலிருந்து வேறுபடுகிறது", not_written: "ஆவணத்தில் இல்லை", agrees: "பொருந்துகிறது", waiting: "ஒப்பிடுகிறது…", failedCheck: "இதை ஒப்பிட முடியவில்லை.", noTabSound: "டேப் ஒலி கிடைக்கவில்லை. டேப்பைத் தேர்ந்தெடுக்கும்போது ஒலிப் பகிர்வை இயக்குங்கள்.", lost: "கேட்பது நின்றுவிட்டது. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் தொடங்குங்கள்.",
  threat: "யாரோ என்னை மிரட்டுகிறார்கள்", threatNote: "அழைப்பில் என்ன சொல்கிறார்கள் என்று பேசுங்கள் அல்லது எழுதுங்கள். நீண்ட அழைப்புக்கு “கூடவே கேளுங்கள்” பயன்படுத்தலாம்.", lostMoney: "பணம் போய்விட்டது, புகார் செய்ய வேண்டும்",
  close: "அழைப்பைத் துண்டித்துவிட்டேன்", heardSigns: "கண்ட அறிகுறிகள்", portal: "cybercrime.gov.in திற", chakshu: "சக்ஷு திற", evidence: "இந்த ஆதாரங்களை வைத்திருங்கள்", next: "அடுத்து என்ன செய்வது", first: "முதலில்",
  fields: "விவரங்கள்", optional: "கட்டாயமில்லை", copy: "நகலெடு", copied: "நகலெடுக்கப்பட்டது", language: "ஆவணத்தின் மொழி", preview: "படித்துச் சரிபாருங்கள்", previewNote: "இங்கே மாற்றலாம். மேலே உள்ள விவரங்களை மாற்றினால் இந்த உரை மீண்டும் உருவாகும்.", save: "PDF மற்றும் Word ஆகச் சேமி", saving: "சேமிக்கிறது…", saved: "சேமிக்கப்பட்டது:", showFolder: "கோப்புறையில் காட்டு", back: "பின்செல்", choose: "என்ன எழுத வேண்டும்?",
};

const en: LegalText = {
  tabs: { home: "Home", document: "My document", listen: "Listen live", scam: "Scam help", draft: "Write a document", tasks: "Other tasks" },
  about: {
    document: "Add a policy or contract and ask about it in your language.", listen: "While someone explains it, see what doesn't match the document.",
    scam: "Threatening call, or money gone? Get help here.", draft: "Rent agreement, deposit letter or complaint to a company.", tasks: "Websites, calculator, notes and videos.",
  },
  homeTitle: "Understand it before you sign. Ask before you panic.", homeExample: "For example: “I need a rent agreement”",
  documentExample: "For example: “How much do I get if I stop early?”", scamExample: "For example: “Someone says he's police and wants money on a video call”", formExample: "You can give several details at once.",
  add: "Choose a document", types: "PDF, Word, JPG or PNG. Up to 20 pages.", reading: "Reading the document…", another: "Add another", forget: "Remove",
  privacy: "To answer questions, the document's text goes to Sarvam. Aadhaar, PAN, phone and account numbers are hidden first. Names and addresses are not.",
  sendTitle: "This file has to go to Sarvam to be read", sendNote: "The whole file is sent, including numbers such as Aadhaar. Sarvam's document service keeps it for 8 days. It costs about ₹0.50 a page.",
  sendYes: "Yes, send it", no: "No",
  problems: { type: "This file couldn't be opened. Choose a PDF, Word, JPG or PNG file.", size: "The file is larger than 20 MB.", pages: "The document is too long. Choose one with up to 20 pages.", locked: "This PDF has a password. Choose a copy without one.", empty: "No text was found in this file.", scan: "" },
  points: "Key points", pointsWait: "Finding the key points…", pointsNone: "The key points couldn't be prepared. You can still ask questions.", whole: "Full document", page: "Page", thinking: "Looking for the answer…",
  told: "I have told the other person that the conversation is being listened to", mic: "Microphone (someone in the room, or a phone on speaker)", tab: "Browser tab (a voice bot)", start: "Start listening", starting: "Starting…", stop: "Stop listening", speakEnd: "Read a summary aloud at the end",
  listenNote: "Sound goes to Sarvam to be written down. This app doesn't keep a recording. It stops by itself after 30 minutes.", listening: "Listening", nothing: "The conversation will appear here.",
  withDocument: "Comparing with:", withoutDocument: "No document added, so only scam warning signs will be checked.",
  said: "What was said", written: "What the document says", contradicts: "Different from the document", not_written: "Not in the document", agrees: "Matches", waiting: "Checking…", failedCheck: "This couldn't be checked.", noTabSound: "No sound came from the tab. Turn on tab audio when you choose what to share.", lost: "Listening stopped. Check your internet and start again.",
  threat: "Someone is threatening me", threatNote: "Say or type what the caller is telling you. For a long call you can also use Listen live.", lostMoney: "I lost money and want to report it",
  close: "I have hung up", heardSigns: "Warning signs", portal: "Open cybercrime.gov.in", chakshu: "Open Chakshu", evidence: "Keep this evidence", next: "What to do next", first: "Do this first",
  fields: "Details", optional: "optional", copy: "Copy", copied: "Copied", language: "Language of the document", preview: "Read and check", previewNote: "You can edit it here. Changing a detail above writes this text again.", save: "Save as PDF and Word", saving: "Saving…", saved: "Saved:", showFolder: "Show in folder", back: "Back", choose: "What do you want to write?",
};

export const LEGAL: Record<string, LegalText> = { "hi-IN": hi, "ta-IN": ta, "en-IN": en };
