/**
 * Fixed safety advice, never written by the model. Plain data, shared by the page and the server.
 * Sources:
 * - I4C advisory TAU/ADV/003 on "digital arrest", 6 March 2025: i4c.mha.gov.in/advisories.aspx
 * - Chakshu, for reporting suspicious calls and messages: sancharsaathi.gov.in/sfc
 * - Free legal aid helpline 15100: nalsa.gov.in
 */
import type { Sign } from "./scam.ts";

export const LINKS = {
  portal: "https://cybercrime.gov.in/",
  chakshu: "https://sancharsaathi.gov.in/sfc/",
  nalsa: "https://nalsa.gov.in/",
};

export interface Guidance {
  signs: Record<Sign, string>;
  alertTitle: string;
  alertSteps: string[];
  /** Spoken aloud with the full-screen warning. */
  alertSpoken: string;
  noSigns: string;
  someSigns: string;
  moneyFirst: string[];
  evidence: string[];
  next: string[];
  notLost: string;
  notAdvice: string;
  draftNote: string;
  longLease: string;
}

const en: Guidance = {
  signs: {
    authority: "Claims to be police, CBI, RBI or another authority", accusation: "Accuses you or your family of a crime",
    arrest: "Threatens arrest", stay: "Tells you to stay on the call or video", secret: "Tells you to keep it secret",
    money: "Demands money", access: "Asks for an OTP, PIN or your screen",
  },
  alertTitle: "This looks like a scam. Hang up now.",
  alertSteps: ["There is no “digital arrest” in Indian law.", "Don't pay. Don't share any OTP or details.", "Tell someone you trust.", "Call 1930."],
  alertSpoken: "Warning. This looks like a scam. There is no digital arrest in Indian law. Hang up now. Do not pay. Call 1 9 3 0.",
  noSigns: "No warning signs heard so far. That doesn't mean the call is safe.",
  someSigns: "Be careful. Some warning signs were heard. Hang up and call the office on its official number.",
  moneyFirst: ["Call 1930 now. Acting fast gives the best chance of stopping the money.", "Call your bank on the number on your card and ask them to block the transaction.", "Then prepare your complaint here."],
  evidence: ["Screenshots of messages, calls and profiles", "Bank SMS or statement showing the payment", "Transaction number (UTR)", "The caller's number, UPI ID or website address", "Any recording or letter they sent"],
  next: ["Open cybercrime.gov.in and file the complaint yourself. It will ask you to verify your phone.", "Write down the acknowledgement number.", "Ask your bank for a written complaint number too.", "Don't delete chats or call history.", "Beware of anyone who offers to recover the money for a fee."],
  notLost: "No money lost? Report the suspicious call, SMS or WhatsApp message on Chakshu.",
  notAdvice: "This is not legal advice. For free legal aid, call 15100 (NALSA).",
  draftNote: "This is a draft. Stamp duty and registration rules depend on the state, so check them before signing.",
  longLease: "Agreements longer than 11 months usually need to be registered.",
};
const hi: Guidance = {
  signs: {
    authority: "खुद को पुलिस, CBI, RBI या कोई और अधिकारी बता रहे हैं", accusation: "आप पर या परिवार पर अपराध का आरोप लगा रहे हैं",
    arrest: "गिरफ़्तारी की धमकी दे रहे हैं", stay: "कॉल या वीडियो पर बने रहने को कह रहे हैं", secret: "किसी को न बताने को कह रहे हैं",
    money: "पैसे माँग रहे हैं", access: "OTP, PIN या स्क्रीन शेयर करने को कह रहे हैं",
  },
  alertTitle: "यह धोखाधड़ी लगती है। अभी फ़ोन काटिए।",
  alertSteps: ["भारतीय कानून में “डिजिटल अरेस्ट” जैसा कुछ नहीं है।", "पैसे मत दीजिए। OTP या कोई जानकारी मत बताइए।", "किसी भरोसेमंद व्यक्ति को बताइए।", "1930 पर कॉल कीजिए।"],
  alertSpoken: "सावधान। यह धोखाधड़ी लगती है। भारतीय कानून में डिजिटल अरेस्ट जैसा कुछ नहीं है। अभी फ़ोन काटिए। पैसे मत दीजिए। एक नौ तीन शून्य पर कॉल कीजिए।",
  noSigns: "अब तक ख़तरे का कोई संकेत नहीं मिला। इसका मतलब यह नहीं कि कॉल सुरक्षित है।",
  someSigns: "सावधान रहिए। ख़तरे के कुछ संकेत मिले हैं। फ़ोन काटिए और दफ़्तर के आधिकारिक नंबर पर खुद कॉल कीजिए।",
  moneyFirst: ["अभी 1930 पर कॉल कीजिए। जितनी जल्दी करेंगे, पैसे रुकने की उम्मीद उतनी ज़्यादा है।", "कार्ड पर लिखे नंबर से अपने बैंक को कॉल करके ट्रांज़ैक्शन रोकने को कहिए।", "फिर यहाँ अपनी शिकायत तैयार कीजिए।"],
  evidence: ["मैसेज, कॉल और प्रोफ़ाइल के स्क्रीनशॉट", "भुगतान दिखाने वाला बैंक का SMS या स्टेटमेंट", "ट्रांज़ैक्शन नंबर (UTR)", "कॉल करने वाले का नंबर, UPI ID या वेबसाइट", "उनकी भेजी हुई रिकॉर्डिंग या चिट्ठी"],
  next: ["cybercrime.gov.in खोलकर शिकायत खुद दर्ज कीजिए। वहाँ आपका फ़ोन नंबर जाँचा जाएगा।", "मिला हुआ शिकायत नंबर लिख लीजिए।", "बैंक से भी लिखित शिकायत नंबर लीजिए।", "चैट या कॉल हिस्ट्री मत मिटाइए।", "फ़ीस लेकर पैसे वापस दिलाने का वादा करने वालों से बचिए।"],
  notLost: "पैसे नहीं गए? संदिग्ध कॉल, SMS या WhatsApp मैसेज की शिकायत चक्षु पर कीजिए।",
  notAdvice: "यह कानूनी सलाह नहीं है। मुफ़्त कानूनी मदद के लिए 15100 (NALSA) पर कॉल कीजिए।",
  draftNote: "यह एक मसौदा है। स्टांप ड्यूटी और रजिस्ट्रेशन के नियम राज्य पर निर्भर करते हैं। साइन करने से पहले जाँच लीजिए।",
  longLease: "11 महीने से लंबे समझौते का आम तौर पर रजिस्ट्रेशन कराना पड़ता है।",
};
const ta: Guidance = {
  signs: {
    authority: "போலீஸ், CBI, RBI அல்லது வேறு அதிகாரி என்று சொல்கிறார்கள்", accusation: "உங்கள் மீது அல்லது குடும்பத்தின் மீது குற்றம் சுமத்துகிறார்கள்",
    arrest: "கைது செய்வதாக மிரட்டுகிறார்கள்", stay: "அழைப்பிலோ வீடியோவிலோ இருக்கச் சொல்கிறார்கள்", secret: "யாரிடமும் சொல்லக்கூடாது என்கிறார்கள்",
    money: "பணம் கேட்கிறார்கள்", access: "OTP, PIN அல்லது திரைப் பகிர்வு கேட்கிறார்கள்",
  },
  alertTitle: "இது மோசடி போலத் தெரிகிறது. உடனே அழைப்பைத் துண்டியுங்கள்.",
  alertSteps: ["இந்தியச் சட்டத்தில் “டிஜிட்டல் கைது” என்று எதுவும் இல்லை.", "பணம் அனுப்பாதீர்கள். OTP அல்லது விவரங்களைப் பகிராதீர்கள்.", "நம்பகமான ஒருவரிடம் சொல்லுங்கள்.", "1930-ஐ அழையுங்கள்."],
  alertSpoken: "எச்சரிக்கை. இது மோசடி போலத் தெரிகிறது. இந்தியச் சட்டத்தில் டிஜிட்டல் கைது என்று எதுவும் இல்லை. உடனே அழைப்பைத் துண்டியுங்கள். பணம் அனுப்பாதீர்கள். ஒன்று ஒன்பது மூன்று பூஜ்ஜியம் என்ற எண்ணை அழையுங்கள்.",
  noSigns: "இதுவரை ஆபத்து அறிகுறிகள் எதுவும் கேட்கவில்லை. அதனால் அழைப்பு பாதுகாப்பானது என்று அர்த்தமில்லை.",
  someSigns: "கவனமாக இருங்கள். சில ஆபத்து அறிகுறிகள் உள்ளன. அழைப்பைத் துண்டித்து, அலுவலகத்தின் அதிகாரப்பூர்வ எண்ணை நீங்களே அழையுங்கள்.",
  moneyFirst: ["உடனே 1930-ஐ அழையுங்கள். விரைவாகச் செயல்பட்டால் பணத்தைத் தடுக்கும் வாய்ப்பு அதிகம்.", "அட்டையில் உள்ள எண்ணில் வங்கியை அழைத்து, பரிவர்த்தனையைத் தடுக்கச் சொல்லுங்கள்.", "பிறகு இங்கே புகாரைத் தயாரிக்கலாம்."],
  evidence: ["செய்திகள், அழைப்புகள், சுயவிவரங்களின் ஸ்கிரீன்ஷாட்கள்", "பணம் சென்றதைக் காட்டும் வங்கி SMS அல்லது அறிக்கை", "பரிவர்த்தனை எண் (UTR)", "அழைத்தவரின் எண், UPI ஐடி அல்லது இணையதளம்", "அவர்கள் அனுப்பிய பதிவு அல்லது கடிதம்"],
  next: ["cybercrime.gov.in-ஐத் திறந்து புகாரை நீங்களே பதிவு செய்யுங்கள். உங்கள் தொலைபேசி எண் சரிபார்க்கப்படும்.", "கிடைக்கும் புகார் எண்ணைக் குறித்து வையுங்கள்.", "வங்கியிடமும் எழுத்துப்பூர்வ புகார் எண் கேளுங்கள்.", "உரையாடல்களையும் அழைப்புப் பதிவுகளையும் அழிக்காதீர்கள்.", "கட்டணம் வாங்கிப் பணத்தை மீட்டுத் தருவதாகச் சொல்பவர்களிடம் கவனமாக இருங்கள்."],
  notLost: "பணம் இழக்கவில்லையா? சந்தேகமான அழைப்பு, SMS அல்லது WhatsApp செய்தியை சக்ஷுவில் புகார் செய்யுங்கள்.",
  notAdvice: "இது சட்ட ஆலோசனை அல்ல. இலவச சட்ட உதவிக்கு 15100 (NALSA) அழையுங்கள்.",
  draftNote: "இது ஒரு வரைவு. முத்திரைத் தீர்வை மற்றும் பதிவு விதிகள் மாநிலத்தைப் பொறுத்தவை. கையெழுத்திடும் முன் சரிபாருங்கள்.",
  longLease: "11 மாதங்களுக்கு மேற்பட்ட ஒப்பந்தங்களைப் பொதுவாகப் பதிவு செய்ய வேண்டும்.",
};

export const GUIDANCE: Record<string, Guidance> = { "hi-IN": hi, "ta-IN": ta, "en-IN": en };
