# Tareas de los agentes de Ordina

**Ordi** es el agente general: recibe los pedidos, asigna cada tarea al subagente que corresponde, revisa lo que
entregan y responde con un solo informe. Los subagentes no se llaman entre sí; lo que es de otro lo anotan y Ordi lo asigna.
Para pedir trabajo, háblale a Ordi: "haz la D1", "que Servi revise los costos", "arregla el cobro de pedidos".
Al cerrar una tarea, el subagente cambia `[ ]` por `[x]` y deja una línea con lo que hizo; Ordi lo comprueba.

| Agente | Se encarga de | Archivo |
|---|---|---|
| **Ordi** (general) | Dirigir: dividir el trabajo, asignarlo, revisar y responder | `.claude/agents/ordi.md` |
| **Disi** | Diseño e interfaz: sistema visual, responsive, accesibilidad | `.claude/agents/disi.md` |
| **Backi** | Backend y funciones: API, lógica, base de datos, pruebas | `.claude/agents/backi.md` |
| **Faci** | Flujos del frontend: que el usuario haga lo mismo con menos clicks | `.claude/agents/faci.md` |
| **Servi** | Servidor, procesamiento de datos y costos de Azure frente al consumo | `.claude/agents/servi.md` |
| **Sego** | Pruebas de seguridad, **solo cuando la persona lo pide**; informa, no arregla | `.claude/agents/sego.md` |

Reparto cuando se cruzan: lo que se **ve** es de Disi, lo que se **hace** en la pantalla es de Faci, lo que pasa en el
**servidor** es de Backi, y lo que **cuesta o tarda** en el servidor es de Servi. Quien encuentra algo de otro lo anota
en su informe; no lo arregla por su cuenta.

---

## Disi — diseño y UI

- [x] **D9. Inicio más corto y más contraste.** Fuera "Más detalles" (tarjetas y selector de período) y los cuadros "Cuentas por cobrar" y
  "Ventas" de las gráficas, que ahora son siempre del mes. El saludo va en la barra de arriba (en teléfono, sobre "Vendido hoy"): nombre de quien
  abrió el turno o, sin turno, el del negocio. Blanco Ordina con más contraste y Piedra, Gris pizarra y Salvia más oscuros (`globals.css`).
- [x] **D8. Inicio nuevo y página de Certificación DGII.** Inicio: franja azul (fecha, saludo, Nueva venta, buscador y
  aviso de la DGII), "En vivo" (vendido hoy/ayer/7 días, este mes, te deben), "Para atender",
  "Últimas ventas" y "Más detalles" con todo lo que ya había (`src/components/home/*`). Nueva `/certificacion` con los
  8 pasos (`src/components/impuestos/certificacion.tsx`), solo dueño y administrador.
- [x] **D7. Apariencia: tonos y modo oscuro.** Ajustes → Apariencia (Blanco Ordina por defecto, Piedra, Gris pizarra,
  Salvia) y un interruptor sol/luna junto a la campana. Se guarda en el dispositivo (`localStorage`, `src/lib/appearance.ts`),
  solo cambia el panel con sesión y lo impreso sale siempre en blanco. En teléfono, la píldora del turno ya no dice
  "Abierto" por debajo de 400 px (queda el punto) para que quepa el título.
- [x] **D6. Nuevo aspecto y página de entrada con planes.** `/login` es ahora la bienvenida (acceso, funciones, tres planes en `src/lib/plans.ts`, comparativa y preguntas) y el panel pasó a fondo claro con menú blanco.
- [ ] **D1. Auditoría visual completa.** Recorrer todas las vistas de `src/app/(panel)` y las de acceso (`login`,
  `register`, `recuperar`, `subir`) en 375 px, 768 px y 1280 px. Lista de inconsistencias con el sistema de diseño
  (espaciados, radios, tamaños de letra, botones que no usan `Button` de `ui.tsx`), ordenada por lo que más se nota.
- [ ] **D2. Móvil en las pantallas grandes.** `pedidos-view.tsx` (la más grande), `venta-view.tsx` e `impuestos/*`:
  tablas y columnas ajustables en teléfono, botones de 44 px, nada que se salga de la pantalla.
- [ ] **D3. Estados vacíos, de carga y de error iguales en toda la app**, con `EmptyState` y un esqueleto de carga
  común en `ui.tsx`.
- [ ] **D4. Accesibilidad:** contraste AA de los colores de marca sobre fondos claros y oscuros, foco visible,
  `aria-label` en los botones de solo icono, errores junto a su campo.
- [ ] **D5. Documentar el sistema** en un `DESIGN.md` (tokens, componentes y cuándo usar cada uno) para que Faci y Backi
  no inventen estilos.

## Backi — backend y funciones

- [ ] **B1. Cerrar los "Pendiente a propósito" del README:** que la base no acepte ventas ni gastos en un turno cerrado,
  que `db/queries/daily_report.sql` use el turno elegido y que `shift_closings` compruebe que la diferencia cuadra con
  lo contado. Con migración idempotente y pruebas.
- [ ] **B2. Auditoría multi-negocio:** confirmar en cada consulta de `src/lib` que filtra por `businessId`, y que las rutas
  sin sesión (`auth/*`, `integrations/*`, `public/scans/*`, `fiscal/cron`, `health`) no filtran datos de otro negocio.
- [x] **B3. Límite de intentos por cuenta**, al entrar y al autorizar descuentos (`src/lib/attempts.ts`, migración 018).
- [ ] **B4. Pruebas de la lógica de dinero:** ventas con descuento, pago mixto, cierre de turno, pedido entregado que crea
  una sola venta, movimientos de inventario sin existencias negativas.
- [ ] **B5. Propuesta (sin implementar) de invitaciones y miembros** (`ADMIN`/`CASHIER`): tablas, rutas y riesgos.
- [x] **B6. Avance ante la DGII y ventas recientes.** `GET/PUT /api/fiscal/onboarding` (una clave por paso en
  `business_settings`, sin migración; certificado y secuencias se marcan solos) y `GET /api/sales/recent` (5 últimas ventas).

## Faci — menos clicks

- [ ] **F1. Mapa de esfuerzo de hoy.** Contar clicks, teclas y pantallas de los 6 flujos clave (venta, gasto, pedido de
  punta a punta, abrir y cerrar turno, buscar y anular, entrada de inventario). Tabla con los 5 mayores ahorros posibles.
- [ ] **F2. Venta más rápida:** recordar último canal y método de pago, productos más vendidos primero, búsqueda con
  teclado (Enter agrega, atajo para cobrar), quedar lista para la siguiente venta al guardar.
- [ ] **F3. Pedidos:** avanzar de estado con una pulsación desde la lista y entregar + cobrar en un solo paso cuando el
  pago ya se conoce. Si hace falta un endpoint nuevo, dejar la especificación para Backi.
- [ ] **F4. Gasto en 3 toques:** categorías frecuentes primero, origen por defecto, foco en el monto.
- [ ] **F5. Atajos de escritorio** (`/` buscar, `N` nuevo, `Esc` cerrar) y una ayuda que los muestre.

- [x] **F6. Abrir o cerrar turno desde la barra.** La píldora del turno despliega «Abrir turno» o «Cerrar turno» (y
  «Ver flujo de caja») y deja el formulario a la vista con el foco puesto. Clics hasta poder escribir, antes → después:
  abrir, 2 (píldora y campo «Abre») → 2 (píldora y «Abrir turno»); cerrar, 3 (píldora, «Ir a Reportes» y campo
  «Cierra», más desplazar) → 2, sin desplazar.

- [x] **F7. Navegación nueva** (estructura de referencia): menú lateral por grupos (completo, solo iconos u oculto, con
  «Tamaño» de 90 a 125 %), barra superior con negocio, turno, Actualizar, Buscar, tema, avisos y +, buscador de funciones
  (Ctrl+K, ⌘K o `/`) y en móvil barra inferior con «Cobrar» al centro y cajón «Más». Toques, antes → después.
  Mejora: ir a Venta en escritorio, 2 (+ y «Venta») → 1; en móvil, Transacciones 2 → 1 y Caja 2 → 1; en Venta móvil,
  llegar al detalle para cobrar, desplazar → 1. Empeora por agrupar el menú: en escritorio, Pedidos, Transacciones,
  Caja y Reportes 1 → 2; en móvil, Pedidos, Productos y Reportes 1 → 3 por «Más» (2 con Ctrl+K; Pedidos también
  desde «Te deben», en Inicio). De paso: atajo `/` de F5 (faltan `N` y la ayuda).

- [x] **F8. Menú simple otra vez**, sin quitar nada de F7: enlaces directos en el orden pedido por la persona y solo «Mi
  negocio» desplegable. Toques, antes → después: en escritorio, Gastos, Pedidos, Catálogo, Flujo de caja, Reportes e
  Inventario 2 → 1; en móvil, Gastos y Pedidos 3 → 1 (en la barra) y Catálogo, Reportes e Inventario 3 → 2. Empeora:
  Transacciones, ahora dentro de Reportes, 1 → 3 en móvil; Flujo de caja en móvil, 1 → 2.

## Servi — servidor, datos y costos en Azure

- [ ] **S1. Mapa de costos mensual.** Tabla por servicio: VM de Azure, disco, MySQL (cómputo, almacenamiento, backups,
  IOPS), tráfico de salida, Google Vision (OCR), Resend y Cloudflare; costo por negocio activo con 1, 50 y 500 negocios.
  Pedir a la persona el tamaño de la VM, el plan de MySQL y la última factura.
- [x] **S2. Costo del OCR.** Solo lee Google Cloud Vision, con tope diario por negocio y total (`src/lib/scan-usage.ts`).
- [ ] **S3. Consultas e índices.** `EXPLAIN` de las consultas de INICIO, REPORTE (rango de hasta un año), TRANSACCIONES
  (7 turnos) y PEDIDOS (300 más recientes); índices que falten; preparar la migración.
- [ ] **S4. Servidor:** `connectionLimit` (10) frente al máximo de conexiones del plan de MySQL, pm2 en un proceso o en
  `cluster`, memoria de la VM, costo de `ensureSchema` en cada arranque, caché de Cloudflare para estáticos.
- [ ] **S5. Tablero de consumo:** qué métricas de Azure Monitor mirar cada mes y en qué umbral conviene cambiar de plan.
  Dejar todo en `docs/servidor-y-costos.md`.
