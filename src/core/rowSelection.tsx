/**
 * Row selection: the checkbox column, the row ids it relies on, and the rule that keeps the
 * selection on screen. Built on TanStack's row selection state.
 */

import type { ColumnDef, Row, RowSelectionState } from '@tanstack/react-table';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getT } from '../registry';

export const SELECT_COLUMN_ID = '_select';

const NO_ITEMS: never[] = [];

// Rows without an `id` are identified by object identity: a refetch that brings new objects
// drops them from the selection instead of letting a row index point at another row.
const identityIds = new WeakMap<object, string>();
let identityCount = 0;

export const getSelectableRowId = (item: object): string => {
  const id = (item as { id?: unknown }).id;
  if (typeof id === 'string' || typeof id === 'number') {
    return String(id);
  }
  let generated = identityIds.get(item);
  if (generated === undefined) {
    identityCount += 1;
    generated = `snow-row-${identityCount}`;
    identityIds.set(item, generated);
  }
  return generated;
};

type SelectionCheckboxProps = {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  /** Accessible name of the checkbox. */
  label: string;
  /** Second argument: the toggle was made with Shift held (range selection). */
  onChange: (checked: boolean, extendRange: boolean) => void;
  /** Visible text next to the box. */
  children?: ReactNode;
  'data-testid'?: string;
};

export function SelectionCheckbox({
  checked,
  indeterminate = false,
  disabled,
  label,
  onChange,
  children,
  'data-testid': testId,
}: SelectionCheckboxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Read before the change event: a click relayed by the <label> does not carry the modifier keys.
  const shiftHeld = useRef(false);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label
      className="snow-select-label"
      onMouseDown={event => {
        shiftHeld.current = event.shiftKey;
      }}
      onKeyDown={event => {
        shiftHeld.current = event.shiftKey;
      }}
    >
      <input
        ref={inputRef}
        type="checkbox"
        className="snow-checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        data-testid={testId}
        onChange={event => onChange(event.target.checked, shiftHeld.current)}
      />
      {children}
    </label>
  );
}

const buildSelectionColumn = <Data extends object>(
  onToggleRow: (rowId: string, checked: boolean, extendRange: boolean) => void
): ColumnDef<Data, unknown> => ({
  id: SELECT_COLUMN_ID,
  header: '',
  enableSorting: false,
  enableHiding: false,
  enableGlobalFilter: false,
  enableColumnFilter: false,
  meta: { disableColumnClick: true },
  cell: ({ row }) => (
    <SelectionCheckbox
      checked={row.getIsSelected()}
      label={getT()('dataTable.selectRow')}
      data-testid={`datatable-select-row-${row.id}`}
      onChange={(checked, extendRange) => onToggleRow(row.id, checked, extendRange)}
    />
  ),
});

/**
 * Selection state plus the columns to hand to the table (the checkbox column first when enabled).
 * Call before creating the table, then {@link useSelectedItems} with its page rows.
 */
export function useRowSelection<Data extends object>(
  enabled: boolean,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<Data, any>[]
) {
  const [state, setState] = useState<RowSelectionState>({});
  const stateRef = useRef(state);
  stateRef.current = state;
  const pageRowIds = useRef<string[]>([]);
  const lastToggledId = useRef<string | null>(null);

  // Shift extends the toggle to every row between the previous toggle and this one.
  const toggleRow = useCallback((rowId: string, checked: boolean, extendRange: boolean) => {
    const ids = pageRowIds.current;
    const to = ids.indexOf(rowId);
    const from = extendRange && lastToggledId.current !== null ? ids.indexOf(lastToggledId.current) : -1;
    const range = from === -1 ? [rowId] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    lastToggledId.current = rowId;
    setState(previous => {
      const next = { ...previous };
      for (const id of range) {
        if (checked) {
          next[id] = true;
        } else {
          delete next[id];
        }
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    lastToggledId.current = null;
    setState({});
  }, []);

  // A selected row that is no longer on screen is deselected: nothing is ever selected unseen.
  const keepOnScreen = useCallback((ids: string[]) => {
    pageRowIds.current = ids;
    const selectedIds = Object.keys(stateRef.current);
    if (selectedIds.length === 0) {
      return;
    }
    const onScreen = new Set(ids);
    const kept = selectedIds.filter(id => onScreen.has(id));
    if (kept.length !== selectedIds.length) {
      setState(Object.fromEntries(kept.map(id => [id, true])));
    }
  }, []);

  const tableColumns = useMemo(
    () => (enabled ? [buildSelectionColumn<Data>(toggleRow), ...columns] : columns),
    [enabled, columns, toggleRow]
  );

  return { enabled, state, setState, columns: tableColumns, clear, keepOnScreen };
}

/** Applies the on-screen rule to the current page rows and returns the selected items, in display order. */
export function useSelectedItems<Data extends object>(
  selection: ReturnType<typeof useRowSelection<Data>>,
  pageRows: Row<Data>[]
): Data[] {
  const { enabled, state, keepOnScreen } = selection;

  useEffect(() => {
    if (enabled) {
      keepOnScreen(pageRows.map(row => row.id));
    }
  }, [enabled, pageRows, keepOnScreen]);

  return useMemo(
    () => (enabled ? pageRows.filter(row => state[row.id]).map(row => row.original) : NO_ITEMS),
    [enabled, pageRows, state]
  );
}
