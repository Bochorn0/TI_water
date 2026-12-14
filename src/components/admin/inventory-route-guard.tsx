import { Navigate } from 'react-router-dom';
import { useAuth } from 'src/auth/auth-context';
import { canManageInventory } from 'src/auth/permissions';

export function InventoryRouteGuard({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  if (!canManageInventory(user)) {
    return <Navigate to="/admin/ajustes" replace />;
  }
  return children;
}
