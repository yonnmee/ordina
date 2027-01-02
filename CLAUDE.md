@AGENTS.md

# Ordina

Punto de venta multi-negocio para República Dominicana. Next.js (App Router) + TypeScript + Tailwind v4 + MySQL 8.4 con
`mysql2`, sin ORM. Responde en español, corto y sin tecnicismos. El detalle está en `README.md`; lo fiscal, en
`docs/impuestos-dgii.md`; el reparto de trabajo entre agentes, en `docs/agentes/TAREAS.md`.

## Reglas

- **Un negocio nunca ve lo de otro.** Toda ruta privada empieza con `requireBusinessSession(request)`, y cada consulta filtra
  por ese `businessId`. Nunca sale del cuerpo ni de la URL. Lo de dueño y administrador lleva `requireRole(session, MANAGER_ROLES)`.
- **Dinero en centavos enteros.** Precios y totales se recalculan en el servidor; no se confía en los del navegador.
- **Nada se borra:** ventas y gastos se anulan con motivo. Lo que mueve dinero o permisos se anota con `recordAudit`.
- **Fechas** en UTC en la base; el día del negocio sale de `src/lib/time.ts` (Santo Domingo).
- **Cambios de base:** solo agregan. Van en tres lugares: `db/migrations/0NN_*.sql`, un paso idempotente en
  `src/lib/schema.ts` y `db/schema.sql`. Los fiscales se generan con `npm run fiscal:sql`.
- Textos y comentarios en español. Diseño con los componentes de `src/components/ui.tsx` y las variables de `globals.css`.
- El repositorio es público: ni claves, ni datos de clientes, ni fallas de seguridad abiertas.

## Pruebas

| Comando | Qué revisa |
|---|---|
| `npm run typecheck` · `npm test` · `npm run build` | Tipos, cálculos sin base (`tests/*.test.ts`) y compilación |
| `npm run base:pruebas` | Enciende la base de pruebas en Docker (puerto 3307, en memoria) |
| `npm run test:db` | Rutas reales contra esa base (`tests/db`) |
| `npm run test:pantallas` | Cada pantalla a 375 y 1280 px: que nada se salga, accesibilidad y una venta (`tests/pantallas`) |

- Si tocas ventas, turnos, permisos o la base, agrega una prueba en `tests/db`. Si agregas una pantalla, súmala a `SCREENS`.
- Las pruebas nunca usan `DATABASE_URL`: crean y borran sus propias bases, terminadas en `_pruebas`.
- En una sesión en la nube, si Docker no responde, arráncalo con `dockerd >/tmp/dockerd.log 2>&1 &`.

## Entregar

Rama nueva y pull request; nadie sube directo a `main`. Publicar en el servidor es aparte y lo decide la persona:
`scripts/publicar.sh` solo avanza, así que para volver atrás se revierte el cambio en GitHub y se publica la versión nueva.
