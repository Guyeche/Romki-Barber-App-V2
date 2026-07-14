// Phone normalization for the WhatsApp broadcast list.
// Everything stored in `customers.phone` goes through here so the same number can
// never appear twice in different formats.

/**
 * Normalize a phone number to E.164 (`+972523885779`).
 *
 * Accepts the formats an Israeli barber's contact list actually contains:
 *   '0523885779', '052-388-5779', '052 388 5779', '(052) 3885779',
 *   '972523885779', '+972 52-388-5779', and WhatsApp webhook senders ('9725...').
 * Foreign numbers already in international form ('+44...') are passed through.
 *
 * Returns null when the input can't be a plausible phone number.
 */
export function normalizeIsraeliPhone(raw: string): string | null {
  if (!raw) return null;

  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(cleaned)) return null;

  // Local Israeli format: 0X XXXXXXXX (e.g. 052..., also landlines 03..., 09...)
  if (/^0\d{8,9}$/.test(cleaned)) {
    return `+972${cleaned.slice(1)}`;
  }

  // Israeli international, with or without '+' (webhooks send '9725...')
  const noPlus = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (/^972\d{8,9}$/.test(noPlus)) {
    return `+${noPlus}`;
  }

  // Any other explicit international number: keep as-is.
  if (cleaned.startsWith('+') && /^\+\d{8,15}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
}
