import { listPeople, listPunches } from '../services/hikvision-team.service.js';

function sendError(res, error) {
  const status = error.status || 500;
  if (status === 500) console.error('Attendance error:', error);
  res.status(status).json({ message: error.message || 'No se pudo leer la asistencia' });
}

export const getPunches = async (req, res) => {
  try {
    res.json(await listPunches({
      date: req.query.date,
      from: req.query.from,
      to: req.query.to,
    }));
  } catch (error) {
    sendError(res, error);
  }
};

export const getPeople = async (_req, res) => {
  try {
    res.json(await listPeople());
  } catch (error) {
    sendError(res, error);
  }
};
