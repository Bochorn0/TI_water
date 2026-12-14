export interface InventoryCategory {
  id: number;
  name: string;
  createdAt: string;
}

export interface InventoryProduct {
  id: number;
  sku: string;
  barcode?: string | null;
  name: string;
  description?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  brand?: string | null;
  unit: string;
  cost: number;
  avgCost: number;
  salePrice: number;
  minStock: number;
  totalQuantity: number;
  isActive: boolean;
  catalogProductId?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryWarehouse {
  id: number;
  code: string;
  name: string;
  address?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryStockRow {
  productId: number;
  sku: string;
  barcode?: string | null;
  name: string;
  brand?: string | null;
  unit: string;
  categoryName?: string | null;
  minStock: number;
  avgCost: number;
  cost: number;
  salePrice: number;
  isActive: boolean;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  quantity: number;
  totalQuantity: number;
  lowStock: boolean;
}

export interface InventoryStockResponse {
  rows: InventoryStockRow[];
  summary: {
    products: number;
    warehouses: number;
    lowStockProducts: number;
    valueAtCost: number;
    valueAtSale: number;
  };
}

export interface InventoryDocument {
  id: number;
  folio: string;
  docType: string;
  reason: string;
  status: string;
  warehouseId: number;
  warehouseToId?: number | null;
  notes?: string | null;
  deliveredBy?: string | null;
  receivedBy?: string | null;
  userId?: number | null;
  createdAt: string;
  confirmedAt?: string | null;
}

export type DeliveryStatus = 'scheduled' | 'partial' | 'delivered' | 'cancelled';

export interface InventoryDeliveryLine {
  id: number;
  productId: number;
  sku: string;
  barcode?: string | null;
  name: string;
  unit: string;
  quantity: number;
  quantityScanned: number;
}

export interface InventoryDelivery {
  id: number;
  folio: string;
  status: DeliveryStatus;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  scheduledFor?: string | null;
  technician: string;
  receivedBy?: string | null;
  notes?: string | null;
  userName?: string | null;
  createdAt: string;
  deliveredAt?: string | null;
  quantityTotal: number;
  quantityScanned: number;
  lineCount: number;
  lines?: InventoryDeliveryLine[];
}

export interface DeliveryScanResult {
  delivery: InventoryDelivery;
  completed: boolean;
  scanned: {
    sku: string;
    name: string;
    quantity: number;
    quantityScanned: number;
    stockAfter: number;
  };
}

export interface InventoryMovement {
  id: number;
  documentId: number;
  folio: string;
  docType: string;
  reason: string;
  notes?: string | null;
  deliveredBy?: string | null;
  receivedBy?: string | null;
  productId: number;
  sku: string;
  productName: string;
  unit: string;
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  direction: number;
  quantity: number;
  unitCost: number;
  avgCostAfter: number;
  stockAfter: number;
  userName?: string | null;
  userEmail?: string | null;
  createdAt: string;
}
