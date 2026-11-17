-- Nuevos estados del ciclo de vida de la OT.
-- Va en una migración propia: PostgreSQL no permite usar un valor de enum
-- recién añadido dentro de la misma transacción.
ALTER TYPE "WorkOrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_APPROVAL' AFTER 'RECEIVED';
ALTER TYPE "WorkOrderStatus" ADD VALUE IF NOT EXISTS 'DELIVERED' AFTER 'DONE';

CREATE TYPE "WorkOrderStatusChangeSource" AS ENUM ('MANUAL', 'BOARD', 'AUTO');
