/** Plain data, shared by the page and the server. Each label is [English, Hindi, Tamil]. */
export type Label = readonly [string, string, string];
export type FieldType = "text" | "long" | "money" | "date" | "number";
export interface Field {
  key: string;
  label: Label;
  type: FieldType;
  required: boolean;
  /** Filled in at the start, and can be changed. */
  preset?: string;
}
export type FormKind = "report" | "rent" | "deposit" | "consumer" | "confirm";
export const FORM_KINDS: readonly StartKind[] = ["report", "rent", "deposit", "consumer"];
/** Started from what was heard while listening, so it is not in FORM_KINDS. */
export type StartKind = Exclude<FormKind, "confirm">;
/** The language the finished document is written in. */
export type DocLanguage = "en" | "hi";

const field = (key: string, type: FieldType, label: Label, required = true, preset?: string): Field =>
  ({ key, type, label, required, preset });

const NAME: Label = ["Your full name", "आपका पूरा नाम", "உங்கள் முழுப் பெயர்"];
const ADDRESS: Label = ["Your address", "आपका पता", "உங்கள் முகவரி"];

export const FORMS: Record<FormKind, { title: Label; fields: Field[] }> = {
  report: {
    title: ["Cybercrime complaint", "साइबर अपराध की शिकायत", "சைபர் குற்றப் புகார்"],
    fields: [
      field("what", "long", ["What happened", "क्या हुआ", "என்ன நடந்தது"]),
      field("when", "text", ["Date and time", "तारीख और समय", "தேதி மற்றும் நேரம்"]),
      field("amount", "money", ["Money lost (0 if none)", "कितने पैसे गए (नहीं गए तो 0)", "இழந்த பணம் (இல்லையெனில் 0)"]),
      field("bank", "text", ["Your bank or payment app", "आपका बैंक या पेमेंट ऐप", "உங்கள் வங்கி அல்லது கட்டணச் செயலி"], false),
      field("transaction", "text", ["Transaction number (UTR)", "ट्रांज़ैक्शन नंबर (UTR)", "பரிவர்த்தனை எண் (UTR)"], false),
      field("paidTo", "text", ["Account or UPI ID the money went to", "पैसे किस खाते या UPI ID में गए", "பணம் சென்ற கணக்கு அல்லது UPI ஐடி"], false),
      field("suspect", "text", ["Caller's number, website or profile", "कॉल करने वाले का नंबर, वेबसाइट या प्रोफ़ाइल", "அழைத்தவரின் எண், இணையதளம் அல்லது சுயவிவரம்"], false),
      field("name", "text", NAME),
    ],
  },
  rent: {
    title: ["Rent agreement", "किराया समझौता", "வாடகை ஒப்பந்தம்"],
    fields: [
      field("landlord", "text", ["Landlord's full name", "मकान मालिक का पूरा नाम", "வீட்டு உரிமையாளரின் முழுப் பெயர்"]),
      field("landlordAddress", "text", ["Landlord's address", "मकान मालिक का पता", "உரிமையாளரின் முகவரி"]),
      field("tenant", "text", ["Tenant's full name", "किराएदार का पूरा नाम", "வாடகைதாரரின் முழுப் பெயர்"]),
      field("tenantAddress", "text", ["Tenant's permanent address", "किराएदार का स्थायी पता", "வாடகைதாரரின் நிரந்தர முகவரி"]),
      field("property", "text", ["Address of the rented home", "किराए के मकान का पता", "வாடகை வீட்டின் முகவரி"]),
      field("city", "text", ["City where it is signed", "किस शहर में साइन होगा", "கையெழுத்திடும் நகரம்"]),
      field("start", "date", ["Start date", "कब से शुरू", "தொடங்கும் தேதி"]),
      field("months", "number", ["Number of months", "कितने महीने", "எத்தனை மாதங்கள்"], true, "11"),
      field("rent", "money", ["Monthly rent", "हर महीने का किराया", "மாத வாடகை"]),
      field("payDay", "number", ["Rent due by which day of the month", "किराया महीने की किस तारीख तक", "மாதத்தின் எந்தத் தேதிக்குள் வாடகை"], true, "5"),
      field("deposit", "money", ["Security deposit", "सिक्योरिटी डिपॉज़िट", "பாதுகாப்பு வைப்புத்தொகை"]),
      field("notice", "number", ["Notice period in months", "कितने महीने का नोटिस", "அறிவிப்புக் காலம் (மாதங்கள்)"], true, "1"),
    ],
  },
  deposit: {
    title: ["Letter asking for a deposit back", "डिपॉज़िट वापस माँगने का पत्र", "வைப்புத்தொகையைத் திரும்பக் கேட்கும் கடிதம்"],
    fields: [
      field("name", "text", NAME), field("address", "text", ADDRESS),
      field("landlord", "text", ["Landlord's full name", "मकान मालिक का पूरा नाम", "வீட்டு உரிமையாளரின் முழுப் பெயர்"]),
      field("landlordAddress", "text", ["Landlord's address", "मकान मालिक का पता", "உரிமையாளரின் முகவரி"]),
      field("property", "text", ["Address of the home you rented", "जो मकान किराए पर था उसका पता", "நீங்கள் வாடகைக்கு இருந்த வீட்டின் முகவரி"]),
      field("leftOn", "date", ["Date you moved out", "मकान छोड़ने की तारीख", "வீட்டைக் காலி செய்த தேதி"]),
      field("deposit", "money", ["Deposit to be returned", "वापस मिलने वाला डिपॉज़िट", "திரும்ப வர வேண்டிய வைப்புத்தொகை"]),
      field("days", "number", ["Days to pay", "कितने दिन में लौटाएँ", "திருப்பித் தர எத்தனை நாட்கள்"], true, "15"),
    ],
  },
  consumer: {
    title: ["Complaint to a company", "कंपनी को शिकायत", "நிறுவனத்திற்குப் புகார்"],
    fields: [
      field("name", "text", NAME), field("address", "text", ADDRESS),
      field("company", "text", ["Company or shop name", "कंपनी या दुकान का नाम", "நிறுவனம் அல்லது கடையின் பெயர்"]),
      field("companyAddress", "text", ["Company address or email", "कंपनी का पता या ईमेल", "நிறுவன முகவரி அல்லது மின்னஞ்சல்"]),
      field("product", "text", ["Product or service", "सामान या सेवा", "பொருள் அல்லது சேவை"]),
      field("boughtOn", "date", ["Date you bought it", "खरीदने की तारीख", "வாங்கிய தேதி"]),
      field("amount", "money", ["Amount paid", "कितने पैसे दिए", "செலுத்திய தொகை"]),
      field("bill", "text", ["Bill or order number", "बिल या ऑर्डर नंबर", "பில் அல்லது ஆர்டர் எண்"], false),
      field("problem", "long", ["What went wrong", "क्या दिक्कत हुई", "என்ன பிரச்சினை"]),
      field("wanted", "long", ["What you want: refund, repair or replacement", "आप क्या चाहते हैं: पैसे वापस, मरम्मत या बदलाव", "உங்களுக்கு என்ன வேண்டும்: பணம், பழுது நீக்கம் அல்லது மாற்று"]),
      field("days", "number", ["Days to respond", "कितने दिन में जवाब दें", "பதிலளிக்க எத்தனை நாட்கள்"], true, "15"),
    ],
  },
  confirm: {
    title: ["Letter asking for written confirmation", "लिखित पुष्टि माँगने का पत्र", "எழுத்துப்பூர்வ உறுதி கேட்கும் கடிதம்"],
    fields: [
      field("name", "text", NAME),
      field("to", "text", ["Person or company you spoke to", "जिस व्यक्ति या कंपनी से बात हुई", "நீங்கள் பேசிய நபர் அல்லது நிறுவனம்"]),
      field("about", "text", ["Policy or agreement it was about", "किस पॉलिसी या समझौते के बारे में", "எந்தப் பாலிசி அல்லது ஒப்பந்தம் பற்றி"]),
      field("talkedOn", "date", ["Date you spoke", "किस तारीख को बात हुई", "பேசிய தேதி"]),
      field("days", "number", ["Days to respond", "कितने दिन में जवाब दें", "பதிலளிக்க எத்தனை நாட்கள்"], true, "7"),
    ],
  },
};

export type Values = Record<string, string>;

export function missingFields(kind: FormKind, values: Values): Field[] {
  return FORMS[kind].fields.filter(({ key, required }) => required && !values[key]);
}

/** Puts a value in its stored form, or returns null if it can't be right. */
export function cleanValue({ type }: Field, raw: string): string | null {
  const text = raw.replace(/[\p{C}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, type === "long" ? 2_000 : 300);
  if (!text) return null;
  if (type === "money" || type === "number") {
    const digits = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?:\.0+)?(?:\s*\/-)?$/i.exec(text)?.[1]?.replaceAll(",", "");
    if (digits === undefined || digits.length > 12) return null;
    return type === "number" && !(Number(digits) >= 1 && Number(digits) <= 120) ? null : String(Number(digits));
  }
  if (type === "date") {
    const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    const iso = local ? `${local[3]}-${local[2]!.padStart(2, "0")}-${local[1]!.padStart(2, "0")}` : text;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : null;
    return date && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
  }
  return text;
}
