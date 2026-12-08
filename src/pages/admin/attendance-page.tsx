import { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { AdminDataTable, type AdminColumnDef } from 'src/components/admin/AdminDataTable';
import { v1Get } from 'src/api/v1-helpers';
import { getApiErrorMessage } from 'src/utils/api-error';

type Punch = {
  id: string;
  time: string;
  name: string;
  personCode: string;
  deviceName: string;
  accepted: boolean;
};

type PunchResponse = {
  from: string;
  to: string;
  total: number;
  punches: Punch[];
};

type PeriodId =
  | 'hoy'
  | 'semana'
  | 'semana-pasada'
  | 'quincena'
  | 'quincena-pasada'
  | 'mes'
  | 'mes-pasado'
  | 'personalizado';

type Range = { from: string; to: string };

type ShiftStatus = 'salio' | 'en-sitio' | 'sin-salida';

type ShiftRow = {
  id: string;
  day: string;
  dayLabel: string;
  personKey: string;
  name: string;
  personCode: string;
  turno: number;
  entrada: string;
  salida: string;
  minutes: number;
  hours: string;
  tiempo: string;
  status: ShiftStatus;
};

type SummaryRow = {
  id: string;
  name: string;
  personCode: string;
  days: number;
  shifts: number;
  openShifts: number;
  minutes: number;
  hours: string;
  tiempo: string;
};

type RecordRow = {
  id: string;
  sortTime: string;
  dayLabel: string;
  time: string;
  name: string;
  personCode: string;
  personKey: string;
  deviceName: string;
  accepted: boolean;
};

type ReportView = 'nomina' | 'registros';

const SAME_MARK_MINUTES = 15;
const MAX_DAYS = 62;

const PERIODS: { id: Exclude<PeriodId, 'personalizado'>; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'semana-pasada', label: 'Semana pasada' },
  { id: 'quincena', label: 'Quincena' },
  { id: 'quincena-pasada', label: 'Quincena anterior' },
  { id: 'mes', label: 'Este mes' },
  { id: 'mes-pasado', label: 'Mes anterior' },
];

const statusLabel: Record<ShiftStatus, { label: string; color: 'success' | 'warning' }> = {
  salio: { label: 'Salió', color: 'success' },
  'en-sitio': { label: 'En el sitio', color: 'warning' },
  'sin-salida': { label: 'Sin salida', color: 'warning' },
};

function hermosilloToday() {
  return new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function parseYmd(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

function formatYmd(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDays(iso: string, days: number) {
  const { y, m, d } = parseYmd(iso);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekday(iso: string) {
  const { y, m, d } = parseYmd(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function mondayOnOrBefore(iso: string) {
  const dow = weekday(iso);
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

function monthEnd(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function previousMonth(y: number, m: number) {
  return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
}

function periodRange(id: Exclude<PeriodId, 'personalizado'>, today = hermosilloToday()): Range {
  const { y, m, d } = parseYmd(today);
  if (id === 'hoy') return { from: today, to: today };
  if (id === 'semana') return { from: mondayOnOrBefore(today), to: today };
  if (id === 'semana-pasada') {
    const thisMonday = mondayOnOrBefore(today);
    return { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };
  }
  if (id === 'quincena') {
    return d <= 15
      ? { from: formatYmd(y, m, 1), to: today }
      : { from: formatYmd(y, m, 16), to: today };
  }
  if (id === 'quincena-pasada') {
    if (d <= 15) {
      const prev = previousMonth(y, m);
      return {
        from: formatYmd(prev.y, prev.m, 16),
        to: formatYmd(prev.y, prev.m, monthEnd(prev.y, prev.m)),
      };
    }
    return { from: formatYmd(y, m, 1), to: formatYmd(y, m, 15) };
  }
  if (id === 'mes') return { from: formatYmd(y, m, 1), to: today };
  const prev = previousMonth(y, m);
  return { from: formatYmd(prev.y, prev.m, 1), to: formatYmd(prev.y, prev.m, monthEnd(prev.y, prev.m)) };
}

function inclusiveDays(range: Range) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(range.from) || !/^\d{4}-\d{2}-\d{2}$/.test(range.to)) return 0;
  const span = Math.round(
    (Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000
  );
  return span + 1;
}

function displayDate(iso: string) {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function clockLabel(iso: string) {
  const match = String(iso).match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function clockLabelFull(iso: string) {
  const match = String(iso).match(/T(\d{2}:\d{2}:\d{2})/);
  return match ? match[1] : clockLabel(iso);
}

function personKeyOf(punch: Punch) {
  return punch.personCode || punch.name || punch.id;
}

function minutesOf(iso: string) {
  const match = String(iso).match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function dateOf(iso: string) {
  const match = String(iso).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function decimalHours(minutes: number) {
  return (Math.round((minutes / 60) * 100) / 100).toFixed(2);
}

function clockDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}:${String(rest).padStart(2, '0')}`;
}

function displayName(punches: Punch[]) {
  return punches.find((punch) => punch.name)?.name || 'Sin nombre';
}

function buildShifts(punches: Punch[]): ShiftRow[] {
  const today = hermosilloToday();
  const byPersonDay = new Map<string, Punch[]>();

  for (const punch of punches) {
    if (!punch.accepted) continue;
    const day = dateOf(punch.time);
    if (!day) continue;
    const personKey = personKeyOf(punch);
    const key = `${personKey}|${day}`;
    const group = byPersonDay.get(key) || [];
    group.push(punch);
    byPersonDay.set(key, group);
  }

  const rows: ShiftRow[] = [];

  for (const [key, group] of byPersonDay) {
    const [personKey, day] = key.split('|');
    const ordered = [...group].sort((a, b) => a.time.localeCompare(b.time));
    const marks: { minutes: number; label: string }[] = [];

    for (const punch of ordered) {
      const minutes = minutesOf(punch.time);
      if (minutes == null) continue;
      const current = marks[marks.length - 1];
      if (current && minutes >= current.minutes && minutes - current.minutes <= SAME_MARK_MINUTES) continue;
      marks.push({ minutes, label: clockLabel(punch.time) });
    }

    const name = displayName(ordered);
    const personCode = ordered.find((punch) => punch.personCode)?.personCode || '';

    for (let index = 0; index < marks.length; index += 2) {
      const entrada = marks[index];
      const salida = marks[index + 1];
      const open = !salida;
      const minutes = salida ? Math.max(0, salida.minutes - entrada.minutes) : 0;
      rows.push({
        id: `${personKey}-${day}-${index}`,
        day,
        dayLabel: displayDate(day),
        personKey,
        name,
        personCode,
        turno: index / 2 + 1,
        entrada: entrada.label,
        salida: salida?.label || '—',
        minutes,
        hours: minutes > 0 ? decimalHours(minutes) : '—',
        tiempo: minutes > 0 ? clockDuration(minutes) : '—',
        status: open ? (day === today ? 'en-sitio' : 'sin-salida') : 'salio',
      });
    }
  }

  return rows.sort(
    (a, b) => a.day.localeCompare(b.day) || a.entrada.localeCompare(b.entrada) || a.name.localeCompare(b.name, 'es')
  );
}

function buildSummary(shifts: ShiftRow[]): SummaryRow[] {
  const map = new Map<string, SummaryRow & { daySet: Set<string> }>();

  for (const shift of shifts) {
    const current = map.get(shift.personKey) || {
      id: shift.personKey,
      name: shift.name,
      personCode: shift.personCode,
      days: 0,
      shifts: 0,
      openShifts: 0,
      minutes: 0,
      hours: '0.00',
      tiempo: '0:00',
      daySet: new Set<string>(),
    };
    if (shift.name && shift.name !== 'Sin nombre') current.name = shift.name;
    if (shift.personCode) current.personCode = shift.personCode;
    current.daySet.add(shift.day);
    if (shift.status === 'salio') {
      current.shifts += 1;
      current.minutes += shift.minutes;
    } else {
      current.openShifts += 1;
    }
    map.set(shift.personKey, current);
  }

  return [...map.values()]
    .map((row) => ({
      id: row.id,
      name: row.name,
      personCode: row.personCode,
      days: row.daySet.size,
      shifts: row.shifts,
      openShifts: row.openShifts,
      minutes: row.minutes,
      hours: decimalHours(row.minutes),
      tiempo: clockDuration(row.minutes),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

function csvEscape(value: string | number) {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const body = rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const summaryColumns: AdminColumnDef<SummaryRow>[] = [
  { id: 'name', header: 'Persona', cell: (row) => row.name },
  { id: 'code', header: 'Número', cell: (row) => row.personCode || '—' },
  { id: 'days', header: 'Días', align: 'right', cell: (row) => row.days },
  { id: 'shifts', header: 'Turnos', align: 'right', cell: (row) => row.shifts },
  { id: 'hours', header: 'Horas', align: 'right', cell: (row) => row.hours },
  { id: 'tiempo', header: 'Tiempo', align: 'right', cell: (row) => row.tiempo },
  {
    id: 'open',
    header: 'Sin salida',
    align: 'right',
    cell: (row) =>
      row.openShifts > 0 ? (
        <Chip size="small" color="warning" label={row.openShifts} />
      ) : (
        '0'
      ),
  },
];

function buildRecords(punches: Punch[]): RecordRow[] {
  return punches
    .map((punch) => ({
      id: punch.id,
      sortTime: punch.time,
      dayLabel: displayDate(dateOf(punch.time)),
      time: clockLabelFull(punch.time),
      name: punch.name || 'Sin nombre',
      personCode: punch.personCode,
      personKey: personKeyOf(punch),
      deviceName: punch.deviceName || '—',
      accepted: punch.accepted,
    }))
    .sort((a, b) => b.sortTime.localeCompare(a.sortTime) || a.name.localeCompare(b.name, 'es'));
}

const detailColumns: AdminColumnDef<ShiftRow>[] = [
  { id: 'day', header: 'Fecha', cell: (row) => row.dayLabel },
  { id: 'name', header: 'Persona', cell: (row) => row.name },
  { id: 'code', header: 'Número', cell: (row) => row.personCode || '—' },
  { id: 'turno', header: 'Turno', align: 'right', cell: (row) => row.turno },
  { id: 'entrada', header: 'Entrada', cell: (row) => row.entrada },
  { id: 'salida', header: 'Salida', cell: (row) => row.salida },
  { id: 'hours', header: 'Horas', align: 'right', cell: (row) => row.hours },
  { id: 'tiempo', header: 'Tiempo', align: 'right', cell: (row) => row.tiempo },
  {
    id: 'status',
    header: 'Estado',
    cell: (row) => {
      const status = statusLabel[row.status];
      return <Chip size="small" color={status.color} label={status.label} />;
    },
  },
];

const recordColumns: AdminColumnDef<RecordRow>[] = [
  { id: 'day', header: 'Fecha', cell: (row) => row.dayLabel },
  { id: 'time', header: 'Hora', cell: (row) => row.time },
  { id: 'name', header: 'Persona', cell: (row) => row.name },
  { id: 'code', header: 'Número', cell: (row) => row.personCode || '—' },
  { id: 'device', header: 'Equipo', cell: (row) => row.deviceName },
  {
    id: 'result',
    header: 'Resultado',
    cell: (row) => (
      <Chip size="small" color={row.accepted ? 'success' : 'error'} label={row.accepted ? 'Aceptada' : 'Rechazada'} />
    ),
  },
];

export function AttendancePage() {
  const [period, setPeriod] = useState<PeriodId>('hoy');
  const [range, setRange] = useState<Range>(() => periodRange('hoy'));
  const [person, setPerson] = useState('todos');
  const [view, setView] = useState<ReportView>('nomina');
  const [punches, setPunches] = useState<Punch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (next: Range) => {
    if (inclusiveDays(next) <= 0) {
      setPunches([]);
      setError('Elige un periodo válido');
      setLoading(false);
      return;
    }
    if (next.from > next.to) {
      setPunches([]);
      setError('La fecha inicial tiene que ser anterior a la final');
      setLoading(false);
      return;
    }
    if (inclusiveDays(next) > MAX_DAYS) {
      setPunches([]);
      setError('El periodo no puede ser mayor a 62 días');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await v1Get<PunchResponse>('/attendance/punches', { from: next.from, to: next.to });
      setPunches(data.punches || []);
    } catch (err) {
      setPunches([]);
      setError(getApiErrorMessage(err, 'No se pudieron leer las marcaciones'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load]);

  const shifts = useMemo(() => buildShifts(punches), [punches]);
  const everyone = useMemo(() => buildSummary(shifts), [shifts]);
  const summary = useMemo(
    () => (person === 'todos' ? everyone : everyone.filter((row) => row.id === person)),
    [everyone, person]
  );
  const detail = useMemo(
    () => (person === 'todos' ? shifts : shifts.filter((row) => row.personKey === person)),
    [shifts, person]
  );
  const records = useMemo(() => {
    const rows = buildRecords(punches);
    return person === 'todos' ? rows : rows.filter((row) => row.personKey === person);
  }, [punches, person]);
  const people = useMemo(() => {
    const map = new Map<string, { id: string; name: string; personCode: string }>();
    for (const punch of punches) {
      const id = personKeyOf(punch);
      const current = map.get(id);
      const name = punch.name || current?.name || 'Sin nombre';
      if (!current || (current.name === 'Sin nombre' && punch.name)) {
        map.set(id, { id, name, personCode: punch.personCode || current?.personCode || '' });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [punches]);

  const openShifts = summary.reduce((sum, row) => sum + row.openShifts, 0);

  const applyPeriod = (id: Exclude<PeriodId, 'personalizado'>) => {
    setPeriod(id);
    setPerson('todos');
    setRange(periodRange(id));
  };

  const exportReport = () => {
    if (view === 'registros') {
      downloadCsv(`registros-${range.from}_${range.to}.csv`, [
        ['Fecha', 'Hora', 'Persona', 'Numero', 'Equipo', 'Resultado'],
        ...records.map((row) => [
          row.dayLabel,
          row.time,
          row.name,
          row.personCode,
          row.deviceName,
          row.accepted ? 'Aceptada' : 'Rechazada',
        ]),
      ]);
      return;
    }
    const rows: (string | number)[][] = [
      ['Resumen de turnos', displayDate(range.from), displayDate(range.to)],
      ['Persona', 'Numero', 'Dias', 'Turnos completos', 'Horas', 'Tiempo', 'Turnos sin salida'],
      ...summary.map((row) => [row.name, row.personCode, row.days, row.shifts, row.hours, row.tiempo, row.openShifts]),
      [],
      ['Detalle de turnos'],
      ['Fecha', 'Persona', 'Numero', 'Turno', 'Entrada', 'Salida', 'Horas', 'Tiempo', 'Estado'],
      ...detail.map((row) => [
        row.dayLabel,
        row.name,
        row.personCode,
        row.turno,
        row.entrada,
        row.salida,
        row.hours,
        row.tiempo,
        statusLabel[row.status].label,
      ]),
    ];
    downloadCsv(`turnos-${range.from}_${range.to}.csv`, rows);
  };

  return (
    <>
      <Helmet>
        <title>Asistencia | TI Water</title>
      </Helmet>
      <Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 820 }}>
          Turnos junta las marcas: la primera es la entrada, la siguiente es la salida, y varios toques en 15 minutos cuentan como una sola.
          Las horas solo suman turnos con salida.
          Todos los registros muestra cada checada, sin agrupar.
        </Typography>

        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ mb: 2 }}>
          <Button size="small" variant={view === 'nomina' ? 'contained' : 'outlined'} onClick={() => setView('nomina')}>
            Turnos
          </Button>
          <Button
            size="small"
            variant={view === 'registros' ? 'contained' : 'outlined'}
            onClick={() => setView('registros')}
          >
            Todos los registros
          </Button>
        </Stack>

        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ mb: 2 }}>
          {PERIODS.map((item) => (
            <Button
              key={item.id}
              size="small"
              variant={period === item.id ? 'contained' : 'outlined'}
              onClick={() => applyPeriod(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </Stack>

        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1.5} alignItems="center" sx={{ mb: 2 }}>
          <TextField
            label="Inicio"
            type="date"
            size="small"
            value={range.from}
            InputLabelProps={{ shrink: true }}
            onChange={(event) => {
              const from = event.target.value;
              setPeriod('personalizado');
              setRange((prev) => ({ from, to: prev.to }));
            }}
            sx={{ width: 170 }}
          />
          <TextField
            label="Fin"
            type="date"
            size="small"
            value={range.to}
            InputLabelProps={{ shrink: true }}
            onChange={(event) => {
              const to = event.target.value;
              setPeriod('personalizado');
              setRange((prev) => ({ from: prev.from, to }));
            }}
            sx={{ width: 170 }}
          />
          <TextField
            select
            size="small"
            label="Empleado"
            value={person}
            onChange={(event) => setPerson(event.target.value)}
            sx={{ minWidth: 240 }}
          >
            <MenuItem value="todos">Todos</MenuItem>
            {people.map((row) => (
              <MenuItem key={row.id} value={row.id}>
                {row.personCode ? `${row.name} (${row.personCode})` : row.name}
              </MenuItem>
            ))}
          </TextField>
          <Button
            variant="outlined"
            onClick={exportReport}
            disabled={loading || (view === 'registros' ? records.length === 0 : summary.length === 0)}
          >
            Descargar CSV
          </Button>
        </Stack>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {view === 'nomina' ? (
          <>
            <Stack direction="row" flexWrap="wrap" useFlexGap gap={1.5} sx={{ mb: 2 }}>
              <Paper variant="outlined" sx={{ px: 2, py: 1.5, minWidth: 140 }}>
                <Typography variant="caption" color="text.secondary">
                  Empleados
                </Typography>
                <Typography variant="h6">{summary.length}</Typography>
              </Paper>
              <Paper variant="outlined" sx={{ px: 2, py: 1.5, minWidth: 160 }}>
                <Typography variant="caption" color="text.secondary">
                  Turnos sin salida
                </Typography>
                <Typography variant="h6" color={openShifts > 0 ? 'warning.main' : 'text.primary'}>
                  {openShifts}
                </Typography>
              </Paper>
            </Stack>

            <AdminDataTable
              title="Horas del periodo"
              rows={summary}
              rowId={(row) => row.id}
              columns={summaryColumns}
              loading={loading}
              enableSelection={false}
              emptyMessage="No hay marcaciones en este periodo"
              getRowSearchText={(row) => `${row.name} ${row.personCode}`}
              searchPlaceholder="Buscar persona o número"
            />

            <Box sx={{ mt: 3 }}>
              <AdminDataTable
                title="Turnos"
                rows={detail}
                rowId={(row) => row.id}
                columns={detailColumns}
                loading={loading}
                enableSelection={false}
                defaultRowsPerPage={25}
                emptyMessage="No hay turnos en este periodo"
                getRowSearchText={(row) => `${row.name} ${row.personCode} ${row.dayLabel} ${row.entrada} ${row.salida}`}
                searchPlaceholder="Buscar en los turnos"
              />
            </Box>
          </>
        ) : (
          <AdminDataTable
            title={`Todos los registros (${records.length})`}
            rows={records}
            rowId={(row) => row.id}
            columns={recordColumns}
            loading={loading}
            enableSelection={false}
            defaultRowsPerPage={25}
            emptyMessage="No hay registros en este periodo"
            getRowSearchText={(row) => `${row.name} ${row.personCode} ${row.dayLabel} ${row.time} ${row.deviceName}`}
            searchPlaceholder="Buscar persona, número u hora"
          />
        )}
      </Box>
    </>
  );
}
