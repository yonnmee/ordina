# Impuestos: evaluación para la DGII (606, 607 y e-CF)

Evaluación de lo que necesita la sección **IMPUESTOS** de Ordina para que un negocio en República Dominicana
cumpla con la DGII: el formato **606** (compras y gastos), el **607** (ventas) y la **facturación electrónica (e-CF)**.
Revisado el 26 de diciembre de 2026 contra publicaciones de dgii.gov.do (lista de fuentes al final).

> Ordina no se conecta con la DGII ni envía nada. Esto es estructura de datos y cálculo; enviar los formatos y
> firmar comprobantes sigue siendo del negocio (o de su contador o proveedor de facturación electrónica).

## Resumen

- **Hoy Ordina no puede generar ni el 606 ni el 607**: las ventas no tienen NCF, ni ITBIS separado, ni RNC del
  comprador, y los gastos no tienen proveedor, NCF ni ITBIS. La pantalla `/impuestos` solo muestra un aviso.
- Lo que sí sirve: montos en centavos, ventas y gastos por turno con fecha de Santo Domingo, formas de pago
  (efectivo, transferencia, mixto) y, desde este cambio, el **nombre del cliente** en las ventas de Mostrador.
- Queda propuesta la estructura que falta: `db/migrations/011_impuestos_dgii.sql` (tablas fiscales, todavía sin
  aplicar al arrancar) y `src/lib/dgii.ts` (catálogos oficiales, validación de NCF/e-NCF, ITBIS incluido en el
  precio y las 23 columnas del 606 y del 607, con pruebas en `tests/dgii.test.ts`).
- Para el **e-CF**, lo razonable para un negocio pequeño es que Ordina guarde los datos y los entregue a un
  **proveedor de facturación electrónica certificado** (o que el negocio use el Facturador Gratuito de la DGII),
  en lugar de certificar a Ordina como emisor propio (firma digital XML, servicios web de la DGII y pruebas de
  certificación).

## 1. Qué pide cada formato

### 606: compras de bienes y servicios

Se envía a más tardar el **día 15 de cada mes** (Norma General 07-2018), antes de la declaración del ITBIS (IT-1),
aunque no haya operaciones. Encabezado: RNC o cédula de quien envía, período `AAAAMM` y cantidad de registros.
Detalle, 23 columnas en este orden (`FORMAT_606_COLUMNS` en `src/lib/dgii.ts`):

| # | Columna | Notas |
|---|---|---|
| 1 | RNC o Cédula | del proveedor |
| 2 | Tipo Id | 1 RNC, 2 cédula |
| 3 | Tipo de Bienes y Servicios Comprados | 1 a 11 (abajo) |
| 4 | NCF | 11 (serie B) o 13 (e-NCF); 19 solo para comprobantes de antes de mayo 2018 |
| 5 | NCF o Documento Modificado | notas de crédito o débito |
| 6 | Fecha Comprobante | `AAAAMMDD` |
| 7 | Fecha Pago | `AAAAMMDD`; obligatoria si hay retenciones |
| 8 | Monto Facturado en Servicios | sin ITBIS |
| 9 | Monto Facturado en Bienes | sin ITBIS |
| 10 | Total Monto Facturado | 8 + 9 |
| 11 | ITBIS Facturado | |
| 12 | ITBIS Retenido | |
| 13 | ITBIS sujeto a Proporcionalidad (Art. 349) | |
| 14 | ITBIS llevado al Costo | |
| 15 | ITBIS por Adelantar | lo calcula la herramienta: 11 − 14 |
| 16 | ITBIS percibido en compras | no habilitado aún |
| 17 | Tipo de Retención en ISR | 1 a 9 (abajo) |
| 18 | Monto Retención Renta | |
| 19 | ISR Percibido en compras | no habilitado aún |
| 20 | Impuesto Selectivo al Consumo | |
| 21 | Otros Impuestos/Tasas | |
| 22 | Monto Propina Legal | |
| 23 | Forma de Pago | 1 a 7 (abajo) |

- **Tipo de bienes y servicios:** 1 gastos de personal · 2 trabajos, suministros y servicios · 3 arrendamientos ·
  4 activos fijos · 5 representación · 6 otras deducciones admitidas · 7 financieros · 8 extraordinarios ·
  9 compras y gastos que forman parte del costo de venta · 10 adquisiciones de activos · 11 seguros.
- **Forma de pago:** 1 efectivo · 2 cheques/transferencias/depósito · 3 tarjeta · 4 compra a crédito · 5 permuta ·
  6 notas de crédito · 7 mixto.
- **Tipo de retención en ISR:** 1 alquileres · 2 honorarios · 3 otras rentas · 4 otras rentas (presuntas) ·
  5 intereses a personas jurídicas · 6 intereses a personas físicas · 7 proveedores del Estado · 8 juegos
  telefónicos · 9 ganadería de carne bovina.

### 607: ventas de bienes y servicios

También a más tardar el **día 15 de cada mes**. Encabezado: RNC o cédula, período `AAAAMM` y cantidad de registros.
Detalle, 23 columnas (`FORMAT_607_COLUMNS`):

| # | Columna | Notas |
|---|---|---|
| 1 | RNC/Cédula o Pasaporte | del comprador |
| 2 | Tipo Identificación | 1 RNC, 2 cédula, 3 pasaporte o ID tributaria |
| 3 | Número Comprobante Fiscal | 11 posiciones |
| 4 | Número Comprobante Fiscal Modificado | |
| 5 | Tipo de Ingreso | 01 operaciones · 02 financieros · 03 extraordinarios · 04 arrendamientos · 05 venta de activo depreciable · 06 otros |
| 6 | Fecha Comprobante | `AAAAMMDD` |
| 7 | Fecha de Retención | obligatoria si hay retenciones |
| 8 | Monto Facturado | sin impuestos |
| 9 | ITBIS Facturado | |
| 10 | ITBIS Retenido por Terceros | |
| 11 | ITBIS Percibido | no habilitado aún |
| 12 | Retención Renta por Terceros | |
| 13 | ISR Percibido | no habilitado aún |
| 14 | Impuesto Selectivo al Consumo | |
| 15 | Otros Impuestos/Tasas | |
| 16 | Monto Propina Legal | 10 % |
| 17-23 | Efectivo · Cheque/Transferencia/Depósito · Tarjeta · Venta a Crédito · Bonos o Certificados de Regalo · Permuta · Otras Formas de Ventas | deben sumar el total **con** impuestos |

- **Facturas de consumo (B02):** desde julio de 2018 solo van una por una las de **RD$250,000 o más**
  (Norma General 10-18). Las menores se informan consolidadas (cantidad de NCF y monto) en el resumen de facturas
  de consumo de la Oficina Virtual. Para un negocio de mostrador esto es casi todo: el 607 quedaría con pocas filas.
- **Emisor electrónico:** según las preguntas frecuentes de la DGII, quien emite e-CF **no envía el 607** de esos
  comprobantes (la DGII ya los recibe), pero **sigue enviando el 606** de las compras no electrónicas, los ajustes y
  sus comprobantes de gastos menores (43) y pagos al exterior (47).

### e-CF: comprobante fiscal electrónico

- **Ley 32-23** (16 de mayo de 2023) y su reglamento, el Decreto 587-24. Formato XML **e-CF v1.0** (bitácora
  hasta octubre de 2025). Cada e-CF se firma digitalmente y se envía a la DGII **al emitirse**; la DGII responde
  con un TrackID y el estado (aceptado, aceptado condicional o rechazado).
- **e-NCF:** 13 posiciones: `E` + tipo (2 dígitos) + secuencia (10 dígitos), por ejemplo `E320000000015`.
  La secuencia vale hasta el 31 de diciembre del año siguiente a su autorización (`FechaVencimientoSecuencia`).
- **Tipos:** 31 crédito fiscal · 32 consumo · 33 nota de débito · 34 nota de crédito · 41 compras · 43 gastos
  menores · 44 regímenes especiales · 45 gubernamental · 46 exportaciones · 47 pagos al exterior.
- **Facturas de consumo (32) menores de RD$250,000:** no se envían completas. Se guardan 10 años y se envía un
  **Resumen de Factura de Consumo Electrónica (RFCE)** con `IdDoc` (TipoeCF, eNCF, TipoIngresos, TipoPago, formas
  de pago), `Emisor` (RNCEmisor, RazonSocialEmisor, FechaEmision), `Comprador` (si lo hay), `Totales` y
  `CodigoSeguridadeCF`.
- **Campos obligatorios para 31 y 32** (resumen): `IdDoc` (TipoeCF, eNCF, TipoIngresos, TipoPago; en 31 también
  FechaVencimientoSecuencia), `Emisor` (RNCEmisor, RazonSocialEmisor, DireccionEmisor, FechaEmision),
  `Comprador` (RNCComprador y RazonSocialComprador obligatorios en 31; en 32 solo en ciertos casos), `Totales`
  (MontoTotal y, según el caso, MontoGravadoTotal por tasa, MontoExento, TotalITBIS), `DetallesItems` (por línea:
  NumeroLinea, IndicadorFacturacion, NombreItem, IndicadorBienoServicio, CantidadItem, PrecioUnitarioItem,
  MontoItem), descuentos o recargos cuando los hay, fecha y hora de firma y firma digital.
- **Catálogos:** IndicadorFacturacion 0 no facturable · 1 ITBIS 18 % · 2 ITBIS 16 % · 3 ITBIS 0 % · 4 exento.
  TipoPago 1 contado · 2 crédito · 3 gratuito. FormaPago 1 efectivo · 2 cheque/transferencia/depósito · 3 tarjeta ·
  4 venta a crédito · 5 bonos o certificados de regalo (solo 32) · 6 permuta · 7 nota de crédito · 8 otras.
  IndicadorBienoServicio 1 bien · 2 servicio.
- **Representación impresa:** código QR abajo a la izquierda (mínimo 22 × 22 mm) y debajo el **código de
  seguridad** (6 primeros caracteres del hash de la firma). En consumo menor de RD$250,000 el QR no lleva RNC del
  comprador ni fecha de firma.
- **Para ser emisor:** RNC y clave de la Oficina Virtual, certificado digital de persona física para procedimiento
  tributario (entidad autorizada por INDOTEL), solicitud de autorización y aprobar la certificación técnica de la
  DGII. Se puede emitir con software propio, con un **proveedor certificado** o con el **Facturador Gratuito**
  (este último no pide la certificación técnica).
- **Plazos:** grandes nacionales en 2024; según la prensa, grandes locales y medianos emiten solo e-CF desde el
  1 de noviembre de 2026. Pequeños, micro y no clasificados tenían hasta el 15 de mayo de 2026, con una prórroga general de seis
  meses (anunciada el 6 de mayo de 2026, hasta alrededor del 15 de noviembre de 2026). A finales de noviembre de
  2026 la prensa reportó que la DGII anunciaría otra extensión para micro y pequeños: **la fecha vigente hay que
  confirmarla** (ver "Lo que no se pudo verificar").

## 2. Qué tiene Ordina hoy y qué falta

| Dato | 606 | 607 | e-CF | En Ordina hoy |
|---|---|---|---|---|
| RNC, razón social y dirección fiscal del negocio | encabezado | encabezado | Emisor | **Falta.** `businesses` tiene nombre comercial, teléfono y dirección. |
| Secuencias autorizadas (NCF B / e-NCF E) | — | NCF | eNCF | **Falta.** |
| Comprobante por venta (NCF, fecha, tipo) | — | sí | sí | **Falta.** La venta no tiene número fiscal. |
| Comprador: RNC/cédula y razón social | — | sí | 31 | **Parcial.** Solo el nombre (obligatorio en Mostrador desde este cambio; en pedidos, `customer_name`). |
| ITBIS separado (base gravada, exento, ITBIS) | — | sí | sí | **Falta.** Los precios se cobran tal cual; no se sabe si un producto es exento. |
| Indicador de ITBIS por producto y por línea | — | — | sí | **Falta.** |
| Descuento | — | en el monto | DescuentosORecargos | Sí: `sales.discount_cents` y `discount_percent`. |
| Propina legal 10 % | sí | sí | sí | **Falta.** |
| Formas de pago | 23 | 17-23 | FormaPago | **Parcial.** Venta: efectivo y transferencia. Tarjeta no se distingue de transferencia en `sales`. Pedidos sí anotan tarjeta. |
| Venta a crédito | — | 20 | TipoPago 2 | **Parcial.** Los pedidos tienen saldo por cobrar; la venta se crea al cobrar. |
| Anulación y notas de crédito | NCF modificado | NCF modificado | 33 / 34 | **Parcial.** Las ventas se anulan con motivo, sin nota de crédito. |
| Proveedor del gasto (RNC), NCF, ITBIS, tipo 1-11 | sí | — | 41 / 43 | **Falta.** `expenses` tiene descripción, categoría, origen del dinero y monto. |
| Retenciones de ITBIS e ISR | sí | sí | Totales | **Falta.** |
| Fecha de negocio en Santo Domingo | sí | sí | sí | Sí (`shifts.business_date`). |

## 3. Estructura propuesta (en este cambio)

### `db/migrations/011_impuestos_dgii.sql`

Propuesta, **sin aplicar al arrancar** (no está en `src/lib/schema.ts`) porque todavía ninguna pantalla la usa.
Se agrega a `schema.ts` cuando se construya IMPUESTOS.

- `business_tax_profiles`: RNC, razón social, dirección fiscal, actividad económica, si los precios incluyen ITBIS
  (hoy sí), indicador de ITBIS por defecto y estado e-CF (`none`, `testing`, `electronic`).
- `fiscal_sequences`: rangos autorizados por serie (B o E) y tipo, con el próximo número y el vencimiento. El
  número se toma dentro de la misma transacción que crea la venta (`SELECT … FOR UPDATE`), como ya se hace con el
  turno abierto.
- `fiscal_documents`: un comprobante emitido por venta: NCF o e-NCF, comprador, tipo de ingreso, base gravada,
  exento, ITBIS, otros impuestos, propina, total, retenciones, las siete formas de pago del 607 y, para serie E, el
  estado ante la DGII, TrackID, código de seguridad y si va en el RFCE. Las reglas `CHECK` obligan a que el total
  cuadre con sus partes y con las formas de pago.
- `purchase_documents`: un comprobante de proveedor por fila del 606, enlazable al gasto de GASTOS.
- `catalog_items.billing_indicator`, `sale_items.billing_indicator` y `sale_items.itbis_cents`: ITBIS por
  producto y por línea (1 = 18 % por defecto).

### `src/lib/dgii.ts`

Funciones puras, con pruebas (`tests/dgii.test.ts`):

- Catálogos oficiales: tipos de e-CF, tipo de identificación, tipos de bienes y servicios, formas de pago del 606
  y del e-CF, retenciones de ISR, tipos de ingreso, indicadores de facturación.
- `parseNcf` (B + tipo + 8 dígitos, E + tipo + 10 dígitos) y `formatEncf`.
- `idTypeOf`: 9 dígitos = RNC, 11 = cédula (solo el formato).
- `splitItbis`: separa el ITBIS de un precio que ya lo incluye (RD$118 → RD$100 + RD$18).
- `saleEcfType` (31 si el comprador da RNC o cédula, 32 si no) y `goesInConsumerSummary` (32 menor de RD$250,000).
- `row606` y `row607`: las 23 columnas en orden, con montos `1250.75` y fechas `AAAAMMDD`, y las validaciones del
  instructivo (fecha de pago con retenciones, formas de venta que suman el total). `goesIn607` deja fuera las
  facturas de consumo menores de RD$250,000 y los e-CF.

## 4. Siguientes pasos sugeridos

1. **AJUSTES → Datos fiscales:** RNC, razón social, dirección fiscal y secuencias autorizadas.
2. **CATÁLOGO:** indicador de ITBIS por producto (18 %, 16 %, 0 % o exento).
3. **VENTA:** al cobrar, crear el `fiscal_documents` con el próximo NCF; si el cliente da RNC, crédito fiscal (31 o
   B01), si no, consumo (32 o B02). Separar **tarjeta** de transferencia en el pago. Propina legal opcional.
4. **GASTOS:** campos opcionales de proveedor (RNC), NCF, ITBIS y tipo 1 a 11, que llenan `purchase_documents`.
5. **IMPUESTOS:** por mes, la lista del 606 y del 607 con sus errores, exportable (CSV con las 23 columnas) para
   pasarla a la herramienta de la DGII, y el total de facturas de consumo para el resumen consolidado.
6. **e-CF:** elegir proveedor certificado o Facturador Gratuito y conectar con su API. Ordina guardaría el e-NCF,
   el estado, el TrackID y el código de seguridad, e imprimiría el recibo con el QR.

## 5. Lo que no se pudo verificar

- **Plazo vigente para micro y pequeños:** solo se confirmó la prórroga de seis meses desde el 15 de mayo de 2026.
  La nueva extensión anunciada para finales de noviembre de 2026 no se encontró en una fuente oficial.
- **Archivo exacto de envío:** la DGII recibe el 606 y el 607 a través de su herramienta en Excel, que genera el
  archivo para la Oficina Virtual. No se revisó el diseño de ese archivo (separadores y encabezado); por eso
  `row606` y `row607` devuelven las columnas en orden, sin armar el archivo final.
- **Dígito verificador** del RNC y de la cédula: no se tomó de una fuente oficial; solo se valida el largo.
- **e-CF:** del formato XML no se leyeron completas las secciones de paginación, información de referencia (notas
  de crédito y débito) y firma, ni las reglas de redondeo y de montos por línea. Hay que leerlas antes de generar
  XML.
- **607 con e-NCF:** el instructivo del 607 habla de NCF de 11 posiciones; la regla de que el emisor electrónico no
  envía el 607 de sus e-CF viene de las preguntas frecuentes, no de una norma.
- **Colmados y negocios de mostrador:** la prensa (noviembre de 2026) reporta que los colmados podrían emitir una
  factura al cierre del día en lugar de una por venta. No hay norma publicada que se haya revisado.
- Ninguna parte de esto es asesoría fiscal: conviene revisarlo con el contador del negocio.

## Fuentes

- Instructivo de llenado y envío del Formato 606 (junio 2020; NG 06-2014 y 07-2018) y guía de llenado del 606:
  dgii.gov.do › Biblioteca virtual › Formatos de envío de datos (`6-InstructivodellenadoyenvíoFormato606.pdf`,
  `4-LlenadoyEnvioFormato606.pdf`).
- Instructivo de llenado y envío del Formato 607 (NG 07-2018 y 05-2019): `5-InstructivoLlenadoyenvioFomato607.pdf`.
- Estructura y tipos de comprobantes (serie B): dgii.gov.do › Comprobantes fiscales › Tipos de comprobantes.
- Formato Comprobante Fiscal Electrónico (e-CF) v1.0; Formato Resumen Factura Consumo Electrónica v1.0; Informe
  Técnico e-CF v1.0 (marzo 2026); Preguntas frecuentes e-CF generales: dgii.gov.do › Comprobantes fiscales
  electrónicos (e-CF) › Documentación.
- Noticia DGII del 6 de mayo de 2026: prórroga de seis meses a pequeños, micro y no clasificados.
- Revista Mercado, 24 de noviembre de 2026 (prensa, no oficial): nueva extensión anunciada y comentario sobre colmados.
