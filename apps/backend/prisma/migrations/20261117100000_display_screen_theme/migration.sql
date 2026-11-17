-- Tema de cada pantalla TV (oscuro o claro).
CREATE TYPE "DisplayScreenTheme" AS ENUM ('DARK', 'LIGHT');
ALTER TABLE "DisplayScreen" ADD COLUMN "theme" "DisplayScreenTheme" NOT NULL DEFAULT 'DARK';
