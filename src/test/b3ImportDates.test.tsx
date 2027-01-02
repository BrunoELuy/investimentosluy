import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const { update, insert, upsert, deleteIn, savedIds } = vi.hoisted(() => ({
  update: vi.fn(),
  insert: vi.fn(),
  upsert: vi.fn(),
  deleteIn: vi.fn(),
  savedIds: { stock_transactions: [] as string[], investment_deposits: [] as string[] } as Record<string, string[]>,
}));

vi.mock('@/integrations/supabase/client', () => {
  // select(...).eq(...).like(...) etc. só resolve quando recebe await
  const selectChain = (table: string) => {
    const chain: Record<string, unknown> = {
      then: (resolve: (r: unknown) => void) =>
        resolve({ data: (savedIds[table] ?? []).map((id) => ({ id })), error: null }),
    };
    for (const method of ['eq', 'like', 'in', 'gte', 'lte']) chain[method] = () => chain;
    return chain;
  };
  const deleteChain = (table: string) => {
    const chain: Record<string, unknown> = {
      in: async (_column: string, ids: string[]) => {
        deleteIn(table, ids);
        return { error: null };
      },
    };
    chain.eq = () => chain;
    return chain;
  };
  return {
    supabase: {
      from: (table: string) => ({
        update,
        insert: (rows: unknown) => insert(rows, table),
        upsert,
        select: () => selectChain(table),
        delete: () => deleteChain(table),
      }),
    },
  };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/offlineDb', () => ({
  isOnline: () => true,
  getLocalDividends: vi.fn(async () => []),
  saveLocalDividends: vi.fn(async () => {}),
  clearLocalDividendsByUser: vi.fn(async () => {}),
  setDividendsResetAt: vi.fn(async () => {}),
  setReconcileCacheState: vi.fn(async () => {}),
  saveLocalInvestment: vi.fn(async () => {}),
  saveLocalInvestments: vi.fn(async () => {}),
  saveLocalDeposits: vi.fn(async () => {}),
  getLocalDeposits: vi.fn(async () => [
    { id: 'local-b3', notes: 'Aporte importado da B3 (APLICAÇÃO)' },
    { id: 'local-manual', notes: 'Meu aporte' },
  ]),
  deleteLocalDeposits: vi.fn(async () => {}),
}));

import { useImportB3Movements } from '@/hooks/useB3';
import { deleteLocalDeposits, setReconcileCacheState } from '@/lib/offlineDb';
import { consolidateMovements } from '@/lib/b3Parser';
import type { B3MovementRow } from '@/types/b3';
import type { Investment } from '@/types/investment';

const mov = (date: string, quantity: number, entryExit = 'Credito'): B3MovementRow => ({
  entryExit,
  date,
  rawDate: date,
  movementType: 'Transferência - Liquidação',
  product: 'PSSA3 - PORTO SEGURO S.A.',
  institution: 'XP',
  quantity,
  unitPrice: 10,
  operationValue: quantity * 10,
  raw: {},
});

describe('importação do extrato de movimentação da B3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savedIds.stock_transactions = [];
    savedIds.investment_deposits = [];
    update.mockReturnValue({ eq: vi.fn(async () => ({ error: null })) });
    insert.mockResolvedValue({ error: null });
    upsert.mockResolvedValue({ error: null });
  });

  const runImport = async (movements: B3MovementRow[], existingInvestments: Investment[]) => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useImportB3Movements(), { wrapper });
    const { stocks, fixedIncome, dividends } = consolidateMovements(movements);
    await act(async () => {
      await result.current.mutateAsync({
        stocks, fixedIncome, dividends, existingInvestments, fileName: 'extrato.xlsx',
      });
    });
  };

  it('ação já cadastrada passa a usar a data do Excel e recalcula os proventos', async () => {
    const existing = {
      id: 'inv-1', type: 'ACAO', ticker: 'PSSA3', quantity: 200, start_date: '2026-01-01',
    } as Investment;
    await runImport([mov('2026-12-03', 200)], [existing]);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ quantity: 200, start_date: '2026-12-03' }),
    );
    expect(setReconcileCacheState).toHaveBeenCalledWith('user-1', { date: '', signature: '' });
  });

  it('ação nova é criada com a data do Excel e cada compra vira transação na sua data', async () => {
    await runImport([mov('2026-12-03', 50), mov('2026-10-01', 100)], []);

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ ticker: 'PSSA3', start_date: '2026-10-01' }),
      'investments',
    );
    expect(upsert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ date: '2026-10-01', quantity: 100, operation: 'BUY' }),
      expect.objectContaining({ date: '2026-12-03', quantity: 50, operation: 'BUY' }),
    ]);
  });

  it('reimportar apaga só as transações antigas que não constam mais no extrato', async () => {
    const valid = 'user-1-PSSA3-2026-12-03-B-200-10';
    savedIds.stock_transactions = [valid, 'user-1-PSSA3-2026-11-18-B-200-11'];
    await runImport([mov('2026-12-03', 200)], []);

    expect(upsert).toHaveBeenCalledWith(
      [expect.objectContaining({ id: valid })],
      { onConflict: 'user_id,id', ignoreDuplicates: true },
    );
    expect(deleteIn).toHaveBeenCalledWith('stock_transactions', ['user-1-PSSA3-2026-11-18-B-200-11']);
  });

  it('reimportar CDB troca os aportes da importação anterior em vez de somar', async () => {
    savedIds.investment_deposits = ['dep-antigo'];
    const existing = {
      id: 'cdb-1', type: 'CDB', institution: 'BANCO X', rate_type: 'CDI', rate_value: 100,
      initial_value: 9999, start_date: '2026-01-01',
    } as Investment;
    const cdb = (date: string, code: string, value: number): B3MovementRow => ({
      ...mov(date, value * 100),
      movementType: 'APLICAÇÃO',
      product: `CDB - ${code}`,
      institution: 'BANCO X',
      unitPrice: 0.01,
      operationValue: value,
    });
    await runImport([cdb('2026-03-01', 'CDB1', 1000), cdb('2026-04-01', 'CDB2', 500)], [existing]);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ initial_value: 1000, start_date: '2026-03-01' }),
    );
    expect(insert).toHaveBeenCalledWith(
      [expect.objectContaining({ investment_id: 'cdb-1', amount: 500, deposit_date: '2026-04-01' })],
      'investment_deposits',
    );
    expect(deleteIn).toHaveBeenCalledWith('investment_deposits', ['dep-antigo']);
    expect(deleteLocalDeposits).toHaveBeenCalledWith(['local-b3']);
  });

  it('ação zerada e recomprada usa a data da recompra', () => {
    const { stocks } = consolidateMovements([
      mov('2026-01-10', 100),
      mov('2026-02-10', 100, 'Debito'),
      mov('2026-12-03', 40),
    ]);
    expect(stocks[0]).toMatchObject({ totalQuantity: 40, firstDate: '2026-12-03' });
  });
});
