-- Scheduled deliveries. Stock leaves only when a barcode is scanned.

CREATE SEQUENCE IF NOT EXISTS inventory_delivery_folio_seq START 1;

CREATE TABLE IF NOT EXISTS inventory_deliveries (
    id BIGSERIAL PRIMARY KEY,
    folio VARCHAR(32) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
    warehouse_id BIGINT NOT NULL REFERENCES inventory_warehouses(id),
    scheduled_for DATE DEFAULT NULL,
    technician VARCHAR(160) NOT NULL,
    received_by VARCHAR(160) DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    user_id BIGINT DEFAULT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    delivered_at TIMESTAMPTZ DEFAULT NULL,
    CONSTRAINT inventory_deliveries_folio_key UNIQUE (folio),
    CONSTRAINT inventory_deliveries_status_check CHECK (
        status IN ('scheduled', 'partial', 'delivered', 'cancelled')
    )
);

CREATE TABLE IF NOT EXISTS inventory_delivery_lines (
    id BIGSERIAL PRIMARY KEY,
    delivery_id BIGINT NOT NULL REFERENCES inventory_deliveries(id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES inventory_products(id),
    quantity NUMERIC(15, 3) NOT NULL,
    quantity_scanned NUMERIC(15, 3) NOT NULL DEFAULT 0,
    CONSTRAINT inventory_delivery_lines_delivery_product_key UNIQUE (delivery_id, product_id),
    CONSTRAINT inventory_delivery_lines_quantity_pos CHECK (quantity > 0),
    CONSTRAINT inventory_delivery_lines_scanned_nonneg CHECK (quantity_scanned >= 0),
    CONSTRAINT inventory_delivery_lines_scanned_lte CHECK (quantity_scanned <= quantity)
);

ALTER TABLE inventory_documents
    ADD COLUMN IF NOT EXISTS delivery_id BIGINT DEFAULT NULL REFERENCES inventory_deliveries(id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_documents_delivery
    ON inventory_documents (delivery_id)
    WHERE delivery_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_deliveries_status_created
    ON inventory_deliveries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_deliveries_warehouse
    ON inventory_deliveries (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_inventory_delivery_lines_delivery
    ON inventory_delivery_lines (delivery_id);

COMMENT ON TABLE inventory_deliveries IS 'Scheduled pickups. Stock is reduced one scan at a time and the group closes when every line is scanned.';
