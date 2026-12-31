-- Uploaded workshop PDFs stored chapter titles and chassis codes in repair_guides.model.
-- Put those guides under the real model so the model list is not split.
-- Mazda CX-3 (DK) is the CX-3. The Mazda technical data / DTC sheets come from the CX-3 manual.
update public.repair_guides
set model = 'CX-3'
where brand = 'Mazda'
  and (
    model = 'CX-3 (DK)'
    or model ~* '(TECHNICAL DATA|^DTC |^i ELOOP)'
  );

-- Abarth 695 (312): the 312 is the chassis code.
update public.repair_guides
set model = '695'
where brand = 'Abarth'
  and model = '695 (312)';

notify pgrst, 'reload schema';
