import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useInvestments } from '@/hooks/useInvestments';
import { supabase } from '@/integrations/supabase/client';
import {
  saveLocalDividends,
  isOnline,
  getLocalOrphanFutureDividends,
  saveLocalOrphanFutureDividends,
  deleteLocalOrphanFutureDividends,
  getReconcileCacheState,
  setReconcileCacheState,
  getDividendsResetAt,
  getFutureDividendsSnapshot,
  saveFutureDividendsSnapshot,
} from '@/lib/offlineDb';

const QUERY_VERSION = 'v8-holdings-at-date-com';

// aceita `now` como parâmetro (default = new Date()) para testes
export function todayInBrazil(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface FutureDividend {
  id: string;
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

interface DividendEvent {
  assetIssued?: string;
  paymentDate?: string;
  rate?: number;
  relatedTo?: string;
  lastDatePrior?: string;
  approvedOn?: string;
}

interface StockTransactionLite {
  operation: 'BUY' | 'SELL';
  quantity: number;
  date: string;
}

/** Uma linha de investimento do tipo ação: quantidade atual e Data da Compra (start_date). */
export interface StockPosition {
  quantity: number;
  startDate: string;
}

export function mapRelatedTo(raw?: string): { type: FutureDividend['type']; label: string } {
  const v = (raw ?? '').toUpperCase();
  if (v.includes('JCP') || v.includes('JUROS')) return { type: 'JCP', label: 'JCP' };
  if (v.includes('DIVIDEND')) return { type: 'DIVIDENDO', label: 'Dividendo' };

  // Normaliza '' / '   ' / undefined → 'Provento', preservando rótulos customizados
  const trimmed = (raw ?? '').trim();
  return { type: 'OUTRO', label: trimmed || 'Provento' };
}

// ← Feature 4: núcleo do cálculo (aporte antes/depois da Data-com)
export function calculateQuantityAtDate(
  transactions: Array<{ date: string; operation: 'BUY' | 'SELL'; quantity: number }>,
  dateCom: string,
): number {
  let qty = 0;
  for (const tx of transactions) {
    if (tx.date > dateCom) continue;           // aportes depois da Data-com: ignorados
    if (tx.operation === 'BUY') qty += Number(tx.quantity) || 0;
    if (tx.operation === 'SELL') qty -= Number(tx.quantity) || 0;
  }
  return qty; // pode ser negativo; o caller aplica Math.max(0, ...)
}

/**
 * Monta os lotes datados de um ticker para saber quantas ações o usuário tinha em cada data-com.
 *
 * - Transações (aportes, importação B3) entram cada uma na sua data.
 * - A parte da posição que nenhuma transação explica (ex.: ação cadastrada pelo formulário,
 *   que não gera transação) entra como compra na Data da Compra da linha de investimento.
 *
 * Com várias linhas do mesmo ticker, as transações são descontadas das linhas mais recentes
 * primeiro (um aporte registrado costuma ser a compra mais nova). Se as transações somam vendas
 * líquidas, as ações vendidas existiam antes: elas voltam como compra na Data da Compra mais antiga.
 */
export function buildHoldingLots(
  positions: StockPosition[],
  txs: StockTransactionLite[],
): StockTransactionLite[] {
  const lots: StockTransactionLite[] = txs.map((tx) => ({
    operation: tx.operation,
    quantity: Number(tx.quantity) || 0,
    date: tx.date.split('T')[0],
  }));

  const rows = positions
    .map((p) => ({ quantity: Math.max(0, Number(p.quantity) || 0), date: p.startDate.split('T')[0] }))
    .filter((p) => p.quantity > 0)
    .sort((a, b) => b.date.localeCompare(a.date)); // mais recente primeiro
  if (rows.length === 0) return lots;

  const netTx = lots.reduce((acc, l) => acc + (l.operation === 'BUY' ? l.quantity : -l.quantity), 0);

  let explainedByTx = Math.max(0, netTx);
  for (const row of rows) {
    const covered = Math.min(row.quantity, explainedByTx);
    explainedByTx -= covered;
    const untracked = row.quantity - covered;
    if (untracked > 0) lots.push({ operation: 'BUY', quantity: untracked, date: row.date });
  }

  if (netTx < 0) {
    const oldest = rows[rows.length - 1];
    lots.push({ operation: 'BUY', quantity: -netTx, date: oldest.date });
  }

  return lots;
}

export function splitDueAndFuture<T extends { paymentDate: string }>(
  events: T[],
  today: string,
): { future: T[]; due: T[] } {
  const future: T[] = [];
  const due: T[] = [];
  for (const e of events) {
    if (e.paymentDate <= today) due.push(e);
    else future.push(e);
  }
  return { future, due };
}

/**
 * Converte eventos brutos da Edge Function `stock-dividends` em `FutureDividend[]`.
 * Só entram as ações que o usuário já tinha na data-com (ver `buildHoldingLots`).
 */
export function buildFutureDividendsForTicker(
  ticker: string,
  dividends: DividendEvent[],
  txs: StockTransactionLite[],
  positions: StockPosition[],
): FutureDividend[] {
  const normalizedTicker = ticker.toUpperCase();
  const result: FutureDividend[] = [];
  const lots = buildHoldingLots(positions, txs);

  for (const d of dividends) {
    if (!d.paymentDate || d.rate == null) continue;
    if (!d.lastDatePrior && !d.approvedOn) continue;

    const dateCom = (d.lastDatePrior ?? d.approvedOn!).split('T')[0];
    const paymentDate = d.paymentDate.split('T')[0];
    const { type, label } = mapRelatedTo(d.relatedTo);

    const qty = Math.max(0, calculateQuantityAtDate(lots, dateCom));
    if (qty <= 0) continue; // não tinha a ação na data-com: não recebe este provento

    result.push({
      id: `${normalizedTicker}-${paymentDate}-${d.rate}-${type}`,
      ticker: normalizedTicker,
      assetName: d.assetIssued || normalizedTicker,
      type,
      typeLabel: label,
      dateCom,
      paymentDate,
      valuePerShare: d.rate,
      quantityOnDateCom: qty,
      totalAmount: qty * d.rate,
    });
  }

  return result;
}

/**
 * Recalcula proventos do snapshot local com a carteira atual, para que um provento sem
 * direito salvo anteriormente não seja registrado como recebido no dia do pagamento.
 * Tickers fora da carteira são mantidos (ação excluída depois da data-com).
 */
export function revalidateSnapshot(
  snapshot: FutureDividend[],
  txByTicker: Map<string, StockTransactionLite[]>,
  positionsByTicker: Map<string, StockPosition[]>,
): FutureDividend[] {
  return snapshot.flatMap((event) => {
    const positions = positionsByTicker.get(event.ticker);
    if (!positions) return [event];
    const lots = buildHoldingLots(positions, txByTicker.get(event.ticker) ?? []);
    const qty = Math.max(0, calculateQuantityAtDate(lots, event.dateCom));
    if (qty <= 0) return [];
    return [{ ...event, quantityOnDateCom: qty, totalAmount: qty * event.valuePerShare }];
  });
}

/**
 * Seleciona apenas proventos cuja Data-com já passou (`dateCom < today`),
 * separando os que ainda serão pagos (`futureOrphans`) dos já vencidos (`dueOrphans`).
 */
export function filterOrphanCandidates(
  events: FutureDividend[],
  today: string,
): { futureOrphans: FutureDividend[]; dueOrphans: FutureDividend[] } {
  const postDateCom = events.filter((e) => e.dateCom < today);
  const { future, due } = splitDueAndFuture(postDateCom, today);
  return { futureOrphans: future, dueOrphans: due };
}

/**
 * Mescla proventos de ações ativas com proventos órfãos preservados.
 * Em caso de colisão de `id` (ex: usuário recriou a ação), o ativo prevalece.
 */
export function mergeFutureDividends(
  active: FutureDividend[],
  orphans: FutureDividend[],
): FutureDividend[] {
  const byId = new Map<string, FutureDividend>();
  for (const o of orphans) byId.set(o.id, o);
  for (const a of active) byId.set(a.id, a);
  return Array.from(byId.values());
}

export async function reconcileDueDividends(
  userId: string,
  due: FutureDividend[],
): Promise<void> {
  if (due.length === 0) return;

  const now = new Date().toISOString();

  const rows = due.map((d) => ({
    id: `fd-${d.id}`,
    user_id: userId,
    date: d.paymentDate,
    ticker: d.ticker,
    asset_name: d.assetName,
    type: d.type,
    type_label: d.typeLabel,
    institution: null,
    quantity: d.quantityOnDateCom,
    unit_price: d.valuePerShare,
    total_amount: d.totalAmount,
    source: 'auto',
    created_at: now,
  }));

  if (isOnline()) {
    const { error } = await supabase
      .from('dividend_payments')
      .upsert(rows, { onConflict: 'user_id,id', ignoreDuplicates: true });
    if (error) throw error;
  }

  await saveLocalDividends(
    rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      date: r.date,
      ticker: r.ticker,
      assetName: r.asset_name ?? '',
      type: r.type as 'DIVIDENDO' | 'JCP' | 'OUTRO',
      typeLabel: r.type_label ?? r.type,
      institution: '',
      quantity: r.quantity ?? 0,
      unitPrice: r.unit_price ?? 0,
      totalAmount: r.total_amount,
      created_at: r.created_at,
    })),
  );

  console.log(
    `[useFutureDividends] ${rows.length} provento(s) vencido(s) registrado(s) como recebido(s).`,
  );
}

/**
 * Preserva futuros proventos cuja Data-com já passou quando o usuário exclui uma ação.
 * - Eventos com pagamento futuro ficam salvos em `orphan_future_dividends` para continuar
 *   aparecendo em Futuros Proventos e serem reconciliados automaticamente quando vencerem.
 * - Eventos já vencidos são reconciliados imediatamente em `dividend_payments`.
 */
export async function preserveOrphanDividendsOnStockDelete(params: {
  userId: string;
  ticker: string;
  quantity: number;
  /** Data da Compra (start_date) da linha de investimento excluída. */
  startDate: string;
  cachedFutureDividends?: FutureDividend[];
  today?: string;
}): Promise<void> {
  const normalizedTicker = params.ticker.toUpperCase();
  const today = params.today ?? todayInBrazil();

  let candidates: FutureDividend[] = (params.cachedFutureDividends ?? []).filter(
    (d) => d.ticker.toUpperCase() === normalizedTicker,
  );

  if (candidates.length === 0 && isOnline()) {
    const [{ data: fnData, error: fnError }, { data: txData, error: txError }] =
      await Promise.all([
        supabase.functions.invoke('stock-dividends', {
          body: { tickers: [normalizedTicker] },
        }),
        supabase
          .from('stock_transactions')
          .select('operation, quantity, date')
          .eq('user_id', params.userId)
          .eq('ticker', normalizedTicker),
      ]);

    if (fnError) throw fnError;
    if (txError) throw txError;

    const dividends: DividendEvent[] =
      fnData?.dividends?.[normalizedTicker] ?? [];
    const txs = (txData ?? []) as StockTransactionLite[];
    candidates = buildFutureDividendsForTicker(
      normalizedTicker,
      dividends,
      txs,
      [{ quantity: params.quantity, startDate: params.startDate }],
    );
  }

  if (candidates.length === 0) return;

  const { futureOrphans, dueOrphans } = filterOrphanCandidates(candidates, today);

  if (futureOrphans.length > 0) {
    await saveLocalOrphanFutureDividends(
      futureOrphans.map((d) => ({ ...d, user_id: params.userId })),
    );
  }

  if (dueOrphans.length > 0) {
    await reconcileDueDividends(params.userId, dueOrphans);
  }
}

export function useFutureDividends() {
  const { user } = useAuth();
  const { data: investments = [] } = useInvestments();
  const queryClient = useQueryClient();

  const stocks = investments.filter((i) => i.type === 'ACAO' && i.ticker);

  const tickers = Array.from(
    new Set(stocks.map((i) => i.ticker!.toUpperCase())),
  ).sort();

  // inclui a Data da Compra: mudar a data muda quem tem direito aos proventos
  const positionsSignature = stocks
    .map((i) => `${i.ticker!.toUpperCase()}:${i.quantity ?? 0}:${i.start_date}`)
    .sort()
    .join('|');

  return useQuery({
    queryKey: [
      'future-dividends',
      QUERY_VERSION,
      user?.id,
      tickers.join(','),
      positionsSignature,
    ],
    queryFn: async (): Promise<FutureDividend[]> => {
      if (!user) return [];

      const [orphans, snapshot, resetAt, reconcileCache] = await Promise.all([
        getLocalOrphanFutureDividends(user.id),
        getFutureDividendsSnapshot<FutureDividend>(user.id),
        getDividendsResetAt(user.id),
        getReconcileCacheState(user.id),
      ]);

      const today = todayInBrazil();
      const alreadyReconciledToday =
        reconcileCache?.date === today &&
        reconcileCache?.signature === positionsSignature;

      if (tickers.length === 0 && orphans.length === 0 && snapshot.length === 0) {
        return [];
      }

      // Se já reconciliou hoje com a mesma carteira, retorna o snapshot futuro sem reprocessar
      if (alreadyReconciledToday && snapshot.length > 0) {
        const { future } = splitDueAndFuture(snapshot, today);
        return future.sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
      }

      console.group('[useFutureDividends] Buscando futuros proventos');
      console.log('Tickers:', tickers);
      console.log('Posições:', positionsSignature);

      const all: FutureDividend[] = [];
      const txByTicker = new Map<string, StockTransactionLite[]>();
      // todas as linhas do mesmo ticker (ex.: duas corretoras) entram na conta
      const positionsByTicker = new Map<string, StockPosition[]>();

      if (tickers.length > 0) {
        const { data: fnData, error: fnError } = await supabase.functions.invoke(
          'stock-dividends',
          { body: { tickers } },
        );

        if (fnError) {
          console.error('[useFutureDividends] Edge function error:', fnError);
          console.groupEnd();
          throw new Error(fnError.message);
        }

        const dividendsByTicker: Record<string, DividendEvent[]> =
          fnData?.dividends ?? {};

        const { data: txData, error: txError } = await supabase
          .from('stock_transactions')
          .select('operation, quantity, date, ticker')
          .eq('user_id', user.id);

        if (txError) {
          console.error('[useFutureDividends] Erro ao buscar transações:', txError);
          console.groupEnd();
          throw new Error(txError.message);
        }

        const transactions = (txData ?? []) as (StockTransactionLite & {
          ticker: string;
        })[];

        for (const tx of transactions) {
          const key = tx.ticker.toUpperCase();
          if (!txByTicker.has(key)) txByTicker.set(key, []);
          txByTicker.get(key)!.push(tx);
        }

        for (const s of stocks) {
          const key = s.ticker!.toUpperCase();
          if (!positionsByTicker.has(key)) positionsByTicker.set(key, []);
          positionsByTicker.get(key)!.push({ quantity: s.quantity ?? 0, startDate: s.start_date });
        }

        for (const [ticker, dividends] of Object.entries(dividendsByTicker)) {
          const txs = txByTicker.get(ticker) ?? [];
          const positions = positionsByTicker.get(ticker) ?? [];
          all.push(
            ...buildFutureDividendsForTicker(ticker, dividends, txs, positions),
          );
        }
      }

      const orphanFutureDividends: FutureDividend[] = orphans.map(
        ({ user_id: _userId, ...rest }) => rest,
      );
      const snapshotDueCandidates = revalidateSnapshot(
        snapshot.filter((s) => s.paymentDate <= today),
        txByTicker,
        positionsByTicker,
      );
      const merged = mergeFutureDividends(
        all,
        mergeFutureDividends(orphanFutureDividends, snapshotDueCandidates),
      );

      const { future, due } = splitDueAndFuture(merged, today);
      const dueToReconcile = resetAt
        ? due.filter((d) => d.paymentDate > resetAt)
        : due;

      console.log(
        `Eventos: ${merged.length} · ${future.length} futuros · ${dueToReconcile.length} vencidos (ref. ${today})`,
      );

      await saveFutureDividendsSnapshot(user.id, future);

      if (dueToReconcile.length > 0 && !alreadyReconciledToday) {
        try {
          await reconcileDueDividends(user.id, dueToReconcile);
          const orphanIds = new Set(orphans.map((o) => o.id));
          const reconciledOrphanIds = dueToReconcile
            .map((d) => d.id)
            .filter((id) => orphanIds.has(id));
          if (reconciledOrphanIds.length > 0) {
            await deleteLocalOrphanFutureDividends(reconciledOrphanIds);
          }
          queryClient.invalidateQueries({ queryKey: ['dividend-payments'] });
        } catch (err) {
          console.error(
            '[useFutureDividends] Falha ao reconciliar vencidos (retenta no próximo fetch):',
            err,
          );
        }
      }

      await setReconcileCacheState(user.id, {
        date: today,
        signature: positionsSignature,
      });

      console.groupEnd();

      return future.sort((a, b) =>
        a.paymentDate.localeCompare(b.paymentDate),
      );
    },
    enabled: !!user,
    staleTime: 12 * 60 * 60 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    gcTime: 0,
  });
}