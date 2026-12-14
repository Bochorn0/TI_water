const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const qty = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });

export function formatMoney(value: number | null | undefined): string {
  return money.format(Number(value) || 0);
}

export function formatQty(value: number | null | undefined): string {
  return qty.format(Number(value) || 0);
}

export function formatDay(value: string | null | undefined): string {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

export function formatWhen(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

export function movementLabel(reason: string, direction: number): string {
  if (reason === 'transfer') return direction > 0 ? 'Entrada por traspaso' : 'Salida por traspaso';
  if (reason === 'opening') return 'Existencia inicial';
  if (reason === 'purchase') return 'Entrada por compra';
  if (reason === 'return') return 'Entrada por devolución';
  if (reason === 'delivery') return 'Salida por entrega';
  if (reason === 'consumption') return 'Salida por consumo';
  if (reason === 'adjustment') return direction > 0 ? 'Ajuste de entrada' : 'Ajuste de salida';
  return direction > 0 ? 'Entrada' : 'Salida';
}

export const UNIT_OPTIONS = ['pza', 'caja', 'm', 'kg', 'lt', 'juego', 'paq'];
