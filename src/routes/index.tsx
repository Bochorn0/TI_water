import { Routes, Route } from 'react-router-dom';
import { HomePage } from 'src/pages/home';
import { AboutPage } from 'src/pages/about';
import { PurificadoresPage } from 'src/pages/purificadores';
import { PublicCatalogPage } from 'src/pages/catalogo';
import { ContactPage } from 'src/pages/contact';
import { CotizacionesPage } from 'src/pages/quotes';
import { LoginPage } from 'src/pages/auth/login-page';
import { TiwaterCatalogAdminPage } from 'src/pages/admin/tiwater-catalog-page';
import { TiwaterCatalogProductAdminPage } from 'src/pages/admin/tiwater-catalog-product-page';
import { AdminUsersPage } from 'src/pages/admin/admin-users-page';
import { AdminRolesPage } from 'src/pages/admin/admin-roles-page';
import { AdminSettingsPage } from 'src/pages/admin/admin-settings-page';
import { TiwaterQuotesAdminPage } from 'src/pages/admin/tiwater-quotes-page';
import { TiwaterSecretLinksPage } from 'src/pages/admin/tiwater-secret-links-page';
import { SecretLinkPage } from 'src/pages/share/secret-link-page';
import { ProtectedAdminRoute } from 'src/components/auth/protected-route';
import { AdminLayout } from 'src/components/admin/admin-layout';
import { AdminDashboardPage } from 'src/pages/admin/admin-dashboard-page';
import { CatalogRouteGuard } from 'src/components/admin/catalog-route-guard';
import { UsersRouteGuard } from 'src/components/admin/users-route-guard';
import { QuotesRouteGuard } from 'src/components/admin/quotes-route-guard';
import { SecretLinksRouteGuard } from 'src/components/admin/secret-links-route-guard';
import { AttendanceRouteGuard } from 'src/components/admin/attendance-route-guard';
import { InventoryRouteGuard } from 'src/components/admin/inventory-route-guard';
import { AttendancePage } from 'src/pages/admin/attendance-page';
import { InventorySectionLayout } from 'src/pages/admin/inventory/inventory-section-layout';
import { InventoryStockPage } from 'src/pages/admin/inventory/inventory-stock-page';
import { InventoryProductsPage } from 'src/pages/admin/inventory/inventory-products-page';
import { InventoryWarehousesPage } from 'src/pages/admin/inventory/inventory-warehouses-page';
import { InventoryMovementsPage } from 'src/pages/admin/inventory/inventory-movements-page';
import { InventoryDeliveriesPage } from 'src/pages/admin/inventory/inventory-deliveries-page';
import { TejabanShell } from 'src/tejaban/tejaban-module';
import { TejabanRouteChildren } from '@tejaban/routes';

export function Router() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/purificadores" element={<PurificadoresPage />} />
      <Route path="/catalogo" element={<PublicCatalogPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/cotizaciones" element={<CotizacionesPage />} />
      <Route path="/e/:slug" element={<SecretLinkPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/el-tejaban" element={<TejabanShell />}>
        {TejabanRouteChildren()}
      </Route>

      <Route
        path="/admin"
        element={
          <ProtectedAdminRoute>
            <AdminLayout />
          </ProtectedAdminRoute>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route
          path="catalogo"
          element={
            <CatalogRouteGuard>
              <TiwaterCatalogAdminPage />
            </CatalogRouteGuard>
          }
        />
        <Route
          path="catalogo/:id"
          element={
            <CatalogRouteGuard>
              <TiwaterCatalogProductAdminPage />
            </CatalogRouteGuard>
          }
        />
        <Route
          path="inventario"
          element={
            <InventoryRouteGuard>
              <InventorySectionLayout />
            </InventoryRouteGuard>
          }
        >
          <Route index element={<InventoryStockPage />} />
          <Route path="productos" element={<InventoryProductsPage />} />
          <Route path="almacenes" element={<InventoryWarehousesPage />} />
          <Route path="entregas" element={<InventoryDeliveriesPage />} />
          <Route path="movimientos" element={<InventoryMovementsPage />} />
        </Route>
        <Route
          path="cotizaciones"
          element={
            <QuotesRouteGuard>
              <TiwaterQuotesAdminPage />
            </QuotesRouteGuard>
          }
        />
        <Route
          path="enlaces"
          element={
            <SecretLinksRouteGuard>
              <TiwaterSecretLinksPage />
            </SecretLinksRouteGuard>
          }
        />
        <Route
          path="asistencia"
          element={
            <AttendanceRouteGuard>
              <AttendancePage />
            </AttendanceRouteGuard>
          }
        />
        <Route
          path="usuarios"
          element={
            <UsersRouteGuard>
              <AdminUsersPage />
            </UsersRouteGuard>
          }
        />
        <Route
          path="roles"
          element={
            <UsersRouteGuard>
              <AdminRolesPage />
            </UsersRouteGuard>
          }
        />
        <Route path="ajustes" element={<AdminSettingsPage />} />
      </Route>
    </Routes>
  );
}
