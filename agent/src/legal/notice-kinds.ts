/** Plain data, shared by the page and the server. */
export const ARRIVALS = ["hand", "post", "email", "whatsapp", "phone"] as const;
export type Arrival = (typeof ARRIVALS)[number];
export const NOTICE_KINDS = ["police", "court", "tax", "bank", "other"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export const NOTICE_SIGNS = ["pay_private", "pay_or_arrest", "secret", "video", "codes", "rush", "free_email", "electronic_police"] as const;
export type NoticeSign = (typeof NOTICE_SIGNS)[number];
