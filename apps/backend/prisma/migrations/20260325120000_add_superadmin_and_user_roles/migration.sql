ALTER TYPE "Role" RENAME TO "Role_old";

CREATE TYPE "Role" AS ENUM (
  'SUPERADMIN',
  'ADMIN',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'MECHANIC'
);

ALTER TABLE "User"
  ALTER COLUMN "role" DROP DEFAULT,
  ALTER COLUMN "role" TYPE "Role"
  USING (
    CASE
      WHEN "role"::text = 'ADMIN' THEN 'SUPERADMIN'
      ELSE "role"::text
    END
  )::"Role";

DROP TYPE "Role_old";

ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'ADMIN';
