import { v1Delete, v1Get, v1Patch, v1Post } from 'src/api/v1-helpers';
import type {
  DeliveryScanResult,
  InventoryCategory,
  InventoryDelivery,
  InventoryDocument,
  InventoryMovement,
  InventoryProduct,
  InventoryStockResponse,
  InventoryWarehouse,
} from 'src/types/inventory.types';

const base = '/inventory';

export const inventoryService = {
  listCategories: () => v1Get<{ categories: InventoryCategory[] }>(`${base}/categories`),

  listProducts: (params?: { includeInactive?: boolean; search?: string }) =>
    v1Get<{ products: InventoryProduct[] }>(`${base}/products`, {
      includeInactive: params?.includeInactive ? 'true' : undefined,
      search: params?.search || undefined,
    }),

  createProduct: (data: object) => v1Post<{ product: InventoryProduct }>(`${base}/products`, data),

  previewImport: (rows: object[]) =>
    v1Post<{
      created: number;
      updated: number;
      errors: { row: number; message: string }[];
    }>(`${base}/products/import/preview`, { rows }),

  importProducts: (rows: object[], password: string) =>
    v1Post<{
      created: number;
      updated: number;
      errors: { row: number; message: string }[];
    }>(`${base}/products/import`, { rows, password }),

  updateProduct: (id: number, data: object) =>
    v1Patch<{ product: InventoryProduct }>(`${base}/products/${id}`, data),

  deleteProduct: (id: number) => v1Delete<{ message: string }>(`${base}/products/${id}`),

  listWarehouses: (includeInactive = false) =>
    v1Get<{ warehouses: InventoryWarehouse[] }>(`${base}/warehouses`, {
      includeInactive: includeInactive ? 'true' : undefined,
    }),

  createWarehouse: (data: object) =>
    v1Post<{ warehouse: InventoryWarehouse }>(`${base}/warehouses`, data),

  updateWarehouse: (id: number, data: object) =>
    v1Patch<{ warehouse: InventoryWarehouse }>(`${base}/warehouses/${id}`, data),

  deleteWarehouse: (id: number) => v1Delete<{ message: string }>(`${base}/warehouses/${id}`),

  listStock: (params?: { warehouseId?: number | ''; lowOnly?: boolean; includeInactive?: boolean }) =>
    v1Get<InventoryStockResponse>(`${base}/stock`, {
      warehouseId: params?.warehouseId || undefined,
      lowOnly: params?.lowOnly ? 'true' : undefined,
      includeInactive: params?.includeInactive ? 'true' : undefined,
    }),

  listMovements: (params?: { from?: string; to?: string; warehouseId?: number | '' }) =>
    v1Get<{ movements: InventoryMovement[] }>(`${base}/movements`, {
      from: params?.from || undefined,
      to: params?.to || undefined,
      warehouseId: params?.warehouseId || undefined,
      limit: 300,
    }),

  adjustStock: (data: {
    productId: number;
    warehouseId: number;
    quantity: number;
    unitCost?: number | null;
    notes?: string;
  }) => v1Post<{ document: InventoryDocument }>(`${base}/stock/adjust`, data),

  listDeliveries: () => v1Get<{ deliveries: InventoryDelivery[] }>(`${base}/deliveries`),

  getDelivery: (id: number) => v1Get<{ delivery: InventoryDelivery }>(`${base}/deliveries/${id}`),

  createDelivery: (data: {
    warehouseId: number;
    scheduledFor?: string;
    technician: string;
    receivedBy?: string;
    notes?: string;
    lines: { productId: number; quantity: number }[];
  }) => v1Post<{ delivery: InventoryDelivery }>(`${base}/deliveries`, data),

  cancelDelivery: (id: number) => v1Post<{ delivery: InventoryDelivery }>(`${base}/deliveries/${id}/cancel`, {}),

  scanDelivery: (id: number, code: string) =>
    v1Post<DeliveryScanResult>(`${base}/deliveries/${id}/scan`, { code }),

  transferStock: (data: {
    productId: number;
    fromWarehouseId: number;
    toWarehouseId: number;
    quantity: number;
    notes?: string;
    deliveredBy?: string;
    receivedBy?: string;
  }) => v1Post<{ document: InventoryDocument }>(`${base}/stock/transfer`, data),
};
