import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { inventoryService } from 'src/services/inventory.service';
import type {
  DeliveryStatus,
  InventoryDelivery,
  InventoryProduct,
  InventoryStockRow,
  InventoryWarehouse,
} from 'src/types/inventory.types';
import { getApiErrorMessage } from 'src/utils/api-error';
import { formatDay, formatQty, formatWhen } from './inventory-format';

const STATUS_LABEL: Record<DeliveryStatus, string> = {
  scheduled: 'Programada',
  partial: 'En entrega',
  delivered: 'Entregada',
  cancelled: 'Cancelada',
};

const STATUS_COLOR: Record<DeliveryStatus, 'info' | 'warning' | 'success' | 'default'> = {
  scheduled: 'info',
  partial: 'warning',
  delivered: 'success',
  cancelled: 'default',
};

const DEFAULT_RECEIVED_BY = 'David Cortez';

function todayInputValue() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

type DraftLine = {
  productId: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity: string;
  available: number;
};

function beep(ok: boolean) {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = ok ? 880 : 196;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => void ctx.close();
  } catch {
    /* el escaneo sigue aunque el navegador bloquee el audio */
  }
}

export function InventoryDeliveriesPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<InventoryDelivery[]>([]);
  const [statusFilter, setStatusFilter] = useState('open');
  const [creating, setCreating] = useState(false);
  const [openDelivery, setOpenDelivery] = useState<InventoryDelivery | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryService.listDeliveries();
      setRows(res.deliveries);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudieron cargar las entregas'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (row: InventoryDelivery) => {
    try {
      const res = await inventoryService.getDelivery(row.id);
      setOpenDelivery(res.delivery);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo abrir la entrega'));
    }
  };

  const columns: AdminColumnDef<InventoryDelivery>[] = [
    { id: 'folio', header: 'Folio', cell: (row) => row.folio },
    { id: 'when', header: 'Programada', cell: (row) => formatDay(row.scheduledFor) },
    { id: 'warehouse', header: 'Almacén', cell: (row) => row.warehouseName },
    { id: 'tech', header: 'Técnico', cell: (row) => row.technician },
    { id: 'receive', header: 'Recibe', cell: (row) => row.receivedBy || '—' },
    {
      id: 'progress',
      header: 'Escaneado',
      cell: (row) => `${formatQty(row.quantityScanned)} / ${formatQty(row.quantityTotal)}`,
    },
    {
      id: 'status',
      header: 'Estado',
      cell: (row) => <Chip size="small" color={STATUS_COLOR[row.status]} label={STATUS_LABEL[row.status]} />,
    },
  ];

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }} gap={2}>
        <Typography variant="body2" color="text.secondary">
          Arma el pedido. Cuando el técnico lo recoja, cada escaneo registra la salida. Al completar las piezas el
          pedido se cierra como entregado.
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)} sx={{ flexShrink: 0 }}>
          Nueva entrega
        </Button>
      </Stack>

      <AdminDataTable
        rows={rows}
        rowId={(row) => row.id}
        columns={columns}
        loading={loading}
        enableSelection={false}
        searchPlaceholder="Buscar por folio, técnico, almacén o quien recibe…"
        getRowSearchText={(row) =>
          [row.folio, row.technician, row.receivedBy, row.warehouseName, row.warehouseCode, row.notes]
            .filter(Boolean)
            .join(' ')
        }
        extraFilter={(row) => {
          if (statusFilter === 'open') return row.status === 'scheduled' || row.status === 'partial';
          if (!statusFilter) return true;
          return row.status === statusFilter;
        }}
        emptyMessage="No hay entregas para este filtro"
        toolbarExtras={
          <TextField
            select
            size="small"
            label="Estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="open">Abiertas</MenuItem>
            <MenuItem value="scheduled">Programadas</MenuItem>
            <MenuItem value="partial">En entrega</MenuItem>
            <MenuItem value="delivered">Entregadas</MenuItem>
            <MenuItem value="cancelled">Canceladas</MenuItem>
            <MenuItem value="">Todas</MenuItem>
          </TextField>
        }
        renderActions={(row) => (
          <Button size="small" onClick={() => void openDetail(row)}>
            {row.status === 'scheduled' || row.status === 'partial' ? 'Escanear' : 'Ver'}
          </Button>
        )}
      />

      <CreateDeliveryDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(delivery) => {
          setCreating(false);
          setOpenDelivery(delivery);
          void load();
        }}
      />

      <DeliveryDetailDialog
        delivery={openDelivery}
        onClose={() => setOpenDelivery(null)}
        onChanged={(delivery) => {
          setOpenDelivery(delivery);
          void load();
        }}
      />
    </Box>
  );
}

function CreateDeliveryDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (delivery: InventoryDelivery) => void;
}) {
  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [stock, setStock] = useState<InventoryStockRow[]>([]);
  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [technician, setTechnician] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const [selected, setSelected] = useState<InventoryProduct | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [scanCode, setScanCode] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setWarehouseId('');
    setScheduledFor(todayInputValue());
    setTechnician('');
    setReceivedBy(DEFAULT_RECEIVED_BY);
    setNotes('');
    setLines([]);
    setSelected(null);
    setQuantity('1');
    setScanCode('');
    void Promise.all([inventoryService.listWarehouses(false), inventoryService.listProducts()]).then(
      ([warehouseRes, productRes]) => {
        setWarehouses(warehouseRes.warehouses);
        setProducts(productRes.products);
        if (warehouseRes.warehouses.length === 1) setWarehouseId(warehouseRes.warehouses[0].id);
      },
    );
  }, [open]);

  useEffect(() => {
    if (!warehouseId) {
      setStock([]);
      return;
    }
    void inventoryService.listStock({ warehouseId }).then((res) => setStock(res.rows));
  }, [warehouseId]);

  const availableOf = (productId: number) => stock.find((row) => row.productId === productId)?.quantity ?? 0;

  const addLine = (product: InventoryProduct, addQty: number) => {
    if (!(addQty > 0)) return;
    const available = availableOf(product.id);
    const current = linesRef.current;
    const existing = current.find((line) => line.productId === product.id);
    const nextQty = (existing ? Number(existing.quantity) : 0) + addQty;
    if (nextQty > available) {
      toast.error(`${product.sku}: solo hay ${formatQty(available)} en el almacén`);
      beep(false);
      return;
    }
    const next = existing
      ? current.map((line) =>
          line.productId === product.id ? { ...line, quantity: String(nextQty), available } : line,
        )
      : [
          ...current,
          {
            productId: product.id,
            sku: product.sku,
            name: product.name,
            barcode: product.barcode || null,
            quantity: String(nextQty),
            available,
          },
        ];
    linesRef.current = next;
    setLines(next);
  };

  const addScanned = () => {
    const code = scanCode.trim();
    setScanCode('');
    if (!code) return;
    const product = products.find(
      (item) => item.barcode === code || item.sku.toLowerCase() === code.toLowerCase(),
    );
    if (!product) {
      toast.error(`No hay un producto con el código ${code}`);
      beep(false);
      return;
    }
    addLine(product, 1);
    beep(true);
  };

  const save = async () => {
    if (!warehouseId) {
      toast.error('Elige el almacén');
      return;
    }
    if (!technician.trim()) {
      toast.error('Indica el técnico que recoge la entrega');
      return;
    }
    if (lines.length === 0) {
      toast.error('Agrega al menos un producto');
      return;
    }
    setSaving(true);
    try {
      const res = await inventoryService.createDelivery({
        warehouseId,
        scheduledFor: scheduledFor || undefined,
        technician,
        receivedBy,
        notes,
        lines: lines.map((line) => ({ productId: line.productId, quantity: Number(line.quantity) })),
      });
      toast.success(`Entrega ${res.delivery.folio} programada`);
      onCreated(res.delivery);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo crear la entrega'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>Nueva entrega</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              select
              label="Almacén"
              value={warehouseId}
              onChange={(e) => {
                setWarehouseId(Number(e.target.value));
                setLines([]);
              }}
              fullWidth
              required
            >
              {warehouses.map((warehouse) => (
                <MenuItem key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} · {warehouse.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              label="Fecha programada"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Técnico que recoge"
              value={technician}
              onChange={(e) => setTechnician(e.target.value)}
              required
              fullWidth
            />
            <TextField label="Quien recibe" value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} fullWidth />
          </Stack>
          <TextField label="Notas" value={notes} onChange={(e) => setNotes(e.target.value)} fullWidth />

          <Typography variant="subtitle2">Productos del pedido</Typography>
          <TextField
            label="Agregar con escáner"
            value={scanCode}
            onChange={(e) => setScanCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addScanned();
              }
            }}
            placeholder="Escanea para sumar una pieza al pedido"
            helperText="Aquí el escáner solo arma el grupo. La salida de almacén ocurre al recoger la entrega."
            disabled={!warehouseId}
            fullWidth
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
            <Autocomplete
              options={products}
              value={selected}
              onChange={(_, value) => setSelected(value)}
              getOptionLabel={(product) => `${product.sku} · ${product.name}`}
              renderInput={(params) => <TextField {...params} label="Producto" />}
              sx={{ flex: 1 }}
              disabled={!warehouseId}
            />
            <TextField
              label="Cantidad"
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputProps={{ min: 0.001, step: '1' }}
              sx={{ width: { xs: '100%', sm: 120 } }}
            />
            <Button
              variant="outlined"
              disabled={!selected || !warehouseId}
              onClick={() => selected && addLine(selected, Number(quantity))}
            >
              Agregar
            </Button>
          </Stack>

          {lines.map((line) => (
            <Stack key={line.productId} direction="row" spacing={1} alignItems="center">
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2" fontWeight={600}>
                  {line.sku} · {line.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {line.barcode || 'Sin código'} · disponible {formatQty(line.available)}
                </Typography>
              </Box>
              <TextField
                size="small"
                type="number"
                value={line.quantity}
                onChange={(e) =>
                  setLines((current) =>
                    current.map((item) =>
                      item.productId === line.productId ? { ...item, quantity: e.target.value } : item,
                    ),
                  )
                }
                inputProps={{ min: 0.001, step: '1' }}
                sx={{ width: 100 }}
              />
              <IconButton
                aria-label="quitar producto"
                onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={saving}>
          Programar entrega
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DeliveryDetailDialog({
  delivery,
  onClose,
  onChanged,
}: {
  delivery: InventoryDelivery | null;
  onClose: () => void;
  onChanged: (delivery: InventoryDelivery) => void;
}) {
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const deliveryRef = useRef(delivery);
  deliveryRef.current = delivery;

  useEffect(() => {
    setCode('');
    setFeedback(null);
    queueRef.current = [];
  }, [delivery?.id]);

  useEffect(() => {
    if (!delivery || (delivery.status !== 'scheduled' && delivery.status !== 'partial')) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [delivery]);

  const pump = useCallback(async () => {
    if (busyRef.current) return;
    const next = queueRef.current.shift();
    const current = deliveryRef.current;
    if (!next || !current) return;
    busyRef.current = true;
    try {
      const result = await inventoryService.scanDelivery(current.id, next);
      deliveryRef.current = result.delivery;
      onChanged(result.delivery);
      setFeedback({
        ok: true,
        text: result.completed
          ? `${result.delivery.folio} cerrada y marcada como entregada.`
          : `${result.scanned.sku} salió. ${formatQty(result.scanned.quantityScanned)} de ${formatQty(result.scanned.quantity)}.`,
      });
      beep(true);
    } catch (err) {
      setFeedback({ ok: false, text: getApiErrorMessage(err, 'No se pudo registrar la salida') });
      beep(false);
    } finally {
      busyRef.current = false;
      inputRef.current?.focus();
      if (queueRef.current.length) void pump();
    }
  }, [onChanged]);

  const enqueue = (raw: string) => {
    const next = raw.trim();
    setCode('');
    if (!next) return;
    queueRef.current.push(next);
    void pump();
  };

  const cancel = async () => {
    if (!delivery) return;
    if (!window.confirm(`¿Cancelar ${delivery.folio}? Todavía no hay salidas registradas.`)) return;
    setCancelling(true);
    try {
      const res = await inventoryService.cancelDelivery(delivery.id);
      toast.success('Entrega cancelada');
      onChanged(res.delivery);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo cancelar'));
    } finally {
      setCancelling(false);
    }
  };

  const openForScan = delivery?.status === 'scheduled' || delivery?.status === 'partial';
  const lines = delivery?.lines || [];
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  const scanned = lines.reduce((sum, line) => sum + line.quantityScanned, 0);

  return (
    <Dialog
      open={Boolean(delivery)}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      TransitionProps={{ onEntered: () => inputRef.current?.focus() }}
    >
      <DialogTitle>{delivery ? delivery.folio : 'Entrega'}</DialogTitle>
      <DialogContent dividers>
        {delivery && (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Chip size="small" color={STATUS_COLOR[delivery.status]} label={STATUS_LABEL[delivery.status]} />
              <Typography variant="body2" color="text.secondary">
                {delivery.warehouseName} · {delivery.technician}
                {delivery.receivedBy ? ` → ${delivery.receivedBy}` : ''}
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Programada {formatDay(delivery.scheduledFor)}
              {delivery.deliveredAt ? ` · Entregada ${formatWhen(delivery.deliveredAt)}` : ''}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={total > 0 ? Math.min(100, (scanned / total) * 100) : 0}
            />
            <Typography variant="caption" color="text.secondary">
              {formatQty(scanned)} de {formatQty(total)} piezas
            </Typography>

            {openForScan && (
              <TextField
                inputRef={inputRef}
                autoFocus
                label="Escanear código"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    enqueue(code);
                  }
                }}
                placeholder="El lector envía el código y Enter"
                helperText="Cada lectura descuenta una pieza y marca la salida."
                fullWidth
              />
            )}

            {feedback && <Alert severity={feedback.ok ? 'success' : 'error'}>{feedback.text}</Alert>}
            {delivery.status === 'delivered' && (
              <Alert severity="success">Pedido cerrado. Las salidas quedaron en el historial de movimientos.</Alert>
            )}

            {lines.map((line) => {
              const done = line.quantityScanned >= line.quantity;
              return (
                <Stack key={line.id} direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="body2" fontWeight={600}>
                      {line.sku} · {line.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {line.barcode || 'Sin código de barras'}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    color={done ? 'success' : 'default'}
                    label={`${formatQty(line.quantityScanned)} / ${formatQty(line.quantity)} ${line.unit}`}
                  />
                </Stack>
              );
            })}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {delivery?.status === 'scheduled' && (
          <Button color="error" onClick={() => void cancel()} disabled={cancelling}>
            Cancelar entrega
          </Button>
        )}
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
