import { Helmet } from 'react-helmet-async';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Box, Tab, Tabs, Typography } from '@mui/material';
import { CONFIG } from 'src/config-global';

const TABS = [
  { label: 'Existencias', path: '/admin/inventario' },
  { label: 'Productos', path: '/admin/inventario/productos' },
  { label: 'Almacenes', path: '/admin/inventario/almacenes' },
  { label: 'Entregas', path: '/admin/inventario/entregas' },
  { label: 'Movimientos', path: '/admin/inventario/movimientos' },
];

function currentTab(pathname: string): string {
  const match = TABS.find((tab) => tab.path !== '/admin/inventario' && pathname.startsWith(tab.path));
  return match?.path ?? '/admin/inventario';
}

export function InventorySectionLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const value = currentTab(location.pathname);

  return (
    <Box>
      <Helmet>
        <title>Inventario — {CONFIG.appName}</title>
      </Helmet>
      <Typography variant="h4" fontWeight={700} sx={{ letterSpacing: '-0.02em' }}>
        Inventario
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
        Catálogo operativo, almacenes y existencias. Cada cambio de stock queda en un movimiento.
      </Typography>
      <Tabs
        value={value}
        onChange={(_, path: string) => navigate(path)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        {TABS.map((tab) => (
          <Tab key={tab.path} value={tab.path} label={tab.label} />
        ))}
      </Tabs>
      <Outlet />
    </Box>
  );
}
