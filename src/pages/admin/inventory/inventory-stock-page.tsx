import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { inventoryService } from 'src/services/inventory.service';
import type { InventoryStockResponse, InventoryStockRow, InventoryWarehouse } from 'src/types/inventory.types';
import { getApiErrorMessage } from 'src/utils/api-error';
import { formatMoney, formatQty } from './inventory-format';

export function InventoryStockPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<InventoryStockRow[]>([]);
  const [summary, setSummary] = useState<InventoryStockResponse['summary'] | null>(null);
  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [lowOnly, setLowOnly] = useState(false);
  const [adjustRow, setAdjustRow] = useState<InventoryStockRow | null>(null);
  const [transferRow, setTransferRow] = useState<InventoryStockRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [stock, wh] = await Promise.all([
        inventoryService.listStock({ warehouseId, lowOnly }),
        inventoryService.listWarehouses(false),
      ]);
      setRows(stock.rows);
      setSummary(stock.summary);
      setWarehouses(wh.warehouses);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo cargar el inventario'));
    } finally {
      setLoading(false);
    }
  }, [lowOnly, warehouseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: AdminColumnDef<InventoryStockRow>[] = [
    { id: 'sku', header: 'SKU', cell: (row) => row.sku },
    { id: 'name', header: 'Producto', cell: (row) => row.name },
    {
      id: 'warehouse',
      header: 'Almacén',
      cell: (row) => `${row.warehouseCode} · ${row.warehouseName}`,
    },
    {
      id: 'qty',
      header: 'Existencia',
      align: 'right',
      cell: (row) => `${formatQty(row.quantity)} ${row.unit}`,
    },
    {
      id: 'total',
      header: 'Total',
      align: 'right',
      cell: (row) => formatQty(row.totalQuantity),
    },
    {
      id: 'min',
      header: 'Mínimo',
      align: 'right',
      cell: (row) => formatQty(row.minStock),
    },
    {
      id: 'status',
      header: 'Estado',
      cell: (row) =>
        row.lowStock ? (
          <Chip size="small" color="warning" label="Bajo" />
        ) : (
          <Chip size="small" color="success" variant="outlined" label="OK" />
        ),
    },
  ];

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <SummaryCard label="Productos" value={summary ? String(summary.products) : '—'} />
        <SummaryCard label="Bajo mínimo" value={summary ? String(summary.lowStockProducts) : '—'} warn />
        <SummaryCard label="Valor a costo" value={summary ? formatMoney(summary.valueAtCost) : '—'} />
        <SummaryCard label="Valor a venta" value={summary ? formatMoney(summary.valueAtSale) : '—'} />
      </Grid>

      {summary?.warehouses === 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Crea un almacén para empezar a registrar existencias.
        </Alert>
      )}

      <AdminDataTable
        rows={rows}
        rowId={(row) => `${row.productId}-${row.warehouseId}`}
        columns={columns}
        loading={loading}
        enableSelection={false}
        searchPlaceholder="Buscar por SKU, nombre, código de barras o almacén…"
        getRowSearchText={(row) =>
          [row.sku, row.name, row.barcode, row.brand, row.warehouseCode, row.warehouseName, row.categoryName]
            .filter(Boolean)
            .join(' ')
        }
        emptyMessage="No hay existencias para este filtro"
        toolbarExtras={
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField
              select
              size="small"
              label="Almacén"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value === '' ? '' : Number(e.target.value))}
              InputLabelProps={{ shrink: true }}
              SelectProps={{ displayEmpty: true }}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="">Todos</MenuItem>
              {warehouses.map((wh) => (
                <MenuItem key={wh.id} value={wh.id}>
                  {wh.code} · {wh.name}
                </MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              control={<Switch size="small" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />}
              label="Solo bajo mínimo"
            />
          </Stack>
        }
        renderActions={(row) => (
          <>
            <Tooltip title="Ajustar existencia">
              <IconButton size="small" color="primary" onClick={() => setAdjustRow(row)} aria-label="ajustar">
                <TuneIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={warehouses.length < 2 ? 'Necesitas otro almacén para traspasar' : 'Traspasar'}>
              <span>
                <IconButton
                  size="small"
                  onClick={() => setTransferRow(row)}
                  disabled={warehouses.length < 2 || row.quantity <= 0}
                  aria-label="traspasar"
                >
                  <SwapHorizIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
      />

      <AdjustDialog row={adjustRow} onClose={() => setAdjustRow(null)} onSaved={() => void load()} />
      <TransferDialog
        row={transferRow}
        warehouses={warehouses}
        onClose={() => setTransferRow(null)}
        onSaved={() => void load()}
      />
    </Box>
  );
}

function SummaryCard({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <Grid item xs={12} sm={6} lg={3}>
      <Card
        elevation={0}
        sx={{
          borderRadius: 3,
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: '0 4px 24px rgba(15, 23, 42, 0.06)',
          height: '100%',
        }}
      >
        <CardContent sx={{ p: 2.5 }}>
          <Typography variant="subtitle2" color="text.secondary" fontWeight={600}>
            {label}
          </Typography>
          <Typography variant="h5" fontWeight={800} sx={{ mt: 1, color: warn ? 'warning.dark' : 'text.primary' }}>
            {value}
          </Typography>
        </CardContent>
      </Card>
    </Grid>
  );
}

function AdjustDialog({
  row,
  onClose,
  onSaved,
}: {
  row: InventoryStockRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!row) return;
    setQuantity(String(row.quantity));
    setUnitCost('');
    setNotes('');
  }, [row]);

  const nextQty = Number(quantity);
  const increasing = row != null && Number.isFinite(nextQty) && nextQty > row.quantity;

  const save = async () => {
    if (!row) return;
    setSaving(true);
    try {
      const result = await inventoryService.adjustStock({
        productId: row.productId,
        warehouseId: row.warehouseId,
        quantity: nextQty,
        unitCost: increasing && unitCost !== '' ? Number(unitCost) : null,
        notes,
      });
      toast.success(`Movimiento ${result.document.folio} registrado`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo registrar el movimiento'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(row)} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Ajustar existencia</DialogTitle>
      <DialogContent dividers>
        {row && (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {row.sku} · {row.name}
              <br />
              {row.warehouseCode} · {row.warehouseName}. Disponible: {formatQty(row.quantity)} {row.unit}.
            </Typography>
            <TextField
              label="Existencia resultante"
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputProps={{ min: 0, step: '0.001' }}
              helperText="Se registra solo la diferencia, como entrada o salida."
              fullWidth
              autoFocus
            />
            {increasing && (
              <TextField
                label="Costo unitario de la entrada"
                type="number"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                inputProps={{ min: 0, step: '0.01' }}
                helperText="Opcional. Si lo dejas vacío, la entrada conserva el costo promedio actual."
                fullWidth
              />
            )}
            <TextField
              label="Notas"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              fullWidth
              multiline
              minRows={2}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          onClick={() => void save()}
          disabled={saving || quantity.trim() === '' || !Number.isFinite(nextQty) || nextQty < 0}
        >
          Registrar movimiento
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function TransferDialog({
  row,
  warehouses,
  onClose,
  onSaved,
}: {
  row: InventoryStockRow | null;
  warehouses: InventoryWarehouse[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [toWarehouseId, setToWarehouseId] = useState<number | ''>('');
  const [quantity, setQuantity] = useState('');
  const [deliveredBy, setDeliveredBy] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!row) return;
    setToWarehouseId('');
    setQuantity(String(row.quantity));
    setDeliveredBy('');
    setReceivedBy('');
    setNotes('');
  }, [row]);

  const destinations = warehouses.filter((wh) => wh.id !== row?.warehouseId);
  const qty = Number(quantity);

  const save = async () => {
    if (!row || !toWarehouseId) return;
    setSaving(true);
    try {
      const result = await inventoryService.transferStock({
        productId: row.productId,
        fromWarehouseId: row.warehouseId,
        toWarehouseId,
        quantity: qty,
        deliveredBy,
        receivedBy,
        notes,
      });
      toast.success(`Traspaso ${result.document.folio} registrado`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo traspasar'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(row)} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Traspaso entre almacenes</DialogTitle>
      <DialogContent dividers>
        {row && (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {row.sku} · {row.name}. Origen: {row.warehouseName}. Disponible: {formatQty(row.quantity)} {row.unit}.
            </Typography>
            <TextField
              select
              label="Almacén destino"
              value={toWarehouseId}
              onChange={(e) => setToWarehouseId(Number(e.target.value))}
              fullWidth
            >
              {destinations.map((wh) => (
                <MenuItem key={wh.id} value={wh.id}>
                  {wh.code} · {wh.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Cantidad"
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputProps={{ min: 0.001, step: '0.001', max: row.quantity }}
              fullWidth
            />
            <TextField label="Entrega" value={deliveredBy} onChange={(e) => setDeliveredBy(e.target.value)} fullWidth />
            <TextField label="Recibe" value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} fullWidth />
            <TextField label="Notas" value={notes} onChange={(e) => setNotes(e.target.value)} fullWidth multiline minRows={2} />
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          onClick={() => void save()}
          disabled={saving || !toWarehouseId || !(qty > 0) || (row != null && qty > row.quantity)}
        >
          Confirmar traspaso
        </Button>
      </DialogActions>
    </Dialog>
  );
}
