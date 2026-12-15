import { getClient, query } from '../../config/postgres-tiwater.config.js';
import { nextAverageCost, round2, round3, round4 } from '../../services/inventory-cost.js';

export class InventoryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function dec(value) {
  if (value == null || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function cleanText(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function assertLen(value, max, label) {
  if (value && String(value).length > max) {
    throw new InventoryError(400, `${label} admite máximo ${max} caracteres`);
  }
}

function mapCategory(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    createdAt: row.created_at,
  };
}

function mapProduct(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    description: row.description,
    categoryId: row.category_id != null ? Number(row.category_id) : null,
    categoryName: row.category_name || null,
    brand: row.brand,
    unit: row.unit,
    cost: dec(row.cost),
    avgCost: dec(row.avg_cost),
    salePrice: dec(row.sale_price),
    minStock: dec(row.min_stock),
    totalQuantity: dec(row.total_quantity),
    isActive: row.is_active,
    catalogProductId: row.catalog_product_id != null ? Number(row.catalog_product_id) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWarehouse(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    address: row.address,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDocument(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    folio: row.folio,
    docType: row.doc_type,
    reason: row.reason,
    status: row.status,
    warehouseId: Number(row.warehouse_id),
    warehouseToId: row.warehouse_to_id != null ? Number(row.warehouse_to_id) : null,
    notes: row.notes,
    deliveredBy: row.delivered_by,
    receivedBy: row.received_by,
    userId: row.user_id != null ? Number(row.user_id) : null,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
  };
}

function mapMovement(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    documentId: Number(row.document_id),
    folio: row.folio,
    docType: row.doc_type,
    reason: row.reason,
    notes: row.notes,
    deliveredBy: row.delivered_by,
    receivedBy: row.received_by,
    productId: Number(row.product_id),
    sku: row.sku,
    productName: row.product_name,
    unit: row.unit,
    warehouseId: Number(row.warehouse_id),
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    direction: Number(row.direction),
    quantity: dec(row.quantity),
    unitCost: dec(row.unit_cost),
    avgCostAfter: dec(row.avg_cost_after),
    stockAfter: dec(row.stock_after),
    userName: row.user_name || null,
    userEmail: row.user_email || null,
    createdAt: row.created_at,
  };
}

const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name,
         COALESCE(st.total_quantity, 0) AS total_quantity
  FROM inventory_products p
  LEFT JOIN inventory_categories c ON c.id = p.category_id
  LEFT JOIN (
    SELECT product_id, SUM(quantity) AS total_quantity
    FROM inventory_stock
    GROUP BY product_id
  ) st ON st.product_id = p.id
`;

async function withTransaction(work) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('[inventory] rollback failed:', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function nextFolio(client) {
  const { rows } = await client.query(`
    SELECT 'INV-' || to_char(CURRENT_TIMESTAMP, 'YYYYMMDD')
           || '-' || LPAD(nextval('inventory_folio_seq')::text, 4, '0') AS folio
  `);
  return rows[0].folio;
}

async function lockProduct(client, productId) {
  const { rows } = await client.query(
    `SELECT * FROM inventory_products WHERE id = $1 FOR UPDATE`,
    [productId],
  );
  if (!rows[0]) throw new InventoryError(404, 'Producto no encontrado');
  return rows[0];
}

async function assertWarehouse(client, warehouseId, label) {
  const { rows } = await client.query(
    `SELECT * FROM inventory_warehouses WHERE id = $1`,
    [warehouseId],
  );
  if (!rows[0]) throw new InventoryError(404, `${label} no encontrado`);
  if (!rows[0].is_active) throw new InventoryError(400, `${label} está inactivo`);
  return rows[0];
}

async function lockStockRows(client, productId, warehouseIds) {
  const ids = [...new Set(warehouseIds.map((id) => Number(id)))].sort((a, b) => a - b);
  for (const warehouseId of ids) {
    await client.query(
      `INSERT INTO inventory_stock (product_id, warehouse_id, quantity)
       VALUES ($1, $2, 0)
       ON CONFLICT (product_id, warehouse_id) DO NOTHING`,
      [productId, warehouseId],
    );
    await client.query(
      `SELECT quantity FROM inventory_stock
       WHERE product_id = $1 AND warehouse_id = $2
       FOR UPDATE`,
      [productId, warehouseId],
    );
  }
}

async function readStock(client, productId, warehouseId) {
  const { rows } = await client.query(
    `SELECT quantity FROM inventory_stock WHERE product_id = $1 AND warehouse_id = $2`,
    [productId, warehouseId],
  );
  return round3(rows[0] ? rows[0].quantity : 0);
}

async function readOnHand(client, productId) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(quantity), 0) AS qty FROM inventory_stock WHERE product_id = $1`,
    [productId],
  );
  return round3(rows[0].qty);
}

/**
 * Applies one ledger line. Caller must already hold the product row lock
 * and the stock row lock. Mutates product.avg_cost / product.cost when the
 * receipt recalculates weighted average.
 */
async function applyMovement(client, { documentId, product, warehouseId, direction, quantity, unitCost, updateAverage }) {
  const qty = round3(quantity);
  if (!(qty > 0)) throw new InventoryError(400, 'La cantidad debe ser mayor a cero');

  const current = await readStock(client, product.id, warehouseId);
  const next = round3(current + direction * qty);
  if (next < 0) {
    throw new InventoryError(
      409,
      `Existencia insuficiente en el almacén. Disponible: ${current}`,
    );
  }

  let avg = dec(product.avg_cost);
  let lastCost = dec(product.cost);
  if (direction === 1 && updateAverage && unitCost != null) {
    const onHand = await readOnHand(client, product.id);
    avg = nextAverageCost(onHand, avg, qty, unitCost);
    lastCost = round4(unitCost);
    product.avg_cost = avg;
    product.cost = lastCost;
    await client.query(
      `UPDATE inventory_products SET avg_cost = $2, cost = $3 WHERE id = $1`,
      [product.id, avg, lastCost],
    );
  }

  await client.query(
    `UPDATE inventory_stock SET quantity = $3 WHERE product_id = $1 AND warehouse_id = $2`,
    [product.id, warehouseId, next],
  );

  const movementCost = unitCost != null ? round4(unitCost) : round4(avg);
  await client.query(
    `INSERT INTO inventory_movements (
       document_id, product_id, warehouse_id, direction, quantity,
       unit_cost, avg_cost_after, stock_after
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [documentId, product.id, warehouseId, direction, qty, movementCost, round4(avg), next],
  );

  return { stockAfter: next, avgCost: round4(avg), unitCost: movementCost };
}

async function insertDocument(client, data) {
  const folio = data.folio || (await nextFolio(client));
  const status = data.status || 'confirmed';
  const { rows } = await client.query(
    `INSERT INTO inventory_documents (
       folio, doc_type, reason, status, warehouse_id, warehouse_to_id,
       notes, delivered_by, received_by, user_id, confirmed_at, delivery_id
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz, $12::bigint
     ) RETURNING *`,
    [
      folio,
      data.docType,
      data.reason,
      status,
      data.warehouseId,
      data.warehouseToId || null,
      cleanText(data.notes),
      cleanText(data.deliveredBy),
      cleanText(data.receivedBy),
      data.userId || null,
      status === 'confirmed' ? new Date() : null,
      data.deliveryId || null,
    ],
  );
  return rows[0];
}

async function nextDeliveryFolio(client) {
  const { rows } = await client.query(`
    SELECT 'ENT-' || to_char(CURRENT_TIMESTAMP, 'YYYYMMDD')
           || '-' || LPAD(nextval('inventory_delivery_folio_seq')::text, 4, '0') AS folio
  `);
  return rows[0].folio;
}

function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

function mapDeliveryLine(row) {
  return {
    id: Number(row.id),
    productId: Number(row.product_id),
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    unit: row.unit,
    quantity: dec(row.quantity),
    quantityScanned: dec(row.quantity_scanned),
  };
}

function mapDelivery(row, lines) {
  const mappedLines = lines ? lines.map(mapDeliveryLine) : undefined;
  const quantityTotal = mappedLines
    ? mappedLines.reduce((sum, line) => sum + line.quantity, 0)
    : dec(row.quantity_total);
  const quantityScanned = mappedLines
    ? mappedLines.reduce((sum, line) => sum + line.quantityScanned, 0)
    : dec(row.quantity_scanned);
  return {
    id: Number(row.id),
    folio: row.folio,
    status: row.status,
    warehouseId: Number(row.warehouse_id),
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    scheduledFor: dateOnly(row.scheduled_for),
    technician: row.technician,
    receivedBy: row.received_by,
    notes: row.notes,
    userId: row.user_id != null ? Number(row.user_id) : null,
    userName: row.user_name || null,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
    quantityTotal: round3(quantityTotal),
    quantityScanned: round3(quantityScanned),
    lineCount: mappedLines ? mappedLines.length : Number(row.line_count || 0),
    lines: mappedLines,
  };
}

class InventoryModel {
  static async listCategories() {
    const { rows } = await query(
      `SELECT * FROM inventory_categories ORDER BY name ASC`,
    );
    return rows.map(mapCategory);
  }

  static async createCategory(name) {
    const clean = cleanText(name);
    if (!clean) throw new InventoryError(400, 'El nombre de la categoría es obligatorio');
    if (clean.length > 120) throw new InventoryError(400, 'La categoría es demasiado larga');
    const existing = await query(
      `SELECT * FROM inventory_categories WHERE LOWER(name) = LOWER($1) LIMIT 1`,
      [clean],
    );
    if (existing.rows[0]) return mapCategory(existing.rows[0]);
    const { rows } = await query(
      `INSERT INTO inventory_categories (name) VALUES ($1) RETURNING *`,
      [clean],
    );
    return mapCategory(rows[0]);
  }

  static async updateCategory(id, name) {
    const clean = cleanText(name);
    if (!clean) throw new InventoryError(400, 'El nombre de la categoría es obligatorio');
    const { rows } = await query(
      `UPDATE inventory_categories SET name = $2 WHERE id = $1 RETURNING *`,
      [id, clean],
    );
    if (!rows[0]) throw new InventoryError(404, 'Categoría no encontrada');
    return mapCategory(rows[0]);
  }

  static async deleteCategory(id) {
    const { rowCount } = await query(`DELETE FROM inventory_categories WHERE id = $1`, [id]);
    if (!rowCount) throw new InventoryError(404, 'Categoría no encontrada');
  }

  static async listProducts({ search, includeInactive = false, limit = 500, offset = 0 } = {}) {
    const values = [];
    const where = ['1=1'];
    let i = 1;
    if (!includeInactive) where.push('p.is_active = TRUE');
    if (search) {
      where.push(
        `(p.sku ILIKE $${i} OR p.name ILIKE $${i} OR COALESCE(p.barcode, '') ILIKE $${i} OR COALESCE(p.brand, '') ILIKE $${i} OR COALESCE(c.name, '') ILIKE $${i})`,
      );
      values.push(`%${search}%`);
      i += 1;
    }
    values.push(limit, offset);
    const { rows } = await query(
      `${PRODUCT_SELECT}
       WHERE ${where.join(' AND ')}
       ORDER BY p.name ASC
       LIMIT $${i} OFFSET $${i + 1}`,
      values,
    );
    return rows.map(mapProduct);
  }

  static async getProduct(id) {
    const { rows } = await query(`${PRODUCT_SELECT} WHERE p.id = $1`, [id]);
    if (!rows[0]) throw new InventoryError(404, 'Producto no encontrado');
    return mapProduct(rows[0]);
  }

  static async findProductBySku(sku) {
    const clean = cleanText(sku)?.toUpperCase();
    if (!clean) return null;
    const { rows } = await query(
      `SELECT id FROM inventory_products WHERE UPPER(sku) = $1 LIMIT 1`,
      [clean],
    );
    return rows[0] ? this.getProduct(rows[0].id) : null;
  }

  static async createProduct(data) {
    const sku = cleanText(data.sku)?.toUpperCase();
    const name = cleanText(data.name);
    if (!sku) throw new InventoryError(400, 'El SKU es obligatorio');
    if (!name) throw new InventoryError(400, 'El nombre es obligatorio');
    assertLen(sku, 80, 'El SKU');
    assertLen(cleanText(data.barcode), 80, 'El código de barras');
    assertLen(name, 255, 'El nombre');
    assertLen(cleanText(data.brand), 120, 'La marca');
    assertLen(cleanText(data.unit) || 'pza', 40, 'La unidad');
    const cost = round4(data.cost || 0);
    const { rows } = await query(
      `INSERT INTO inventory_products (
         sku, barcode, name, description, category_id, brand, unit,
         cost, avg_cost, sale_price, min_stock, is_active
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11)
       RETURNING *`,
      [
        sku,
        cleanText(data.barcode),
        name,
        cleanText(data.description),
        data.categoryId || null,
        cleanText(data.brand),
        cleanText(data.unit) || 'pza',
        cost,
        round2(data.salePrice || 0),
        round3(data.minStock || 0),
        data.isActive !== false,
      ],
    );
    return this.getProduct(rows[0].id);
  }

  static async updateProduct(id, data) {
    const current = await this.getProduct(id);
    const sku = data.sku != null ? cleanText(data.sku)?.toUpperCase() : current.sku;
    const name = data.name != null ? cleanText(data.name) : current.name;
    if (!sku) throw new InventoryError(400, 'El SKU es obligatorio');
    if (!name) throw new InventoryError(400, 'El nombre es obligatorio');
    assertLen(sku, 80, 'El SKU');
    assertLen(
      Object.prototype.hasOwnProperty.call(data, 'barcode') ? cleanText(data.barcode) : current.barcode,
      80,
      'El código de barras',
    );
    assertLen(name, 255, 'El nombre');

    let categoryId = current.categoryId;
    if (Object.prototype.hasOwnProperty.call(data, 'categoryId')) {
      categoryId = data.categoryId || null;
    }

    const nextCost = data.cost != null ? round4(data.cost) : current.cost;
    const nextAvg = data.cost != null && current.totalQuantity === 0 ? nextCost : current.avgCost;
    await query(
      `UPDATE inventory_products SET
         sku = $2,
         barcode = $3,
         name = $4,
         description = $5,
         category_id = $6,
         brand = $7,
         unit = $8,
         cost = $9,
         avg_cost = $10,
         sale_price = $11,
         min_stock = $12,
         is_active = $13
       WHERE id = $1`,
      [
        id,
        sku,
        Object.prototype.hasOwnProperty.call(data, 'barcode') ? cleanText(data.barcode) : current.barcode,
        name,
        Object.prototype.hasOwnProperty.call(data, 'description') ? cleanText(data.description) : current.description,
        categoryId,
        Object.prototype.hasOwnProperty.call(data, 'brand') ? cleanText(data.brand) : current.brand,
        data.unit != null ? cleanText(data.unit) || 'pza' : current.unit,
        nextCost,
        nextAvg,
        data.salePrice != null ? round2(data.salePrice) : current.salePrice,
        data.minStock != null ? round3(data.minStock) : current.minStock,
        data.isActive != null ? Boolean(data.isActive) : current.isActive,
      ],
    );
    return this.getProduct(id);
  }

  static async deleteProduct(id) {
    const stock = await query(
      `SELECT COALESCE(SUM(quantity), 0) AS qty FROM inventory_stock WHERE product_id = $1`,
      [id],
    );
    if (dec(stock.rows[0]?.qty) > 0) {
      throw new InventoryError(409, 'El producto tiene existencias. Registra una salida o desactívalo.');
    }
    const movements = await query(
      `SELECT 1 FROM inventory_movements WHERE product_id = $1 LIMIT 1`,
      [id],
    );
    if (movements.rowCount) {
      throw new InventoryError(409, 'El producto tiene movimientos. Desactívalo en lugar de eliminarlo.');
    }
    await query(`DELETE FROM inventory_stock WHERE product_id = $1`, [id]);
    const { rowCount } = await query(`DELETE FROM inventory_products WHERE id = $1`, [id]);
    if (!rowCount) throw new InventoryError(404, 'Producto no encontrado');
  }

  static async listWarehouses({ includeInactive = false } = {}) {
    const { rows } = await query(
      `SELECT * FROM inventory_warehouses
       ${includeInactive ? '' : 'WHERE is_active = TRUE'}
       ORDER BY code ASC`,
    );
    return rows.map(mapWarehouse);
  }

  static async createWarehouse(data) {
    const code = cleanText(data.code)?.toUpperCase();
    const name = cleanText(data.name);
    if (!code) throw new InventoryError(400, 'El código del almacén es obligatorio');
    if (!name) throw new InventoryError(400, 'El nombre del almacén es obligatorio');
    assertLen(code, 40, 'El código');
    assertLen(name, 160, 'El nombre');
    const { rows } = await query(
      `INSERT INTO inventory_warehouses (code, name, address, is_active)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [code, name, cleanText(data.address), data.isActive !== false],
    );
    return mapWarehouse(rows[0]);
  }

  static async updateWarehouse(id, data) {
    const current = await query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [id]);
    if (!current.rows[0]) throw new InventoryError(404, 'Almacén no encontrado');
    const row = current.rows[0];
    const code = data.code != null ? cleanText(data.code)?.toUpperCase() : row.code;
    const name = data.name != null ? cleanText(data.name) : row.name;
    if (!code || !name) throw new InventoryError(400, 'Código y nombre son obligatorios');
    const { rows } = await query(
      `UPDATE inventory_warehouses
       SET code = $2, name = $3, address = $4, is_active = $5
       WHERE id = $1 RETURNING *`,
      [
        id,
        code,
        name,
        Object.prototype.hasOwnProperty.call(data, 'address') ? cleanText(data.address) : row.address,
        data.isActive != null ? Boolean(data.isActive) : row.is_active,
      ],
    );
    return mapWarehouse(rows[0]);
  }

  static async deleteWarehouse(id) {
    const stock = await query(
      `SELECT COALESCE(SUM(quantity), 0) AS qty FROM inventory_stock WHERE warehouse_id = $1`,
      [id],
    );
    if (dec(stock.rows[0]?.qty) > 0) {
      throw new InventoryError(409, 'El almacén tiene existencias. Transfiérelas o desactívalo.');
    }
    const movements = await query(
      `SELECT 1 FROM inventory_movements WHERE warehouse_id = $1 LIMIT 1`,
      [id],
    );
    if (movements.rowCount) {
      throw new InventoryError(409, 'El almacén tiene movimientos. Desactívalo en lugar de eliminarlo.');
    }
    const docs = await query(
      `SELECT 1 FROM inventory_documents WHERE warehouse_id = $1 OR warehouse_to_id = $1 LIMIT 1`,
      [id],
    );
    if (docs.rowCount) {
      throw new InventoryError(409, 'El almacén tiene documentos. Desactívalo en lugar de eliminarlo.');
    }
    await query(`DELETE FROM inventory_stock WHERE warehouse_id = $1`, [id]);
    const { rowCount } = await query(`DELETE FROM inventory_warehouses WHERE id = $1`, [id]);
    if (!rowCount) throw new InventoryError(404, 'Almacén no encontrado');
  }

  static async listStock({ warehouseId, lowOnly = false, includeInactive = false } = {}) {
    const values = [];
    const where = ['1=1'];
    let i = 1;
    if (!includeInactive) {
      where.push('p.is_active = TRUE');
      where.push('w.is_active = TRUE');
    }
    if (warehouseId) {
      where.push(`w.id = $${i}`);
      values.push(warehouseId);
      i += 1;
    }
    if (lowOnly) {
      where.push('p.min_stock > 0 AND COALESCE(t.total_quantity, 0) < p.min_stock');
    }

    const { rows } = await query(
      `WITH totals AS (
         SELECT product_id, COALESCE(SUM(quantity), 0) AS total_quantity
         FROM inventory_stock
         GROUP BY product_id
       )
       SELECT
         p.id AS product_id, p.sku, p.barcode, p.name, p.unit, p.min_stock,
         p.avg_cost, p.sale_price, p.cost, p.is_active, p.brand,
         c.name AS category_name,
         w.id AS warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name,
         COALESCE(s.quantity, 0) AS quantity,
         COALESCE(t.total_quantity, 0) AS total_quantity
       FROM inventory_products p
       JOIN inventory_warehouses w ON TRUE
       LEFT JOIN inventory_stock s ON s.product_id = p.id AND s.warehouse_id = w.id
       LEFT JOIN inventory_categories c ON c.id = p.category_id
       LEFT JOIN totals t ON t.product_id = p.id
       WHERE ${where.join(' AND ')}
       ORDER BY p.name ASC, w.code ASC
       LIMIT 2000`,
      values,
    );

    const mapped = rows.map((row) => {
      const quantity = dec(row.quantity);
      const totalQuantity = dec(row.total_quantity);
      const minStock = dec(row.min_stock);
      return {
        productId: Number(row.product_id),
        sku: row.sku,
        barcode: row.barcode,
        name: row.name,
        brand: row.brand,
        unit: row.unit,
        categoryName: row.category_name,
        minStock,
        avgCost: dec(row.avg_cost),
        cost: dec(row.cost),
        salePrice: dec(row.sale_price),
        isActive: row.is_active,
        warehouseId: Number(row.warehouse_id),
        warehouseCode: row.warehouse_code,
        warehouseName: row.warehouse_name,
        quantity,
        totalQuantity,
        lowStock: minStock > 0 && totalQuantity < minStock,
      };
    });

    const seen = new Set();
    let lowStockProducts = 0;
    let valueAtCost = 0;
    let valueAtSale = 0;
    for (const row of mapped) {
      valueAtCost += row.quantity * row.avgCost;
      valueAtSale += row.quantity * row.salePrice;
      if (row.lowStock && !seen.has(row.productId)) {
        lowStockProducts += 1;
        seen.add(row.productId);
      }
      if (!row.lowStock) seen.add(row.productId);
    }

    const counts = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM inventory_products WHERE is_active = TRUE) AS products,
        (SELECT COUNT(*)::int FROM inventory_warehouses WHERE is_active = TRUE) AS warehouses
    `);

    return {
      rows: mapped,
      summary: {
        products: counts.rows[0].products,
        warehouses: counts.rows[0].warehouses,
        lowStockProducts,
        valueAtCost: round2(valueAtCost),
        valueAtSale: round2(valueAtSale),
      },
    };
  }

  static async listMovements({ productId, warehouseId, from, to, limit = 200 } = {}) {
    const values = [];
    const where = ['1=1'];
    let i = 1;
    if (productId) {
      where.push(`m.product_id = $${i}`);
      values.push(productId);
      i += 1;
    }
    if (warehouseId) {
      where.push(`m.warehouse_id = $${i}`);
      values.push(warehouseId);
      i += 1;
    }
    if (from) {
      where.push(`m.created_at >= $${i}`);
      values.push(from);
      i += 1;
    }
    if (to) {
      where.push(`m.created_at < $${i}`);
      values.push(to);
      i += 1;
    }
    values.push(Math.min(Math.max(Number(limit) || 200, 1), 500));
    const { rows } = await query(
      `SELECT m.*, p.sku, p.name AS product_name, p.unit,
              w.code AS warehouse_code, w.name AS warehouse_name,
              d.folio, d.doc_type, d.reason, d.notes, d.delivered_by, d.received_by,
              u.nombre AS user_name, u.email AS user_email
       FROM inventory_movements m
       JOIN inventory_documents d ON d.id = m.document_id
       JOIN inventory_products p ON p.id = m.product_id
       JOIN inventory_warehouses w ON w.id = m.warehouse_id
       LEFT JOIN users u ON u.id = d.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $${i}`,
      values,
    );
    return rows.map(mapMovement);
  }

  static async adjustStock({ productId, warehouseId, quantity, unitCost, notes, userId }) {
    const target = round3(quantity);
    if (target < 0) throw new InventoryError(400, 'La existencia no puede ser negativa');
    if (unitCost != null && Number(unitCost) < 0) {
      throw new InventoryError(400, 'El costo no puede ser negativo');
    }

    return withTransaction(async (client) => {
      const product = await lockProduct(client, productId);
      await assertWarehouse(client, warehouseId, 'Almacén');
      await lockStockRows(client, productId, [warehouseId]);
      const current = await readStock(client, productId, warehouseId);
      const delta = round3(target - current);
      if (delta === 0) {
        throw new InventoryError(400, 'La existencia no cambió');
      }

      const direction = delta > 0 ? 1 : -1;
      const qty = round3(Math.abs(delta));
      const opening = direction === 1 && current === 0;
      const cost = unitCost != null && unitCost !== '' ? round4(unitCost) : null;
      const document = await insertDocument(client, {
        docType: opening ? 'opening' : 'adjustment',
        reason: opening ? 'opening' : 'adjustment',
        warehouseId,
        notes,
        userId,
      });
      const movement = await applyMovement(client, {
        documentId: document.id,
        product,
        warehouseId,
        direction,
        quantity: qty,
        unitCost: direction === 1 ? cost : null,
        updateAverage: direction === 1 && cost != null,
      });
      return { document: mapDocument(document), movement };
    });
  }

  static async transferStock({
    productId,
    fromWarehouseId,
    toWarehouseId,
    quantity,
    notes,
    deliveredBy,
    receivedBy,
    userId,
  }) {
    const qty = round3(quantity);
    if (!(qty > 0)) throw new InventoryError(400, 'La cantidad debe ser mayor a cero');
    if (Number(fromWarehouseId) === Number(toWarehouseId)) {
      throw new InventoryError(400, 'El origen y el destino deben ser distintos');
    }
    assertLen(cleanText(deliveredBy), 160, 'Quien entrega');
    assertLen(cleanText(receivedBy), 160, 'Quien recibe');

    return withTransaction(async (client) => {
      const product = await lockProduct(client, productId);
      await assertWarehouse(client, fromWarehouseId, 'Almacén origen');
      await assertWarehouse(client, toWarehouseId, 'Almacén destino');
      await lockStockRows(client, productId, [fromWarehouseId, toWarehouseId]);
      const document = await insertDocument(client, {
        docType: 'transfer',
        reason: 'transfer',
        warehouseId: fromWarehouseId,
        warehouseToId: toWarehouseId,
        notes,
        deliveredBy,
        receivedBy,
        userId,
      });
      const outbound = await applyMovement(client, {
        documentId: document.id,
        product,
        warehouseId: fromWarehouseId,
        direction: -1,
        quantity: qty,
        unitCost: null,
        updateAverage: false,
      });
      const inbound = await applyMovement(client, {
        documentId: document.id,
        product,
        warehouseId: toWarehouseId,
        direction: 1,
        quantity: qty,
        unitCost: null,
        updateAverage: false,
      });
      return { document: mapDocument(document), outbound, inbound };
    });
  }

  static async listDeliveries({ status, limit = 200 } = {}) {
    const values = [];
    const where = ['1=1'];
    if (status) {
      values.push(status);
      where.push(`d.status = $${values.length}`);
    }
    values.push(Math.min(Math.max(Number(limit) || 200, 1), 300));
    const { rows } = await query(
      `SELECT d.*,
              w.code AS warehouse_code, w.name AS warehouse_name,
              u.nombre AS user_name,
              COUNT(l.id)::int AS line_count,
              COALESCE(SUM(l.quantity), 0) AS quantity_total,
              COALESCE(SUM(l.quantity_scanned), 0) AS quantity_scanned
       FROM inventory_deliveries d
       JOIN inventory_warehouses w ON w.id = d.warehouse_id
       LEFT JOIN users u ON u.id = d.user_id
       LEFT JOIN inventory_delivery_lines l ON l.delivery_id = d.id
       WHERE ${where.join(' AND ')}
       GROUP BY d.id, w.code, w.name, u.nombre
       ORDER BY d.created_at DESC
       LIMIT $${values.length}`,
      values,
    );
    return rows.map((row) => mapDelivery(row));
  }

  static async getDelivery(id, client = null) {
    const run = client ? client.query.bind(client) : query;
    const { rows } = await run(
      `SELECT d.*,
              w.code AS warehouse_code, w.name AS warehouse_name,
              u.nombre AS user_name
       FROM inventory_deliveries d
       JOIN inventory_warehouses w ON w.id = d.warehouse_id
       LEFT JOIN users u ON u.id = d.user_id
       WHERE d.id = $1`,
      [id],
    );
    if (!rows[0]) throw new InventoryError(404, 'Entrega no encontrada');
    const lines = await run(
      `SELECT l.*, p.sku, p.barcode, p.name, p.unit
       FROM inventory_delivery_lines l
       JOIN inventory_products p ON p.id = l.product_id
       WHERE l.delivery_id = $1
       ORDER BY p.name ASC`,
      [id],
    );
    return mapDelivery(rows[0], lines.rows);
  }

  static async createDelivery({ warehouseId, scheduledFor, technician, receivedBy, notes, lines, userId }) {
    const who = cleanText(technician);
    if (!who) throw new InventoryError(400, 'Indica el técnico que recoge la entrega');
    assertLen(who, 160, 'El técnico');
    assertLen(cleanText(receivedBy), 160, 'Quien recibe');
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new InventoryError(400, 'Agrega al menos un producto');
    }
    if (scheduledFor && !/^\d{4}-\d{2}-\d{2}$/.test(String(scheduledFor))) {
      throw new InventoryError(400, 'La fecha programada no es válida');
    }

    const merged = new Map();
    for (const line of lines) {
      const productId = Number(line.productId);
      const quantity = round3(line.quantity);
      if (!productId || !(quantity > 0)) {
        throw new InventoryError(400, 'Cada producto necesita una cantidad mayor a cero');
      }
      merged.set(productId, round3((merged.get(productId) || 0) + quantity));
    }

    return withTransaction(async (client) => {
      await assertWarehouse(client, warehouseId, 'Almacén');
      await client.query(`SELECT id FROM inventory_warehouses WHERE id = $1 FOR UPDATE`, [warehouseId]);
      await client.query(
        `SELECT id FROM inventory_deliveries
         WHERE warehouse_id = $1 AND status IN ('scheduled', 'partial')
         FOR UPDATE`,
        [warehouseId],
      );

      const productIds = [...merged.keys()].sort((a, b) => a - b);
      for (const productId of productIds) {
        const product = await lockProduct(client, productId);
        if (!product.is_active) {
          throw new InventoryError(400, `${product.sku} está inactivo`);
        }
        await lockStockRows(client, productId, [warehouseId]);
        const onHand = await readStock(client, productId, warehouseId);
        const reservedRes = await client.query(
          `SELECT COALESCE(SUM(l.quantity - l.quantity_scanned), 0) AS reserved
           FROM inventory_delivery_lines l
           JOIN inventory_deliveries d ON d.id = l.delivery_id
           WHERE d.warehouse_id = $1
             AND d.status IN ('scheduled', 'partial')
             AND l.product_id = $2`,
          [warehouseId, productId],
        );
        const available = round3(onHand - dec(reservedRes.rows[0].reserved));
        const requested = merged.get(productId);
        if (requested > available) {
          throw new InventoryError(
            409,
            `${product.sku}: se pidieron ${requested} y hay ${available} disponibles en el almacén`,
          );
        }
      }

      const folio = await nextDeliveryFolio(client);
      const inserted = await client.query(
        `INSERT INTO inventory_deliveries (
           folio, status, warehouse_id, scheduled_for, technician, received_by, notes, user_id
         ) VALUES ($1, 'scheduled', $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [folio, warehouseId, scheduledFor || null, who, cleanText(receivedBy), cleanText(notes), userId || null],
      );
      const deliveryId = inserted.rows[0].id;

      await insertDocument(client, {
        folio,
        docType: 'outbound',
        reason: 'delivery',
        status: 'draft',
        warehouseId,
        notes: cleanText(notes) || `Entrega ${folio}`,
        deliveredBy: who,
        receivedBy,
        userId,
        deliveryId,
      });

      for (const [productId, quantity] of merged) {
        await client.query(
          `INSERT INTO inventory_delivery_lines (delivery_id, product_id, quantity)
           VALUES ($1, $2, $3)`,
          [deliveryId, productId, quantity],
        );
      }

      return this.getDelivery(deliveryId, client);
    });
  }

  static async cancelDelivery(id) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM inventory_deliveries WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!rows[0]) throw new InventoryError(404, 'Entrega no encontrada');
      if (rows[0].status === 'cancelled') return this.getDelivery(id, client);
      if (rows[0].status === 'delivered') {
        throw new InventoryError(400, 'La entrega ya está cerrada');
      }
      const scanned = await client.query(
        `SELECT COALESCE(SUM(quantity_scanned), 0) AS qty
         FROM inventory_delivery_lines WHERE delivery_id = $1`,
        [id],
      );
      if (dec(scanned.rows[0].qty) > 0) {
        throw new InventoryError(409, 'Ya hay piezas escaneadas. No se puede cancelar la entrega.');
      }
      await client.query(
        `UPDATE inventory_deliveries SET status = 'cancelled' WHERE id = $1`,
        [id],
      );
      await client.query(
        `UPDATE inventory_documents SET status = 'cancelled' WHERE delivery_id = $1`,
        [id],
      );
      return this.getDelivery(id, client);
    });
  }

  static async scanDelivery({ deliveryId, code, userId }) {
    const scannedCode = cleanText(code);
    if (!scannedCode) throw new InventoryError(400, 'Escanea un código');

    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM inventory_deliveries WHERE id = $1 FOR UPDATE`,
        [deliveryId],
      );
      const delivery = rows[0];
      if (!delivery) throw new InventoryError(404, 'Entrega no encontrada');
      if (delivery.status === 'delivered') {
        throw new InventoryError(400, 'Esta entrega ya está cerrada');
      }
      if (delivery.status === 'cancelled') {
        throw new InventoryError(400, 'Esta entrega está cancelada');
      }

      const productRes = await client.query(
        `SELECT * FROM inventory_products
         WHERE barcode = $1 OR UPPER(sku) = UPPER($1)
         LIMIT 1`,
        [scannedCode],
      );
      const found = productRes.rows[0];
      if (!found) {
        throw new InventoryError(404, `No hay un producto con el código ${scannedCode}`);
      }

      const lineRes = await client.query(
        `SELECT * FROM inventory_delivery_lines
         WHERE delivery_id = $1 AND product_id = $2
         FOR UPDATE`,
        [deliveryId, found.id],
      );
      const line = lineRes.rows[0];
      if (!line) {
        throw new InventoryError(400, `${found.sku} no pertenece a esta entrega`);
      }
      const remaining = round3(dec(line.quantity) - dec(line.quantity_scanned));
      if (!(remaining > 0)) {
        throw new InventoryError(400, `${found.sku} ya se escaneó por completo`);
      }

      const qty = round3(Math.min(1, remaining));
      const product = await lockProduct(client, found.id);
      await lockStockRows(client, found.id, [delivery.warehouse_id]);
      const docRes = await client.query(
        `SELECT * FROM inventory_documents WHERE delivery_id = $1 FOR UPDATE`,
        [deliveryId],
      );
      if (!docRes.rows[0]) throw new InventoryError(500, 'La entrega no tiene comprobante');
      await client.query(
        `UPDATE inventory_documents
         SET status = 'confirmed',
             confirmed_at = COALESCE(confirmed_at, CURRENT_TIMESTAMP),
             user_id = COALESCE(user_id, $2)
         WHERE id = $1`,
        [docRes.rows[0].id, userId || null],
      );

      const movement = await applyMovement(client, {
        documentId: docRes.rows[0].id,
        product,
        warehouseId: delivery.warehouse_id,
        direction: -1,
        quantity: qty,
        unitCost: null,
        updateAverage: false,
      });

      await client.query(
        `UPDATE inventory_delivery_lines
         SET quantity_scanned = quantity_scanned + $2
         WHERE id = $1`,
        [line.id, qty],
      );

      const pending = await client.query(
        `SELECT COUNT(*)::int AS pending
         FROM inventory_delivery_lines
         WHERE delivery_id = $1 AND quantity_scanned < quantity`,
        [deliveryId],
      );
      const completed = pending.rows[0].pending === 0;
      await client.query(
        `UPDATE inventory_deliveries
         SET status = $2,
             delivered_at = CASE WHEN $3::boolean THEN CURRENT_TIMESTAMP ELSE delivered_at END
         WHERE id = $1`,
        [deliveryId, completed ? 'delivered' : 'partial', completed],
      );

      const fresh = await this.getDelivery(deliveryId, client);
      const freshLine = fresh.lines.find((item) => item.productId === found.id);
      return {
        delivery: fresh,
        completed,
        scanned: {
          sku: found.sku,
          name: found.name,
          quantity: freshLine?.quantity ?? dec(line.quantity),
          quantityScanned: freshLine?.quantityScanned ?? round3(dec(line.quantity_scanned) + qty),
          stockAfter: movement.stockAfter,
        },
      };
    });
  }
}

export default InventoryModel;
