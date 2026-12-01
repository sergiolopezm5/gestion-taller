-- AlterTable: la interpretación con IA ya no se puede derivar del texto, se guarda.
ALTER TABLE "AssistantDraft" ADD COLUMN "notUnderstood" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "notice" TEXT;
