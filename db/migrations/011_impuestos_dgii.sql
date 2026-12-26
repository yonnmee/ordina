-- 011 (PROPUESTA, todavía sin pantalla): estructura para IMPUESTOS (DGII de República Dominicana).
-- Formatos 606 (compras y gastos), 607 (ventas) y comprobantes fiscales electrónicos (e-CF).
-- La evaluación completa, con las fuentes y lo que falta, está en docs/impuestos-dgii.md.
--
-- La app NO aplica esto al arrancar (src/lib/schema.ts no lo conoce) y nada lo lee todavía:
-- se agregará a schema.ts junto con la pantalla de IMPUESTOS. Solo crea tablas y agrega columnas; no borra nada.
-- Montos en centavos enteros, como el resto de la app. Fechas de comprobante en fecha de Santo Domingo (DATE).

-- Datos fiscales del negocio (emisor). Un registro por negocio.
CREATE TABLE IF NOT EXISTS business_tax_profiles (
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  rnc VARCHAR(11) NOT NULL,                          -- RNC (9) o cédula (11), solo dígitos
  legal_name VARCHAR(150) NOT NULL,                  -- RazonSocialEmisor
  trade_name VARCHAR(150) NULL,                      -- NombreComercial
  fiscal_address VARCHAR(255) NOT NULL,              -- DireccionEmisor
  economic_activity VARCHAR(100) NULL,               -- ActividadEconomica
  prices_include_itbis BOOLEAN NOT NULL DEFAULT TRUE, -- los precios de CATÁLOGO ya traen el ITBIS
  default_billing_indicator TINYINT NOT NULL DEFAULT 1, -- IndicadorFacturacion: 1 = ITBIS 18 %
  -- none: aún usa NCF serie B; testing: en certificación con la DGII; electronic: emisor electrónico autorizado.
  ecf_status ENUM('none', 'testing', 'electronic') NOT NULL DEFAULT 'none',
  ecf_authorized_at DATE NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tax_profiles_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT chk_tax_profiles_indicator CHECK (default_billing_indicator BETWEEN 0 AND 4)
) ENGINE=InnoDB;

-- Rangos de comprobantes que autoriza la DGII (serie B o E, por tipo).
CREATE TABLE IF NOT EXISTS fiscal_sequences (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  series ENUM('B', 'E') NOT NULL,
  doc_type CHAR(2) NOT NULL,                          -- B: 01, 02, 03, 04, 11-17 · E: 31-34, 41, 43-47
  range_from BIGINT NOT NULL,
  range_to BIGINT NOT NULL,
  next_number BIGINT NOT NULL,                        -- el próximo que se usará (se toma con SELECT … FOR UPDATE)
  expires_on DATE NULL,                               -- FechaVencimientoSecuencia
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fiscal_sequences_business (business_id, series, doc_type, is_active),
  CONSTRAINT fk_fiscal_sequences_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT chk_fiscal_sequences_range CHECK (range_from >= 1 AND range_to >= range_from AND next_number >= range_from)
) ENGINE=InnoDB;

-- Comprobantes emitidos (ventas). De aquí salen el 607 (serie B) y los e-CF / RFCE (serie E).
CREATE TABLE IF NOT EXISTS fiscal_documents (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  sale_id CHAR(36) COLLATE utf8mb4_bin NULL,          -- la venta de VENTA o la creada al cobrar un pedido
  series ENUM('B', 'E') NOT NULL,
  doc_type CHAR(2) NOT NULL,
  ncf VARCHAR(13) NOT NULL,                           -- NCF (11) o e-NCF (13)
  modified_ncf VARCHAR(19) NULL,                      -- notas de crédito/débito: el comprobante que modifican
  issued_on DATE NOT NULL,                            -- FechaEmision / Fecha Comprobante
  buyer_id VARCHAR(20) NULL,                          -- RNC, cédula o pasaporte del comprador (obligatorio en 31)
  buyer_id_type TINYINT NULL,                         -- 1 RNC, 2 cédula, 3 pasaporte
  buyer_name VARCHAR(150) NULL,                       -- RazonSocialComprador
  income_type CHAR(2) NOT NULL DEFAULT '01',          -- TipoIngresos / Tipo de Ingreso
  payment_term TINYINT NOT NULL DEFAULT 1,            -- TipoPago: 1 contado, 2 crédito, 3 gratuito
  taxed_cents INT NOT NULL DEFAULT 0,                 -- MontoGravadoTotal (sin ITBIS)
  exempt_cents INT NOT NULL DEFAULT 0,                -- MontoExento
  itbis_cents INT NOT NULL DEFAULT 0,                 -- TotalITBIS
  selective_tax_cents INT NOT NULL DEFAULT 0,
  other_taxes_cents INT NOT NULL DEFAULT 0,
  tip_cents INT NOT NULL DEFAULT 0,                   -- propina legal 10 %
  total_cents INT NOT NULL,                           -- MontoTotal
  itbis_withheld_cents INT NOT NULL DEFAULT 0,
  isr_withheld_cents INT NOT NULL DEFAULT 0,
  withheld_on DATE NULL,
  -- Formas de pago (columnas 17-23 del 607 / TablaFormasPago del e-CF).
  cash_cents INT NOT NULL DEFAULT 0,
  transfer_cents INT NOT NULL DEFAULT 0,
  card_cents INT NOT NULL DEFAULT 0,
  credit_cents INT NOT NULL DEFAULT 0,
  gift_cents INT NOT NULL DEFAULT 0,
  barter_cents INT NOT NULL DEFAULT 0,
  other_forms_cents INT NOT NULL DEFAULT 0,
  status ENUM('issued', 'voided') NOT NULL DEFAULT 'issued',
  -- Solo serie E: respuesta de la DGII.
  ecf_state ENUM('not_sent', 'sent', 'accepted', 'conditional', 'rejected') NULL,
  ecf_track_id VARCHAR(64) NULL,
  ecf_security_code CHAR(6) NULL,                     -- 6 primeros caracteres del hash de la firma (va bajo el QR)
  ecf_signed_at DATETIME NULL,
  in_consumer_summary BOOLEAN NOT NULL DEFAULT FALSE, -- e-CF 32 menor a RD$250,000: va en el RFCE
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_documents_ncf (business_id, ncf),
  INDEX idx_fiscal_documents_period (business_id, issued_on),
  INDEX idx_fiscal_documents_sale (business_id, sale_id),
  CONSTRAINT fk_fiscal_documents_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_fiscal_documents_sale FOREIGN KEY (sale_id) REFERENCES sales(id),
  CONSTRAINT chk_fiscal_documents_total CHECK (total_cents = taxed_cents + exempt_cents + itbis_cents + selective_tax_cents + other_taxes_cents + tip_cents),
  CONSTRAINT chk_fiscal_documents_paid CHECK (cash_cents + transfer_cents + card_cents + credit_cents + gift_cents + barter_cents + other_forms_cents = total_cents)
) ENGINE=InnoDB;

-- Comprobantes de compras y gastos recibidos (proveedores). De aquí sale el 606.
CREATE TABLE IF NOT EXISTS purchase_documents (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  expense_id CHAR(36) COLLATE utf8mb4_bin NULL,       -- el gasto de GASTOS, si se pagó desde la caja o el banco
  supplier_id VARCHAR(11) NOT NULL,                   -- RNC (9) o cédula (11) del proveedor
  supplier_name VARCHAR(150) NULL,
  purchase_type TINYINT NOT NULL,                     -- 1 a 11 (Tipo de Bienes y Servicios Comprados)
  ncf VARCHAR(19) NOT NULL,
  modified_ncf VARCHAR(19) NULL,
  invoice_date DATE NOT NULL,
  payment_date DATE NULL,
  services_cents INT NOT NULL DEFAULT 0,
  goods_cents INT NOT NULL DEFAULT 0,
  itbis_cents INT NOT NULL DEFAULT 0,
  itbis_withheld_cents INT NOT NULL DEFAULT 0,
  itbis_proportional_cents INT NOT NULL DEFAULT 0,    -- Art. 349
  itbis_to_cost_cents INT NOT NULL DEFAULT 0,
  isr_retention_type TINYINT NULL,                    -- 1 a 9
  isr_withheld_cents INT NOT NULL DEFAULT 0,
  selective_tax_cents INT NOT NULL DEFAULT 0,
  other_taxes_cents INT NOT NULL DEFAULT 0,
  tip_cents INT NOT NULL DEFAULT 0,
  payment_form TINYINT NOT NULL,                      -- 1 a 7
  status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_purchase_documents_ncf (business_id, supplier_id, ncf),
  INDEX idx_purchase_documents_period (business_id, invoice_date),
  CONSTRAINT fk_purchase_documents_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_purchase_documents_expense FOREIGN KEY (expense_id) REFERENCES expenses(id),
  CONSTRAINT chk_purchase_documents_type CHECK (purchase_type BETWEEN 1 AND 11),
  CONSTRAINT chk_purchase_documents_form CHECK (payment_form BETWEEN 1 AND 7),
  CONSTRAINT chk_purchase_documents_isr CHECK (isr_retention_type IS NULL OR isr_retention_type BETWEEN 1 AND 9)
) ENGINE=InnoDB;

-- ITBIS por producto y por línea vendida (IndicadorFacturacion del e-CF: 1 = 18 %, 2 = 16 %, 3 = 0 %, 4 = exento).
ALTER TABLE catalog_items ADD COLUMN billing_indicator TINYINT NOT NULL DEFAULT 1;
ALTER TABLE sale_items ADD COLUMN billing_indicator TINYINT NOT NULL DEFAULT 1;
ALTER TABLE sale_items ADD COLUMN itbis_cents INT NOT NULL DEFAULT 0;
