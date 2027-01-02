import { openDB, DBSchema, IDBPDatabase } from 'idb';
import type { Investment } from '@/types/investment';
import type { InvestmentGoal } from '@/types/goal';
import type { DividendPayment } from '@/types/b3';

interface InvestDeposit {
  id: string;
  investment_id: string;
  user_id: string;
  amount: number;
  deposit_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SyncQueueItem {
  id: string;
  table: 'investments' | 'investment_goals' | 'investment_deposits' | 'dividend_payments';
  operation: 'create' | 'update' | 'delete';
  data: any;
  timestamp: number;
}

export interface OrphanFutureDividendRecord {
  id: string;
  user_id: string;
  ticker: string;
  assetName: string;
  type: 'DIVIDENDO' | 'JCP' | 'OUTRO';
  typeLabel: string;
  dateCom: string;
  paymentDate: string;
  valuePerShare: number;
  quantityOnDateCom: number;
  totalAmount: number;
}

interface InvestTrackerDB extends DBSchema {
  investments: {
    key: string;
    value: Investment;
    indexes: { 'by-user': string };
  };
  investment_goals: {
    key: string;
    value: InvestmentGoal;
    indexes: { 'by-user': string };
  };
  investment_deposits: {
    key: string;
    value: InvestDeposit;
    indexes: { 'by-investment': string; 'by-user': string };
  };
  dividend_payments: {
    key: string;
    value: DividendPayment;
    indexes: { 'by-user': string; 'by-ticker': string };
  };
  sync_queue: {
    key: string;
    value: SyncQueueItem;
    indexes: { 'by-table': string };
  };
  meta: {
    key: string;
    value: { key: string; value: any };
  };
  orphan_future_dividends: {
    key: string;
    value: OrphanFutureDividendRecord;
    indexes: { 'by-user': string };
  };
}

const DB_NAME = 'investtracker-offline';
const DB_VERSION = 3;

let dbInstance: IDBPDatabase<InvestTrackerDB> | null = null;

export async function getDb(): Promise<IDBPDatabase<InvestTrackerDB>> {
  if (dbInstance) return dbInstance;

  dbInstance = await openDB<InvestTrackerDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // Investments store
      if (!db.objectStoreNames.contains('investments')) {
        const investmentsStore = db.createObjectStore('investments', { keyPath: 'id' });
        investmentsStore.createIndex('by-user', 'user_id');
      }

      // Goals store
      if (!db.objectStoreNames.contains('investment_goals')) {
        const goalsStore = db.createObjectStore('investment_goals', { keyPath: 'id' });
        goalsStore.createIndex('by-user', 'user_id');
      }

      // Deposits store
      if (!db.objectStoreNames.contains('investment_deposits')) {
        const depositsStore = db.createObjectStore('investment_deposits', { keyPath: 'id' });
        depositsStore.createIndex('by-investment', 'investment_id');
        depositsStore.createIndex('by-user', 'user_id');
      }

      // Dividend payments store
      if (!db.objectStoreNames.contains('dividend_payments')) {
        const dividendsStore = db.createObjectStore('dividend_payments', { keyPath: 'id' });
        dividendsStore.createIndex('by-user', 'user_id');
        dividendsStore.createIndex('by-ticker', 'ticker');
      }

      // Sync queue for pending operations
      if (!db.objectStoreNames.contains('sync_queue')) {
        const syncStore = db.createObjectStore('sync_queue', { keyPath: 'id' });
        syncStore.createIndex('by-table', 'table');
      }

      // Meta store for last sync timestamps
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }

      // Orphan future dividends store (when a stock is deleted after Data-com)
      if (!db.objectStoreNames.contains('orphan_future_dividends')) {
        const orphanStore = db.createObjectStore('orphan_future_dividends', { keyPath: 'id' });
        orphanStore.createIndex('by-user', 'user_id');
      }
    },
  });

  return dbInstance;
}

// ============ Investments ============
export async function getLocalInvestments(userId: string): Promise<Investment[]> {
  const db = await getDb();
  const allInvestments = await db.getAllFromIndex('investments', 'by-user', userId);
  return allInvestments;
}

export async function saveLocalInvestment(investment: Investment): Promise<void> {
  const db = await getDb();
  await db.put('investments', investment);
}

export async function saveLocalInvestments(investments: Investment[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('investments', 'readwrite');
  await Promise.all([
    ...investments.map(inv => tx.store.put(inv)),
    tx.done
  ]);
}

export async function deleteLocalInvestment(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('investments', id);
}

// ============ Goals ============
export async function getLocalGoals(userId: string): Promise<InvestmentGoal[]> {
  const db = await getDb();
  return db.getAllFromIndex('investment_goals', 'by-user', userId);
}

export async function saveLocalGoal(goal: InvestmentGoal): Promise<void> {
  const db = await getDb();
  await db.put('investment_goals', goal);
}

export async function saveLocalGoals(goals: InvestmentGoal[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('investment_goals', 'readwrite');
  await Promise.all([
    ...goals.map(g => tx.store.put(g)),
    tx.done
  ]);
}

export async function deleteLocalGoal(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('investment_goals', id);
}

// ============ Deposits ============
export async function getLocalDeposits(investmentId: string): Promise<InvestDeposit[]> {
  const db = await getDb();
  return db.getAllFromIndex('investment_deposits', 'by-investment', investmentId);
}

export async function getLocalDepositsByUser(userId: string): Promise<InvestDeposit[]> {
  const db = await getDb();
  return db.getAllFromIndex('investment_deposits', 'by-user', userId);
}

export async function saveLocalDeposits(deposits: InvestDeposit[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('investment_deposits', 'readwrite');
  await Promise.all([
    ...deposits.map(d => tx.store.put(d)),
    tx.done
  ]);
}

export async function deleteLocalDeposits(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('investment_deposits', 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}

// ============ Dividend Payments ============
export async function getLocalDividends(userId?: string): Promise<DividendPayment[]> {
  const db = await getDb();
  if (!userId) return db.getAll('dividend_payments');
  return db.getAllFromIndex('dividend_payments', 'by-user', userId);
}

export async function getLocalDividendsByTicker(ticker: string): Promise<DividendPayment[]> {
  const db = await getDb();
  return db.getAllFromIndex('dividend_payments', 'by-ticker', ticker);
}

export async function saveLocalDividends(dividends: DividendPayment[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('dividend_payments', 'readwrite');
  await Promise.all([
    ...dividends.map(d => tx.store.put(d)),
    tx.done
  ]);
}

export async function deleteLocalDividend(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('dividend_payments', id);
}

export async function clearLocalDividendsByUser(userId: string): Promise<void> {
  const db = await getDb();
  const items = await db.getAllFromIndex('dividend_payments', 'by-user', userId);
  if (items.length === 0) return;
  const tx = db.transaction('dividend_payments', 'readwrite');
  await Promise.all([...items.map((item) => tx.store.delete(item.id)), tx.done]);
}

// ============ Reconcile Cache, Snapshot & Reset ============
export interface ReconcileCacheState {
  date: string;
  signature: string;
}

export async function getReconcileCacheState(
  userId: string,
): Promise<ReconcileCacheState | null> {
  const db = await getDb();
  const meta = await db.get('meta', `reconcileCache_${userId}`);
  return meta?.value ?? null;
}

export async function setReconcileCacheState(
  userId: string,
  state: ReconcileCacheState,
): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: `reconcileCache_${userId}`, value: state });
}

export async function getDividendsResetAt(userId: string): Promise<string | null> {
  const db = await getDb();
  const meta = await db.get('meta', `dividendsResetAt_${userId}`);
  return meta?.value ?? null;
}

export async function setDividendsResetAt(
  userId: string,
  date: string,
): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: `dividendsResetAt_${userId}`, value: date });
}

export async function getFutureDividendsSnapshot<T>(userId: string): Promise<T[]> {
  const db = await getDb();
  const meta = await db.get('meta', `futureDividendsSnapshot_${userId}`);
  return Array.isArray(meta?.value) ? meta.value : [];
}

export async function saveFutureDividendsSnapshot<T>(
  userId: string,
  items: T[],
): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: `futureDividendsSnapshot_${userId}`, value: items });
}

// ============ Orphan Future Dividends ============
export async function getLocalOrphanFutureDividends(
  userId: string,
): Promise<OrphanFutureDividendRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex('orphan_future_dividends', 'by-user', userId);
}

export async function saveLocalOrphanFutureDividends(
  records: OrphanFutureDividendRecord[],
): Promise<void> {
  if (records.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('orphan_future_dividends', 'readwrite');
  await Promise.all([
    ...records.map((r) => tx.store.put(r)),
    tx.done,
  ]);
}

export async function deleteLocalOrphanFutureDividends(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('orphan_future_dividends', 'readwrite');
  await Promise.all([
    ...ids.map((id) => tx.store.delete(id)),
    tx.done,
  ]);
}

// ============ Sync Queue ============
export async function addToSyncQueue(item: Omit<SyncQueueItem, 'id' | 'timestamp'>): Promise<void> {
  const db = await getDb();
  const syncItem: SyncQueueItem = {
    ...item,
    id: `${item.table}-${item.operation}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    timestamp: Date.now(),
  };
  await db.put('sync_queue', syncItem);
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  return db.getAll('sync_queue');
}

export async function clearSyncQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('sync_queue', id);
}

export async function clearSyncQueue(): Promise<void> {
  const db = await getDb();
  await db.clear('sync_queue');
}

// ============ Meta ============
export async function setLastSyncTime(table: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: `lastSync_${table}`, value: Date.now() });
}

export async function getLastSyncTime(table: string): Promise<number | null> {
  const db = await getDb();
  const meta = await db.get('meta', `lastSync_${table}`);
  return meta?.value ?? null;
}

// ============ Clear All Data ============
export async function clearAllLocalData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('investments'),
    db.clear('investment_goals'),
    db.clear('investment_deposits'),
    db.clear('dividend_payments'),
    db.clear('orphan_future_dividends'),
    db.clear('sync_queue'),
    db.clear('meta'),
  ]);
}

// Check if we're online
export function isOnline(): boolean {
  return navigator.onLine;
}
