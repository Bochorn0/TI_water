import { Navigate } from 'react-router-dom';
import { useAuth } from 'src/auth/auth-context';
import { canViewAttendance } from 'src/auth/permissions';

export function AttendanceRouteGuard({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  if (!canViewAttendance(user)) {
    return <Navigate to="/admin/ajustes" replace />;
  }
  return children;
}
