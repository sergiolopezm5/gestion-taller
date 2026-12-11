#!/usr/bin/env bash
# T-0054: verifica el backfill de la migración 20261211100000_servicio_principal sobre una BD
# DESECHABLE. No toca la BD de trabajo: crea `t0054_backfill_check` en el mismo Postgres, aplica
# las migraciones anteriores, siembra casos de ejemplo, aplica la migración, comprueba y la borra.
#
#   apps/backend/scripts/verify-servicio-principal-backfill.sh
#
# Por defecto usa el Postgres del docker-compose local (contenedor gestion_taller_postgres).
# Para otro servidor: PSQL="psql -h host -U user" (debe poder hacer CREATE/DROP DATABASE).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
MIGRATIONS="$HERE/../prisma/migrations"
TARGET=20261211100000_servicio_principal
DB=t0054_backfill_check
PSQL="${PSQL:-docker exec -i gestion_taller_postgres psql -U postgres}"

admin() { $PSQL -v ON_ERROR_STOP=1 -q -d postgres "$@"; }
run() { $PSQL -v ON_ERROR_STOP=1 -q -d "$DB" "$@"; }
cleanup() { admin -c "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT

cleanup
admin -c "CREATE DATABASE $DB"

# Migraciones anteriores a la de T-0054, en orden.
for dir in $(ls "$MIGRATIONS" | grep -E '^[0-9]{14}_' | sort); do
  [ "$dir" = "$TARGET" ] && break
  run < "$MIGRATIONS/$dir/migration.sql" >/dev/null
done

# Datos de ejemplo. t1 y t2 son talleres distintos; los ids de OT/servicio se repiten por prefijo.
run <<'SQL'
INSERT INTO "Tenant"(id,name) VALUES ('t1','Taller 1'),('t2','Taller 2');
INSERT INTO "User"(id,email,password,role,"tenantId") VALUES ('u1','u1@t.test','x','MECHANIC','t1');

-- A: sin servicios, con una M.O. suelta
INSERT INTO "WorkOrder"(id,"tenantId","internalNumber","updatedAt","estimatedMinutes") VALUES ('woA','t1','A',now(),30);
INSERT INTO "WorkOrderServiceLabor"(id,"tenantId","workOrderId",name,"estimatedMinutes","billedMinutes","updatedAt") VALUES ('laA','t1','woA','Suelta A',30,45,now());

-- B: 1 servicio « SERVICIO » (nombre por defecto antiguo); M.O., piezas y fichaje sueltos
INSERT INTO "WorkOrder"(id,"tenantId","internalNumber","updatedAt","estimatedMinutes","billedMinutes","workedMinutes") VALUES ('woB','t1','B',now(),30,25,90);
INSERT INTO "WorkOrderService"(id,"tenantId","workOrderId",name,"estimatedMinutes","updatedAt") VALUES ('svB','t1','woB',' SERVICIO ',10,now());
INSERT INTO "WorkOrderServiceLabor"(id,"tenantId","workOrderId","serviceId",name,position,"estimatedMinutes","billedMinutes","updatedAt") VALUES
 ('laB1','t1','woB',NULL,'Suelta B1',0,20,25,now()),
 ('laB2','t1','woB','svB','Con servicio B2',0,0,0,now());
INSERT INTO "WorkOrderPart"(id,"tenantId","workOrderId","serviceId","laborId","nameSnapshot",quantity,position,"updatedAt") VALUES
 ('pB1','t1','woB',NULL,'laB1','Pieza ligada a B1',1,0,now()),
 ('pB2','t1','woB',NULL,NULL,'Pieza suelta B2',1,0,now());
INSERT INTO "TimeEntry"(id,"tenantId","workOrderId","userId","startedAt","finishedAt","updatedAt") VALUES
 ('teB','t1','woB','u1','2026-12-01 08:00','2026-12-01 09:30',now());

-- C: facturada, sin servicios, M.O. suelta con importes que NO pueden cambiar
INSERT INTO "WorkOrder"(id,"tenantId","internalNumber","updatedAt","invoicedAt","invoiceNumber",status,"estimatedMinutes","billedMinutes") VALUES ('woC','t1','C',now(),now(),'F-1','DELIVERED',60,60);
INSERT INTO "WorkOrderServiceLabor"(id,"tenantId","workOrderId",name,"estimatedMinutes","billedMinutes","rateSnapshot","subtotalSnapshot","updatedAt") VALUES ('laC','t1','woC','Suelta C',60,60,50,50,now());

-- D: 2 servicios, M.O. suelta (debe seguir en General); el de menor position es el principal
INSERT INTO "WorkOrder"(id,"tenantId","internalNumber","updatedAt") VALUES ('woD','t1','D',now());
INSERT INTO "WorkOrderService"(id,"tenantId","workOrderId",name,position,"updatedAt") VALUES ('svD1','t1','woD','Frenos',1,now()),('svD2','t1','woD','Servicio',0,now());
INSERT INTO "WorkOrderServiceLabor"(id,"tenantId","workOrderId",name,"estimatedMinutes","updatedAt") VALUES ('laD','t1','woD','General D',15,now());

-- E: otro taller, 1 servicio y M.O. suelta: no se mezcla con t1
INSERT INTO "WorkOrder"(id,"tenantId","internalNumber","updatedAt") VALUES ('woE','t2','E',now());
INSERT INTO "WorkOrderService"(id,"tenantId","workOrderId",name,"updatedAt") VALUES ('svE','t2','woE','Servicio',now());
INSERT INTO "WorkOrderServiceLabor"(id,"tenantId","workOrderId",name,"estimatedMinutes","updatedAt") VALUES ('laE','t2','woE','Suelta E',5,now());
SQL

# Foto de los importes de la OT facturada antes de migrar.
BEFORE_C="$(run -Atc "select \"rateSnapshot\"||'/'||\"subtotalSnapshot\"||'/'||\"billedMinutes\" from \"WorkOrderServiceLabor\" where id='laC'")"

run < "$MIGRATIONS/$TARGET/migration.sql" >/dev/null

# Comprobaciones: cada una lanza una excepción (y el script falla) si no se cumple.
run <<SQL
DO \$\$
DECLARE n int; v text;
BEGIN
  -- Exactamente un principal por OT.
  SELECT count(*) INTO n FROM "WorkOrder" w
   WHERE (SELECT count(*) FROM "WorkOrderService" s WHERE s."workOrderId"=w.id AND s."isDefault") <> 1;
  IF n <> 0 THEN RAISE EXCEPTION 'hay % OT sin exactamente un principal', n; END IF;

  -- A y C (sin servicios): se crea un principal sin nombre; C (facturada) queda DONE.
  IF (SELECT count(*) FROM "WorkOrderService" WHERE "workOrderId" IN ('woA','woC') AND "isDefault" AND name='') <> 2
    THEN RAISE EXCEPTION 'A/C: falta el principal sin nombre'; END IF;
  IF (SELECT status::text FROM "WorkOrderService" WHERE "workOrderId"='woC') <> 'DONE'
    THEN RAISE EXCEPTION 'C: el principal de una OT facturada deberia ser DONE'; END IF;

  -- B: el « SERVICIO » principal pasa a vacio; absorbe minutos; todo lo suelto cuelga de el.
  IF (SELECT name FROM "WorkOrderService" WHERE id='svB') <> '' THEN RAISE EXCEPTION 'B: el nombre «Servicio» no se vacio'; END IF;
  IF (SELECT "estimatedMinutes"||'/'||"billedMinutes"||'/'||"workedMinutes" FROM "WorkOrderService" WHERE id='svB') <> '30/25/90'
    THEN RAISE EXCEPTION 'B: minutos del principal incorrectos'; END IF;
  IF (SELECT count(*) FROM "WorkOrderServiceLabor" WHERE "workOrderId"='woB' AND "serviceId"='svB') <> 2
    THEN RAISE EXCEPTION 'B: las M.O. no estan en el principal'; END IF;
  IF (SELECT count(*) FROM "WorkOrderPart" WHERE "workOrderId"='woB' AND "serviceId"='svB') <> 2
    THEN RAISE EXCEPTION 'B: las piezas no estan en el principal'; END IF;
  IF (SELECT "workOrderServiceId" FROM "TimeEntry" WHERE id='teB') IS DISTINCT FROM 'svB'
    THEN RAISE EXCEPTION 'B: el fichaje no esta en el principal'; END IF;
  IF (SELECT count(DISTINCT position) FROM "WorkOrderServiceLabor" WHERE "serviceId"='svB') <> 2
    THEN RAISE EXCEPTION 'B: posiciones de M.O. repetidas'; END IF;

  -- Totales de la OT intactos.
  IF (SELECT "estimatedMinutes"||'/'||"billedMinutes"||'/'||"workedMinutes" FROM "WorkOrder" WHERE id='woB') <> '30/25/90'
    THEN RAISE EXCEPTION 'B: la migracion toco los totales de la OT'; END IF;

  -- A y C: la M.O. suelta pasa al principal recien creado.
  IF (SELECT count(*) FROM "WorkOrderServiceLabor" l JOIN "WorkOrderService" s ON s.id=l."serviceId" AND s."isDefault"
        WHERE l.id IN ('laA','laC')) <> 2 THEN RAISE EXCEPTION 'A/C: la M.O. suelta no esta en el principal'; END IF;

  -- C: importes de la OT facturada intactos.
  SELECT "rateSnapshot"||'/'||"subtotalSnapshot"||'/'||"billedMinutes" INTO v FROM "WorkOrderServiceLabor" WHERE id='laC';
  IF v <> '${BEFORE_C}' THEN RAISE EXCEPTION 'C: cambiaron los importes de la OT facturada (% vs ${BEFORE_C})', v; END IF;

  -- D: 2 servicios: la M.O. sigue en General; el principal es el de position 0; «Servicio» se vacia.
  IF (SELECT "serviceId" FROM "WorkOrderServiceLabor" WHERE id='laD') IS NOT NULL THEN RAISE EXCEPTION 'D: la M.O. general no debia moverse'; END IF;
  IF NOT (SELECT "isDefault" FROM "WorkOrderService" WHERE id='svD2') THEN RAISE EXCEPTION 'D: el principal deberia ser el de menor position'; END IF;
  IF (SELECT name FROM "WorkOrderService" WHERE id='svD2') <> '' THEN RAISE EXCEPTION 'D: el principal «Servicio» deberia quedar sin nombre'; END IF;
  IF (SELECT name FROM "WorkOrderService" WHERE id='svD1') <> 'Frenos' THEN RAISE EXCEPTION 'D: se renombro un servicio no principal'; END IF;

  -- E (otro taller): su M.O. va a SU principal, no al de t1.
  IF (SELECT "serviceId" FROM "WorkOrderServiceLabor" WHERE id='laE') <> 'svE' THEN RAISE EXCEPTION 'E: la M.O. de t2 no esta en su principal'; END IF;

  -- Ninguna linea apunta a un servicio de otra OT o taller.
  SELECT count(*) INTO n FROM "WorkOrderServiceLabor" l JOIN "WorkOrderService" s ON s.id=l."serviceId"
   WHERE s."workOrderId"<>l."workOrderId" OR s."tenantId"<>l."tenantId";
  IF n <> 0 THEN RAISE EXCEPTION 'hay M.O. con servicio de otra OT/taller'; END IF;

  -- El indice unico parcial existe y rechaza un segundo principal.
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname='WorkOrderService_workOrderId_isDefault_key')
    THEN RAISE EXCEPTION 'falta el indice unico parcial'; END IF;
  BEGIN
    INSERT INTO "WorkOrderService"(id,"tenantId","workOrderId",name,"isDefault","updatedAt") VALUES ('dup','t1','woD','x',true,now());
    RAISE EXCEPTION 'el indice deberia haber rechazado un segundo principal';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END \$\$;
SQL

echo "OK: backfill de T-0054 verificado (BD desechable $DB, ya borrada)."
