import { buildExtraMore } from "./extra-languages.ts";
/** Words for the law, problem, comparison and alert screens. */
const en = {
  lawLead: "Ask about your rights in your language. Answers come only from a copy of these central Acts, with the official words shown.",
  lawNote: "State laws, rules, notifications and court rulings are not in this copy. An Act may have changed since it was taken.",
  check: "Read the quoted section and check that it is about your question. The app can pick the wrong one.", asOf: "Copy taken from India Code on", section: "Section", read: "Read the whole section", related: "These sections may help:", noLaw: "No answer could be proven from these Acts.",
  judgments: "Find court judgments", judgmentsNote: "Your question is sent to Indian Kanoon. These are search results: nobody has checked whether they were later overruled.", judgmentsNone: "No judgments came back.", poweredBy: "Powered by IKanoon",
  problemLead: "Say what happened, in your own words: who it was with, how much money, and on what date.", problemExample: "For example: “A shop in Surat won't refund ₹5,000 for a broken mixer bought on 5 March 2026”",
  your: "What I understood", category: "Kind of problem", party: "With whom", amount: "Amount (₹)", date: "Date it went wrong", update: "Update the plan", again: "Start again",
  steps: "What to do, in this order", evidence: "Collect this evidence", law: "What the law says", draft: "Write the letter or complaint", remind: "Add reminders to Calendar", addCase: "Put evidence into a case file", planFailed: "Sarvam didn't reply. Please try again.", saved: "Reminders saved:",
  missingButton: "What is missing?", missing: "Protections that seem to be missing", noneMissing: "All the usual protections on our list were found. Read the document yourself too.", askFor: "Ask them to add:", maybe: "This part is related. Check whether it covers it:", missingNote: "Checked against a short fixed list. Something not on the list could also be missing.",
  compare: "Compare with a newer version", compareNote: "The document above is treated as the earlier one. Add the version you are being asked to sign now.", choose: "Choose the newer version",
  changes: "What changed", noChanges: "No changes were found in the text.", added: "Added", removed: "Removed", changed: "Changed", before: "Earlier", after: "Newer", worse: "Worse for you", better: "Better for you", same: "Same meaning", unclear: "Check this", figures: "Figures that differ", unexplained: "Some changes have no explanation. Read them yourself.", unchanged: "Parts unchanged:",
  money: "Money", liability: "Liability", deadline: "Time limit", condition: "Condition", wording: "Wording",
  reply: "You can say:", replyClash: (quote: string, page: number | null) => `“The document says: ${quote} (page ${page}). Please show me where it says otherwise, and give it to me in writing.”`, replyMissing: "“I can't find this in the document. Please add it in writing before I agree.”", replyScam: "“I will not pay or share any code. I am hanging up and will call the office on its official number myself.”",
  trusted: "Someone you trust", trustedNote: "If a call looks like a scam, you get a button to message this person. Nothing is sent by itself.", name: "Name", phone: "Mobile number", keep: "Save", remove: "Remove", tell: (name: string) => `Tell ${name || "them"} on WhatsApp`, ring: "Call them",
  alertMessage: "I am getting a call that looks like a scam. Please call me or come to me now.",
  otherLanguages: "Other languages", otherNote: "Screens stay in English. Answers and voice use the language you pick.",
};

const hi: typeof en = {
  lawLead: "अपनी भाषा में अपने अधिकार पूछिए। जवाब सिर्फ़ इन केंद्रीय कानूनों की कॉपी से आते हैं, और असली शब्द दिखाए जाते हैं।",
  lawNote: "राज्य के कानून, नियम, अधिसूचनाएँ और अदालत के फ़ैसले इस कॉपी में नहीं हैं। कॉपी लेने के बाद कोई कानून बदला हो सकता है।",
  check: "दी गई धारा खुद पढ़कर देखिए कि वह आपके सवाल के बारे में है। ऐप गलत धारा चुन सकता है।", asOf: "India Code से कॉपी लेने की तारीख", section: "धारा", read: "पूरी धारा पढ़िए", related: "ये धाराएँ काम आ सकती हैं:", noLaw: "इन कानूनों से कोई पक्का जवाब नहीं मिला।",
  judgments: "अदालत के फ़ैसले खोजिए", judgmentsNote: "आपका सवाल Indian Kanoon को भेजा जाता है। ये खोज के नतीजे हैं: किसी ने जाँचा नहीं कि बाद में ये पलटे गए या नहीं।", judgmentsNone: "कोई फ़ैसला नहीं मिला।", poweredBy: "Powered by IKanoon",
  problemLead: "क्या हुआ, अपने शब्दों में बताइए: किसके साथ, कितने पैसे, और किस तारीख को।", problemExample: "जैसे: “सूरत की एक दुकान 5 मार्च 2026 को खरीदे खराब मिक्सर के ₹5,000 वापस नहीं कर रही”",
  your: "मैंने यह समझा", category: "किस तरह की समस्या", party: "किसके साथ", amount: "रकम (₹)", date: "किस तारीख को हुआ", update: "योजना बदलिए", again: "नए सिरे से",
  steps: "क्या करें, इसी क्रम में", evidence: "ये सबूत जमा कीजिए", law: "कानून क्या कहता है", draft: "पत्र या शिकायत लिखिए", remind: "कैलेंडर में याद-दिलाने जोड़िए", addCase: "सबूत मामले की फ़ाइल में रखिए", planFailed: "Sarvam से जवाब नहीं मिला। फिर कोशिश कीजिए।", saved: "याद-दिलाने सहेजे गए:",
  missingButton: "क्या-क्या नहीं लिखा?", missing: "जो सुरक्षा शायद नहीं लिखी", noneMissing: "सूची की आम सुरक्षाएँ मिल गईं। दस्तावेज़ खुद भी पढ़िए।", askFor: "यह जोड़ने को कहिए:", maybe: "यह हिस्सा इससे जुड़ा है। देखिए कि क्या इसमें आ जाता है:", missingNote: "एक छोटी तय सूची से जाँचा गया है। सूची के बाहर की कोई चीज़ भी छूटी हो सकती है।",
  compare: "नए संस्करण से मिलान कीजिए", compareNote: "ऊपर वाला दस्तावेज़ पुराना माना जाएगा। अब जिस पर साइन करने को कहा जा रहा है, वह जोड़िए।", choose: "नया संस्करण चुनिए",
  changes: "क्या बदला", noChanges: "टेक्स्ट में कोई बदलाव नहीं मिला।", added: "जोड़ा गया", removed: "हटाया गया", changed: "बदला गया", before: "पहले", after: "अब", worse: "आपके लिए बुरा", better: "आपके लिए अच्छा", same: "मतलब वही", unclear: "जाँचिए", figures: "बदले हुए अंक", unexplained: "कुछ बदलाव समझाए नहीं जा सके। उन्हें खुद पढ़िए।", unchanged: "बिना बदले हिस्से:",
  money: "पैसा", liability: "ज़िम्मेदारी", deadline: "समय-सीमा", condition: "शर्त", wording: "शब्द",
  reply: "आप कह सकते हैं:", replyClash: (quote, page) => `“दस्तावेज़ में लिखा है: ${quote} (पन्ना ${page})। अलग कहाँ लिखा है, दिखाइए और लिखकर दीजिए।”`, replyMissing: "“यह दस्तावेज़ में नहीं है। मेरे हाँ कहने से पहले इसे लिखकर जोड़िए।”", replyScam: "“मैं न पैसे दूँगा, न कोई कोड बताऊँगा। फ़ोन काटकर दफ़्तर के आधिकारिक नंबर पर खुद कॉल करूँगा।”",
  trusted: "कोई भरोसेमंद व्यक्ति", trustedNote: "कोई कॉल धोखाधड़ी लगे तो इन्हें संदेश भेजने का बटन मिलेगा। अपने आप कुछ नहीं भेजा जाता।", name: "नाम", phone: "मोबाइल नंबर", keep: "सहेजिए", remove: "हटाइए", tell: (name) => `${name || "उन्हें"} को WhatsApp पर बताइए`, ring: "कॉल कीजिए",
  alertMessage: "मुझे एक कॉल आ रही है जो धोखाधड़ी लगती है। अभी मुझे फ़ोन कीजिए या मेरे पास आइए।",
  otherLanguages: "और भाषाएँ", otherNote: "स्क्रीन अंग्रेज़ी में रहेगी। जवाब और आवाज़ चुनी हुई भाषा में होंगे।",
};

const ta: typeof en = {
  lawLead: "உங்கள் உரிமைகளை உங்கள் மொழியில் கேளுங்கள். இந்த மத்தியச் சட்டங்களின் நகலிலிருந்து மட்டுமே பதில், அதிகாரப்பூர்வச் சொற்களுடன்.",
  lawNote: "மாநிலச் சட்டங்கள், விதிகள், அறிவிக்கைகள், நீதிமன்றத் தீர்ப்புகள் இதில் இல்லை. நகல் எடுத்த பின் சட்டம் மாறியிருக்கலாம்.",
  check: "மேற்கோள் பிரிவு உங்கள் கேள்வியைப் பற்றியதா என்று படித்துப் பாருங்கள். செயலி தவறான பிரிவைத் தேர்ந்தெடுக்கலாம்.", asOf: "India Code-இலிருந்து நகல் எடுத்த தேதி", section: "பிரிவு", read: "முழுப் பிரிவையும் படிக்க", related: "இந்தப் பிரிவுகள் உதவலாம்:", noLaw: "இந்தச் சட்டங்களிலிருந்து உறுதியான பதில் கிடைக்கவில்லை.",
  judgments: "நீதிமன்றத் தீர்ப்புகளைத் தேடு", judgmentsNote: "உங்கள் கேள்வி Indian Kanoon-க்கு அனுப்பப்படும். இவை தேடல் முடிவுகள்: பின்னர் ரத்தானதா என்று யாரும் சரிபார்க்கவில்லை.", judgmentsNone: "தீர்ப்புகள் எதுவும் வரவில்லை.", poweredBy: "Powered by IKanoon",
  problemLead: "என்ன நடந்தது என்று சொல்லுங்கள்: யாருடன், எவ்வளவு பணம், எந்தத் தேதி.", problemExample: "உதாரணம்: “5 மார்ச் 2026 வாங்கிய பழுதான மிக்ஸிக்கு ₹5,000 திருப்பித் தர கடை மறுக்கிறது”",
  your: "நான் புரிந்துகொண்டது", category: "பிரச்சினையின் வகை", party: "யாருடன்", amount: "தொகை (₹)", date: "நடந்த தேதி", update: "திட்டத்தைப் புதுப்பி", again: "மீண்டும் தொடங்கு",
  steps: "இந்த வரிசையில் செய்யுங்கள்", evidence: "இந்த ஆதாரங்களைச் சேகரியுங்கள்", law: "சட்டம் சொல்வது", draft: "கடிதம் அல்லது புகார் எழுது", remind: "நாட்காட்டியில் நினைவூட்டல் சேர்", addCase: "ஆதாரங்களை வழக்குக் கோப்பில் வை", planFailed: "Sarvam பதிலளிக்கவில்லை. மீண்டும் முயலுங்கள்.", saved: "நினைவூட்டல்கள் சேமிக்கப்பட்டன:",
  missingButton: "என்ன விடுபட்டுள்ளது?", missing: "விடுபட்டதாகத் தெரியும் பாதுகாப்புகள்", noneMissing: "பட்டியலிலுள்ள வழக்கமான பாதுகாப்புகள் உள்ளன. ஆவணத்தை நீங்களும் படியுங்கள்.", askFor: "இதைச் சேர்க்கக் கேளுங்கள்:", maybe: "இந்தப் பகுதி தொடர்புடையது. அது அடங்குகிறதா பாருங்கள்:", missingNote: "சிறிய நிலையான பட்டியலுடன் சரிபார்க்கப்பட்டது. பட்டியலில் இல்லாததும் விடுபட்டிருக்கலாம்.",
  compare: "புதிய பதிப்புடன் ஒப்பிடு", compareNote: "மேலே உள்ள ஆவணம் பழையது. இப்போது கையெழுத்திடக் கேட்கும் பதிப்பைச் சேருங்கள்.", choose: "புதிய பதிப்பைத் தேர்ந்தெடு",
  changes: "என்ன மாறியது", noChanges: "உரையில் மாற்றம் எதுவும் இல்லை.", added: "சேர்க்கப்பட்டது", removed: "நீக்கப்பட்டது", changed: "மாற்றப்பட்டது", before: "முன்பு", after: "இப்போது", worse: "உங்களுக்குப் பாதகம்", better: "உங்களுக்குச் சாதகம்", same: "பொருள் அதே", unclear: "சரிபாருங்கள்", figures: "மாறிய எண்கள்", unexplained: "சில மாற்றங்களுக்கு விளக்கம் இல்லை. நீங்களே படியுங்கள்.", unchanged: "மாறாத பகுதிகள்:",
  money: "பணம்", liability: "பொறுப்பு", deadline: "காலக்கெடு", condition: "நிபந்தனை", wording: "சொற்கள்",
  reply: "நீங்கள் சொல்லலாம்:", replyClash: (quote, page) => `“ஆவணத்தில் உள்ளது: ${quote} (பக்கம் ${page}). வேறாக எங்கே உள்ளது என்று காட்டி, எழுத்தில் தாருங்கள்.”`, replyMissing: "“இது ஆவணத்தில் இல்லை. நான் ஒப்புக்கொள்ளும் முன் எழுத்தில் சேருங்கள்.”", replyScam: "“பணமோ குறியீடோ தரமாட்டேன். அழைப்பைத் துண்டித்து அலுவலகத்தின் அதிகாரப்பூர்வ எண்ணை நானே அழைக்கிறேன்.”",
  trusted: "நம்பகமான ஒருவர்", trustedNote: "அழைப்பு மோசடி போலத் தெரிந்தால் இவருக்குச் செய்தி அனுப்பும் பொத்தான் வரும். தானாக எதுவும் அனுப்பப்படாது.", name: "பெயர்", phone: "கைபேசி எண்", keep: "சேமி", remove: "நீக்கு", tell: (name) => `${name || "அவருக்கு"}-க்கு WhatsApp-இல் சொல்`, ring: "அழை",
  alertMessage: "எனக்கு மோசடி போலத் தெரியும் அழைப்பு வருகிறது. உடனே என்னை அழையுங்கள் அல்லது வாருங்கள்.",
  otherLanguages: "பிற மொழிகள்", otherNote: "திரை ஆங்கிலத்தில் இருக்கும். பதிலும் குரலும் தேர்ந்த மொழியில்.",
};

export type MoreText = typeof en;
const EXTRA_MORE = buildExtraMore(en);
export const moreText = (language: string): MoreText => (language === "hi-IN" ? hi : language === "ta-IN" ? ta : (EXTRA_MORE as Record<string, MoreText>)[language] ?? en);

/** Sarvam's voice also speaks these. */
export const OTHER_LANGUAGES = [["bn-IN", "বাংলা"], ["te-IN", "తెలుగు"], ["mr-IN", "मराठी"], ["gu-IN", "ગુજરાતી"], ["kn-IN", "ಕನ್ನಡ"], ["ml-IN", "മലയാളം"], ["pa-IN", "ਪੰਜਾਬੀ"], ["od-IN", "ଓଡ଼ିଆ"]] as const;
