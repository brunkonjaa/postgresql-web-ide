export function formatCellValue(value: unknown): string {
  if (value === null) {
    return 'NULL';
  }

  if (value === undefined) {
    return '';
  }

  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
}

export function formatDurationMs(value: number): string {
  return `${value.toFixed(2)} ms`;
}
