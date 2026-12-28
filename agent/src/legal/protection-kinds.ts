/** Fixed lists, written here and not by the model. Labels are [English, Hindi, Tamil]. No lawyer has reviewed them. */
import type { Label } from "./fields.ts";

export interface Protection {
  key: string;
  title: Label;
  /** What to ask the other side to add. */
  ask: Label;
  /** For the model. */
  about: string;
  /** Finds related parts. */
  words: string;
}
export type DocKind = "rent" | "insurance" | "loan" | "job" | "purchase" | "other";

const p = (key: string, about: string, words: string, title: Label, ask: Label): Protection => ({ key, about, words, title, ask });

const DISPUTE = p("disputes", "a clear way to complain or settle a dispute", "dispute complaint grievance court विवाद शिकायत தகராறு",
  ["A way to complain or settle disputes", "शिकायत या विवाद सुलझाने का तरीका", "புகார் அல்லது தகராறு தீர்க்கும் வழி"],
  ["Say whom to complain to and how a dispute will be settled.", "लिखें कि शिकायत किससे करें और विवाद कैसे सुलझेगा।", "யாரிடம் புகார் செய்வது, தகராறு எப்படித் தீர்க்கப்படும் என்று எழுதுங்கள்."]);
const NOTICE = p("notice", "the same notice period for both sides before ending it", "notice terminate end month नोटिस समाप्त அறிவிப்பு",
  ["A notice period that applies to both sides", "दोनों पक्षों के लिए नोटिस अवधि", "இரு தரப்புக்கும் ஒரே அறிவிப்புக் காலம்"],
  ["Give both sides the same written notice before ending it.", "ख़त्म करने से पहले दोनों पक्ष बराबर लिखित नोटिस दें।", "முடிக்கும் முன் இரு தரப்பும் ஒரே அளவு எழுத்துப்பூர்வ அறிவிப்பு தர வேண்டும்."]);

export const PROTECTIONS: Record<DocKind, readonly Protection[]> = {
  rent: [
    p("deposit_date", "a date or number of days by which the deposit is returned", "deposit refund return days डिपॉज़िट वापस வைப்புத்தொகை",
      ["A date for returning the deposit", "डिपॉज़िट लौटाने की तारीख", "வைப்புத்தொகையைத் திருப்பித் தரும் காலம்"],
      ["Return the deposit within a stated number of days after I move out.", "मकान छोड़ने के तय दिनों के भीतर डिपॉज़िट लौटाया जाए।", "வீட்டைக் காலி செய்த குறிப்பிட்ட நாட்களுக்குள் வைப்புத்தொகை திருப்பித் தரப்பட வேண்டும்."]),
    p("deductions", "limits on what can be cut from the deposit, or a written list of cuts", "deduct damage wear कटौती நஷ்டம்",
      ["Limits on cuts from the deposit", "डिपॉज़िट से कटौती की सीमा", "வைப்புத்தொகையில் பிடித்தத்துக்கு வரம்பு"],
      ["Cut only unpaid dues and damage beyond normal wear, with a written list.", "सिर्फ़ बकाया और सामान्य घिसावट से ज़्यादा नुकसान काटा जाए, लिखित सूची के साथ।", "நிலுவை மற்றும் சாதாரணத் தேய்மானத்துக்கு மேலான சேதம் மட்டும், எழுத்துப்பட்டியலுடன் பிடிக்கப்பட வேண்டும்."]),
    p("repairs", "who pays for major and structural repairs", "repair maintenance structural मरम्मत பழுது",
      ["Who does major repairs", "बड़ी मरम्मत कौन कराएगा", "பெரிய பழுதுகளை யார் செய்வது"],
      ["The landlord pays for structural and major repairs.", "ढाँचे की और बड़ी मरम्मत मकान मालिक कराए।", "கட்டமைப்பு மற்றும் பெரிய பழுதுகளை உரிமையாளர் செய்ய வேண்டும்."]),
    p("entry", "notice before the owner enters the home", "visit enter inspect notice प्रवेश निरीक्षण வருகை",
      ["Notice before the owner visits", "मालिक के आने से पहले सूचना", "உரிமையாளர் வருவதற்கு முன் அறிவிப்பு"],
      ["Tell me at least 24 hours before visiting, except in an emergency.", "आपात स्थिति छोड़कर, आने से कम से कम 24 घंटे पहले बताएँ।", "அவசரம் தவிர, வருவதற்கு 24 மணி நேரம் முன் சொல்ல வேண்டும்."]),
    p("increase", "how and by how much the rent can rise", "increase revise escalation rent बढ़ोतरी உயர்வு",
      ["A limit on rent increases", "किराया बढ़ाने की सीमा", "வாடகை உயர்வுக்கு வரம்பு"],
      ["State when and by how much the rent can rise.", "लिखें कि किराया कब और कितना बढ़ सकता है।", "வாடகை எப்போது, எவ்வளவு உயரலாம் என்று எழுதுங்கள்."]),
    NOTICE, DISPUTE,
  ],
  insurance: [
    p("free_look", "a free-look period to cancel after buying and get money back", "free look cancel days फ्री लुक रद्द",
      ["A free-look period to cancel", "ख़रीदने के बाद रद्द करने की फ्री-लुक अवधि", "வாங்கிய பிறகு ரத்து செய்யும் காலம்"],
      ["State the free-look period and the refund.", "फ्री-लुक अवधि और रिफ़ंड लिखें।", "ரத்துக் காலத்தையும் திருப்பித் தரும் தொகையையும் எழுதுங்கள்."]),
    p("claim_time", "a time limit within which the insurer must settle a claim", "claim settle days payment दावा भुगतान கோரிக்கை",
      ["A time limit for paying claims", "दावा चुकाने की समय-सीमा", "கோரிக்கை செலுத்தும் கால வரம்பு"],
      ["State the number of days in which a claim is settled.", "लिखें कि दावा कितने दिन में निपटेगा।", "எத்தனை நாட்களில் கோரிக்கை தீர்க்கப்படும் என்று எழுதுங்கள்."]),
    p("grace", "a grace period for paying a late premium", "grace late premium lapse रियायत அவகாசம்",
      ["A grace period for late premiums", "प्रीमियम देर से भरने की रियायत", "தாமதப் பிரீமியத்துக்கு அவகாசம்"],
      ["Give a grace period before the policy lapses.", "पॉलिसी बंद होने से पहले रियायत अवधि दें।", "பாலிசி காலாவதியாகும் முன் அவகாசம் தர வேண்டும்."]),
    p("surrender", "what is paid back if the person stops the policy early", "surrender refund lapse value वापसी சரண்டர்",
      ["What you get back if you stop early", "बीच में बंद करने पर क्या मिलेगा", "இடையில் நிறுத்தினால் என்ன கிடைக்கும்"],
      ["Show the surrender value for each year.", "हर साल की सरेंडर वैल्यू दिखाएँ।", "ஒவ்வொரு ஆண்டுக்கான சரண்டர் மதிப்பைக் காட்டுங்கள்."]),
    DISPUTE,
  ],
  loan: [
    p("rate", "the interest rate and whether it can change", "interest rate annum floating ब्याज दर வட்டி",
      ["The interest rate, clearly", "ब्याज दर साफ़ लिखी हो", "வட்டி விகிதம் தெளிவாக"],
      ["State the yearly rate and when it can change.", "सालाना दर और कब बदल सकती है, लिखें।", "ஆண்டு வட்டி விகிதமும் எப்போது மாறலாம் என்பதும் எழுதுங்கள்."]),
    p("prepay", "the right to repay early, and any charge for it", "prepay foreclosure early repayment समय से पहले முன்கூட்டியே",
      ["The right to repay early", "समय से पहले चुकाने का हक़", "முன்கூட்டியே அடைக்கும் உரிமை"],
      ["Let me repay early and state any charge.", "समय से पहले चुकाने दें और कोई शुल्क हो तो लिखें।", "முன்கூட்டியே அடைக்க அனுமதியும் கட்டணமும் எழுதுங்கள்."]),
    p("statement", "the right to get account statements and the schedule of instalments", "statement schedule account विवरण அறிக்கை",
      ["Statements and a repayment schedule", "खाता विवरण और किस्तों की सूची", "கணக்கு அறிக்கையும் தவணைப் பட்டியலும்"],
      ["Give me the full schedule and statements on request.", "पूरी किस्त सूची और माँगने पर विवरण दें।", "முழுத் தவணைப் பட்டியலும் கேட்டால் அறிக்கையும் தர வேண்டும்."]),
    p("release", "return of security or original papers after the loan is repaid", "release return security original documents लौटाना ஆவணங்கள்",
      ["Return of your papers after repayment", "चुकाने के बाद कागज़ात वापसी", "அடைத்த பின் ஆவணங்கள் திரும்புதல்"],
      ["Return all security and original papers within a stated time.", "तय समय में सारी गिरवी और असली कागज़ लौटाएँ।", "குறிப்பிட்ட காலத்தில் அடமானமும் அசல் ஆவணங்களும் திருப்பித் தர வேண்டும்."]),
    DISPUTE,
  ],
  job: [
    p("pay", "the salary and when it is paid", "salary wages paid monthly वेतन சம்பளம்",
      ["Salary and pay date", "वेतन और भुगतान की तारीख", "சம்பளமும் வழங்கும் தேதியும்"],
      ["State the salary and the pay date.", "वेतन और भुगतान की तारीख लिखें।", "சம்பளமும் வழங்கும் தேதியும் எழுதுங்கள்."]),
    p("leave", "paid leave and holidays", "leave holiday छुट्टी விடுப்பு",
      ["Paid leave", "वेतन के साथ छुट्टी", "ஊதியத்துடன் விடுப்பு"],
      ["State the paid leave each year.", "हर साल की सवेतन छुट्टी लिखें।", "ஆண்டுக்கான ஊதிய விடுப்பை எழுதுங்கள்."]),
    p("hours", "working hours and extra pay for overtime", "hours overtime घंटे நேரம்",
      ["Working hours and overtime", "काम के घंटे और ओवरटाइम", "வேலை நேரமும் கூடுதல் ஊதியமும்"],
      ["State working hours and how overtime is paid.", "काम के घंटे और ओवरटाइम का भुगतान लिखें।", "வேலை நேரமும் கூடுதல் நேர ஊதியமும் எழுதுங்கள்."]),
    p("dues", "full and final payment with a time limit when the job ends", "final settlement dues relieving बकाया நிலுவை",
      ["Final dues paid on time", "नौकरी छूटने पर बकाया समय पर", "வேலை முடிவில் நிலுவை உரிய நேரத்தில்"],
      ["Pay all dues within a stated number of days after I leave.", "छोड़ने के तय दिनों में सारा बकाया दें।", "விலகிய குறிப்பிட்ட நாட்களுக்குள் எல்லா நிலுவையும் தர வேண்டும்."]),
    NOTICE, DISPUTE,
  ],
  purchase: [
    p("possession", "a fixed date for handing over possession", "possession date handover कब्ज़ा ஒப்படைப்பு",
      ["A fixed possession date", "कब्ज़ा देने की पक्की तारीख", "ஒப்படைக்கும் உறுதியான தேதி"],
      ["State the exact date of possession.", "कब्ज़े की पक्की तारीख लिखें।", "ஒப்படைக்கும் தேதியைத் துல்லியமாக எழுதுங்கள்."]),
    p("delay", "payment or interest to the buyer if possession is late", "delay compensation interest refund देरी मुआवज़ा தாமதம்",
      ["Payment to you for delay", "देरी पर आपको मुआवज़ा", "தாமதத்துக்கு உங்களுக்கு இழப்பீடு"],
      ["Pay me interest for every month of delay, or refund with interest.", "हर महीने की देरी पर ब्याज दें या ब्याज सहित पैसा लौटाएँ।", "தாமதத்தின் ஒவ்வொரு மாதத்துக்கும் வட்டி அல்லது வட்டியுடன் பணம் திருப்பித் தர வேண்டும்."]),
    p("defects", "repair of defects found after handover", "defect structural warranty years खराबी குறைபாடு",
      ["Repair of defects after handover", "कब्ज़े के बाद खराबी की मरम्मत", "ஒப்படைத்த பின் குறைபாடு சரிசெய்தல்"],
      ["Repair defects reported within the legal period at no cost.", "कानूनी अवधि में बताई गई खराबी मुफ़्त ठीक करें।", "சட்டக் காலத்துக்குள் தெரிவிக்கும் குறைபாடுகளை இலவசமாகச் சரிசெய்ய வேண்டும்."]),
    p("area", "the carpet area and the total price with all charges", "carpet area total price charges कारपेट कीमत பரப்பளவு",
      ["Carpet area and total price", "कारपेट एरिया और कुल कीमत", "கார்பெட் பரப்பளவும் மொத்த விலையும்"],
      ["State the carpet area and every charge.", "कारपेट एरिया और हर शुल्क लिखें।", "கார்பெட் பரப்பளவும் எல்லாக் கட்டணங்களும் எழுதுங்கள்."]),
    DISPUTE,
  ],
  other: [
    p("price", "the full price with all charges", "price fee charges amount कीमत शुल्क கட்டணம்",
      ["The full price and all charges", "पूरी कीमत और सभी शुल्क", "முழு விலையும் எல்லாக் கட்டணங்களும்"],
      ["State the total price and every extra charge.", "कुल कीमत और हर अतिरिक्त शुल्क लिखें।", "மொத்த விலையும் ஒவ்வொரு கூடுதல் கட்டணமும் எழுதுங்கள்."]),
    p("refund", "a refund if the other side does not deliver", "refund return money रिफ़ंड वापस திருப்பி",
      ["A refund if they don't deliver", "काम न होने पर पैसे वापस", "வழங்கத் தவறினால் பணம் திரும்ப"],
      ["Refund my money if the goods or service are not provided.", "सामान या सेवा न मिलने पर पैसे लौटाएँ।", "பொருள் அல்லது சேவை கிடைக்காவிட்டால் பணத்தைத் திருப்பித் தர வேண்டும்."]),
    NOTICE, DISPUTE,
  ],
};
