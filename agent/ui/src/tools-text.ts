import type { Label } from "../../src/legal/fields.ts";
import type { Arrival, NoticeKind, NoticeSign } from "../../src/legal/notice-kinds.ts";

/** Words for the checks, notices and case file: [English, Hindi, Tamil]. */
export const TOOLS = {
  check: ["Check this document", "इस दस्तावेज़ की जाँच", "இந்த ஆவணத்தைச் சரிபார்"],
  findTraps: ["Check for traps", "छिपी शर्तें ढूँढिए", "சிக்கல் விதிகளைத் தேடு"],
  findDates: ["Find deadlines", "आख़िरी तारीखें ढूँढिए", "கடைசித் தேதிகளைத் தேடு"],
  busy: ["Checking…", "जाँच रहे हैं…", "சரிபார்க்கிறது…"],
  failed: ["This check couldn't be finished. Please try again.", "यह जाँच पूरी नहीं हो पाई। फिर कोशिश कीजिए।", "இந்தச் சரிபார்ப்பை முடிக்க முடியவில்லை. மீண்டும் முயலுங்கள்."],
  traps: ["Traps", "छिपी शर्तें", "சிக்கல் விதிகள்"],
  noTraps: ["I didn't find the usual traps. That doesn't mean the document is safe, so read it yourself too.", "आम तौर पर मिलने वाली छिपी शर्तें नहीं मिलीं। इसका मतलब यह नहीं कि दस्तावेज़ सुरक्षित है। इसे खुद भी पढ़िए।", "வழக்கமான சிக்கல் விதிகள் கிடைக்கவில்லை. அதனால் ஆவணம் பாதுகாப்பானது என்று அர்த்தமில்லை. நீங்களும் படியுங்கள்."],
  unread: ["Parts of the document that were not checked. Read them yourself:", "दस्तावेज़ के इतने हिस्सों की जाँच नहीं हुई। इन्हें खुद पढ़िए:", "சரிபார்க்கப்படாத ஆவணப் பகுதிகள். அவற்றை நீங்களே படியுங்கள்:"],
  red: ["Serious", "गंभीर", "தீவிரம்"],
  amber: ["Be careful", "ध्यान दीजिए", "கவனம்"],
  ask: ["You could ask for:", "आप यह माँग सकते हैं:", "நீங்கள் இதைக் கேட்கலாம்:"],
  dates: ["Deadlines", "आख़िरी तारीखें", "கடைசித் தேதிகள்"],
  noDates: ["No deadlines were found. Read the document yourself too.", "कोई आख़िरी तारीख नहीं मिली। दस्तावेज़ खुद भी पढ़िए।", "கடைசித் தேதிகள் எதுவும் கிடைக்கவில்லை. ஆவணத்தை நீங்களும் படியுங்கள்."],
  unreadDates: ["Dates in the document that I couldn't explain. Look for them yourself:", "दस्तावेज़ की इतनी तारीखें समझ नहीं आईं। इन्हें खुद देखिए:", "விளக்க முடியாத தேதிகள். அவற்றை நீங்களே பாருங்கள்:"],
  passed: ["This date has passed.", "यह तारीख निकल चुकी है।", "இந்தத் தேதி கடந்துவிட்டது."],
  monthly: ["every month", "हर महीने", "ஒவ்வொரு மாதமும்"],
  which: ["Which date does this mean?", "इसका मतलब कौन सी तारीख है?", "இது எந்தத் தேதியைக் குறிக்கிறது?"],
  when: ["Date of this event:", "इसकी तारीख बताइए:", "இது நடந்த தேதி:"],
  remind: ["Save reminders to my calendar", "मेरे कैलेंडर में याद दिलाइए", "என் நாட்காட்டியில் நினைவூட்டு"],
  remindNote: ["Reminders come 7 days and 1 day before. Your calendar will ask you to confirm.", "7 दिन और 1 दिन पहले याद दिलाया जाएगा। कैलेंडर आपसे पुष्टि माँगेगा।", "7 நாட்களுக்கும் 1 நாளுக்கும் முன் நினைவூட்டும். நாட்காட்டி உங்களிடம் உறுதி கேட்கும்."],
  steps: ["How this was worked out", "हिसाब कैसे लगाया", "கணக்கிட்ட விதம்"],
  stepsNote: ["Check that this rule fits your case.", "देख लीजिए कि यह नियम आप पर लागू होता है।", "இந்த விதி உங்களுக்குப் பொருந்துமா என்று பாருங்கள்."],

  write: ["Get it in writing", "लिखित में माँगिए", "எழுத்தில் கேளுங்கள்"],
  writeNote: ["Tick the points to put in a letter. Speech can be misheard, so choose only what you heard yourself.", "जो बातें पत्र में डालनी हैं उन्हें चुनिए। सुनने में ग़लती हो सकती है, इसलिए वही चुनिए जो आपने खुद सुनी हो।", "கடிதத்தில் சேர்க்க வேண்டியவற்றைத் தேர்ந்தெடுங்கள். தவறாகக் கேட்டிருக்கலாம். நீங்களே கேட்டவற்றை மட்டும் தேர்ந்தெடுங்கள்."],
  writeButton: ["Write to them", "पत्र लिखिए", "கடிதம் எழுது"],

  notice: ["Got a notice or summons?", "कोई नोटिस या समन मिला है?", "அறிவிப்பு அல்லது சம்மன் வந்ததா?"],
  noticeNote: ["Add a photo or PDF. First choose how it reached you.", "फ़ोटो या PDF जोड़िए। पहले चुनिए कि यह आपको कैसे मिला।", "படம் அல்லது PDF சேர்க்கவும். முதலில் அது எப்படி வந்தது என்று தேர்ந்தெடுங்கள்."],
  strong: ["Strong warning signs", "धोखाधड़ी के पक्के संकेत", "வலுவான எச்சரிக்கை அறிகுறிகள்"],
  strongNote: ["Don't pay or share any code. Check with the office yourself before doing anything.", "पैसे मत दीजिए और कोई कोड मत बताइए। कुछ भी करने से पहले दफ़्तर से खुद पता कीजिए।", "பணம் செலுத்தாதீர்கள், எந்தக் குறியீட்டையும் பகிராதீர்கள். எதையும் செய்யும் முன் அலுவலகத்தில் நீங்களே விசாரியுங்கள்."],
  unknown: ["I can't tell if this is real. Check with the office.", "यह असली है या नहीं, हम नहीं बता सकते। दफ़्तर से पता कीजिए।", "இது உண்மையா என்று எங்களால் சொல்ல முடியாது. அலுவலகத்தில் விசாரியுங்கள்."],
  dontIgnore: ["Don't ignore it. A real notice can have a time limit.", "इसे अनदेखा मत कीजिए। असली नोटिस में समय सीमा हो सकती है।", "இதைப் புறக்கணிக்காதீர்கள். உண்மையான அறிவிப்புக்குக் காலக்கெடு இருக்கலாம்."],
  ownNumber: ["Don't use the phone numbers, links or QR codes printed on it.", "इस पर छपे फ़ोन नंबर, लिंक या QR कोड इस्तेमाल मत कीजिए।", "அதில் உள்ள தொலைபேசி எண்கள், இணைப்புகள், QR குறியீடுகளைப் பயன்படுத்தாதீர்கள்."],
  sender: ["Says it is from", "भेजने वाला, जैसा लिखा है", "அனுப்பியவர் என்று குறிப்பிடப்பட்டது"],
  wants: ["What it asks you to do", "आपसे क्या करने को कहा है", "உங்களிடம் கேட்பது"],
  howCheck: ["How to check it", "जाँच कैसे करें", "எப்படிச் சரிபார்ப்பது"],
  openCheck: ["Open the official website", "आधिकारिक वेबसाइट खोलिए", "அதிகாரப்பூர்வ இணையதளத்தைத் திற"],
  remove: ["Remove", "हटाइए", "நீக்கு"],

  caseTitle: ["Case file for a dispute", "विवाद के लिए केस फ़ाइल", "தகராறுக்கான வழக்குக் கோப்பு"],
  caseNote: ["Put your papers, screenshots and story together in one PDF.", "अपने कागज़, स्क्रीनशॉट और अपनी बात एक PDF में जोड़िए।", "ஆவணங்கள், ஸ்கிரீன்ஷாட்கள், நடந்தவை அனைத்தையும் ஒரே PDF-இல் சேர்க்கவும்."],
  story: ["What happened, in your words", "क्या हुआ, अपने शब्दों में", "என்ன நடந்தது, உங்கள் சொற்களில்"],
  storyNote: ["Tap to talk and tell it, with dates. You can add more as often as you like.", "“टैप करके बोलिए” दबाकर तारीखों के साथ बताइए। जितनी बार चाहें, और जोड़ सकते हैं।", "“தட்டிப் பேசுங்கள்” அழுத்தி, தேதிகளுடன் சொல்லுங்கள். எத்தனை முறை வேண்டுமானாலும் சேர்க்கலாம்."],
  evidence: ["Papers and screenshots", "कागज़ और स्क्रीनशॉट", "ஆவணங்கள் மற்றும் ஸ்கிரீன்ஷாட்கள்"],
  addFile: ["Add a file", "फ़ाइल जोड़िए", "கோப்பைச் சேர்"],
  limit: ["Up to 15 files, 60 MB in all.", "15 फ़ाइलें तक, कुल 60 MB।", "15 கோப்புகள் வரை, மொத்தம் 60 MB."],
  tooMuch: ["This is too large, or there are already 15 files.", "यह बहुत बड़ी है, या 15 फ़ाइलें पहले से हैं।", "இது மிகப் பெரியது, அல்லது ஏற்கனவே 15 கோப்புகள் உள்ளன."],
  skip: ["Add it without reading", "बिना पढ़े जोड़िए", "படிக்காமல் சேர்"],
  notRead: ["not read", "पढ़ी नहीं गई", "படிக்கப்படவில்லை"],
  build: ["Make the timeline", "घटनाक्रम बनाइए", "காலவரிசையை உருவாக்கு"],
  timeline: ["Timeline", "घटनाक्रम", "காலவரிசை"],
  timelineNote: ["Check every line and fix anything that is wrong. Leave the date empty if you don't know it.", "हर पंक्ति जाँचिए और ग़लती ठीक कीजिए। तारीख पता न हो तो खाली छोड़ दीजिए।", "ஒவ்வொரு வரியையும் சரிபார்த்துத் திருத்துங்கள். தேதி தெரியாவிட்டால் காலியாக விடுங்கள்."],
  noEvents: ["No events were found. You can add them yourself.", "कोई घटना नहीं मिली। आप खुद जोड़ सकते हैं।", "நிகழ்வுகள் எதுவும் கிடைக்கவில்லை. நீங்களே சேர்க்கலாம்."],
  addEvent: ["Add a line", "पंक्ति जोड़िए", "வரியைச் சேர்"],
  date: ["Date", "तारीख", "தேதி"],
  what: ["What happened", "क्या हुआ", "என்ன நடந்தது"],
  own: ["Your account", "आपका बयान", "உங்கள் கூற்று"],
  yourName: ["Your name (optional)", "आपका नाम (ज़रूरी नहीं)", "உங்கள் பெயர் (கட்டாயமில்லை)"],
  saveCase: ["Save the case file as PDF", "केस फ़ाइल PDF में सहेजिए", "வழக்குக் கோப்பை PDF ஆகச் சேமி"],
  certificate: ["A court may ask for a certificate for electronic evidence such as screenshots, so ask a lawyer. Keep the original phone, files and papers.", "स्क्रीनशॉट जैसे इलेक्ट्रॉनिक सबूत के लिए अदालत प्रमाणपत्र माँग सकती है, इसलिए वकील से पूछिए। असली फ़ोन, फ़ाइलें और कागज़ संभालकर रखिए।", "ஸ்கிரீன்ஷாட் போன்ற மின்னணு ஆதாரத்திற்கு நீதிமன்றம் சான்றிதழ் கேட்கலாம். வழக்கறிஞரிடம் கேளுங்கள். அசல் போன், கோப்புகள், ஆவணங்களைப் பத்திரமாக வைத்திருங்கள்."],
} satisfies Record<string, Label>;

export const ARRIVED: Record<Arrival, Label> = {
  hand: ["By hand", "हाथ से", "நேரில்"], post: ["By post", "डाक से", "தபாலில்"], email: ["By email", "ईमेल से", "மின்னஞ்சலில்"],
  whatsapp: ["On WhatsApp or SMS", "WhatsApp या SMS पर", "WhatsApp அல்லது SMS-இல்"], phone: ["During a call", "कॉल के दौरान", "அழைப்பின்போது"],
};

export const SIGN_TEXT: Record<NoticeSign, Label> = {
  pay_private: ["It wants money sent to a person, a UPI ID, a QR code or a “safe” account", "किसी व्यक्ति, UPI ID, QR कोड या “सुरक्षित” खाते में पैसे माँगे हैं", "தனிநபர், UPI ஐடி, QR குறியீடு அல்லது “பாதுகாப்பான” கணக்கிற்குப் பணம் கேட்கிறது"],
  pay_or_arrest: ["It says paying will stop an arrest or close a case", "लिखा है कि पैसे देने से गिरफ़्तारी रुकेगी या केस बंद होगा", "பணம் கொடுத்தால் கைது நிற்கும் அல்லது வழக்கு முடியும் என்கிறது"],
  secret: ["It tells you to keep it secret", "किसी को न बताने को कहा है", "யாரிடமும் சொல்லக்கூடாது என்கிறது"],
  video: ["It mentions a video call or “digital arrest”", "वीडियो कॉल या “डिजिटल अरेस्ट” की बात है", "வீடியோ அழைப்பு அல்லது “டிஜிட்டல் கைது” பற்றிக் கூறுகிறது"],
  codes: ["It asks for an OTP, PIN, password or card details", "OTP, PIN, पासवर्ड या कार्ड की जानकारी माँगी है", "OTP, PIN, கடவுச்சொல் அல்லது அட்டை விவரங்களைக் கேட்கிறது"],
  rush: ["It wants you to act within hours", "कुछ ही घंटों में कदम उठाने को कहा है", "சில மணி நேரத்தில் செயல்படச் சொல்கிறது"],
  free_email: ["It has a free email address such as Gmail", "इसमें Gmail जैसा मुफ़्त ईमेल पता है", "Gmail போன்ற இலவச மின்னஞ்சல் முகவரி உள்ளது"],
  electronic_police: ["It mentions a section 35 police notice, which can't be served by WhatsApp, email or phone", "इसमें धारा 35 का पुलिस नोटिस लिखा है, जो WhatsApp, ईमेल या फ़ोन से नहीं दिया जा सकता", "பிரிவு 35 போலீஸ் அறிவிப்பு என்கிறது. அதை WhatsApp, மின்னஞ்சல் அல்லது போன் மூலம் வழங்க முடியாது"],
};

/**
 * Fixed advice, never written by the model. Sources:
 * - Tax: "Authenticate notice/order issued by ITD" on incometax.gov.in
 * - Court: eCourts services, services.ecourts.gov.in
 * - Police: Satender Kumar Antil v. CBI, 2025 INSC 909, on section 35 of the BNSS
 */
export const NOTICE_ADVICE: Record<NoticeKind, { steps: Label; link: string | null }> = {
  tax: { link: "https://www.incometax.gov.in/iec/foportal/", steps: [
    "Open incometax.gov.in yourself and choose “Authenticate Notice/Order Issued by ITD”. Check it with the document number (DIN) printed on the notice.",
    "incometax.gov.in खुद खोलिए और “Authenticate Notice/Order Issued by ITD” चुनिए। नोटिस पर छपे दस्तावेज़ नंबर (DIN) से जाँचिए।",
    "incometax.gov.in-ஐ நீங்களே திறந்து “Authenticate Notice/Order Issued by ITD” தேர்ந்தெடுங்கள். அறிவிப்பில் உள்ள ஆவண எண்ணால் (DIN) சரிபாருங்கள்."] },
  court: { link: "https://services.ecourts.gov.in/", steps: [
    "Look up the case number on services.ecourts.gov.in, then confirm with the court office. A matching case doesn't prove that this paper is real.",
    "services.ecourts.gov.in पर केस नंबर देखिए, फिर अदालत के दफ़्तर से पुष्टि कीजिए। केस मिल जाने से यह साबित नहीं होता कि यह कागज़ असली है।",
    "services.ecourts.gov.in-இல் வழக்கு எண்ணைப் பாருங்கள். பிறகு நீதிமன்ற அலுவலகத்தில் உறுதிப்படுத்துங்கள். வழக்கு இருப்பதால் மட்டும் இந்தத் தாள் உண்மையாகிவிடாது."] },
  police: { link: null, steps: [
    "Go to the police station named on it, or call 112 to ask for its number. In 2025 the Supreme Court said that a section 35 (BNSS) notice can't be served by WhatsApp or other electronic means.",
    "इस पर लिखे थाने में खुद जाइए, या 112 पर कॉल करके थाने का नंबर पूछिए। सुप्रीम कोर्ट ने 2025 में कहा कि धारा 35 (BNSS) का नोटिस WhatsApp या दूसरे इलेक्ट्रॉनिक तरीके से नहीं दिया जा सकता।",
    "அதில் உள்ள காவல் நிலையத்திற்கு நேரில் செல்லுங்கள், அல்லது 112-ஐ அழைத்து அதன் எண்ணைக் கேளுங்கள். பிரிவு 35 (BNSS) அறிவிப்பை WhatsApp அல்லது பிற மின்னணு முறையில் வழங்க முடியாது என்று 2025-இல் உச்ச நீதிமன்றம் கூறியது."] },
  bank: { link: null, steps: [
    "Call the bank on the number printed on your card or passbook, or visit your branch.",
    "अपने कार्ड या पासबुक पर छपे नंबर से बैंक को कॉल कीजिए, या अपनी शाखा में जाइए।",
    "உங்கள் அட்டை அல்லது பாஸ்புக்கில் உள்ள எண்ணில் வங்கியை அழையுங்கள், அல்லது கிளைக்குச் செல்லுங்கள்."] },
  other: { link: null, steps: [
    "Find the office's phone number or address yourself, from its official website or an old bill, and ask if it sent this.",
    "दफ़्तर का नंबर या पता उसकी आधिकारिक वेबसाइट या पुराने बिल से खुद ढूँढिए और पूछिए कि यह उन्होंने भेजा है या नहीं।",
    "அலுவலகத்தின் எண் அல்லது முகவரியை அதன் அதிகாரப்பூர்வ இணையதளம் அல்லது பழைய பில்லில் நீங்களே தேடி, இதை அவர்கள் அனுப்பினார்களா என்று கேளுங்கள்."] },
};

export const indexOf = (language: string) => (language === "hi-IN" ? 1 : language === "ta-IN" ? 2 : 0);
/** All the words above in one language. */
export function toolText(language: string): Record<keyof typeof TOOLS, string> {
  return Object.fromEntries(Object.entries(TOOLS).map(([key, label]) => [key, label[indexOf(language)]])) as Record<keyof typeof TOOLS, string>;
}
/** "2027-03-05" becomes "5 March 2027" in the page's language. */
export const longDate = (iso: string, language: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
