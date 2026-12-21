/**
 * Narrow tables: lets the user switch between the responsive cards and the plain table
 * (scrolled horizontally), and remembers the choice.
 */

import { useCallback, useSyncExternalStore } from 'react';

import { LayoutList, Table } from '../icons';
import { Button } from '../primitives/Button';
import { getT } from '../registry';

export type MobileView = 'cards' | 'table';

const STORAGE_KEY = 'snowtable-mobile-view';

// One choice per browser, shared by every table: a user who prefers the table prefers it everywhere.
// `undefined` = not read yet, `null` = the user never chose.
let chosenView: MobileView | null | undefined;
const listeners = new Set<() => void>();

const readStorage = (): MobileView | null => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'cards' || stored === 'table' ? stored : null;
  } catch {
    // No storage (private mode, sandboxed frame): as if the user never chose.
    return null;
  }
};

const getChosenView = (): MobileView | null => {
  if (chosenView === undefined) {
    chosenView = readStorage();
  }
  return chosenView;
};

const getServerChosenView = (): null => null;

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

// Another tab changed the choice: follow it.
const onStorage = () => {
  chosenView = readStorage();
  notify();
};

// Kept for the life of the page, so the cached choice stays right while no table is mounted.
let isWatchingStorage = false;

const subscribe = (listener: () => void) => {
  if (!isWatchingStorage) {
    isWatchingStorage = true;
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The view of narrow tables: the user's choice when there is one, the table's default otherwise. */
export function useMobileView(defaultView: MobileView): [MobileView, () => void] {
  const chosen = useSyncExternalStore(subscribe, getChosenView, getServerChosenView);
  const view = chosen === null ? defaultView : chosen;

  const toggle = useCallback(() => {
    const next = view === 'cards' ? 'table' : 'cards';
    // Back to this table's own default: forget the choice, so every table returns to its default.
    chosenView = next === defaultView ? null : next;
    try {
      if (chosenView === null) {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, chosenView);
      }
    } catch {
      // The choice then lasts until the page is reloaded.
    }
    notify();
  }, [view, defaultView]);

  return [view, toggle];
}

export type ViewToggleProps = {
  view: MobileView;
  onToggle: () => void;
};

/** Shown by CSS only while the table is narrow enough for the card mode. */
export function ViewToggle({ view, onToggle }: ViewToggleProps) {
  const t = getT();
  const label = view === 'cards' ? t('dataTable.showAsTable') : t('dataTable.showAsCards');
  const Icon = view === 'cards' ? Table : LayoutList;

  return (
    <Button
      className="snow-view-toggle"
      onClick={onToggle}
      aria-label={label}
      title={label}
      data-testid="datatable-view-toggle"
    >
      <Icon className="snow-size-4" />
    </Button>
  );
}
