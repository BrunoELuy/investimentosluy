import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks (hoisted) ────────────────────────────────────────────
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock('@/lib/offlineDb', () => ({
  isOnline: vi.fn(() => true),
  saveLocalDividends: vi.fn(async () => {}),
  getLocalOrphanFutureDividends: vi.fn(async () => []),
  saveLocalOrphanFutureDividends: vi.fn(async () => {}),
  deleteLocalOrphanFutureDividends: vi.fn(async () => {}),
  getReconcileCacheState: vi.fn(async () => null),
  setReconcileCacheState: vi.fn(async () => {}),
  getDividendsResetAt: vi.fn(async () => null),
  getFutureDividendsSnapshot: vi.fn(async () => []),
  saveFutureDividendsSnapshot: vi.fn(async () => {}),
}));

// useAuth/useInvestments não são exercitados nos testes de função pura,
// mas o arquivo importa o hook inteiro. Mockamos para evitar side effects.
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/hooks/useInvestments', () => ({ useInvestments: () => ({ data: [] }) }));

// ── Imports após mocks ─────────────────────────────────────────
import { supabase } from '@/integrations/supabase/client';
import {
  isOnline,
  saveLocalDividends,
  saveLocalOrphanFutureDividends,
} from '@/lib/offlineDb';
import {
  todayInBrazil,
  mapRelatedTo,
  splitDueAndFuture,
  reconcileDueDividends,
  buildFutureDividendsForTicker,
  buildHoldingLots,
  filterOrphanCandidates,
  mergeFutureDividends,
  revalidateSnapshot,
  preserveOrphanDividendsOnStockDelete,
  type FutureDividend,
} from '@/hooks/useFutureDividends';

// ── Helpers ───────────────────────────────────────────────────
function makeDividend(overrides: Partial<FutureDividend> = {}): FutureDividend {
  return {
    id: 'TIMS3-2026-11-10-0.5-DIVIDENDO',
    ticker: 'TIMS3',
    assetName: 'TIM S.A.',
    type: 'DIVIDENDO',
    typeLabel: 'Dividendo',
    dateCom: '2026-11-01',
    paymentDate: '2026-11-10',
    valuePerShare: 0.5,
    quantityOnDateCom: 240,
    totalAmount: 120,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════
// 1. todayInBrazil — fuso America/Sao_Paulo (UTC-3, sem DST)
// ══════════════════════════════════════════════════════════════
describe('todayInBrazil', () => {
  it('retorna a data em BRT para um instante no meio do dia', () => {
    expect(todayInBrazil(new Date('2026-11-19T15:30:00Z'))).toBe('2026-11-19');
  });

  it('NÃO vira o dia às 21h de Brasília (bug clássico de UTC)', () => {
    // 2026-11-20T00:30:00Z = 2026-11-19 21:30 BRT → ainda deve ser dia 19
    expect(todayInBrazil(new Date('2026-11-20T00:30:00Z'))).toBe('2026-11-19');
  });

  it('vira para o próximo dia à meia-noite BRT', () => {
    // 2026-11-20T03:00:00Z = 2026-11-20 00:00 BRT
    expect(todayInBrazil(new Date('2026-11-20T03:00:00Z'))).toBe('2026-11-20');
  });
});

// ══════════════════════════════════════════════════════════════
// 2. mapRelatedTo — classificação de proventos
// ══════════════════════════════════════════════════════════════
describe('mapRelatedTo', () => {
  it('classifica dividendos', () => {
    expect(mapRelatedTo('Dividendo')).toEqual({ type: 'DIVIDENDO', label: 'Dividendo' });
    expect(mapRelatedTo('DIVIDENDOS')).toEqual({ type: 'DIVIDENDO', label: 'Dividendo' });
  });

  it('classifica JCP (incluindo "Juros sobre capital")', () => {
    expect(mapRelatedTo('JCP')).toEqual({ type: 'JCP', label: 'JCP' });
    expect(mapRelatedTo('Juros Sobre Capital Próprio')).toEqual({ type: 'JCP', label: 'JCP' });
    expect(mapRelatedTo('juros sobre capital')).toEqual({ type: 'JCP', label: 'JCP' });
  });

  it('trata string vazia/undefined como Provento', () => {
    expect(mapRelatedTo('')).toEqual({ type: 'OUTRO', label: 'Provento' });
    expect(mapRelatedTo(undefined)).toEqual({ type: 'OUTRO', label: 'Provento' });
  });

  it('preserva o rótulo original em OUTRO', () => {
    expect(mapRelatedTo('Rendimento')).toEqual({ type: 'OUTRO', label: 'Rendimento' });
  });
});

// ══════════════════════════════════════════════════════════════
// 3. splitDueAndFuture — coração da Feature 1
// ══════════════════════════════════════════════════════════════
describe('splitDueAndFuture', () => {
  it('array vazio retorna ambos vazios', () => {
    expect(splitDueAndFuture([], '2026-11-19')).toEqual({ future: [], due: [] });
  });

  it('todos futuros quando nenhum passou', () => {
    const events = [
      { paymentDate: '2026-11-20' },
      { paymentDate: '2026-12-01' },
    ];
    const { future, due } = splitDueAndFuture(events, '2026-11-19');
    expect(future).toHaveLength(2);
    expect(due).toHaveLength(0);
  });

  it('todos vencidos quando todos passaram', () => {
    const events = [
      { paymentDate: '2026-10-01' },
      { paymentDate: '2026-11-01' },
    ];
    const { future, due } = splitDueAndFuture(events, '2026-11-19');
    expect(future).toHaveLength(0);
    expect(due).toHaveLength(2);
  });

  it('separa corretamente misto', () => {
    const events = [
      { paymentDate: '2026-10-15', id: 'a' }, // due
      { paymentDate: '2026-11-19', id: 'b' }, // due (hoje já entra em recebidos)
      { paymentDate: '2026-12-20', id: 'c' }, // fut
      { paymentDate: '2026-11-18', id: 'd' }, // due
    ];
    const { future, due } = splitDueAndFuture(events, '2026-11-19');
    expect(due.map((e) => e.id)).toEqual(['a', 'b', 'd']);
    expect(future.map((e) => e.id)).toEqual(['c']);
  });

  it('paymentDate === hoje já vai para RECEBIDOS (<= today)', () => {
    const events = [{ paymentDate: '2026-11-19' }];
    expect(splitDueAndFuture(events, '2026-11-19').due).toHaveLength(1);
    expect(splitDueAndFuture(events, '2026-11-19').future).toHaveLength(0);
  });

  it('não muta o array original', () => {
    const events = [{ paymentDate: '2026-10-01' }];
    const original = [...events];
    splitDueAndFuture(events, '2026-11-19');
    expect(events).toEqual(original);
  });
});

// ══════════════════════════════════════════════════════════════
// 4. reconcileDueDividends — persistência idempotente
// ══════════════════════════════════════════════════════════════
describe('reconcileDueDividends', () => {
  const upsertMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    upsertMock.mockResolvedValue({ error: null });
    vi.mocked(supabase.from).mockReturnValue({
      upsert: upsertMock,
    } as never);
    vi.mocked(isOnline).mockReturnValue(true);
  });

  it('array vazio não faz nada (no-op)', async () => {
    await reconcileDueDividends('user-1', []);
    expect(supabase.from).not.toHaveBeenCalled();
    expect(saveLocalDividends).not.toHaveBeenCalled();
  });

  it('faz upsert com ignoreDuplicates e prefixo fd-', async () => {
    const due = [makeDividend()];
    await reconcileDueDividends('user-1', due);

    expect(supabase.from).toHaveBeenCalledWith('dividend_payments');
    expect(upsertMock).toHaveBeenCalledTimes(1);

    const [rows, options] = upsertMock.mock.calls[0];
    expect(rows).toHaveLength(1);
    // Contra o schema real (types.ts → dividend_payments.Row), a coluna é `date`.
    expect(rows[0]).toMatchObject({
      id: 'fd-TIMS3-2026-11-10-0.5-DIVIDENDO',
      user_id: 'user-1',
      ticker: 'TIMS3',
      type: 'DIVIDENDO',
      date: '2026-11-10',
      source: 'auto',
      total_amount: 120,
    });
    expect(rows[0].id.startsWith('fd-')).toBe(true);
    expect(options).toEqual({
      onConflict: 'user_id,id',
      ignoreDuplicates: true,
    });
  });

  it('payload NÃO inclui payment_date (regressão)', async () => {
    await reconcileDueDividends('user-1', [makeDividend()]);
    const [rows] = upsertMock.mock.calls[0];
    expect(rows[0]).not.toHaveProperty('payment_date');
    expect(rows[0]).toHaveProperty('date', '2026-11-10');
  });

  it('é idempotente: chamar 2x gera 2 upserts mas o id é o mesmo', async () => {
    const due = [makeDividend()];
    await reconcileDueDividends('user-1', due);
    await reconcileDueDividends('user-1', due);

    expect(upsertMock).toHaveBeenCalledTimes(2);
    const idFirst = upsertMock.mock.calls[0][0][0].id;
    const idSecond = upsertMock.mock.calls[1][0][0].id;
    expect(idFirst).toBe(idSecond); // ignoreDuplicates garante 1 linha no DB
  });

  it('offline: pula o upsert do Supabase mas salva no IndexedDB', async () => {
    vi.mocked(isOnline).mockReturnValue(false);
    await reconcileDueDividends('user-1', [makeDividend()]);

    expect(supabase.from).not.toHaveBeenCalled();
    expect(saveLocalDividends).toHaveBeenCalledTimes(1);
  });

  it('online: salva tanto no Supabase quanto no IndexedDB', async () => {
    await reconcileDueDividends('user-1', [makeDividend()]);

    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(saveLocalDividends).toHaveBeenCalledTimes(1);
  });

  it('propaga erro do Supabase (para o caller logar e retentar)', async () => {
    upsertMock.mockResolvedValueOnce({ error: { message: 'boom' } });
    await expect(
      reconcileDueDividends('user-1', [makeDividend()]),
    ).rejects.toEqual({ message: 'boom' });
    // Não deve ter salvado localmente após erro do upsert
    expect(saveLocalDividends).not.toHaveBeenCalled();
  });
});

// ══════════════════════════════════════════════════════════════
// 5. Fallback de proventos ao deletar ação (Feature 5)
// ══════════════════════════════════════════════════════════════
describe('filterOrphanCandidates', () => {
  it('mantém apenas eventos cuja Data-com já passou (dateCom < today)', () => {
    const events = [
      makeDividend({ id: 'past-com-future-pay', dateCom: '2026-11-10', paymentDate: '2026-12-05' }),
      makeDividend({ id: 'today-com', dateCom: '2026-11-19', paymentDate: '2026-12-05' }),
      makeDividend({ id: 'future-com', dateCom: '2026-11-25', paymentDate: '2026-12-10' }),
      makeDividend({ id: 'past-com-due-pay', dateCom: '2026-11-01', paymentDate: '2026-11-15' }),
    ];

    const { futureOrphans, dueOrphans } = filterOrphanCandidates(events, '2026-11-19');
    expect(futureOrphans.map((d) => d.id)).toEqual(['past-com-future-pay']);
    expect(dueOrphans.map((d) => d.id)).toEqual(['past-com-due-pay']);
  });
});

describe('mergeFutureDividends', () => {
  it('mescla ativos e órfãos sem duplicar, com ativo prevalecendo', () => {
    const orphan = makeDividend({ id: 'dup-1', totalAmount: 100 });
    const orphanOnly = makeDividend({ id: 'orphan-only', ticker: 'BBSE3' });
    const active = makeDividend({ id: 'dup-1', totalAmount: 200 });

    const merged = mergeFutureDividends([active], [orphan, orphanOnly]);
    expect(merged).toHaveLength(2);
    expect(merged.find((d) => d.id === 'dup-1')?.totalAmount).toBe(200);
    expect(merged.find((d) => d.id === 'orphan-only')?.ticker).toBe('BBSE3');
  });
});

describe('buildHoldingLots', () => {
  const buy = (date: string, quantity: number) => ({ operation: 'BUY' as const, date, quantity });
  const sell = (date: string, quantity: number) => ({ operation: 'SELL' as const, date, quantity });

  it('sem transações: a posição inteira vira um lote na Data da Compra', () => {
    expect(buildHoldingLots([{ quantity: 100, startDate: '2026-12-03' }], [])).toEqual([
      buy('2026-12-03', 100),
    ]);
  });

  it('transações que explicam toda a posição (importação B3) não geram lote extra', () => {
    const txs = [buy('2026-01-10', 60), buy('2026-05-10', 40)];
    expect(buildHoldingLots([{ quantity: 100, startDate: '2026-01-10' }], txs)).toEqual(txs);
  });

  it('cadastro pelo formulário + aporte: só a parte sem transação vai para a Data da Compra', () => {
    const lots = buildHoldingLots(
      [{ quantity: 1000, startDate: '2026-01-15' }],
      [buy('2026-12-01', 300)],
    );
    expect(lots).toEqual([buy('2026-12-01', 300), buy('2026-01-15', 700)]);
  });

  it('várias linhas do mesmo ticker: transações descontam das linhas mais recentes', () => {
    const lots = buildHoldingLots(
      [
        { quantity: 200, startDate: '2026-02-01' },
        { quantity: 100, startDate: '2026-11-01' },
      ],
      [buy('2026-11-01', 100)],
    );
    expect(lots).toEqual([buy('2026-11-01', 100), buy('2026-02-01', 200)]);
  });

  it('venda registrada sem a compra: as ações vendidas existiam desde a Data da Compra', () => {
    const lots = buildHoldingLots([{ quantity: 800, startDate: '2026-01-15' }], [sell('2026-06-01', 200)]);
    expect(lots).toEqual([sell('2026-06-01', 200), buy('2026-01-15', 800), buy('2026-01-15', 200)]);
  });

  it('ignora linhas com quantidade zero e normaliza datas com horário', () => {
    expect(
      buildHoldingLots(
        [
          { quantity: 0, startDate: '2026-01-01' },
          { quantity: 50, startDate: '2026-03-04T00:00:00' },
        ],
        [],
      ),
    ).toEqual([buy('2026-03-04', 50)]);
  });
});

describe('buildFutureDividendsForTicker', () => {
  // provento com data-com 23/09/2026 e pagamento em abril de 2027
  const pssaDividend = {
    assetIssued: 'PORTO SEGURO',
    lastDatePrior: '2026-09-23T00:00:00',
    paymentDate: '2027-04-15T00:00:00',
    rate: 0.5,
    relatedTo: 'JCP',
  };

  it('sem transações: recebe quem comprou até a data-com (pela Data da Compra)', () => {
    const result = buildFutureDividendsForTicker(
      'bbse3',
      [
        {
          assetIssued: 'BB SEGURIDADE',
          lastDatePrior: '2026-11-10T00:00:00',
          paymentDate: '2026-12-01T00:00:00',
          rate: 1.5,
          relatedTo: 'Dividendo',
        },
      ],
      [],
      [{ quantity: 100, startDate: '2026-03-01' }],
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      ticker: 'BBSE3',
      dateCom: '2026-11-10',
      paymentDate: '2026-12-01',
      quantityOnDateCom: 100,
      totalAmount: 150,
    });
  });

  it('ação comprada depois da data-com NÃO recebe o provento (regressão PSSA3)', () => {
    const result = buildFutureDividendsForTicker(
      'PSSA3',
      [pssaDividend],
      [],
      [{ quantity: 200, startDate: '2026-12-03' }],
    );
    expect(result).toEqual([]);
  });

  it('compra no próprio dia da data-com ainda tem direito', () => {
    const result = buildFutureDividendsForTicker(
      'PSSA3',
      [pssaDividend],
      [],
      [{ quantity: 200, startDate: '2026-09-23' }],
    );
    expect(result[0]).toMatchObject({ quantityOnDateCom: 200, totalAmount: 100 });
  });

  it('só as ações que já estavam na carteira na data-com entram no cálculo', () => {
    // 1000 ações hoje: 700 cadastradas pelo formulário em janeiro + 300 em aporte de dezembro
    const result = buildFutureDividendsForTicker(
      'PSSA3',
      [pssaDividend],
      [{ operation: 'BUY', quantity: 300, date: '2026-12-01' }],
      [{ quantity: 1000, startDate: '2026-01-15' }],
    );
    expect(result[0]).toMatchObject({ quantityOnDateCom: 700, totalAmount: 350 });
  });

  it('soma as linhas do mesmo ticker em corretoras diferentes', () => {
    const result = buildFutureDividendsForTicker(
      'PSSA3',
      [pssaDividend],
      [],
      [
        { quantity: 100, startDate: '2026-02-01' }, // antes da data-com
        { quantity: 50, startDate: '2026-08-01' }, // antes da data-com
        { quantity: 400, startDate: '2026-10-01' }, // depois: não conta
      ],
    );
    expect(result[0]).toMatchObject({ quantityOnDateCom: 150, totalAmount: 75 });
  });
});

describe('revalidateSnapshot', () => {
  it('descarta provento sem direito e mantém os de ações excluídas', () => {
    const wrong = makeDividend({ id: 'wrong', ticker: 'TIMS3', dateCom: '2026-11-01' });
    const deleted = makeDividend({ id: 'deleted', ticker: 'BBSE3' });
    const result = revalidateSnapshot(
      [wrong, deleted],
      new Map(),
      new Map([['TIMS3', [{ quantity: 240, startDate: '2026-11-05' }]]]),
    );
    expect(result.map((d) => d.id)).toEqual(['deleted']);
  });
});

describe('preserveOrphanDividendsOnStockDelete', () => {
  const upsertMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    upsertMock.mockResolvedValue({ error: null });
    vi.mocked(supabase.from).mockReturnValue({
      upsert: upsertMock,
    } as never);
    vi.mocked(isOnline).mockReturnValue(true);
  });

  it('salva órfãos futuros pós-Data-com e reconcilia vencidos a partir do cache', async () => {
    const cached = [
      makeDividend({
        id: 'TIMS3-2026-12-10-0.5-DIVIDENDO',
        ticker: 'TIMS3',
        dateCom: '2026-11-15',
        paymentDate: '2026-12-10',
      }),
      makeDividend({
        id: 'TIMS3-2026-12-20-0.4-JCP',
        ticker: 'TIMS3',
        dateCom: '2026-11-25', // ainda não passou da Data-com
        paymentDate: '2026-12-20',
      }),
      makeDividend({
        id: 'TIMS3-2026-11-18-0.3-DIVIDENDO',
        ticker: 'TIMS3',
        dateCom: '2026-11-01',
        paymentDate: '2026-11-18', // já venceu
      }),
    ];

    await preserveOrphanDividendsOnStockDelete({
      userId: 'user-1',
      ticker: 'TIMS3',
      quantity: 240,
      startDate: '2026-01-10',
      cachedFutureDividends: cached,
      today: '2026-11-19',
    });

    expect(saveLocalOrphanFutureDividends).toHaveBeenCalledTimes(1);
    expect(saveLocalOrphanFutureDividends).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'TIMS3-2026-12-10-0.5-DIVIDENDO',
        user_id: 'user-1',
      }),
    ]);

    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(saveLocalDividends).toHaveBeenCalledTimes(1);
  });
});