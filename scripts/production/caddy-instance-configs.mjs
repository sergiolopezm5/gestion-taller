#!/usr/bin/env node
// Regenera en docker-compose.instance.yml el bloque `configs:` con los ficheros de docker/proxy/caddy/.
// El compose de instancia no puede montar rutas del repo (solo imágenes por digest), así que recibe la configuración
// del proxy en línea (`configs: content:`, Compose >= 2.23.1). El origen de verdad son los ficheros de docker/proxy/caddy/.
//
// Uso: node scripts/production/caddy-instance-configs.mjs           reescribe el bloque
//      node scripts/production/caddy-instance-configs.mjs --check   sale con 1 si el compose no coincide (gate de release)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const caddyDir = join(root, 'docker', 'proxy', 'caddy');
const composePath = join(root, 'docker-compose.instance.yml');
const files = [
  ['caddy_common', 'common.caddy'],
  ['caddy_off', 'off.Caddyfile'],
  ['caddy_auto', 'auto.Caddyfile'],
  ['caddy_internal', 'internal.Caddyfile'],
  ['caddy_external', 'external.Caddyfile'],
];
const BEGIN = '# BEGIN generated: caddy-instance-configs.mjs';
const END = '# END generated';

function buildBlock() {
  const lines = [
    BEGIN,
    '# No editar a mano: la fuente es docker/proxy/caddy/. Regenerar con `node scripts/production/caddy-instance-configs.mjs`.',
    'configs:',
  ];
  for (const [name, file] of files) {
    const text = readFileSync(join(caddyDir, file), 'utf8').replace(/\n+$/, '');
    lines.push(`  ${name}:`, '    content: |');
    for (const line of text.split('\n')) {
      // Compose interpola ${...} y $VAR dentro de content: `$$` lo deja literal para que lo lea Caddy.
      lines.push(line === '' ? '' : `      ${line.replaceAll('$', '$$$$')}`);
    }
  }
  lines.push(END);
  return lines.join('\n');
}

const current = readFileSync(composePath, 'utf8');
const start = current.indexOf(BEGIN);
const end = current.indexOf(END);
if (start === -1 || end === -1 || end < start) {
  console.error(`No se encuentran los marcadores "${BEGIN}" / "${END}" en docker-compose.instance.yml`);
  process.exit(1);
}
const next = current.slice(0, start) + buildBlock() + current.slice(end + END.length);

if (process.argv.includes('--check')) {
  if (next !== current) {
    console.error('docker-compose.instance.yml no está al día con docker/proxy/caddy/. Ejecuta: node scripts/production/caddy-instance-configs.mjs');
    process.exit(1);
  }
  console.log('OK: los configs del compose de instancia coinciden con docker/proxy/caddy/');
} else {
  writeFileSync(composePath, next);
  console.log(next === current ? 'Sin cambios' : 'docker-compose.instance.yml actualizado');
}
