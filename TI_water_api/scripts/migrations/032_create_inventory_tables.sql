-- Operational inventory (warehouses, SKUs, stock ledger).
-- Separate from tiwater_products, which is the public/quote catalog.
-- Stock quantity changes only through inventory_movements.

CREATE SEQUENCE IF NOT EXISTS inventory_folio_seq START 1;

CREATE TABLE IF NOT EXISTS inventory_categories (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventory_categories_name_key UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS inventory_products (
    id BIGSERIAL PRIMARY KEY,
    sku VARCHAR(80) NOT NULL,
    barcode VARCHAR(80) DEFAULT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT DEFAULT NULL,
    category_id BIGINT DEFAULT NULL REFERENCES inventory_categories(id) ON DELETE SET NULL,
    brand VARCHAR(120) DEFAULT NULL,
    unit VARCHAR(40) NOT NULL DEFAULT 'pza',
    cost NUMERIC(15, 4) NOT NULL DEFAULT 0,
    avg_cost NUMERIC(15, 4) NOT NULL DEFAULT 0,
    sale_price NUMERIC(15, 2) NOT NULL DEFAULT 0,
    min_stock NUMERIC(15, 3) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    catalog_product_id BIGINT DEFAULT NULL REFERENCES tiwater_products(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventory_products_sku_key UNIQUE (sku),
    CONSTRAINT inventory_products_barcode_key UNIQUE (barcode),
    CONSTRAINT inventory_products_cost_nonneg CHECK (cost >= 0),
    CONSTRAINT inventory_products_avg_cost_nonneg CHECK (avg_cost >= 0),
    CONSTRAINT inventory_products_sale_price_nonneg CHECK (sale_price >= 0),
    CONSTRAINT inventory_products_min_stock_nonneg CHECK (min_stock >= 0)
);

CREATE TABLE IF NOT EXISTS inventory_warehouses (
    id BIGSERIAL PRIMARY KEY,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(160) NOT NULL,
    address TEXT DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventory_warehouses_code_key UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS inventory_stock (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL REFERENCES inventory_products(id) ON DELETE RESTRICT,
    warehouse_id BIGINT NOT NULL REFERENCES inventory_warehouses(id) ON DELETE RESTRICT,
    quantity NUMERIC(15, 3) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventory_stock_product_warehouse_key UNIQUE (product_id, warehouse_id),
    CONSTRAINT inventory_stock_quantity_nonneg CHECK (quantity >= 0)
);

CREATE TABLE IF NOT EXISTS inventory_documents (
    id BIGSERIAL PRIMARY KEY,
    folio VARCHAR(32) NOT NULL,
    doc_type VARCHAR(20) NOT NULL,
    reason VARCHAR(30) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'confirmed',
    warehouse_id BIGINT NOT NULL REFERENCES inventory_warehouses(id),
    warehouse_to_id BIGINT DEFAULT NULL REFERENCES inventory_warehouses(id),
    notes TEXT DEFAULT NULL,
    delivered_by VARCHAR(160) DEFAULT NULL,
    received_by VARCHAR(160) DEFAULT NULL,
    user_id BIGINT DEFAULT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    confirmed_at TIMESTAMPTZ DEFAULT NULL,
    CONSTRAINT inventory_documents_folio_key UNIQUE (folio),
    CONSTRAINT inventory_documents_doc_type_check CHECK (
        doc_type IN ('opening', 'adjustment', 'transfer', 'inbound', 'outbound')
    ),
    CONSTRAINT inventory_documents_reason_check CHECK (
        reason IN ('opening', 'adjustment', 'transfer', 'purchase', 'return', 'delivery', 'consumption')
    ),
    CONSTRAINT inventory_documents_status_check CHECK (
        status IN ('draft', 'confirmed', 'cancelled')
    )
);

CREATE TABLE IF NOT EXISTS inventory_movements (
    id BIGSERIAL PRIMARY KEY,
    document_id BIGINT NOT NULL REFERENCES inventory_documents(id) ON DELETE RESTRICT,
    product_id BIGINT NOT NULL REFERENCES inventory_products(id) ON DELETE RESTRICT,
    warehouse_id BIGINT NOT NULL REFERENCES inventory_warehouses(id) ON DELETE RESTRICT,
    direction SMALLINT NOT NULL,
    quantity NUMERIC(15, 3) NOT NULL,
    unit_cost NUMERIC(15, 4) NOT NULL DEFAULT 0,
    avg_cost_after NUMERIC(15, 4) NOT NULL DEFAULT 0,
    stock_after NUMERIC(15, 3) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT inventory_movements_direction_check CHECK (direction IN (1, -1)),
    CONSTRAINT inventory_movements_quantity_pos CHECK (quantity > 0),
    CONSTRAINT inventory_movements_stock_after_nonneg CHECK (stock_after >= 0)
);

CREATE INDEX IF NOT EXISTS idx_inventory_products_name ON inventory_products (name);
CREATE INDEX IF NOT EXISTS idx_inventory_products_category ON inventory_products (category_id);
CREATE INDEX IF NOT EXISTS idx_inventory_products_active ON inventory_products (is_active);
CREATE INDEX IF NOT EXISTS idx_inventory_products_barcode ON inventory_products (barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_stock_warehouse ON inventory_stock (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_inventory_documents_created ON inventory_documents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_created ON inventory_movements (product_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_warehouse ON inventory_movements (warehouse_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_document ON inventory_movements (document_id);

CREATE OR REPLACE FUNCTION inventory_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS inventory_products_set_updated_at ON inventory_products;
CREATE TRIGGER inventory_products_set_updated_at
    BEFORE UPDATE ON inventory_products
    FOR EACH ROW
    EXECUTE FUNCTION inventory_set_updated_at();

DROP TRIGGER IF EXISTS inventory_warehouses_set_updated_at ON inventory_warehouses;
CREATE TRIGGER inventory_warehouses_set_updated_at
    BEFORE UPDATE ON inventory_warehouses
    FOR EACH ROW
    EXECUTE FUNCTION inventory_set_updated_at();

DROP TRIGGER IF EXISTS inventory_stock_set_updated_at ON inventory_stock;
CREATE TRIGGER inventory_stock_set_updated_at
    BEFORE UPDATE ON inventory_stock
    FOR EACH ROW
    EXECUTE FUNCTION inventory_set_updated_at();

INSERT INTO inventory_warehouses (code, name)
VALUES ('ALM-01', 'Almacén principal')
ON CONFLICT (code) DO NOTHING;

COMMENT ON TABLE inventory_products IS 'Operational SKUs for warehouse control. Not the public TI Water catalog.';
COMMENT ON COLUMN inventory_products.avg_cost IS 'Weighted average cost across all warehouses.';
COMMENT ON COLUMN inventory_products.catalog_product_id IS 'Optional link to a commercial catalog item. Stock is never stored on tiwater_products.';
COMMENT ON TABLE inventory_movements IS 'Immutable stock ledger. On-hand quantity is derived only from these rows.';
