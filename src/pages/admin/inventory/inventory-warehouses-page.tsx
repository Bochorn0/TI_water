import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { inventoryService } from 'src/services/inventory.service';
import type { InventoryWarehouse } from 'src/types/inventory.types';
import { getApiErrorMessage } from 'src/utils/api-error';

type WarehouseForm = {
  code: string;
  name: string;
  address: string;
  isActive: boolean;
};

const emptyForm = (): WarehouseForm => ({ code: '', name: '', address: '', isActive: true });

export function InventoryWarehousesPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<InventoryWarehouse[]>([]);
  const [includeInactive, setIncludeInactive] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryWarehouse | null>(null);
  const [form, setForm] = useState<WarehouseForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await inventoryService.listWarehouses(includeInactive);
      setRows(res.warehouses);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudieron cargar los almacenes'));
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
    setOpen(true);
  };

  const openEdit = (row: InventoryWarehouse) => {
    setEditing(row);
    setForm({
      code: row.code,
      name: row.name,
      address: row.address || '',
      isActive: row.isActive,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error('Código y nombre son obligatorios');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await inventoryService.updateWarehouse(editing.id, form);
        toast.success('Almacén actualizado');
      } else {
        await inventoryService.createWarehouse(form);
        toast.success('Almacén creado');
      }
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar el almacén'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: InventoryWarehouse) => {
    if (!window.confirm(`¿Eliminar ${row.name}? Si ya tiene movimientos, desactívalo.`)) return;
    try {
      await inventoryService.deleteWarehouse(row.id);
      toast.success('Almacén eliminado');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo eliminar'));
    }
  };

  const columns: AdminColumnDef<InventoryWarehouse>[] = [
    { id: 'code', header: 'Código', cell: (row) => row.code },
    { id: 'name', header: 'Nombre', cell: (row) => row.name },
    { id: 'address', header: 'Dirección', cell: (row) => row.address || '—' },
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
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          Nuevo almacén
        </Button>
      </Box>
      <AdminDataTable
        rows={rows}
        rowId={(row) => row.id}
        columns={columns}
        loading={loading}
        enableSelection={false}
        searchPlaceholder="Buscar por código, nombre o dirección…"
        getRowSearchText={(row) => [row.code, row.name, row.address].filter(Boolean).join(' ')}
        emptyMessage="No hay almacenes"
        toolbarExtras={
          <FormControlLabel
            control={
              <Switch size="small" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
            }
            label="Incluir inactivos"
          />
        }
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

      <Dialog open={open} onClose={saving ? undefined : () => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{editing ? 'Editar almacén' : 'Nuevo almacén'}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Código" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            <TextField label="Nombre" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <TextField
              label="Dirección"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              multiline
              minRows={2}
            />
            <FormControlLabel
              control={
                <Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              }
              label="Activo"
            />
          </Stack>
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
