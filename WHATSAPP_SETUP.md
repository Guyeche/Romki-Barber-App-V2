# WhatsApp Weekly Broadcast — Setup Guide

One-time setup for the automatic weekly WhatsApp message. Everything here happens
**outside the code** — Meta dashboards, a new phone number, and Vercel env vars.
Expect **1–3 days total** because Meta reviews things; start this early.

The barber's personal WhatsApp number is **not touched** by any of this. The
broadcast is sent from a new, dedicated business number.

---

## Step 1 — Get a dedicated phone number

You need a phone number that:
- is **not** registered to any WhatsApp account already, and
- can receive **one verification SMS or voice call** (only needed once, at registration).

A cheap prepaid SIM or a virtual number service works. Keep access to it — Meta may
re-verify in rare cases.

## Step 2 — Meta Business portfolio + WhatsApp Business account

1. Go to [business.facebook.com](https://business.facebook.com) and create a
   **Business portfolio** (or use an existing one) with the barbershop's details.
2. Go to [developers.facebook.com](https://developers.facebook.com) → **Create App** →
   type **Business** → link it to the portfolio.
3. In the app dashboard, add the **WhatsApp** product. This creates a
   **WhatsApp Business Account (WABA)** with a test number.

## Step 3 — Register the dedicated number

1. In the app dashboard: **WhatsApp → API Setup → Add phone number**.
2. Enter the dedicated number from Step 1, verify via the SMS/call code.
3. Note the **Phone number ID** shown for it → this becomes `WHATSAPP_PHONE_NUMBER_ID`.
4. Set the display name (e.g. "BarberLaki"). Meta reviews display names, usually quickly.

## Step 4 — Business verification

In **Business Settings → Security Center**, complete **Business verification**
(business documents / website / phone verification). Unverified accounts are limited
to 250 business-initiated conversations per day — coincidentally about our list size,
but verification also unlocks the higher tiers and is required for a permanent
display name. Can take 1–2 business days.

## Step 5 — Create and approve the message template

1. In **WhatsApp Manager → Message templates → Create template**.
2. Category: **Marketing**. Language: **Hebrew**. Name: `weekly_booking_reminder`
   (must match the `broadcast_template_name` setting in the app — change both together).
3. Body: the fixed weekly text, including the booking link, e.g.:

   > היי! רוצים להסתפר השבוע? 💈
   > קבעו תור עכשיו בקישור:
   > https://<the-app-domain>/booking
   >
   > להסרה מהרשימה השיבו "הסר"

   (Keep the opt-out line — it protects the number's quality rating.)
4. Submit. Approval is usually minutes to a few hours.

**Changing the text later:** edit the template in WhatsApp Manager (it goes through
re-approval). If you create a template under a *new name*, update the
`broadcast_template_name` row in `app_settings` to match.

## Step 6 — Permanent access token

The API Setup page's default token expires in 24 hours. For the cron you need a
permanent one:

1. **Business Settings → Users → System users → Add** (role: Admin).
2. **Add Assets** → assign the app and the WhatsApp account to the system user.
3. **Generate New Token** → select the app → check permissions
   `whatsapp_business_messaging` and `whatsapp_business_management` → expiry **Never**.
4. Copy the token → this becomes `WHATSAPP_TOKEN`. Store it only in Vercel env vars.

## Step 7 — Configure the webhook (opt-out handling)

1. Invent a random string → this becomes `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
   (e.g. output of `openssl rand -hex 16`).
2. Add it to Vercel env vars **first** (Step 8) and redeploy, so the endpoint can
   answer the handshake.
3. In the app dashboard: **WhatsApp → Configuration → Webhook**:
   - Callback URL: `https://<the-app-domain>/api/whatsapp/webhook`
   - Verify token: the string from 7.1
   - Click **Verify and save** — it should succeed instantly.
4. Under **Webhook fields**, subscribe to **messages**.

## Step 8 — Vercel environment variables

Add in **Vercel → Settings → Environment Variables** (all environments):

| Variable | Value |
| :--- | :--- |
| `WHATSAPP_TOKEN` | Permanent system-user token (Step 6) |
| `WHATSAPP_PHONE_NUMBER_ID` | Phone number ID (Step 3) |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Random string (Step 7) |
| `CRON_SECRET` | Random string — Vercel automatically sends it as a bearer token with cron requests |

Redeploy after adding them.

## Step 9 — Database migration

Run `migrations/whatsapp_broadcast_migration.sql` in the **Supabase SQL Editor**
(and tick it off in `migrations/README.md`).

## Step 10 — Go live, in this order

1. Open **Admin → תפוצה (Broadcast)** and import the customer list
   (paste numbers, one per line — spot-check a few came out as `+9725…`).
2. **Send a test** to the barber's own number → the message should arrive from the
   new business number, with the approved text.
3. From that phone, reply **"הסר"** → the customer should flip to "opted out" in the
   admin page and receive a confirmation. Flip it back afterwards.
4. Optional: dry run against production —
   `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/broadcast?dryRun=1`
   → returns the recipient count without sending.
5. Flip the **master toggle to on**. The first real send happens Saturday evening
   (cron: `30 17 * * 6` UTC ≈ 20:30 Israel in summer / 19:30 in winter) and the
   barber gets a summary email after each run.

## Limits & costs to know

- **New-number limit:** 250 unique recipients per 24h at first; rises automatically
  (1K → 10K → …) after a few high-quality sends. With ≤256 customers this at most
  delays a handful of messages in week one.
- **Cost:** Meta charges per marketing message delivered (Israel rate, roughly
  $0.02–0.04 each) — about $4–8/week for ~200 customers. No other fees.
- **Quality rating:** visible in WhatsApp Manager. Blocks/reports lower it and can
  pause the template — the opt-out line in the message and the working "הסר" flow
  are what keep it healthy.
