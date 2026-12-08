import { Router } from 'express';
import { getPeople, getPunches } from '../controllers/attendance.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import RoleModel from '../models/postgres/role.model.js';

const router = Router();

async function requireAdmin(req, res, next) {
  try {
    const role = await RoleModel.findById(req.user.role);
    if (String(role?.name || '').toLowerCase() !== 'admin') {
      return res.status(403).json({ message: 'No tienes permiso para ver asistencia' });
    }
    return next();
  } catch (error) {
    console.error('Attendance auth error:', error);
    return res.status(500).json({ message: 'Server Error' });
  }
}

router.use(authenticate, requireAdmin);
router.get('/punches', getPunches);
router.get('/people', getPeople);

export default router;
