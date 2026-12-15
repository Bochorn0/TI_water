import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { inventoryService } from 'src/services/inventory.service';
import type { InventoryCategory, InventoryProduct } from 'src/types/inventory.types';
import { getApiErrorMessage } from 'src/utils/api-error';
import { UNIT_OPTIONS, formatMoney, formatQty } from './inventory-format';
import { downloadProductTemplate, parseProductWorkbook, type ProductImportRow } from './inventory-excel';

type ProductForm = {
  sku: string;
  barcode: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  brand: string;
  unit: string;
  cost: string;
  salePrice: string;
  minStock: string;
  isActive: boolean;
};

const emptyForm = (): ProductForm => ({
  sku: '',
  barcode: '',
  name: '',
  description: '',
  categoryId: '',
  categoryName: '',
  brand: '',
  unit: 'pza',
  cost: '',
  salePrice: '',
  minStock: '0',
  isActive: true,
});

export function InventoryProductsPage() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<InventoryProduct | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [useNewCategory, setUseNewCategory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<{ row: number; message: string }[] | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    rows: ProductImportRow[];
    parseErrors: { row: number; message: string }[];
  } | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importPreview, setImportPreview] = useState<{ created: number; updated: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importToken = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [productRes, categoryRes] = await Promise.all([
        inventoryService.listProducts({ includeInactive }),
        inventoryService.listCategories(),
      ]);
      setProducts(productRes.products);
      setCategories(categoryRes.categories);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudieron cargar los productos'));
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setUseNewCategory(false);
    setOpen(true);
  };

  const openEdit = (product: InventoryProduct) => {
    setEditing(product);
    setUseNewCategory(false);
    setForm({
      sku: product.sku,
      barcode: product.barcode || '',
      name: product.name,
      description: product.description || '',
      categoryId: product.categoryId ? String(product.categoryId) : '',
      categoryName: '',
      brand: product.brand || '',
      unit: product.unit || 'pza',
      cost: String(product.cost ?? 0),
      salePrice: String(product.salePrice ?? 0),
      minStock: String(product.minStock ?? 0),
      isActive: product.isActive,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.sku.trim() || !form.name.trim()) {
      toast.error('SKU y nombre son obligatorios');
      return;
    }
    setSaving(true);
    const payload = {
      sku: form.sku,
      barcode: form.barcode,
      name: form.name,
      description: form.description,
      brand: form.brand,
      unit: form.unit || 'pza',
      cost: Number(form.cost || 0),
      salePrice: Number(form.salePrice || 0),
      minStock: Number(form.minStock || 0),
      isActive: form.isActive,
      categoryId: useNewCategory ? null : form.categoryId ? Number(form.categoryId) : null,
      categoryName: useNewCategory ? form.categoryName : '',
    };
    try {
      if (editing) {
        await inventoryService.updateProduct(editing.id, payload);
        toast.success('Producto actualizado');
      } else {
        await inventoryService.createProduct(payload);
        toast.success('Producto creado');
      }
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar el producto'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (product: InventoryProduct) => {
    if (!window.confirm(`¿Eliminar ${product.sku}? Si ya tiene movimientos, desactívalo.`)) return;
    try {
      await inventoryService.deleteProduct(product.id);
      toast.success('Producto eliminado');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo eliminar'));
    }
  };

  const closeImport = () => {
    if (importing) return;
    importToken.current += 1;
    setPendingImport(null);
    setImportPassword('');
    setImportPreview(null);
  };

  const prepareImport = async (file: File) => {
    setImporting(true);
    const token = importToken.current + 1;
    importToken.current = token;
    try {
      const parsed = await parseProductWorkbook(file);
      if (importToken.current !== token) return;
      if (parsed.rows.length === 0) {
        if (parsed.errors.length) setImportErrors(parsed.errors);
        toast.error(parsed.errors.length ? 'Ninguna fila se pudo leer' : 'El archivo no tiene productos');
        return;
      }
      setImportPassword('');
      setImportPreview(null);
      setPendingImport({ rows: parsed.rows, parseErrors: parsed.errors });
      const preview = await inventoryService.previewImport(parsed.rows);
      if (importToken.current !== token) return;
      setImportPreview({ created: preview.created, updated: preview.updated });
    } catch (err) {
      if (importToken.current !== token) return;
      const parsed = err instanceof Error && !('response' in err) ? err.message : '';
      toast.error(parsed || getApiErrorMessage(err, 'No se pudo leer el Excel'));
      setPendingImport(null);
    } finally {
      if (importToken.current === token) setImporting(false);
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    if (!importPassword.trim()) {
      toast.error('Escribe tu contraseña para confirmar la carga');
      return;
    }
    setImporting(true);
    try {
      const result = await inventoryService.importProducts(pendingImport.rows, importPassword);
      const errors = [...pendingImport.parseErrors, ...result.errors];
      const summary = `${result.created} creados, ${result.updated} reemplazados`;
      setPendingImport(null);
      setImportPassword('');
      setImportPreview(null);
      if (errors.length) {
        setImportErrors(errors);
        toast.warning(`${summary}. ${errors.length} fila(s) no se guardaron.`);
      } else {
        toast.success(summary);
      }
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo cargar el Excel'));
    } finally {
      setImporting(false);
    }
  };

  const setActive = async (rows: InventoryProduct[], isActive: boolean) => {
    try {
      await Promise.all(rows.map((row) => inventoryService.updateProduct(row.id, { isActive })));
      toast.success(isActive ? 'Productos activados' : 'Productos desactivados');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo actualizar'));
    }
  };

  const columns: AdminColumnDef<InventoryProduct>[] = [
    { id: 'sku', header: 'SKU', cell: (row) => row.sku },
    { id: 'barcode', header: 'Barras', cell: (row) => row.barcode || '—' },
    { id: 'name', header: 'Nombre', cell: (row) => row.name },
    { id: 'category', header: 'Categoría', cell: (row) => row.categoryName || '—' },
    { id: 'brand', header: 'Marca', cell: (row) => row.brand || '—' },
    { id: 'unit', header: 'Unidad', cell: (row) => row.unit },
    { id: 'cost', header: 'Costo prom.', align: 'right', cell: (row) => formatMoney(row.avgCost) },
    { id: 'sale', header: 'Venta', align: 'right', cell: (row) => formatMoney(row.salePrice) },
    { id: 'min', header: 'Mínimo', align: 'right', cell: (row) => formatQty(row.minStock) },
    { id: 'stock', header: 'Existencia', align: 'right', cell: (row) => formatQty(row.totalQuantity) },
    {
      id: 'status',
      header: 'Estado',
      cell: (row) => (
        <Chip size="small" label={row.isActive ? 'Activo' : 'Inactivo'} color={row.isActive ? 'success' : 'default'} />
      ),
    },
  ];

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void prepareImport(file);
          }}
        />
        <Button
          variant="outlined"
          startIcon={<FileDownloadOutlinedIcon />}
          onClick={() => void downloadProductTemplate()}
          disabled={importing}
        >
          Descargar plantilla
        </Button>
        <Button
          variant="outlined"
          startIcon={<UploadFileOutlinedIcon />}
          onClick={() => fileRef.current?.click()}
          disabled={importing}
        >
          Cargar Excel
        </Button>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate} disabled={importing}>
          Nuevo producto
        </Button>
      </Box>
      <AdminDataTable
        rows={products}
        rowId={(row) => row.id}
        columns={columns}
        loading={loading}
        searchPlaceholder="Buscar por SKU, barras, nombre, marca o categoría…"
        getRowSearchText={(row) =>
          [row.sku, row.barcode, row.name, row.brand, row.categoryName, row.description].filter(Boolean).join(' ')
        }
        emptyMessage="No hay productos de inventario"
        toolbarExtras={
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
              />
            }
            label="Incluir inactivos"
          />
        }
        bulkActions={[
          {
            key: 'activate',
            label: 'Activar seleccionados',
            color: 'success',
            onExecute: (rows) => setActive(rows, true),
          },
          {
            key: 'deactivate',
            label: 'Desactivar seleccionados',
            color: 'warning',
            variant: 'outlined',
            onExecute: (rows) => setActive(rows, false),
          },
        ]}
        renderActions={(row) => (
          <>
            <IconButton size="small" color="primary" onClick={() => openEdit(row)} aria-label="editar">
              <EditIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" color="error" onClick={() => void remove(row)} aria-label="eliminar">
              <DeleteIcon fontSize="small" />
            </IconButton>
          </>
        )}
      />

      <Dialog open={Boolean(pendingImport)} onClose={closeImport} fullWidth maxWidth="sm">
        <DialogTitle>Confirmar carga</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Los productos cuyo SKU ya existe se reemplazan: nombre, código, precios, categoría y marca. Las
            existencias no cambian.
          </Typography>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {importPreview
              ? `${importPreview.created} nuevos y ${importPreview.updated} se reemplazan.`
              : 'Revisando el archivo…'}
            {pendingImport?.parseErrors.length
              ? ` ${pendingImport.parseErrors.length} fila(s) no se leyeron y no se aplicarán.`
              : ''}
          </Typography>
          <TextField
            label="Tu contraseña"
            type="password"
            value={importPassword}
            onChange={(event) => setImportPassword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void confirmImport();
              }
            }}
            autoComplete="current-password"
            autoFocus
            fullWidth
            helperText="La pide el sistema para confirmar que tú autorizas el reemplazo."
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeImport} disabled={importing}>
            Cancelar
          </Button>
          <Button variant="contained" onClick={() => void confirmImport()} disabled={importing || !importPreview}>
            Reemplazar productos
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(importErrors)} onClose={() => setImportErrors(null)} fullWidth maxWidth="sm">
        <DialogTitle>Filas no cargadas</DialogTitle>
        <DialogContent dividers>
          {importErrors?.map((error) => (
            <Typography key={`${error.row}-${error.message}`} variant="body2" sx={{ mb: 1 }}>
              Fila {error.row}: {error.message}
            </Typography>
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImportErrors(null)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={open} onClose={saving ? undefined : () => setOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing ? 'Editar producto' : 'Nuevo producto'}</DialogTitle>
        <DialogContent dividers>
          <Box
            sx={{
              pt: 1,
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 2,
            }}
          >
            <TextField label="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
            <TextField
              label="Código de barras"
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
            />
            <TextField
              label="Nombre"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              sx={{ gridColumn: { sm: '1 / -1' } }}
            />
            <TextField
              label="Descripción"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              multiline
              minRows={2}
              sx={{ gridColumn: { sm: '1 / -1' } }}
            />
            <TextField
              select
              label="Categoría"
              value={useNewCategory ? '__new__' : form.categoryId}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '__new__') {
                  setUseNewCategory(true);
                  setForm({ ...form, categoryId: '' });
                } else {
                  setUseNewCategory(false);
                  setForm({ ...form, categoryId: value, categoryName: '' });
                }
              }}
              InputLabelProps={{ shrink: true }}
              SelectProps={{ displayEmpty: true }}
            >
              <MenuItem value="">Sin categoría</MenuItem>
              {categories.map((category) => (
                <MenuItem key={category.id} value={String(category.id)}>
                  {category.name}
                </MenuItem>
              ))}
              <MenuItem value="__new__">Nueva categoría…</MenuItem>
            </TextField>
            {useNewCategory ? (
              <TextField
                label="Nombre de la categoría"
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
              />
            ) : (
              <TextField label="Marca" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            )}
            {useNewCategory && (
              <TextField
                label="Marca"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                sx={{ gridColumn: { sm: '1 / -1' } }}
              />
            )}
            <Autocomplete
              freeSolo
              options={UNIT_OPTIONS}
              inputValue={form.unit}
              onInputChange={(_, value) => setForm((prev) => ({ ...prev, unit: value }))}
              renderInput={(params) => <TextField {...params} label="Unidad de medida" />}
            />
            <TextField
              label="Stock mínimo"
              type="number"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
              inputProps={{ min: 0, step: '0.001' }}
              helperText="Contra la existencia total de todos los almacenes."
            />
            <TextField
              label="Costo"
              type="number"
              value={form.cost}
              onChange={(e) => setForm({ ...form, cost: e.target.value })}
              inputProps={{ min: 0, step: '0.01' }}
              helperText={
                editing && editing.totalQuantity > 0
                  ? `Costo promedio actual: ${formatMoney(editing.avgCost)}. El promedio cambia al registrar una entrada con costo.`
                  : 'Se usa como costo promedio mientras no haya existencias.'
              }
            />
            <TextField
              label="Precio de venta"
              type="number"
              value={form.salePrice}
              onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
              inputProps={{ min: 0, step: '0.01' }}
            />
            <FormControlLabel
              control={
                <Checkbox checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              }
              label="Activo"
            />
          </Box>
          {editing && (
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 2 }}>
              La existencia ({formatQty(editing.totalQuantity)} {editing.unit}) se modifica desde Existencias, no desde
              esta ficha.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="contained" onClick={() => void save()} disabled={saving}>
            Guardar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
