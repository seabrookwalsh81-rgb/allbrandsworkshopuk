-- The previous cleanup missed a model name cut to 35 characters
-- ("TRANSMISSION TRANSAXLE TECHNICAL DA"). Move it under CX-3 too.
update public.repair_guides
set model = 'CX-3'
where brand = 'Mazda'
  and model = 'TRANSMISSION TRANSAXLE TECHNICAL DA';

notify pgrst, 'reload schema';
