import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const { update, insert, upsert } = vi.hoisted(() => ({
  update: vi.fn(),
  insert: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ update, insert, upsert }) },
}));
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
}));

import { useImportB3Movements } from '@/hooks/useB3';
import { setReconcileCacheState } from '@/lib/offlineDb';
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

describe('data da compra vinda do extrato da B3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    );
    expect(upsert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ date: '2026-10-01', quantity: 100, operation: 'BUY' }),
      expect.objectContaining({ date: '2026-12-03', quantity: 50, operation: 'BUY' }),
    ]);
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
