-- Título opcional de la OT (lo que se ve en el kanban).
ALTER TABLE "WorkOrder" ADD COLUMN "title" TEXT;

-- Las OT creadas desde una cita guardaban "[Cita] <título>" en la primera línea de las notas.
UPDATE "WorkOrder"
SET "title" = NULLIF(btrim(substring(split_part("notes", E'\n', 1) from 8)), '')
WHERE "notes" LIKE '[Cita] %' AND "title" IS NULL;
