# 0002 · Un mismo producto en SaaS multi-tenant y en instancias dedicadas

**Fecha:** 2026-11-24 · **Estado:** aceptada

## Contexto
El producto se ofrecerá en la nube bajo control del proveedor, en un dominio propio y con talleres que se dan de alta (hoy a mano; más adelante con una web pública y pagos). Algunos clientes querrán una instalación propia: en su dominio, en su servidor o en un PC local.

## Decisión
Un único código y una única imagen para los dos modelos. Las diferencias son de configuración (`DEPLOYMENT_MODE`, variables de entorno, feature flags) y de ajustes del tenant. Las reglas de desarrollo que se derivan están en `architecture/deployment-models.md`.

## Consecuencias
- (+) Un solo producto que mantener; todas las instancias reciben las mismas correcciones.
- (+) La arquitectura multi-tenant ya existente sirve también para las dedicadas (1 tenant).
- (−) Disciplina de migraciones: hay que soportar saltos de varias versiones.
- (−) Lo exclusivo de SaaS (pagos, autorregistro, panel) hay que aislarlo tras flags.
- (−) Hace falta un empaquetado distribuible (imágenes en un registro e instalador).

## Alternativas descartadas
- Fork o rama por cliente: la deuda crece de forma exponencial y los parches de seguridad no llegan a todos.
- Solo SaaS: deja fuera a los clientes que exigen tener sus datos en sus instalaciones.
