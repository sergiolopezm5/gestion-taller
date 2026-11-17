-- Política del descanso para la colocación automática.
CREATE TYPE "BreakPolicy" AS ENUM ('MOVE_TO_NEXT_SPAN', 'SPLIT_ACROSS_BREAK');

ALTER TABLE "TenantSettings"
  ADD COLUMN "breakPolicy" "BreakPolicy" NOT NULL DEFAULT 'MOVE_TO_NEXT_SPAN';

-- El estado "Confirmada" de las citas deja de usarse: pasan a pendientes.
UPDATE "Appointment" SET "status" = 'SCHEDULED' WHERE "status" = 'CONFIRMED';
