/**
 * Bar of the bulk actions, shown over the column headers while rows are selected:
 * the count, the actions and a way out.
 */

import { useRef, useState } from 'react';

import { Loader2, MoreVertical, X } from '../icons';
import { Button } from '../primitives/Button';
import { DropdownMenu } from '../primitives/DropdownMenu';
import { getT } from '../registry';
import type { BulkAction, BulkClickAction, BulkEndpointAction, ErrorResponse } from '../types';
import { cn } from '../utils';

export type BulkActionBarProps<T, K> = {
  /** Every selected row (other pages included), handed to every action. */
  items: T[];
  actions: BulkAction<T, K>[];
  onClear: () => void;
  /** Removes these rows from the selection (the ones a successful endpoint was given). */
  onDeselect: (items: T[]) => void;
  /** How many of the selected rows are on screen: the count says so when some are not. */
  onPageCount: number;
};

type ResolvedBulkAction<T, K> = BulkClickAction<T> | BulkEndpointAction<T, K>;

export function BulkActionBar<T, K>({ items, actions, onClear, onDeselect, onPageCount }: BulkActionBarProps<T, K>) {
  const t = getT();
  // The endpoint action in progress: the bar is disabled from its confirmation to its result.
  const [busy, setBusy] = useState<{ index: number; isRunning: boolean } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const count = items.length;
  const countText = `${count} ${t('dataTable.selected')}`;
  const hasUnseenRows = onPageCount < count;
  const scopeText = hasUnseenRows ? `, ${onPageCount} ${t('dataTable.onThisPage')}` : '';
  const isBusy = busy !== null;

  // The bar disappears with the selection: hand the keyboard focus to the header checkbox.
  const keepFocusInTable = (deselect: () => void) => {
    const bar = barRef.current;
    const headerCheckbox = bar?.closest('th')?.querySelector<HTMLInputElement>('.snow-checkbox');
    const hadFocus = !!bar && bar.contains(document.activeElement);
    deselect();
    if (hadFocus && headerCheckbox) {
      headerCheckbox.focus();
    }
  };

  const clearSelection = () => keepFocusInTable(onClear);

  const runAction = async (action: ResolvedBulkAction<T, K>, index: number) => {
    if (action.type === 'click') {
      action.onClick(items, { clearSelection });
      return;
    }

    setBusy({ index, isRunning: false });
    let data: K;
    try {
      if (action.withConfirm) {
        const confirmed = await action.withConfirm(items);
        if (!confirmed) {
          setBusy(null);
          return;
        }
      }
      setBusy({ index, isRunning: true });
      data = await action.endpoint(items);
    } catch (error) {
      // The selection is kept: the user can fix the cause and retry.
      setBusy(null);
      action.onError?.(error as ErrorResponse, items);
      return;
    }
    setBusy(null);
    // Only the rows that were sent: one ticked while the request was running stays selected.
    keepFocusInTable(() => onDeselect(items));
    action.onSuccess?.(data, items);
  };

  const visibleActions =
    count > 0
      ? actions
          .map((action, index) => ({ action: typeof action === 'function' ? action(items) : action, index }))
          .filter(({ action }) => !action.hidden)
      : [];
  const buttonActions = visibleActions.filter(({ action }) => action.display !== 'dropdown');
  const dropdownActions = visibleActions.filter(({ action }) => action.display === 'dropdown');

  return (
    <>
      {/* Always in the DOM so that screen readers announce the count when it changes. */}
      <span className="snow-sr-only" role="status" data-testid="datatable-bulk-status">
        {count > 0 ? `${countText}${scopeText}` : ''}
      </span>

      {count > 0 && (
        <div
          ref={barRef}
          className="snow-bulk-bar"
          role="group"
          aria-label={t('dataTable.bulkActions')}
          data-testid="datatable-bulk-bar"
        >
          <span
            className="snow-bulk-count"
            aria-hidden="true"
            title={`${countText}${scopeText}`}
            data-testid="datatable-bulk-count"
          >
            {countText}
            {hasUnseenRows && <span className="snow-bulk-scope">{scopeText}</span>}
          </span>

          <div className="snow-bulk-actions">
            {buttonActions.map(({ action, index }) => {
              const Icon = action.icon;
              const isPending = busy?.index === index && busy.isRunning;
              return (
                <Button
                  key={`button-${action.label}-${index}`}
                  className={cn('snow-bulk-btn', action.showLabel === false && 'snow-bulk-btn-icon', action.className)}
                  onClick={() => runAction(action, index)}
                  disabled={action.disabled || isBusy}
                  aria-label={action.label}
                  aria-busy={isPending}
                  title={action.label}
                >
                  {isPending ? <Loader2 className="snow-size-4 snow-animate-spin" /> : <Icon className="snow-size-4" />}
                  {action.showLabel !== false && <span className="snow-bulk-label">{action.label}</span>}
                </Button>
              );
            })}

            {dropdownActions.length > 0 && (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <Button
                    className="snow-bulk-btn snow-bulk-btn-icon"
                    disabled={isBusy}
                    aria-label={t('dataTable.moreActions')}
                  >
                    <MoreVertical className="snow-size-4" />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="start">
                  {dropdownActions.map(({ action, index }) => {
                    const Icon = action.icon;
                    return (
                      <DropdownMenu.Item
                        key={`dropdown-${action.label}-${index}`}
                        onClick={() => runAction(action, index)}
                        disabled={action.disabled}
                        className={action.className}
                      >
                        <Icon className="snow-mr-2 snow-size-4" />
                        {action.label}
                      </DropdownMenu.Item>
                    );
                  })}
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            )}
          </div>

          <Button
            className="snow-bulk-btn snow-bulk-clear"
            onClick={clearSelection}
            disabled={isBusy}
            aria-label={t('dataTable.clearSelection')}
            data-testid="datatable-bulk-clear"
          >
            <X className="snow-size-4" />
            <span className="snow-bulk-label">{t('dataTable.clearSelection')}</span>
          </Button>
        </div>
      )}
    </>
  );
}
