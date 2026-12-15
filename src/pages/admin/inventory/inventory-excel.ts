import ExcelJS from 'exceljs';

export type ProductImportRow = {
  row: number;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  categoryName: string;
  brand: string;
  unit: string;
  cost: number;
  salePrice: number;
  minStock: number;
  isActive: boolean;
};

const HEADERS = [
  'SKU',
  'Código de barras',
  'Nombre',
  'Descripción',
  'Categoría',
  'Marca',
  'Unidad',
  'Costo',
  'Precio de venta',
  'Stock mínimo',
  'Activo',
] as const;

const HEADER_FIELDS: Record<string, keyof Omit<ProductImportRow, 'row'>> = {
  sku: 'sku',
  'codigo de barras': 'barcode',
  barras: 'barcode',
  nombre: 'name',
  descripcion: 'description',
  categoria: 'categoryName',
  marca: 'brand',
  unidad: 'unit',
  'unidad de medida': 'unit',
  costo: 'cost',
  'precio de venta': 'salePrice',
  venta: 'salePrice',
  'stock minimo': 'minStock',
  minimo: 'minStock',
  activo: 'isActive',
};

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object' && 'richText' in value) {
    return value.richText.map((part) => part.text).join('').trim();
  }
  if (typeof value === 'object' && 'text' in value && value.text != null) return String(value.text).trim();
  if (typeof value === 'object' && 'result' in value && value.result != null) return cellText(value.result);
  return String(value).trim();
}

function parseAmount(raw: string, label: string) {
  const text = raw.trim().replace(/[$\s]/g, '');
  if (!text) return 0;
  let normalized = text;
  if (text.includes(',') && text.includes('.')) {
    normalized =
      text.lastIndexOf(',') > text.lastIndexOf('.')
        ? text.replace(/\./g, '').replace(',', '.')
        : text.replace(/,/g, '');
  } else if (text.includes(',')) {
    normalized = text.replace(',', '.');
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) throw new Error(`${label} no es un número (${raw})`);
  return amount;
}

function parseActive(raw: string) {
  const value = normalizeHeader(raw);
  if (!value) return true;
  if (['si', 'yes', '1', 'true', 'activo', 'x'].includes(value)) return true;
  if (['no', '0', 'false', 'inactivo'].includes(value)) return false;
  throw new Error(`Activo debe ser Sí o No (se leyó "${raw}")`);
}

export async function downloadProductTemplate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Productos');
  sheet.addRow([...HEADERS]);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  [18, 22, 32, 36, 20, 18, 12, 12, 16, 14, 12].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  const help = workbook.addWorksheet('Instrucciones');
  help.getColumn(1).width = 110;
  [
    'Llena la hoja Productos desde la fila 2. No cambies los títulos de la fila 1.',
    'SKU y Nombre son obligatorios. Si el SKU ya existe, el producto se actualiza.',
    'La carga no modifica existencias. El stock se mueve desde Existencias o Entregas.',
    'Al cargar el archivo se pide tu contraseña, porque los SKU que ya existen se reemplazan.',
    'Categoría: si no existe, se crea. Unidad vacía se guarda como pza.',
    'Activo: Sí o No. Vacío se toma como Sí.',
    'Costo, Precio de venta y Stock mínimo aceptan 0. No uses números negativos.',
  ].forEach((line) => help.addRow([line]));

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantilla-productos-inventario.xlsx';
  link.click();
  URL.revokeObjectURL(url);
}

export async function parseProductWorkbook(file: File): Promise<{
  rows: ProductImportRow[];
  errors: { row: number; message: string }[];
}> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.getWorksheet('Productos') || workbook.worksheets[0];
  if (!sheet) throw new Error('El archivo no tiene hojas');

  const columns = new Map<number, keyof Omit<ProductImportRow, 'row'>>();
  sheet.getRow(1).eachCell((cell, col) => {
    const field = HEADER_FIELDS[normalizeHeader(cellText(cell.value))];
    if (field) columns.set(col, field);
  });
  if (![...columns.values()].includes('sku') || ![...columns.values()].includes('name')) {
    throw new Error('Usa la plantilla: la primera fila debe incluir SKU y Nombre');
  }

  const rows: ProductImportRow[] = [];
  const errors: { row: number; message: string }[] = [];
  sheet.eachRow((excelRow, rowNumber) => {
    if (rowNumber === 1) return;
    try {
      const values: Partial<Record<keyof Omit<ProductImportRow, 'row'>, string>> = {};
      columns.forEach((field, col) => {
        values[field] = cellText(excelRow.getCell(col).value);
      });
      if (!values.sku && !values.name && !values.barcode) return;
      rows.push({
        row: rowNumber,
        sku: values.sku || '',
        barcode: values.barcode || '',
        name: values.name || '',
        description: values.description || '',
        categoryName: values.categoryName || '',
        brand: values.brand || '',
        unit: values.unit || 'pza',
        cost: parseAmount(values.cost || '', 'Costo'),
        salePrice: parseAmount(values.salePrice || '', 'Precio de venta'),
        minStock: parseAmount(values.minStock || '', 'Stock mínimo'),
        isActive: parseActive(values.isActive || ''),
      });
    } catch (err) {
      errors.push({
        row: rowNumber,
        message: err instanceof Error ? err.message : 'No se pudo leer la fila',
      });
    }
  });
  return { rows, errors };
}
