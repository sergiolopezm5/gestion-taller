#!/usr/bin/env node
// Genera la documentación derivada del código (docs/_generated/*).
// Uso:  node scripts/docs/generate.mjs           → regenera
//       node scripts/docs/generate.mjs --check   → falla (exit 1) si está desactualizada
// Sin dependencias: parsing por regex, pensado para los patrones de este repo.
// Si un patrón nuevo no se detecta bien, arregla el parser, no edites la salida a mano.

import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'docs', '_generated');
const BACKEND_SRC = join(ROOT, 'apps/backend/src');
const SCHEMA = join(ROOT, 'apps/backend/prisma/schema.prisma');
const FRONT_SRC = join(ROOT, 'apps/frontend/src');
const HEADER = (title, src) =>
  `<!-- GENERADO por scripts/docs/generate.mjs desde ${src}. NO EDITAR A MANO. -->\n# ${title}\n\n`;

function walk(dir, filter, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(p).isDirectory()) walk(p, filter, acc);
    else if (filter(p)) acc.push(p);
  }
  return acc.sort();
}

// ---------------------------------------------------------------- API
const ROLE_ABBR = { SUPERADMIN: 'SA', ADMIN: 'A', ADMINISTRATION: 'AD', RECEPTIONIST: 'R', MECHANIC: 'M' };

function parseRoles(arg, consts) {
  const out = new Set();
  for (const token of arg.split(',').map((s) => s.trim()).filter(Boolean)) {
    const spread = token.match(/^\.\.\.(\w+)$/);
    if (spread) (consts[spread[1]] ?? [`?${spread[1]}`]).forEach((r) => out.add(r));
    else out.add(token.replace(/['"`]/g, '').replace(/^Role\./, ''));
  }
  return [...out];
}

function genApi() {
  const files = walk(BACKEND_SRC, (p) => p.endsWith('.controller.ts'));
  const lines = [];
  const warnings = [];
  let total = 0;
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const rel = relative(join(ROOT, 'apps/backend'), file);
    const consts = {};
    for (const m of src.matchAll(/const (\w+)\s*:\s*Role\[\]\s*=\s*\[([^\]]*)\]/g)) consts[m[1]] = parseRoles(m[2], {});
    const all = src.split('\n');
    // Un fichero puede declarar varios controladores: se procesa cada segmento @Controller → siguiente.
    const starts = all.map((l, i) => (/^@Controller\(/.test(l) ? i : -1)).filter((i) => i >= 0);
    for (let si = 0; si < starts.length; si++) {
    const text = all.slice(0, starts[si + 1] ?? all.length);
    const classIdx = text.findIndex((l, i) => i > starts[si] && /export class \w+/.test(l));
    const head = text.slice(starts[si], classIdx).join('\n');
    const prefix = (head.match(/@Controller\(\s*['"`]?([^'"`)]*)['"`]?\s*\)/) || [])[1] ?? '';
    const classGuards = (head.match(/@UseGuards\(([^)]*)\)/) || [])[1] ?? '';
    const classRolesM = head.match(/@Roles\(([^)]*)\)/);
    const classRoles = classRolesM ? parseRoles(classRolesM[1], consts) : null;
    const eps = [];
    let cur = null;
    let pendingRoles = null;
    let pendingGuards = '';
    for (let i = classIdx + 1; i < text.length; i++) {
      const l = text[i];
      const http = l.match(/^\s*@(Get|Post|Patch|Put|Delete)\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/);
      if (http) {
        cur = { method: http[1].toUpperCase(), path: http[2] ?? '', roles: pendingRoles, guards: pendingGuards, line: i + 1, body: [] };
        pendingRoles = null;
        pendingGuards = '';
        continue;
      }
      const r = l.match(/^\s*@Roles\(([^)]*)\)/);
      if (r) { (cur ? (cur.roles = parseRoles(r[1], consts)) : (pendingRoles = parseRoles(r[1], consts))); continue; }
      const g = l.match(/^\s*@UseGuards\(([^)]*)\)/);
      if (g) { cur ? (cur.guards += g[1]) : (pendingGuards += g[1]); continue; }
      if (cur && !cur.handler) {
        const h = l.match(/^\s*(?:async\s+)?(\w+)\s*\(/);
        if (h && !l.trim().startsWith('@')) { cur.handler = h[1]; cur.scan = true; }
      }
      if (cur && cur.scan) {
        const window = text.slice(i, i + 1).join('');
        const dto = window.match(/:\s*(\w+Dto)\b/);
        if (dto) cur.body.push(dto[1]);
        if (/@Body\(/.test(window)) cur.hasBody = true;
        if (/@Body\(\s*new ValidationPipe/.test(window) || /@Body\(\s*\w*[Pp]ipe/.test(window)) cur.validated = true;
        if (/\)\s*(?::\s*[^{]+)?\{\s*$/.test(l)) { eps.push(cur); cur = null; }
      }
    }
    const guardStr = (s) => ['Jwt', 'Tenant', 'Roles'].filter((k) => s.includes(`${k}`)).join('+') || '—';
    lines.push(`## /${prefix}  ·  ${rel}  ·  guards: ${guardStr(classGuards)}${classRoles ? `  ·  roles clase: ${classRoles.map((x) => ROLE_ABBR[x] ?? x).join(',')}` : ''}`);
    lines.push('```');
    for (const e of eps) {
      total++;
      const full = '/' + [prefix, e.path].filter(Boolean).join('/');
      const roles = e.roles ?? classRoles;
      const guards = classGuards + e.guards;
      const flags = [];
      if (!guards.includes('JwtAuthGuard') && !guards.includes('Jwt')) flags.push('PÚBLICO');
      else {
        if (!guards.includes('TenantGuard')) flags.push('sin-Tenant');
        if (!guards.includes('RolesGuard') || !roles || roles.length === 0) flags.push('cualquier-rol');
      }
      if (e.hasBody && !e.validated) flags.push('body-sin-validar');
      const roleStr = guards.includes('RolesGuard') && roles?.length ? roles.map((x) => ROLE_ABBR[x] ?? x).join(',') : '*';
      const bodyStr = e.body.length ? ` body:${[...new Set(e.body)].join('|')}` : '';
      lines.push(`${e.method.padEnd(6)} ${full.padEnd(50)} ${roleStr.padEnd(10)} ${e.handler ?? '?'}${bodyStr}${flags.length ? '  ⚠ ' + flags.join(' ') : ''}  :${e.line}`);
      if (flags.length) warnings.push(`${e.method} ${full} → ${flags.join(', ')}`);
    }
    lines.push('```', '');
    }
  }
  const intro =
    HEADER('API · índice de endpoints', 'apps/backend/src/**/*.controller.ts') +
    `Total: ${total} endpoints en ${files.length} controladores. Sin prefijo global (en producción el proxy añade \`/api\`).\n\n` +
    'Formato: `MÉTODO ruta roles handler body:Dto ⚠flags :línea`. Roles: SA=SUPERADMIN (implica A), A=ADMIN, AD=ADMINISTRATION, R=RECEPTIONIST, M=MECHANIC, *=cualquier usuario autenticado.\n' +
    'Flags: `PÚBLICO` sin JwtAuthGuard · `sin-Tenant` sin TenantGuard · `cualquier-rol` sin @Roles efectivo · `body-sin-validar` @Body sin ValidationPipe (no hay pipe global).\n' +
    'Detalle de contratos (payloads/respuestas): `apps/backend/API_REFERENCE.md` (manual, puede ir por detrás) y los DTO en `src/<módulo>/dto/`.\n\n' +
    `### Resumen de flags (${warnings.length})\n\n` +
    (warnings.length ? warnings.map((w) => `- ${w}`).join('\n') : '- ninguno') +
    '\n\n';
  return intro + lines.join('\n');
}

// ---------------------------------------------------------------- DATA MODEL
function genModel() {
  const src = readFileSync(SCHEMA, 'utf8');
  const blocks = [...src.matchAll(/^(model|enum)\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
  const models = [];
  const enums = [];
  for (const [, kind, name, body] of blocks) {
    const rows = body.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
    if (kind === 'enum') { enums.push(`- **${name}**: ${rows.join(' | ')}`); continue; }
    const fields = [];
    const fkFields = new Set();
    const extras = [];
    let tenant = false;
    for (const r of rows) {
      if (r.startsWith('@@')) {
        if (/^@@(unique|id)/.test(r)) extras.push(r.replace(/\s+/g, ''));
        continue;
      }
      const m = r.match(/^(\w+)\s+([\w\[\]?]+)(.*)$/);
      if (!m) continue;
      const [, f, type, attrs] = m;
      if (f === 'tenantId') tenant = true;
      if (['id', 'createdAt', 'updatedAt'].includes(f)) continue;
      const base = type.replace(/[\[\]?]/g, '');
      const isRel = /@relation/.test(attrs) || (/^[A-Z]/.test(base) && blocks.some(([, k, n]) => k === 'model' && n === base));
      if (isRel) {
        // Las inversas (listas) se omiten: se leen en el otro lado. La relación con Tenant la indica [T].
        if (type.endsWith('[]') || base === 'Tenant') continue;
        const fk = (attrs.match(/fields:\s*\[(\w+)/) || [])[1];
        fields.push(`${f}${fk && fk !== f + 'Id' ? `(${fk})` : ''}→${base}${type.endsWith('?') ? '?' : ''}`);
        if (fk) fkFields.add(fk);
        continue;
      }
      if (f === 'tenantId') continue;
      let t = type.replace('String', 'Str').replace('DateTime', 'Date').replace('Boolean', 'Bool').replace('Decimal', 'Dec');
      if (/@unique/.test(attrs)) t += '!u';
      fields.push(`${f}:${t}`);
    }
    const shown = fields.filter((x) => !fkFields.has(x.split(':')[0]));
    models.push({ name, tenant, line: `- **${name}**${tenant ? ' [T]' : ' [sin tenantId]'}: ${shown.join(', ')}${extras.length ? ` · ${extras.join(' ')}` : ''}` });
  }
  const noTenant = models.filter((m) => !m.tenant).map((m) => m.name);
  return (
    HEADER('Modelo de datos · resumen', 'apps/backend/prisma/schema.prisma') +
    `${models.length} modelos, ${enums.length} enums. Fuente de verdad: \`schema.prisma\` (léelo solo para atributos exactos, índices o defaults).\n` +
    'Leyenda: `[T]` tiene tenantId (+relación Tenant) · `a→B` relación a B con FK `aId` · `a(fk)→B` FK con otro nombre · `?` opcional · `!u` único · se omiten id, createdAt, updatedAt y relaciones inversas (listas).\n\n' +
    `Modelos sin tenantId (aislamiento vía relación padre — revisar en cada query): ${noTenant.join(', ') || 'ninguno'}\n\n` +
    '## Modelos\n\n' + models.map((m) => m.line).join('\n') + '\n\n## Enums\n\n' + enums.join('\n') + '\n'
  );
}

// ---------------------------------------------------------------- FRONTEND
function genFront() {
  const router = readFileSync(join(FRONT_SRC, 'app/router.tsx'), 'utf8');
  const start = router.indexOf('createBrowserRouter(');
  const s = router.slice(start);
  // Escáner de llaves: cada objeto de ruta es un frame; la ruta completa se arma con los ancestros.
  const stack = [];
  const routes = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') {
      const e = s.indexOf(c, i + 1);
      const top = stack[stack.length - 1];
      if (top && !top.text.includes('\u0000')) top.text += s.slice(i, e + 1);
      i = e + 1;
      continue;
    }
    if (s.startsWith('//', i)) { i = s.indexOf('\n', i); continue; }
    if (c === '{') { stack.push({ path: null, index: false, text: '' }); i++; continue; }
    if (c === '}') {
      const f = stack.pop();
      if (f && (f.path !== null || f.index)) {
        const parents = stack.filter((x) => x.path !== null).map((x) => x.path);
        const full = ('/' + [...parents, f.path ?? ''].join('/')).replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
        const nav = f.text.match(/<Navigate to=["'`]([^"'`]+)/);
        const guard = f.text.match(/allowed=\{(\w+)\}/);
        const comps = [...f.text.matchAll(/<([A-Z]\w+)/g)].map((m) => m[1]).filter((n) => !['RequireRole', 'RequireAuth', 'Suspense', 'Navigate', 'PublicOnly', 'RouteErrorPage'].includes(n));
        routes.push({ full, el: nav ? `→ ${nav[1]}` : comps.at(-1) ?? '(layout)', guard: guard?.[1] });
      } else if (f && stack.length) {
        // Llaves JSX (p.ej. allowed={x}) o wrappers sin ruta: su texto pertenece al padre.
        const parent = stack[stack.length - 1];
        if (!parent.text.includes('\u0000')) parent.text += `{${f.text}}`;
      }
      i++;
      continue;
    }
    const top = stack[stack.length - 1];
    if (top) {
      const pm = s.slice(i).match(/^path:\s*["'`]([^"'`]*)["'`]/);
      if (pm && top.path === null) { top.path = pm[1]; i += pm[0].length; continue; }
      if (s.startsWith('index: true', i)) top.index = true;
      if (s.startsWith('children:', i)) { top.text += '\u0000'; }
      if (!top.text.includes('\u0000')) top.text += c; // solo el JSX propio, no el de los hijos
    }
    i++;
  }
  const seen = new Set();
  const routeLines = routes
    .filter((r) => { const k = r.full + r.el; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.full.localeCompare(b.full))
    .map((r) => `${r.full.padEnd(44)} ${r.el}${r.guard ? `  [${r.guard}]` : ''}`);

  const featDir = join(FRONT_SRC, 'features');
  const feats = readdirSync(featDir).filter((d) => statSync(join(featDir, d)).isDirectory()).sort();
  const featLines = feats.map((f) => {
    const files = walk(join(featDir, f), (p) => /\.(tsx?|css)$/.test(p));
    const loc = files.reduce((n, p) => n + readFileSync(p, 'utf8').split('\n').length, 0);
    const by = (sub) => files.filter((p) => relative(join(featDir, f), p).startsWith(sub + '/'));
    const pages = by('pages').map((p) => relative(join(featDir, f, 'pages'), p).replace(/\.tsx?$/, ''));
    const apiFns = by('api').flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]));
    const endpoints = new Set(by('api').flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/httpRequest[^(]*\(\s*[`'"]\/([\w-]+)/g)].map((m) => '/' + m[1])));
    return `- **${f}** (${files.length} ficheros, ${loc} líneas) · pages: ${pages.join(', ') || '—'} · api: ${apiFns.length} fns → ${[...endpoints].join(' ') || '—'} · components: ${by('components').length}`;
  });
  const sharedUi = walk(join(FRONT_SRC, 'shared/ui'), (p) => p.endsWith('.tsx') || p.endsWith('.ts')).map((p) => relative(join(FRONT_SRC, 'shared/ui'), p));
  const ui = walk(join(FRONT_SRC, 'components/ui'), (p) => p.endsWith('.tsx')).map((p) => relative(join(FRONT_SRC, 'components/ui'), p));
  return (
    HEADER('Frontend · rutas y features', 'apps/frontend/src/app/router.tsx + src/features/*') +
    'Formato rutas: `ruta componente [guard-de-rol]`. Las rutas privadas cuelgan de `RequireAuth` + `PrivateLayout`.\n\n' +
    '## Rutas\n\n```\n' + routeLines.join('\n') + '\n```\n\n' +
    '## Features (`src/features/<f>/`)\n\n' + featLines.join('\n') + '\n\n' +
    '## UI compartida\n\n' +
    `- \`src/components/ui/\` (primitivas shadcn): ${ui.join(', ')}\n` +
    `- \`src/shared/ui/\` (componentes de app): ${sharedUi.join(', ')}\n`
  );
}

// ---------------------------------------------------------------- MAIN
const outputs = {
  'api-endpoints.md': genApi,
  'data-model.md': genModel,
  'frontend-map.md': genFront,
};
const check = process.argv.includes('--check');
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
let stale = [];
for (const [name, fn] of Object.entries(outputs)) {
  const content = fn();
  const target = join(OUT, name);
  const prev = existsSync(target) ? readFileSync(target, 'utf8') : '';
  if (check) { if (prev !== content) stale.push(name); }
  else if (prev !== content) { writeFileSync(target, content); console.log(`actualizado docs/_generated/${name}`); }
}
if (check) {
  if (stale.length) { console.error(`Docs generadas desactualizadas: ${stale.join(', ')}. Ejecuta: node scripts/docs/generate.mjs`); process.exit(1); }
  console.log('docs/_generated al día');
}
