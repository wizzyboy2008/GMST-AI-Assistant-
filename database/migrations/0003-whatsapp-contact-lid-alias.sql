-- Preserve WhatsApp LID-to-phone-number aliases for readable contact and group mention names.
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS whatsapp_lid TEXT;

CREATE INDEX IF NOT EXISTS contacts_whatsapp_lid_idx
  ON public.contacts (whatsapp_lid)
  WHERE whatsapp_lid IS NOT NULL;
