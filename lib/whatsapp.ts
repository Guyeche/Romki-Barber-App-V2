// Thin client for Meta's WhatsApp Cloud API (server-side only).
// Used by /api/broadcast (weekly template send) and /api/whatsapp/webhook (opt-out).

const GRAPH_URL = 'https://graph.facebook.com/v21.0';

// Replies that mean "take me off the list". Matched whole, case/whitespace-insensitive.
const STOP_WORDS = ['הסר', 'הסירו אותי', 'הסר אותי', 'stop', 'unsubscribe', 'remove'];

export function isStopMessage(text: string): boolean {
  const t = (text ?? '').trim().toLowerCase();
  return STOP_WORDS.includes(t);
}

function config() {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    throw new Error('WhatsApp is not configured (missing WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).');
  }
  return { token, phoneNumberId };
}

async function post(payload: Record<string, unknown>): Promise<void> {
  const { token, phoneNumberId } = config();

  const res = await fetch(`${GRAPH_URL}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    // Surface Meta's error message — it names the actual problem
    // (expired token, template paused, recipient not on WhatsApp, ...).
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body?.error?.message ?? detail;
    } catch {
      /* non-JSON error body — keep the status code */
    }
    throw new Error(detail);
  }
}

/** Send a pre-approved template message (the weekly broadcast). */
export async function sendTemplate(phone: string, templateName: string): Promise<void> {
  await post({
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: { name: templateName, language: { code: 'he' } },
  });
}

/**
 * Send a free-form text message. Only valid inside the 24h customer-service window
 * that opens when the customer messages us — used for the opt-out confirmation.
 */
export async function sendText(phone: string, body: string): Promise<void> {
  await post({
    messaging_product: 'whatsapp',
    to: phone,
    type: 'text',
    text: { body },
  });
}
