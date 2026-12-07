/**
 * Stable `p-table` row identity. PrimeNG defaults to object identity so every
 * refetch rebuilds rows (thumbnail flash). `dataKey` only affects selection.
 *
 * Usage: `<p-table [rowTrackBy]="trackByRowId" …>` and
 * `readonly trackByRowId = trackByRowId;` on the component.
 */
export function trackByRowId(_index: number, row: { id?: string | number } | null | undefined): string | number {
  const id = row?.id;
  return id != null && id !== '' ? id : _index;
}
