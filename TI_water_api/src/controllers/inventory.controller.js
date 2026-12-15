import bcrypt from 'bcrypt';
import InventoryModel, { InventoryError } from '../models/postgres/inventory.model.js';
import UserModel from '../models/postgres/user.model.js';

function sendError(res, error, duplicateMessage) {
  if (error instanceof InventoryError || error.status) {
    return res.status(error.status || 400).json({ message: error.message });
  }
  if (error.code === '23505') {
    return res.status(409).json({
      message: duplicateMessage || 'Ya existe un registro con ese código.',
    });
  }
  if (error.code === '23503') {
    return res.status(409).json({ message: 'No se puede completar porque hay registros relacionados.' });
  }
  console.error('[inventory]', error);
  return res.status(500).json({ message: 'Error del servidor' });
}

function intParam(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function money(value, label) {
  if (value == null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new InventoryError(400, `${label} no puede ser negativo`);
  }
  return n;
}

function optionalMoney(value, label) {
  if (value == null || value === '') return null;
  return money(value, label);
}

async function resolveCategoryId(body) {
  const name = typeof body.categoryName === 'string' ? body.categoryName.trim() : '';
  if (name) {
    const category = await InventoryModel.createCategory(name);
    return category.id;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'categoryId')) {
    return body.categoryId ? intParam(body.categoryId) : null;
  }
  return undefined;
}

export async function listCategories(_req, res) {
  try {
    const categories = await InventoryModel.listCategories();
    return res.json({ categories });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createCategory(req, res) {
  try {
    const category = await InventoryModel.createCategory(req.body?.name);
    return res.status(201).json({ category });
  } catch (error) {
    return sendError(res, error, 'Ya existe una categoría con ese nombre.');
  }
}

export async function updateCategory(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Categoría inválida' });
    const category = await InventoryModel.updateCategory(id, req.body?.name);
    return res.json({ category });
  } catch (error) {
    return sendError(res, error, 'Ya existe una categoría con ese nombre.');
  }
}

export async function deleteCategory(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Categoría inválida' });
    await InventoryModel.deleteCategory(id);
    return res.json({ message: 'Categoría eliminada' });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listProducts(req, res) {
  try {
    const products = await InventoryModel.listProducts({
      search: req.query.search ? String(req.query.search) : undefined,
      includeInactive: req.query.includeInactive === 'true',
      limit: Math.min(Number(req.query.limit) || 500, 500),
      offset: Math.max(Number(req.query.offset) || 0, 0),
    });
    return res.json({ products });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getProduct(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Producto inválido' });
    const product = await InventoryModel.getProduct(id);
    return res.json({ product });
  } catch (error) {
    return sendError(res, error);
  }
}

function productPayload(body, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.sku != null) payload.sku = body.sku;
  if (!partial || body.name != null) payload.name = body.name;
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'barcode')) payload.barcode = body.barcode;
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'description')) payload.description = body.description;
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'brand')) payload.brand = body.brand;
  if (!partial || body.unit != null) payload.unit = body.unit;
  if (!partial || body.cost != null) payload.cost = money(body.cost, 'El costo');
  if (!partial || body.salePrice != null) payload.salePrice = money(body.salePrice, 'El precio de venta');
  if (!partial || body.minStock != null) payload.minStock = money(body.minStock, 'El stock mínimo');
  if (!partial || body.isActive != null) payload.isActive = body.isActive !== false;
  return payload;
}

function importRowError(error) {
  if (error instanceof InventoryError || error.status) return error.message;
  if (error.code === '23505') return 'Ya existe un producto con ese SKU o código de barras';
  return 'No se pudo guardar la fila';
}

function readImportRows(body) {
  const rows = Array.isArray(body?.rows) ? body.rows : null;
  if (!rows || rows.length === 0) {
    throw new InventoryError(400, 'El archivo no tiene productos');
  }
  if (rows.length > 1000) {
    throw new InventoryError(400, 'La plantilla acepta hasta 1000 productos por archivo');
  }
  return rows;
}

async function classifyImportRows(rows) {
  const plan = [];
  const errors = [];
  for (const [index, row] of rows.entries()) {
    const line = Number(row?.row) || index + 2;
    try {
      const body = row || {};
      if (!String(body.sku || '').trim()) throw new InventoryError(400, 'El SKU es obligatorio');
      if (!String(body.name || '').trim()) throw new InventoryError(400, 'El nombre es obligatorio');
      const payload = productPayload(body);
      const categoryName = typeof body.categoryName === 'string' ? body.categoryName.trim() : '';
      const existing = await InventoryModel.findProductBySku(payload.sku);
      plan.push({ line, payload, categoryName, existing });
    } catch (error) {
      errors.push({ row: line, message: importRowError(error) });
    }
  }
  return { plan, errors };
}

async function assertImporterPassword(req) {
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    throw new InventoryError(401, 'Escribe tu contraseña para confirmar la carga');
  }
  const user = await UserModel.findById(req.user?.id);
  if (!user?.password) throw new InventoryError(401, 'No se pudo verificar la contraseña');
  const matches = await bcrypt.compare(password, user.password);
  if (!matches) throw new InventoryError(401, 'La contraseña no coincide');
}

export async function previewImport(req, res) {
  try {
    const rows = readImportRows(req.body);
    const { plan, errors } = await classifyImportRows(rows);
    return res.json({
      created: plan.filter((item) => !item.existing).length,
      updated: plan.filter((item) => item.existing).length,
      errors,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function importProducts(req, res) {
  try {
    await assertImporterPassword(req);
    const rows = readImportRows(req.body);
    const { plan, errors } = await classifyImportRows(rows);
    const result = { created: 0, updated: 0, errors };
    for (const item of plan) {
      try {
        item.payload.categoryId = item.categoryName
          ? (await InventoryModel.createCategory(item.categoryName)).id
          : null;
        if (item.existing) {
          await InventoryModel.updateProduct(item.existing.id, item.payload);
          result.updated += 1;
        } else {
          await InventoryModel.createProduct(item.payload);
          result.created += 1;
        }
      } catch (error) {
        result.errors.push({ row: item.line, message: importRowError(error) });
      }
    }
    return res.json(result);
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createProduct(req, res) {
  try {
    const body = req.body || {};
    const payload = productPayload(body);
    const categoryId = await resolveCategoryId(body);
    if (categoryId !== undefined) payload.categoryId = categoryId;
    const product = await InventoryModel.createProduct(payload);
    return res.status(201).json({ product });
  } catch (error) {
    return sendError(res, error, 'Ya existe un producto con ese SKU o código de barras.');
  }
}

export async function updateProduct(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Producto inválido' });
    const body = req.body || {};
    const payload = productPayload(body, { partial: true });
    const categoryId = await resolveCategoryId(body);
    if (categoryId !== undefined) payload.categoryId = categoryId;
    const product = await InventoryModel.updateProduct(id, payload);
    return res.json({ product });
  } catch (error) {
    return sendError(res, error, 'Ya existe un producto con ese SKU o código de barras.');
  }
}

export async function deleteProduct(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Producto inválido' });
    await InventoryModel.deleteProduct(id);
    return res.json({ message: 'Producto eliminado' });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listWarehouses(req, res) {
  try {
    const warehouses = await InventoryModel.listWarehouses({
      includeInactive: req.query.includeInactive === 'true',
    });
    return res.json({ warehouses });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createWarehouse(req, res) {
  try {
    const warehouse = await InventoryModel.createWarehouse(req.body || {});
    return res.status(201).json({ warehouse });
  } catch (error) {
    return sendError(res, error, 'Ya existe un almacén con ese código.');
  }
}

export async function updateWarehouse(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Almacén inválido' });
    const warehouse = await InventoryModel.updateWarehouse(id, req.body || {});
    return res.json({ warehouse });
  } catch (error) {
    return sendError(res, error, 'Ya existe un almacén con ese código.');
  }
}

export async function deleteWarehouse(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Almacén inválido' });
    await InventoryModel.deleteWarehouse(id);
    return res.json({ message: 'Almacén eliminado' });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listStock(req, res) {
  try {
    const data = await InventoryModel.listStock({
      warehouseId: intParam(req.query.warehouseId),
      lowOnly: req.query.lowOnly === 'true',
      includeInactive: req.query.includeInactive === 'true',
    });
    return res.json(data);
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listMovements(req, res) {
  try {
    const movements = await InventoryModel.listMovements({
      productId: intParam(req.query.productId),
      warehouseId: intParam(req.query.warehouseId),
      from: req.query.from ? String(req.query.from) : undefined,
      to: req.query.to ? String(req.query.to) : undefined,
      limit: req.query.limit,
    });
    return res.json({ movements });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adjustStock(req, res) {
  try {
    const body = req.body || {};
    const productId = intParam(body.productId);
    const warehouseId = intParam(body.warehouseId);
    if (!productId || !warehouseId) {
      return res.status(400).json({ message: 'Producto y almacén son obligatorios' });
    }
    if (body.quantity == null || body.quantity === '' || Number.isNaN(Number(body.quantity))) {
      return res.status(400).json({ message: 'Indica la existencia resultante' });
    }
    const result = await InventoryModel.adjustStock({
      productId,
      warehouseId,
      quantity: body.quantity,
      unitCost: optionalMoney(body.unitCost, 'El costo'),
      notes: body.notes,
      userId: req.user?.id || null,
    });
    return res.status(201).json(result);
  } catch (error) {
    return sendError(res, error);
  }
}

export async function transferStock(req, res) {
  try {
    const body = req.body || {};
    const productId = intParam(body.productId);
    const fromWarehouseId = intParam(body.fromWarehouseId);
    const toWarehouseId = intParam(body.toWarehouseId);
    if (!productId || !fromWarehouseId || !toWarehouseId) {
      return res.status(400).json({ message: 'Producto, origen y destino son obligatorios' });
    }
    const result = await InventoryModel.transferStock({
      productId,
      fromWarehouseId,
      toWarehouseId,
      quantity: body.quantity,
      notes: body.notes,
      deliveredBy: body.deliveredBy,
      receivedBy: body.receivedBy,
      userId: req.user?.id || null,
    });
    return res.status(201).json(result);
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listDeliveries(req, res) {
  try {
    const deliveries = await InventoryModel.listDeliveries({
      status: req.query.status ? String(req.query.status) : undefined,
    });
    return res.json({ deliveries });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getDelivery(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Entrega inválida' });
    const delivery = await InventoryModel.getDelivery(id);
    return res.json({ delivery });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createDelivery(req, res) {
  try {
    const body = req.body || {};
    const warehouseId = intParam(body.warehouseId);
    if (!warehouseId) return res.status(400).json({ message: 'El almacén es obligatorio' });
    if (!Array.isArray(body.lines)) {
      return res.status(400).json({ message: 'Agrega los productos de la entrega' });
    }
    const delivery = await InventoryModel.createDelivery({
      warehouseId,
      scheduledFor: body.scheduledFor || null,
      technician: body.technician,
      receivedBy: body.receivedBy,
      notes: body.notes,
      lines: body.lines,
      userId: req.user?.id || null,
    });
    return res.status(201).json({ delivery });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function cancelDelivery(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Entrega inválida' });
    const delivery = await InventoryModel.cancelDelivery(id);
    return res.json({ delivery });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function scanDelivery(req, res) {
  try {
    const id = intParam(req.params.id);
    if (!id) return res.status(400).json({ message: 'Entrega inválida' });
    const result = await InventoryModel.scanDelivery({
      deliveryId: id,
      code: req.body?.code,
      userId: req.user?.id || null,
    });
    return res.json(result);
  } catch (error) {
    return sendError(res, error);
  }
}
