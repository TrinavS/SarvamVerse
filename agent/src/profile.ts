/** Saved details stay on this computer. The model only sees keys like {{mother.dob}}. */
export type Profile = Record<string, Record<string, string>>;

export class UnknownKeyError extends Error {}

export function profileKeys(profile: Profile): string[] {
  return Object.entries(profile).flatMap(([person, fields]) =>
    Object.keys(fields).map((field) => `${person}.${field}`),
  );
}

/** Replaces {{person.field}} and {{person.field|DD/MM/YYYY}} with saved values. */
export function resolveValue(template: string, profile: Profile): string {
  return template.replace(/\{\{([^{}]*)\}\}/g, (_, body: string) => {
    const [key = "", format] = body.split("|").map((part) => part.trim());
    const [person = "", field = ""] = key.split(".");
    const fields = Object.hasOwn(profile, person) ? profile[person] : undefined;
    const value = fields && Object.hasOwn(fields, field) ? fields[field] : undefined;
    if (value === undefined) throw new UnknownKeyError(`No saved detail called ${key}`);
    return format ? formatDate(value, format) : value;
  });
}

/** For text shown or spoken to the user. Unknown keys are left as written. */
export function revealValues(text: string, profile: Profile): string {
  return text.replace(/\{\{[^{}]*\}\}/g, (key) => {
    try {
      return resolveValue(key, profile);
    } catch {
      return key;
    }
  });
}

/** Date pickers only accept YYYY-MM-DD, whatever format the model or the user chose. */
export function toDateInput(value: string): string {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value.trim());
  // Day first, as written in India.
  return match ? `${match[3]}-${match[2]!.padStart(2, "0")}-${match[1]!.padStart(2, "0")}` : value;
}

function formatDate(iso: string, format: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return format
    .replace("YYYY", match[1]!)
    .replace("MM", match[2]!)
    .replace("DD", match[3]!);
}

/**
 * Swaps saved values echoed by a page back to their keys before text leaves this computer.
 * `choices` are values the page offers to everyone, such as "Female". Hiding only the
 * saved one would reveal it, so those stay as they are.
 */
export function redact(text: string, profile: Profile, choices: ReadonlySet<string> = new Set()): string {
  const pairs = Object.entries(profile)
    .flatMap(([person, fields]) =>
      Object.entries(fields).flatMap(([field, value]) => {
        const forms = [value];
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          forms.push(formatDate(value, "DD/MM/YYYY"), formatDate(value, "DD-MM-YYYY"));
        }
        return forms.map((form) => ({ form, key: `{{${person}.${field}}}` }));
      }),
    )
    .filter(({ form }) => form.length >= 4 && !choices.has(form.toLowerCase()))
    .sort((a, b) => b.form.length - a.form.length);
  return pairs.reduce((out, { form, key }) => out.replaceAll(form, key), text);
}
