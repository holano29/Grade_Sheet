import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowData } from '@tanstack/react-table';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    sticky?: boolean;
  }
}

export function DataGrid<T>({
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

export function focusNeighbor(current: HTMLElement, key: string, shift: boolean) {
  const root = current.closest('[data-grid]');
  if (!root) return false;
  const cells = [...root.querySelectorAll<HTMLElement>('[data-cell]')];
  const [row, col] = (current.dataset.cell ?? '0:0').split(':').map(Number);
  let next: HTMLElement | undefined;
  if (key === 'Tab') {
    const index = cells.indexOf(current);
    next = cells[index + (shift ? -1 : 1)];
  } else if (key === 'ArrowRight') next = cells.find((cell) => cell.dataset.cell === `${row}:${col + 1}`);
  else if (key === 'ArrowLeft') next = cells.find((cell) => cell.dataset.cell === `${row}:${col - 1}`);
  else if (key === 'ArrowDown' || key === 'Enter') next = cells.find((cell) => cell.dataset.cell === `${row + 1}:${col}`);
  else if (key === 'ArrowUp') next = cells.find((cell) => cell.dataset.cell === `${row - 1}:${col}`);
  if (!next) return false;
  next.focus();
  if (next instanceof HTMLInputElement) next.select();
  return true;
}
