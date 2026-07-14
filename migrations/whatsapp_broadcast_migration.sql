-- WhatsApp weekly broadcast: customer list + run history.
-- Why: the barber sends the same promo message to his customer list every week by
-- hand from his phone. The app now does it automatically (Vercel Cron -> /api/broadcast
-- -> Meta WhatsApp Cloud API), so the list has to live in the DB instead of inside
-- his WhatsApp broadcast list.
--
-- Both tables are SERVER-ONLY: no anon grants or policies. Every access path goes
-- through admin/server routes that use the service-role key (bypasses RLS).

-- The broadcast list. One row per customer phone number.
CREATE TABLE IF NOT EXISTS customers (
    id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    phone TEXT NOT NULL UNIQUE,            -- E.164, e.g. +972523885779
    name TEXT,
    source TEXT NOT NULL DEFAULT 'manual', -- 'import' | 'booking' | 'manual'
    opted_out BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- One row per weekly send (or skipped/dry run) — history + diagnostics for the admin page.
CREATE TABLE IF NOT EXISTS broadcast_runs (
    id BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    started_at TIMESTAMPTZ DEFAULT now(),
    finished_at TIMESTAMPTZ,
    total INT,                             -- recipients attempted
    sent INT,
    failed INT,
    status TEXT NOT NULL,                  -- 'success' | 'partial' | 'failed' | 'skipped'
    details JSONB                          -- per-number errors, skip reason, dryRun flag
);

-- Enable RLS. Intentionally NO anon/authenticated grants or policies:
-- customer phone numbers must not be readable with the public anon key.
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_runs ENABLE ROW LEVEL SECURITY;

GRANT ALL ON customers TO service_role;
GRANT ALL ON broadcast_runs TO service_role;
GRANT ALL ON customers TO "admin";
GRANT ALL ON broadcast_runs TO "admin";

CREATE POLICY "Admin full access customers"
ON customers FOR ALL
TO service_role, "admin"
USING (true)
WITH CHECK (true);

CREATE POLICY "Admin full access broadcast_runs"
ON broadcast_runs FOR ALL
TO service_role, "admin"
USING (true)
WITH CHECK (true);

-- Settings (app_settings.value is JSONB):
-- broadcast disabled until rollout; template name matches the template created in
-- Meta Business Manager (WHATSAPP_SETUP.md).
INSERT INTO app_settings (key, value) VALUES
    ('broadcast_enabled', 'false'),
    ('broadcast_template_name', '"weekly_booking_reminder"')
ON CONFLICT (key) DO NOTHING;
