import { Router } from 'express';
import { authenticate, requirePermission } from '../middlewares/auth.middleware.js';
import {
  adjustStock,
  createCategory,
  createProduct,
  createWarehouse,
  deleteCategory,
  deleteProduct,
  deleteWarehouse,
  getProduct,
  importProducts,
  previewImport,
  cancelDelivery,
  createDelivery,
  getDelivery,
  listCategories,
  listDeliveries,
  listMovements,
  listProducts,
  listStock,
  listWarehouses,
  scanDelivery,
  transferStock,
  updateCategory,
  updateProduct,
  updateWarehouse,
} from '../controllers/inventory.controller.js';

const router = Router();

router.use(authenticate, requirePermission('/inventario'));

router.get('/categories', listCategories);
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);

router.get('/products', listProducts);
router.post('/products/import/preview', previewImport);
router.post('/products/import', importProducts);
router.post('/products', createProduct);
router.get('/products/:id', getProduct);
router.patch('/products/:id', updateProduct);
router.delete('/products/:id', deleteProduct);

router.get('/warehouses', listWarehouses);
router.post('/warehouses', createWarehouse);
router.patch('/warehouses/:id', updateWarehouse);
router.delete('/warehouses/:id', deleteWarehouse);

router.get('/stock', listStock);
router.post('/stock/adjust', adjustStock);
router.post('/stock/transfer', transferStock);
router.get('/movements', listMovements);

router.get('/deliveries', listDeliveries);
router.post('/deliveries', createDelivery);
router.get('/deliveries/:id', getDelivery);
router.post('/deliveries/:id/scan', scanDelivery);
router.post('/deliveries/:id/cancel', cancelDelivery);

export default router;
