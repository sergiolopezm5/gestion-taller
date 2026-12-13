-- T-0046 (SEC-05): versión de sesión. Sube al cambiar el rol; un token con otra versión da 401.
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
