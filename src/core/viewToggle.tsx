/**
 * Narrow tables: lets the user switch between the responsive cards and the plain table
 * (scrolled horizontally), and remembers the choice.
 */

import { useCallback, useState } from 'react';

import { LayoutList, Table } from '../icons';
import { Button } from '../primitives/Button';
import { getT } from '../registry';

export type MobileView = 'cards' | 'table';

const STORAGE_KEY = 'snowtable-mobile-view';

const readStoredView = (): MobileView => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'table' ? 'table' : 'cards';
  } catch {
    // No storage (server render, private mode): the default view.
    return 'cards';
  }
};

/** One choice per browser, shared by every table: a user who prefers the table prefers it everywhere. */
export function useMobileView(): [MobileView, () => void] {
  const [view, setView] = useState<MobileView>(readStoredView);

  const toggle = useCallback(() => {
    setView(current => {
      const next = current === 'cards' ? 'table' : 'cards';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // The choice then lasts for this page only.
      }
      return next;
    });
  }, []);

  return [view, toggle];
}

export type ViewToggleProps = {
  view: MobileView;
  onToggle: () => void;
};

/** Shown by CSS only while the table is narrow enough to be in card mode. */
export function ViewToggle({ view, onToggle }: ViewToggleProps) {
  const t = getT();
  const label = view === 'cards' ? t('dataTable.showAsTable') : t('dataTable.showAsCards');
  const Icon = view === 'cards' ? Table : LayoutList;

  return (
    <Button className="snow-view-toggle" onClick={onToggle} aria-label={label} title={label} data-testid="datatable-view-toggle">
      <Icon className="snow-size-4" />
    </Button>
  );
}
