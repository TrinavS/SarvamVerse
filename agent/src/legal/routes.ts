/**
 * Where to take a problem, and in what order. Chosen by code from this table, never by the model.
 * Plain data and pure functions. Text is [English, Hindi, Tamil]. No lawyer has reviewed it.
 *
 * Checked on 28 December 2026 against:
 * - National Consumer Helpline: consumerhelpline.gov.in/public/contact
 * - e-Jagriti and commission limits (Jurisdiction Rules, 30 December 2021): pib.gov.in PRID=1786342
 * - Reserve Bank - Integrated Ombudsman Scheme, 2026: rbi.org.in FAQs Id=3407
 * - Bank customer liability from 1 January 2027: rbi.org.in notification Id=13543
 * - Insurance: bimabharosa.irdai.gov.in, and the Insurance Ombudsman Rules as amended on 9 November 2023 (cioins.co.in)
 * - State RERAs: rera.mohua.gov.in
 */
import type { ActKey } from "./research.ts";
import type { FormKind, Label } from "./fields.ts";
import { addTime } from "./numbers.ts";

export const CATEGORIES = ["goods", "refund", "bank", "fraud", "insurance", "deposit", "builder", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_NAMES: Record<Category, Label> = {
  goods: ["Faulty goods or poor service", "खराब सामान या सेवा", "குறைபாடுள்ள பொருள் அல்லது சேவை"],
  refund: ["Refund or unfair business practice", "रिफ़ंड या अनुचित व्यापार", "பணத்திருப்பம் அல்லது நியாயமற்ற வணிகம்"],
  bank: ["Bank or payment app", "बैंक या पेमेंट ऐप", "வங்கி அல்லது கட்டணச் செயலி"],
  fraud: ["Money lost to fraud", "धोखाधड़ी में पैसे गए", "மோசடியில் பணம் இழப்பு"],
  insurance: ["Insurance claim or policy", "बीमा दावा या पॉलिसी", "காப்பீட்டுக் கோரிக்கை அல்லது பாலிசி"],
  deposit: ["Rent deposit or landlord", "किराए का डिपॉज़िट या मकान मालिक", "வாடகை வைப்புத்தொகை அல்லது உரிமையாளர்"],
  builder: ["Builder or flat delay", "बिल्डर या फ़्लैट में देरी", "கட்டுமான நிறுவனம் அல்லது வீடு தாமதம்"],
  other: ["Something else", "कुछ और", "வேறு ஏதாவது"],
};

export interface Facts {
  category: Category;
  /** The company or person the problem is with. */
  party: string;
  /** Rupees, or 0 if not known. */
  amount: number;
  /** When it went wrong, or empty. */
  date: string;
  complained: boolean;
}

export interface Step {
  title: Label;
  detail: Label;
  url?: string;
  phone?: string;
}

export interface Reminder {
  date: string;
  what: Label;
}

export interface Plan {
  warnings: Label[];
  steps: Step[];
  evidence: Label[];
  /** Sections shown with the official words. */
  law: [ActKey, string][];
  draft: Exclude<FormKind, "confirm"> | null;
  reminders: Reminder[];
}

const step = (title: Label, detail: Label, url?: string, phone?: string): Step => ({ title, detail, ...(url ? { url } : {}), ...(phone ? { phone } : {}) });

const WRITE = step(
  ["Write to the company first", "पहले कंपनी को लिखिए", "முதலில் நிறுவனத்துக்கு எழுதுங்கள்"],
  ["Send a dated written complaint to its grievance officer or customer care. Say what went wrong and what you want, and keep proof that you sent it.", "उनके शिकायत अधिकारी या कस्टमर केयर को तारीख के साथ लिखित शिकायत भेजिए। क्या गलत हुआ और आप क्या चाहते हैं, लिखिए, और भेजने का सबूत रखिए।", "குறை தீர்க்கும் அதிகாரி அல்லது வாடிக்கையாளர் சேவைக்குத் தேதியிட்ட எழுத்துப் புகார் அனுப்புங்கள். என்ன தவறு, என்ன வேண்டும் என்று எழுதி, அனுப்பிய சான்றை வைத்திருங்கள்."]);
const HELPLINE = step(
  ["Call the National Consumer Helpline", "राष्ट्रीय उपभोक्ता हेल्पलाइन पर कॉल कीजिए", "தேசிய நுகர்வோர் உதவி எண்ணை அழையுங்கள்"],
  ["1915 or 1800-11-4000, 8 AM to 8 PM, except national holidays. You can also use WhatsApp or SMS on 8800001915. It takes up your complaint with the company.", "1915 या 1800-11-4000, सुबह 8 से रात 8 बजे तक, राष्ट्रीय छुट्टियाँ छोड़कर। 8800001915 पर WhatsApp या SMS भी कर सकते हैं। यह आपकी शिकायत कंपनी के सामने रखती है।", "1915 அல்லது 1800-11-4000, காலை 8 முதல் இரவு 8 வரை, தேசிய விடுமுறை தவிர. 8800001915-க்கு WhatsApp அல்லது SMS செய்யலாம். உங்கள் புகாரை நிறுவனத்திடம் எடுத்துச் செல்லும்."],
  "https://consumerhelpline.gov.in/", "1915");

function commission(amount: number): Step {
  const which: Label = !amount
    ? ["Up to ₹50 lakh paid: District Commission. Above that, up to ₹2 crore: State Commission. Above ₹2 crore: National Commission.", "₹50 लाख तक दिए हों तो ज़िला आयोग। उससे ऊपर ₹2 करोड़ तक राज्य आयोग। ₹2 करोड़ से ऊपर राष्ट्रीय आयोग।", "₹50 லட்சம் வரை செலுத்தியிருந்தால் மாவட்ட ஆணையம். அதற்கு மேல் ₹2 கோடி வரை மாநில ஆணையம். ₹2 கோடிக்கு மேல் தேசிய ஆணையம்."]
    : amount <= 5_000_000 ? ["For the amount you gave, it goes to the District Commission.", "आपकी बताई रकम के लिए ज़िला आयोग।", "நீங்கள் சொன்ன தொகைக்கு மாவட்ட ஆணையம்."]
    : amount <= 20_000_000 ? ["For the amount you gave, it goes to the State Commission.", "आपकी बताई रकम के लिए राज्य आयोग।", "நீங்கள் சொன்ன தொகைக்கு மாநில ஆணையம்."]
    : ["For the amount you gave, it goes to the National Commission.", "आपकी बताई रकम के लिए राष्ट्रीय आयोग।", "நீங்கள் சொன்ன தொகைக்கு தேசிய ஆணையம்."];
  return step(
    ["File before a consumer commission", "उपभोक्ता आयोग में शिकायत दर्ज कीजिए", "நுகர்வோர் ஆணையத்தில் புகார் செய்யுங்கள்"],
    [`${which[0]} File online on e-Jagriti, normally within 2 years.`, `${which[1]} e-Jagriti पर ऑनलाइन, आम तौर पर 2 साल के भीतर।`, `${which[2]} e-Jagriti-இல் ஆன்லைனில், பொதுவாக 2 ஆண்டுகளுக்குள்.`],
    "https://e-jagriti.gov.in/");
}

const LEGAL_AID = step(
  ["Get free legal help", "मुफ़्त कानूनी मदद लीजिए", "இலவச சட்ட உதவி பெறுங்கள்"],
  ["Call NALSA on 15100, or visit the legal services authority at your district court.", "NALSA को 15100 पर कॉल कीजिए, या ज़िला अदालत के विधिक सेवा प्राधिकरण जाइए।", "NALSA-வை 15100-இல் அழையுங்கள், அல்லது மாவட்ட நீதிமன்றத்தில் உள்ள சட்ட சேவை ஆணையத்தை அணுகுங்கள்."],
  "https://nalsa.gov.in/", "15100");

const BILL: Label = ["Bill, invoice or order number", "बिल, इनवॉइस या ऑर्डर नंबर", "பில், விலைப்பட்டியல் அல்லது ஆர்டர் எண்"];
const PAID: Label = ["Proof of payment", "भुगतान का सबूत", "பணம் செலுத்திய சான்று"];
const MESSAGES: Label = ["Emails, chats and complaint numbers", "ईमेल, चैट और शिकायत नंबर", "மின்னஞ்சல்கள், உரையாடல்கள், புகார் எண்கள்"];
const PHOTOS: Label = ["Photos or video of the problem", "समस्या की फ़ोटो या वीडियो", "பிரச்சினையின் புகைப்படம் அல்லது காணொளி"];

const LATE: Label = ["More than 2 years may have passed. A commission can accept a late complaint only if you show a good reason, so get legal help now.", "शायद 2 साल से ज़्यादा हो गए हैं। देर से की गई शिकायत आयोग तभी लेता है जब आप ठोस कारण बताएँ, इसलिए तुरंत कानूनी मदद लीजिए।", "2 ஆண்டுகளுக்கு மேல் ஆகியிருக்கலாம். தகுந்த காரணம் காட்டினால் மட்டுமே ஆணையம் தாமதப் புகாரை ஏற்கும். உடனே சட்ட உதவி பெறுங்கள்."];
const CUTOFF = "2027-01-01";

function liability(date: string): Label {
  if (date && date < CUTOFF) return ["For a payment made before 1 January 2027: tell your bank within 3 working days of its message about the payment. If someone else's breach caused it, this keeps your liability at zero.", "1 जनवरी 2027 से पहले के भुगतान के लिए: बैंक का संदेश मिलने के 3 कामकाजी दिनों में बैंक को बताइए। किसी तीसरे की सेंध से हुआ हो तो आपकी ज़िम्मेदारी शून्य रहती है।", "2027 ஜனவரி 1-க்கு முந்தைய பரிவர்த்தனைக்கு: வங்கியின் செய்தி வந்த 3 வேலை நாட்களுக்குள் தெரிவியுங்கள். மூன்றாம் தரப்பு மீறல் எனில் உங்கள் பொறுப்பு பூஜ்ஜியம்."];
  if (date) return ["For a payment on or after 1 January 2027: tell your bank within 5 calendar days of the payment. If someone else's breach caused it, this keeps your liability at zero. Reporting to 1930 and the bank in that time also matters for compensation.", "1 जनवरी 2027 या बाद के भुगतान के लिए: भुगतान के 5 दिनों (कैलेंडर) में बैंक को बताइए। तीसरे की सेंध हो तो ज़िम्मेदारी शून्य रहती है। मुआवज़े के लिए भी इसी समय में 1930 और बैंक को रिपोर्ट ज़रूरी है।", "2027 ஜனவரி 1 அல்லது பின் பரிவர்த்தனைக்கு: 5 நாட்களுக்குள் (காலண்டர்) வங்கிக்குத் தெரிவியுங்கள். மூன்றாம் தரப்பு மீறல் எனில் பொறுப்பு பூஜ்ஜியம். இழப்பீட்டுக்கும் அதற்குள் 1930 மற்றும் வங்கியில் புகார் அவசியம்."];
  return ["Tell your bank today. The time limit for keeping your liability at zero is only a few days.", "आज ही बैंक को बताइए। ज़िम्मेदारी शून्य रखने की समय-सीमा कुछ ही दिन की है।", "இன்றே வங்கிக்குத் தெரிவியுங்கள். பொறுப்பு பூஜ்ஜியமாக இருக்கச் சில நாட்களே உள்ளன."];
}

const reminder = (date: string, what: Label): Reminder => ({ date, what });
const FOLLOW: Label = ["Check for a reply to your complaint. If there is none, take the next step.", "शिकायत का जवाब देखिए। जवाब न हो तो अगला कदम उठाइए।", "புகாருக்குப் பதில் வந்ததா பாருங்கள். இல்லையெனில் அடுத்த படிக்குச் செல்லுங்கள்."];
const LAST_DAY: Label = ["Last day, in the usual case, to file before the consumer commission", "आम तौर पर उपभोक्ता आयोग में शिकायत का आख़िरी दिन", "பொதுவாக நுகர்வோர் ஆணையத்தில் புகார் செய்யக் கடைசி நாள்"];

export function plan({ category, amount, date }: Facts, today: string): Plan {
  const followUp = (days: number) => reminder(addTime(today, days, "days"), FOLLOW);
  const last = date ? addTime(date, 2, "years") : "";
  const late = last && last < today ? [LATE] : [];
  const limit = last && last >= today ? [reminder(last, LAST_DAY)] : [];
  const consumerLaw: [ActKey, string][] = [["consumer", "35"], ["consumer", "39"], ["consumer", "69"]];
  switch (category) {
    case "goods": case "refund": return {
      warnings: late, steps: [WRITE, HELPLINE, commission(amount), LEGAL_AID], evidence: [BILL, PAID, PHOTOS, MESSAGES],
      law: consumerLaw, draft: "consumer", reminders: [followUp(15), ...limit],
    };
    case "bank": return {
      warnings: late,
      steps: [WRITE, step(
        ["Go to the RBI Ombudsman", "RBI लोकपाल के पास जाइए", "RBI குறைதீர்ப்பாளரை அணுகுங்கள்"],
        ["If the bank does not reply in 30 days, or you are not satisfied, file on cms.rbi.org.in or call 14448. File within 90 days after the bank's time to reply ends, or after its last reply, whichever is later.", "बैंक 30 दिन में जवाब न दे या आप संतुष्ट न हों, तो cms.rbi.org.in पर शिकायत कीजिए या 14448 पर कॉल कीजिए। बैंक का जवाब देने का समय ख़त्म होने या आख़िरी जवाब के 90 दिन के भीतर, जो बाद में हो।", "30 நாட்களில் வங்கி பதிலளிக்காவிட்டால் அல்லது திருப்தி இல்லையெனில் cms.rbi.org.in-இல் புகார் செய்யுங்கள் அல்லது 14448-ஐ அழையுங்கள். பதில் காலம் முடிந்த அல்லது கடைசிப் பதிலின் 90 நாட்களுக்குள், எது பின்னரோ."],
        "https://cms.rbi.org.in/", "14448"), commission(amount), LEGAL_AID],
      evidence: [["Bank statement showing the entry", "वह एंट्री दिखाने वाला बैंक स्टेटमेंट", "பதிவைக் காட்டும் வங்கி அறிக்கை"], MESSAGES, PAID],
      law: consumerLaw, draft: "consumer", reminders: [followUp(30), ...limit],
    };
    case "fraud": return {
      warnings: [liability(date)],
      steps: [
        step(["Call 1930 now", "अभी 1930 पर कॉल कीजिए", "உடனே 1930-ஐ அழையுங்கள்"], ["Acting fast gives the best chance of stopping the money.", "जितनी जल्दी करेंगे, पैसे रुकने की उम्मीद उतनी ज़्यादा है।", "விரைவாகச் செயல்பட்டால் பணத்தைத் தடுக்கும் வாய்ப்பு அதிகம்."], undefined, "1930"),
        step(["Tell your bank", "बैंक को बताइए", "வங்கிக்குத் தெரிவியுங்கள்"], ["Call the number on your card, ask to block the payment, and get a written complaint number.", "कार्ड पर लिखे नंबर पर कॉल करके भुगतान रोकने को कहिए और लिखित शिकायत नंबर लीजिए।", "அட்டையில் உள்ள எண்ணை அழைத்து பரிவர்த்தனையைத் தடுக்கச் சொல்லி, எழுத்துப்பூர்வ புகார் எண் பெறுங்கள்."]),
        step(["File on the cybercrime portal", "साइबर अपराध पोर्टल पर शिकायत कीजिए", "சைபர் குற்றத் தளத்தில் புகார் செய்யுங்கள்"], ["File it yourself on cybercrime.gov.in and note the acknowledgement number.", "cybercrime.gov.in पर खुद शिकायत दर्ज करके पावती नंबर लिख लीजिए।", "cybercrime.gov.in-இல் நீங்களே பதிவு செய்து, ஒப்புகை எண்ணைக் குறித்து வையுங்கள்."], "https://cybercrime.gov.in/"),
        step(["Give a written report to the police", "पुलिस को लिखित रिपोर्ट दीजिए", "காவல்துறையிடம் எழுத்துப் புகார் கொடுங்கள்"], ["You can give it at any police station. Ask for a copy.", "किसी भी थाने में दे सकते हैं। उसकी कॉपी माँगिए।", "எந்தக் காவல் நிலையத்திலும் கொடுக்கலாம். நகல் கேளுங்கள்."]),
        LEGAL_AID,
      ],
      evidence: [["Screenshots of messages, calls and profiles", "मैसेज, कॉल और प्रोफ़ाइल के स्क्रीनशॉट", "செய்திகள், அழைப்புகள், சுயவிவரங்களின் ஸ்கிரீன்ஷாட்"], ["Transaction number (UTR) and bank SMS", "ट्रांज़ैक्शन नंबर (UTR) और बैंक का SMS", "பரிவர்த்தனை எண் (UTR), வங்கி SMS"], ["The caller's number, UPI ID or website", "कॉल करने वाले का नंबर, UPI ID या वेबसाइट", "அழைத்தவர் எண், UPI ஐடி அல்லது இணையதளம்"]],
      law: [["bns", "318"], ["it", "66D"], ["bnss", "173"]], draft: "report", reminders: [followUp(3)],
    };
    case "insurance": return {
      warnings: late,
      steps: [
        step(["Complain to the insurer", "बीमा कंपनी से शिकायत कीजिए", "காப்பீட்டு நிறுவனத்தில் புகார் செய்யுங்கள்"], ["Write to its grievance officer. You can also register it on Bima Bharosa. The insurer has 14 days to resolve it.", "उनके शिकायत अधिकारी को लिखिए। बीमा भरोसा पर भी दर्ज कर सकते हैं। कंपनी के पास सुलझाने के लिए 14 दिन हैं।", "குறைதீர்ப்பு அதிகாரிக்கு எழுதுங்கள். Bima Bharosa-விலும் பதிவு செய்யலாம். தீர்க்க 14 நாட்கள் உள்ளன."], "https://bimabharosa.irdai.gov.in/"),
        step(["Go to the Insurance Ombudsman", "बीमा लोकपाल के पास जाइए", "காப்பீட்டுக் குறைதீர்ப்பாளரை அணுகுங்கள்"], ["If the insurer refuses, does not reply within one month, or you are not satisfied. File within 1 year. It can award up to ₹50 lakh.", "कंपनी मना करे, एक महीने में जवाब न दे या आप संतुष्ट न हों तो। 1 साल के भीतर कीजिए। यह ₹50 लाख तक दिला सकता है।", "நிறுவனம் மறுத்தால், ஒரு மாதத்தில் பதிலளிக்காவிட்டால் அல்லது திருப்தி இல்லையெனில். 1 ஆண்டுக்குள் செய்யுங்கள். ₹50 லட்சம் வரை வழங்கலாம்."], "https://www.cioins.co.in/"),
        commission(amount), LEGAL_AID,
      ],
      evidence: [["The policy document", "पॉलिसी का दस्तावेज़", "பாலிசி ஆவணம்"], ["Claim form and the rejection letter", "दावा फ़ॉर्म और इनकार का पत्र", "கோரிக்கைப் படிவமும் நிராகரிப்புக் கடிதமும்"], PAID, MESSAGES],
      law: consumerLaw, draft: "consumer", reminders: [followUp(14), ...limit],
    };
    case "deposit": return {
      warnings: [],
      steps: [
        step(["Ask for it in writing", "लिखकर माँगिए", "எழுத்தில் கேளுங்கள்"], ["Send a dated letter with the amount, the date you left and a number of days to pay.", "रकम, मकान छोड़ने की तारीख और लौटाने के दिन लिखकर तारीख वाला पत्र भेजिए।", "தொகை, வீடு காலி செய்த தேதி, திருப்பித் தர வேண்டிய நாட்கள் எழுதி தேதியிட்ட கடிதம் அனுப்புங்கள்."]),
        step(["Find the right authority in your state", "अपने राज्य की सही जगह पता कीजिए", "உங்கள் மாநிலத்தின் சரியான அமைப்பைக் கண்டறியுங்கள்"], ["Rent laws differ by state. It may be a Rent Authority or a civil court. Ask a free legal aid lawyer which one.", "किराए के कानून हर राज्य में अलग हैं। किराया प्राधिकरण या सिविल अदालत हो सकती है। मुफ़्त कानूनी सहायता वकील से पूछिए।", "வாடகைச் சட்டங்கள் மாநிலத்துக்கு மாநிலம் வேறுபடும். வாடகை ஆணையம் அல்லது சிவில் நீதிமன்றமாக இருக்கலாம். இலவச சட்ட உதவி வழக்கறிஞரிடம் கேளுங்கள்."]),
        LEGAL_AID,
      ],
      evidence: [["The rent agreement", "किराया समझौता", "வாடகை ஒப்பந்தம்"], ["Proof you paid the deposit and rent", "डिपॉज़िट और किराया देने का सबूत", "வைப்புத்தொகை, வாடகை செலுத்திய சான்று"], ["Photos of the home when you left", "छोड़ते समय मकान की फ़ोटो", "காலி செய்யும்போது வீட்டின் புகைப்படங்கள்"], MESSAGES],
      law: [["contract", "73"], ["property", "108"]], draft: "deposit", reminders: [followUp(15)],
    };
    case "builder": return {
      warnings: late,
      steps: [WRITE, step(
        ["Complain to your state's RERA", "अपने राज्य के RERA में शिकायत कीजिए", "உங்கள் மாநில RERA-வில் புகார் செய்யுங்கள்"],
        ["File with the authority of the state where the project is. The official list of state authorities is linked here.", "जिस राज्य में प्रोजेक्ट है, वहाँ के प्राधिकरण में कीजिए। राज्य प्राधिकरणों की आधिकारिक सूची यहाँ है।", "திட்டம் உள்ள மாநில ஆணையத்தில் செய்யுங்கள். மாநில ஆணையங்களின் அதிகாரப்பூர்வப் பட்டியல் இங்கே."],
        "https://rera.mohua.gov.in/real-estate-regulatory-authorities-of-states-uts.html"), commission(amount), LEGAL_AID],
      evidence: [["The agreement for sale and allotment letter", "बिक्री समझौता और आवंटन पत्र", "விற்பனை ஒப்பந்தமும் ஒதுக்கீட்டுக் கடிதமும்"], PAID, ["The promised possession date in writing", "लिखित में दी गई कब्ज़े की तारीख", "எழுத்தில் வாக்களித்த ஒப்படைப்புத் தேதி"], MESSAGES],
      law: [["rera", "18"], ["rera", "31"], ["consumer", "69"]], draft: "consumer", reminders: [followUp(15), ...limit],
    };
    default: return {
      warnings: [], steps: [LEGAL_AID], evidence: [MESSAGES, PAID], law: [], draft: null, reminders: [],
    };
  }
}
