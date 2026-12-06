import { memo } from 'react';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowData } from '@tanstack/react-table';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    sticky?: boolean;
  }
}

function DataGridView<T>({
  data,
  columns,
  getRowId,
  rowClassName,
  empty,
}: {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (row: T) => string;
  rowClassName?: (row: T) => string;
  empty: string;
}) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), getRowId });
  const span = Math.max(table.getAllLeafColumns().length, 1);
  return (
    <div className="grid-scroll" data-grid>
      <table className="grid-table">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  colSpan={header.colSpan}
                  className={header.column.columnDef.meta?.sticky ? 'sticky-col' : undefined}
                >
                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length === 0 ? (
            <tr>
              <td className="empty-row" colSpan={span}>
                {empty}
              </td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id} className={rowClassName?.(row.original)}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className={cell.column.columnDef.meta?.sticky ? 'sticky-col' : undefined}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export const DataGrid = memo(DataGridView) as typeof DataGridView;

function editable(cell: HTMLElement): boolean {
  if (cell instanceof HTMLInputElement || cell instanceof HTMLButtonElement || cell instanceof HTMLSelectElement) return !cell.disabled;
  return cell.getAttribute('aria-disabled') !== 'true';
}

function activate(cell: HTMLElement | undefined): boolean {
  if (!cell) return false;
  cell.focus();
  if (cell instanceof HTMLInputElement && !cell.disabled) cell.select();
  return document.activeElement === cell;
}

function neighbor(from: string, key: string, shift: boolean): HTMLElement | undefined {
  const root = document.querySelector('[data-grid]');
  if (!root) return undefined;
  const cells = [...root.querySelectorAll<HTMLElement>('[data-cell]')].filter(editable);
  const [row, col] = from.split(':').map(Number);
  if (key === 'Tab') {
    const index = cells.findIndex((cell) => cell.dataset.cell === from);
    return cells[index + (shift ? -1 : 1)];
  }
  const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  const vertical = key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter';
  for (let cursor = (vertical ? row : col) + step; cursor >= 0 && cursor < 500; cursor += step) {
    const address = vertical ? `${cursor}:${col}` : `${row}:${cursor}`;
    const found = cells.find((cell) => cell.dataset.cell === address);
    if (found) return found;
  }
  return undefined;
}

export function focusNeighbor(current: HTMLElement, key: string, shift: boolean) {
  const from = current.dataset.cell ?? '';
  const target = neighbor(from, key, shift);
  activate(target);
  requestAnimationFrame(() => activate(neighbor(from, key, shift)));
  return Boolean(target);
}

export function keepFocus(address: string) {
  requestAnimationFrame(() => {
    const cell = document.querySelector<HTMLElement>(`[data-grid] [data-cell="${address}"]`);
    if (cell && editable(cell) && document.activeElement !== cell) activate(cell);
  });
}
