import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Box, Chip, MenuItem, Stack, TextField } from '@mui/material';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { inventoryService } from 'src/services/inventory.service';
import type { InventoryMovement, InventoryWarehouse } from 'src/types/inventory.types';
import { getApiErrorMessage } from 'src/utils/api-error';
import { formatMoney, formatQty, formatWhen, movementLabel } from './inventory-format';

export function InventoryMovementsPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<InventoryMovement[]>([]);
  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState<number | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [movements, wh] = await Promise.all([
        inventoryService.listMovements({
          warehouseId,
          from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        }),
        inventoryService.listWarehouses(true),
      ]);
      setRows(movements.movements);
      setWarehouses(wh.warehouses);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudieron cargar los movimientos'));
    } finally {
      setLoading(false);
    }
  }, [from, to, warehouseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: AdminColumnDef<InventoryMovement>[] = [
    { id: 'when', header: 'Fecha', cell: (row) => formatWhen(row.createdAt) },
    { id: 'folio', header: 'Folio', cell: (row) => row.folio },
    {
      id: 'type',
      header: 'Movimiento',
      cell: (row) => (
        <Chip
          size="small"
          label={movementLabel(row.reason, row.direction)}
          color={row.direction > 0 ? 'success' : 'default'}
          variant={row.direction > 0 ? 'filled' : 'outlined'}
        />
      ),
    },
    { id: 'sku', header: 'SKU', cell: (row) => row.sku },
    { id: 'product', header: 'Producto', cell: (row) => row.productName },
    { id: 'warehouse', header: 'Almacén', cell: (row) => row.warehouseName },
    {
      id: 'qty',
      header: 'Cantidad',
      align: 'right',
      cell: (row) => `${row.direction > 0 ? '+' : '−'}${formatQty(row.quantity)} ${row.unit}`,
    },
    { id: 'cost', header: 'Costo unit.', align: 'right', cell: (row) => formatMoney(row.unitCost) },
    { id: 'after', header: 'Existencia', align: 'right', cell: (row) => formatQty(row.stockAfter) },
    {
      id: 'user',
      header: 'Usuario',
      cell: (row) => row.userName || row.userEmail || '—',
    },
  ];

  return (
    <Box>
      <AdminDataTable
        rows={rows}
        rowId={(row) => row.id}
        columns={columns}
        loading={loading}
        enableSelection={false}
        searchPlaceholder="Buscar por folio, SKU, producto o usuario…"
        getRowSearchText={(row) =>
          [row.folio, row.sku, row.productName, row.warehouseName, row.userName, row.userEmail, row.notes, row.deliveredBy, row.receivedBy]
            .filter(Boolean)
            .join(' ')
        }
        emptyMessage="Aún no hay movimientos"
        toolbarExtras={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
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
                  {wh.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              type="date"
              label="Desde"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              size="small"
              type="date"
              label="Hasta"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Stack>
        }
      />
    </Box>
  );
}
