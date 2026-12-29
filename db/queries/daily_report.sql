USE ordina;

-- Por defecto toma el último turno abierto o creado.
-- Si quieres revisar un turno específico, reemplaza la subconsulta por su UUID:
-- SET @target_shift_id = 'pega-aqui-el-uuid-del-turno';
SET @target_shift_id = (
  SELECT id
  FROM shifts
  ORDER BY opened_at DESC
  LIMIT 1
);

-- 1. Cuadre general de caja y resultado del turno (en RD$)
SELECT
  s.id AS shift_id,
  s.business_date,
  s.opened_by,
  s.status,
  ROUND(s.opening_cash_cents / 100, 2) AS fondo_inicial_rd,
  ROUND(COALESCE(v.sales_cash_cents, 0) / 100, 2) AS ventas_efectivo_rd,
  ROUND(COALESCE(v.sales_transfer_cents, 0) / 100, 2) AS ventas_transferencia_rd,
  ROUND(COALESCE(v.sales_prepaid_cents, 0) / 100, 2) AS ventas_pagadas_antes_con_abono_rd,
  ROUND(COALESCE(v.sales_total_cents, 0) / 100, 2) AS ventas_totales_rd,
  ROUND(COALESCE(a.deposits_cash_cents, 0) / 100, 2) AS abonos_efectivo_rd,
  ROUND(COALESCE(a.deposits_transfer_cents, 0) / 100, 2) AS abonos_transferencia_rd,
  ROUND(COALESCE(g.expenses_cash_cents, 0) / 100, 2) AS gastos_gaveta_rd,
  ROUND(COALESCE(g.expenses_transfer_cents, 0) / 100, 2) AS gastos_transferencia_rd,
  ROUND(COALESCE(g.expenses_total_cents, 0) / 100, 2) AS gastos_totales_rd,
  ROUND(
    (s.opening_cash_cents
      + COALESCE(v.sales_cash_cents, 0)
      + COALESCE(a.deposits_cash_cents, 0)
      - COALESCE(g.expenses_cash_cents, 0)) / 100,
    2
  ) AS efectivo_esperado_gaveta_rd,
  ROUND(sc.counted_cash_cents / 100, 2) AS efectivo_contado_rd,
  ROUND(sc.difference_cents / 100, 2) AS diferencia_cuadre_rd,
  ROUND((COALESCE(v.sales_total_cents, 0) - COALESCE(g.expenses_total_cents, 0)) / 100, 2) AS balance_neto_dia_rd
FROM shifts AS s
LEFT JOIN (
  SELECT
    shift_id,
    SUM(cash_cents - prepaid_cash_cents) AS sales_cash_cents,
    SUM(transfer_cents - prepaid_transfer_cents) AS sales_transfer_cents,
    SUM(prepaid_cash_cents + prepaid_transfer_cents) AS sales_prepaid_cents,
    SUM(total_cents) AS sales_total_cents
  FROM sales
  WHERE shift_id = @target_shift_id
    AND status = 'paid'
  GROUP BY shift_id
) AS v ON v.shift_id = s.id
LEFT JOIN (
  SELECT
    shift_id,
    SUM(CASE WHEN payment_source = 'cash_drawer' THEN amount_cents ELSE 0 END) AS expenses_cash_cents,
    SUM(CASE WHEN payment_source = 'transfer' THEN amount_cents ELSE 0 END) AS expenses_transfer_cents,
    SUM(amount_cents) AS expenses_total_cents
  FROM expenses
  WHERE shift_id = @target_shift_id
    AND status = 'active'
  GROUP BY shift_id
) AS g ON g.shift_id = s.id
LEFT JOIN (
  SELECT
    shift_id,
    SUM(CASE WHEN method = 'efectivo' THEN IF(kind = 'refund', -amount_cents, amount_cents) ELSE 0 END) AS deposits_cash_cents,
    SUM(CASE WHEN method <> 'efectivo' THEN IF(kind = 'refund', -amount_cents, amount_cents) ELSE 0 END) AS deposits_transfer_cents
  FROM order_deposits
  WHERE shift_id = @target_shift_id
    AND status <> 'voided'
  GROUP BY shift_id
) AS a ON a.shift_id = s.id
LEFT JOIN shift_closings AS sc ON sc.shift_id = s.id
WHERE s.id = @target_shift_id;

-- 2. Ventas por canal (mostrador vs. WhatsApp)
SELECT
  channel AS canal,
  COUNT(*) AS cantidad_ventas,
  ROUND(SUM(cash_cents - prepaid_cash_cents) / 100, 2) AS efectivo_rd,
  ROUND(SUM(transfer_cents - prepaid_transfer_cents) / 100, 2) AS transferencia_rd,
  ROUND(SUM(prepaid_cash_cents + prepaid_transfer_cents) / 100, 2) AS abono_anterior_rd,
  ROUND(SUM(total_cents) / 100, 2) AS total_rd
FROM sales
WHERE shift_id = @target_shift_id
  AND status = 'paid'
GROUP BY channel
ORDER BY total_rd DESC;

-- 3. Gastos del turno por categoría y origen del dinero
SELECT
  category AS categoria,
  payment_source AS origen_pago,
  COUNT(*) AS registros,
  ROUND(SUM(amount_cents) / 100, 2) AS total_rd
FROM expenses
WHERE shift_id = @target_shift_id
  AND status = 'active'
GROUP BY category, payment_source
ORDER BY total_rd DESC;

-- 4. Productos más vendidos del turno (usa el nombre y precio congelado en sale_items)
SELECT
  si.item_name AS producto,
  SUM(si.quantity) AS unidades_vendidas,
  ROUND(SUM(si.line_total_cents) / 100, 2) AS total_rd
FROM sale_items AS si
INNER JOIN sales AS s ON s.id = si.sale_id
WHERE s.shift_id = @target_shift_id
  AND s.status = 'paid'
GROUP BY si.item_name
ORDER BY unidades_vendidas DESC, total_rd DESC;
