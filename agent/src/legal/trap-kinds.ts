import type { Label } from "./fields.ts";

/** Plain data, shared by the page and the server. */
interface Kind {
  /** Set here, not by the model. */
  level: "red" | "amber";
  title: Label;
  /** For the model. */
  about: string;
  /** Finds the matching parts of a long document. */
  words: string[];
}
const kind = (level: Kind["level"], title: Label, about: string, words: string): Kind => ({ level, title, about, words: words.split(" ") });

export const TRAPS = {
  penalty: kind("red", ["Heavy penalty", "भारी जुर्माना", "அதிக அபராதம்"], "a penalty, interest or loss of money far larger than the harm done", "penalty fine interest forfeit late default जुर्माना ब्याज दंड அபராதம் வட்டி"),
  lock_in: kind("red", ["Hard to leave", "बीच में छोड़ना मुश्किल", "வெளியேறுவது கடினம்"], "the person must stay or keep paying for a period, or loses money by leaving early", "lock-in locked minimum period surrender leave early लॉक अवधि छोड़ने சரண்டர் காலம்"),
  changes: kind("red", ["They can change the terms", "वे शर्तें बदल सकते हैं", "அவர்கள் விதிகளை மாற்றலாம்"], "the other side alone can change the price, terms or service", "change modify revise amend discretion notice बदल संशोधन மாற்ற திருத்த"),
  one_sided_exit: kind("red", ["Only they can end it easily", "सिर्फ़ वे आसानी से ख़त्म कर सकते हैं", "அவர்கள் மட்டும் எளிதாக முடிக்கலாம்"], "the other side can end the agreement more easily or with less notice than the person", "terminate termination cancel end evict vacate notice समाप्त रद्द खाली நிறுத்த ரத்து காலி"),
  deposit: kind("red", ["Deposit at risk", "डिपॉज़िट का ख़तरा", "வைப்புத்தொகைக்கு ஆபத்து"], "a deposit or advance that can be kept or cut for loose reasons, or with no date for returning it", "deposit advance refundable deduct refund डिपॉज़िट जमा कटौती அட்வான்ஸ் வைப்புத்தொகை"),
  excluded: kind("amber", ["Not covered", "शामिल नहीं है", "உள்ளடங்காது"], "something an ordinary buyer would expect to be included, but is excluded", "exclude excluded exclusion covered except waiting शामिल छोड़कर प्रतीक्षा விலக்கு காத்திருப்பு"),
  renewal: kind("amber", ["Renews by itself", "अपने आप आगे बढ़ता है", "தானாகப் புதுப்பிக்கும்"], "it renews, extends or raises the price automatically", "renew renewal automatic automatically extend increase नवीनीकरण स्वतः बढ़ेगा புதுப்பி தானாக"),
  short_time: kind("amber", ["Very little time to act", "बहुत कम समय", "மிகக் குறைந்த நேரம்"], "a very short time to claim, complain or cancel, after which the person loses a right", "within days claim intimation complaint दिनों भीतर दावा நாட்களுக்குள் கோரிக்கை"),
  consent: kind("amber", ["Wide permission", "बहुत ज़्यादा अनुमति", "பரந்த அனுமதி"], "wide permission to share data, make calls, enter the home, or act in the person's name", "consent authorise share information data inspect enter सहमति जानकारी प्रवेश ஒப்புதல் தகவல்"),
  far_court: kind("amber", ["Disputes are settled their way", "विवाद उनके तरीके से", "தகராறுகள் அவர்கள் முறையில்"], "disputes only in a court far away, or before someone the other side chooses", "court jurisdiction arbitration arbitrator dispute न्यायालय विवाद मध्यस्थ நீதிமன்றம் தகராறு"),
  unclear: kind("amber", ["Vague wording", "गोलमोल भाषा", "தெளிவற்ற சொற்கள்"], "wording so vague that the other side can decide what it means or how much to charge", "reasonable appropriate deemed necessary applicable उचित आवश्यक பொருத்தமான தேவையான"),
} satisfies Record<string, Kind>;
export type TrapKind = keyof typeof TRAPS;
