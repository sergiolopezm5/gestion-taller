-- Valores de enum nuevos (en migración propia: no se pueden usar en la misma transacción).
ALTER TYPE "AgendaEventType" ADD VALUE IF NOT EXISTS 'CLOSURE' BEFORE 'OTHER';
ALTER TYPE "WorkflowViewMode" ADD VALUE IF NOT EXISTS 'TODAY' BEFORE 'COLUMNS';

CREATE TYPE "BayType" AS ENUM ('LIFT', 'PIT', 'BOX', 'OTHER');
CREATE TYPE "WorkSlotStatus" AS ENUM ('UNSCHEDULED', 'PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');
CREATE TYPE "WorkSlotWaitingReason" AS ENUM ('PARTS', 'APPROVAL', 'OTHER');
