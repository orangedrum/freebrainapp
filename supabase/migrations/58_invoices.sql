-- 58_invoices.sql
-- FreeBrain Pro: invoice records mirrored from Stripe (invoice.* webhook events).
-- Written by the stripe-webhook Edge Function (service role). Clients only SELECT.
-- Additive only.

CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    stripe_invoice_id TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','open','paid','void','uncollectible')),
    amount_due INTEGER NOT NULL DEFAULT 0,          -- cents
    amount_paid INTEGER NOT NULL DEFAULT 0,          -- cents
    currency TEXT NOT NULL DEFAULT 'usd',
    hosted_invoice_url TEXT,
    invoice_pdf TEXT,
    period_start TIMESTAMP WITH TIME ZONE,
    period_end TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

-- Org members can read their invoices. No client INSERT/UPDATE policy (webhook only).

DROP POLICY IF EXISTS "Org members can read invoices" ON public.invoices;
CREATE POLICY "Org members can read invoices"
ON public.invoices FOR SELECT
USING (public.is_org_member(org_id));

SELECT 'Migration 58: invoices ready' as status;
