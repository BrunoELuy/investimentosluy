import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import type {
  B3Position,
  B3ReportType,
  ReconcileRow,
  DividendPayment,
  B3AggregatedStock,
  B3AggregatedFixedIncome,
} from '@/types/b3';
import type { Investment, InvestmentType, RateType } from '@/types/investment';
import {
  getLocalDividends,
  saveLocalDividends,
  clearLocalDividendsByUser,
  setDividendsResetAt,
  setReconcileCacheState,
  saveLocalInvestment,
  saveLocalInvestments,
  saveLocalDeposits,
  getLocalDeposits,
  deleteLocalDeposits,
  isOnline,
} from '@/lib/offlineDb';
import { B3_DEPOSIT_NOTE } from '@/lib/b3Parser';

export interface B3Import {
  id: string;
  user_id: string;
  imported_at: string;
  report_type: string;
  file_name: string | null;
  row_count: number;
  mismatch_count: number;
  summary: unknown;
}

// ============ Tipos auxiliares ============

interface StockTransactionRow {
  id: string;
  user_id: string;
  ticker: string;
  date: string; // YYYY-MM-DD
  operation: 'BUY' | 'SELL';
  quantity: number;
  unit_price: number | null;
  total_value: number | null;
  source: string;
  created_at: string;
}

// ============ Mapeamento DB <-> DividendPayment ============

interface DividendRow {
  id: string;
  user_id: string;
  date: string;
  ticker: string;
  asset_name: string | null;
  type: string;
  type_label: string | null;
  institution: string | null;
  quantity: number | null;
  unit_price: number | null;
  total_amount: number;
  created_at: string;
}

function rowToDividend(row: DividendRow): DividendPayment {
  return {
    id: row.id,
    user_id: row.user_id,
    date: row.date,
    ticker: row.ticker,
    assetName: row.asset_name ?? '',
    type: row.type as DividendPayment['type'],
    typeLabel: row.type_label ?? row.type,
    institution: row.institution ?? '',
    quantity: Number(row.quantity) || 0,
    unitPrice: Number(row.unit_price) || 0,
    totalAmount: Number(row.total_amount),
    created_at: row.created_at,
  };
}

function dividendToRow(d: DividendPayment, userId: string): DividendRow {
  return {
    id: d.id,
    user_id: userId,
    date: d.date,
    ticker: d.ticker,
    asset_name: d.assetName,
    type: d.type,
    type_label: d.typeLabel,
    institution: d.institution,
    quantity: d.quantity,
    unit_price: d.unitPrice,
    total_amount: d.totalAmount,
    created_at: d.created_at ?? new Date().toISOString(),
  };
}

// ============ Hooks de leitura ============

export function useB3Imports() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['b3-imports', user?.id],
    queryFn: async (): Promise<B3Import[]> => {
      if (!user) return [];
      const { data, error } = await supabase
        .from('b3_imports')
        .select('*')
        .order('imported_at', { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return (data || []) as B3Import[];
    },
    enabled: !!user,
  });
}

/**
 * Busca dividendos locais e remotos, mescla e mantém o IndexedDB atualizado.
 * - Local é usado como cache offline.
 * - Remoto é a fonte de verdade para sincronização cross-device.
 */
export function useDividendPayments() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['dividend-payments', user?.id],
    queryFn: async (): Promise<DividendPayment[]> => {
      const local = await getLocalDividends(user?.id);

      if (isOnline() && user) {
        try {
          const { data, error } = await supabase
            .from('dividend_payments')
            .select('*')
            .eq('user_id', user.id);

          if (!error && data) {
            const remote = (data as DividendRow[]).map(rowToDividend);

            // Mescla por id (remoto vence em caso de conflito)
            const map = new Map<string, DividendPayment>();
            for (const d of local) map.set(d.id, d);
            for (const d of remote) map.set(d.id, d);

            const merged = Array.from(map.values());

            // Atualiza cache local com o estado consolidado
            if (merged.length > 0) {
              await saveLocalDividends(merged);
            }

            return merged.sort((a, b) => b.date.localeCompare(a.date));
          }
        } catch (err) {
          // Falha silenciosa: cai para o local
          console.warn('[useDividendPayments] Erro ao buscar remoto:', err);
        }
      }

      return local.sort((a, b) => b.date.localeCompare(a.date));
    },
    enabled: !!user,
  });
}

/**
 * Zera todos os proventos recebidos do usuário (Supabase + IndexedDB)
 * e registra a data de corte para evitar re-importação automática de eventos antigos.
 */
export function useClearDividendPayments() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('Usuário não autenticado');

      if (isOnline()) {
        const { error } = await supabase
          .from('dividend_payments')
          .delete()
          .eq('user_id', user.id);

        if (error) throw new Error(error.message);
      }

      await clearLocalDividendsByUser(user.id);

      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      await setDividendsResetAt(user.id, today);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dividend-payments'] });
      queryClient.invalidateQueries({ queryKey: ['future-dividends'] });
      toast({
        title: 'Proventos zerados',
        description: 'Todos os proventos recebidos foram removidos.',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Erro ao zerar proventos',
        description: error.message,
        variant: 'destructive',
      });
    },
  });
}

/**
 * Lista todas as transações de ações do usuário (compras e vendas).
 * Útil para calcular quantidade na Data Com de proventos futuros.
 */
export function useStockTransactions(ticker?: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['stock-transactions', user?.id, ticker ?? 'all'],
    queryFn: async (): Promise<StockTransactionRow[]> => {
      if (!user) return [];
      let query = supabase
        .from('stock_transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: true });

      if (ticker) {
        query = query.eq('ticker', ticker.toUpperCase());
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []) as StockTransactionRow[];
    },
    enabled: !!user,
  });
}

// ============ Hooks de escrita ============

export function useRegisterB3Import() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: {
      reportType: B3ReportType;
      fileName: string;
      rowCount: number;
      mismatchCount: number;
      summary?: unknown;
    }) => {
      if (!user) throw new Error('Usuário não autenticado');
      const { error } = await supabase.from('b3_imports').insert({
        user_id: user.id,
        report_type: input.reportType,
        file_name: input.fileName,
        row_count: input.rowCount,
        mismatch_count: input.mismatchCount,
        summary: (input.summary ?? null) as never,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['b3-imports'] });
    },
  });
}

/**
 * Troca os aportes de importações anteriores pelos do extrato atual, para que reimportar não
 * some tudo de novo. Aportes cadastrados à mão são mantidos.
 */
async function replaceB3Deposits(
  investmentId: string,
  userId: string,
  deposits: B3AggregatedFixedIncome['deposits'],
  now: string,
): Promise<void> {
  const newDeposits = deposits.map(d => ({
    id: crypto.randomUUID(),
    investment_id: investmentId,
    user_id: userId,
    amount: d.amount,
    deposit_date: d.deposit_date,
    notes: d.notes || B3_DEPOSIT_NOTE,
    created_at: now,
    updated_at: now,
  }));

  if (isOnline()) {
    const { data: previous, error: selectError } = await supabase
      .from('investment_deposits')
      .select('id')
      .eq('investment_id', investmentId)
      .like('notes', `${B3_DEPOSIT_NOTE}%`);
    if (selectError) throw new Error(selectError.message);

    // insere antes de apagar: se algo falhar no meio, nenhum aporte se perde
    if (newDeposits.length > 0) {
      const { error } = await supabase.from('investment_deposits').insert(newDeposits);
      if (error) throw new Error(error.message);
    }
    const previousIds = (previous ?? []).map(d => d.id);
    if (previousIds.length > 0) {
      const { error } = await supabase.from('investment_deposits').delete().in('id', previousIds);
      if (error) throw new Error(error.message);
    }
  }

  const localPrevious = (await getLocalDeposits(investmentId)).filter(d =>
    d.notes?.startsWith(B3_DEPOSIT_NOTE)
  );
  await deleteLocalDeposits(localPrevious.map(d => d.id));
  await saveLocalDeposits(newDeposits);
}

/**
 * Salva as transações do extrato e remove as de importações anteriores que não constam mais
 * nele (ex.: empréstimos de ações que eram lidos como compra). Só mexe nos tickers e no
 * período do extrato, e nunca nos aportes cadastrados à mão.
 */
async function syncB3StockTransactions(
  rows: StockTransactionRow[],
  userId: string,
  period: { start: string; end: string },
): Promise<void> {
  // O id descreve a transação por inteiro, então a que já existe não precisa ser atualizada
  // (a tabela não tem permissão de UPDATE, e sem ignoreDuplicates o lote inteiro é recusado)
  const { error } = await supabase
    .from('stock_transactions')
    .upsert(rows, { onConflict: 'user_id,id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);

  const { data: saved, error: selectError } = await supabase
    .from('stock_transactions')
    .select('id')
    .eq('user_id', userId)
    .eq('source', 'B3_IMPORT')
    .in('ticker', [...new Set(rows.map(r => r.ticker))])
    .gte('date', period.start)
    .lte('date', period.end);
  if (selectError) throw new Error(selectError.message);

  const currentIds = new Set(rows.map(r => r.id));
  const staleIds = (saved ?? []).map(r => r.id).filter(id => !currentIds.has(id));
  // em blocos, porque os ids vão na URL
  for (let i = 0; i < staleIds.length; i += 50) {
    const { error: deleteError } = await supabase
      .from('stock_transactions')
      .delete()
      .eq('user_id', userId)
      .in('id', staleIds.slice(i, i + 50));
    if (deleteError) throw new Error(deleteError.message);
  }
}

/**
 * Importa o extrato de movimentações B3:
 * - Ações ativas: cria/atualiza posições + persiste transações individuais.
 * - Renda fixa ativa: cria/atualiza posições + aportes.
 * - Posições zeradas: não criadas.
 * - Proventos: salvos localmente E no Supabase (cross-device).
 */
export function useImportB3Movements() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (params: {
      stocks: B3AggregatedStock[];
      fixedIncome: B3AggregatedFixedIncome[];
      dividends: DividendPayment[];
      existingInvestments: Investment[];
      fileName: string;
    }) => {
      if (!user) throw new Error('Usuário não autenticado');

      const { stocks, fixedIncome, dividends, existingInvestments, fileName } = params;
      const now = new Date().toISOString();
      const today = now.split('T')[0];

      // 1. Salva dividendos localmente
      const userDividends: DividendPayment[] = dividends.map(d => ({
        ...d,
        user_id: user.id,
        created_at: d.created_at ?? now,
      }));
      await saveLocalDividends(userDividends);

      // 2. Espelha dividendos no Supabase (cross-device)
      if (isOnline() && userDividends.length > 0) {
        try {
          const rows = userDividends.map(d => dividendToRow(d, user.id));
          const { error } = await supabase
            .from('dividend_payments')
            .upsert(rows, { onConflict: 'user_id,id' });
          if (error) {
            console.warn('[useImportB3Movements] Erro ao salvar dividendos no Supabase:', error.message);
          }
        } catch (err) {
          // Não bloqueia a importação por causa do sync de dividendos
          console.warn('[useImportB3Movements] Falha ao sincronizar dividendos:', err);
        }
      }

      let createdCount = 0;
      let updatedCount = 0;
      const allStockTransactionRows: StockTransactionRow[] = [];

      // 3. Ações ativas
      const activeStocks = stocks.filter(s => !s.isZeroBalance && s.totalQuantity > 0);
      for (const stock of activeStocks) {
        const existing = existingInvestments.find(
          inv => inv.type === 'ACAO' && inv.ticker && inv.ticker.toUpperCase() === stock.ticker.toUpperCase()
        );

        if (existing) {
          const updatePayload = {
            quantity: stock.totalQuantity,
            initial_value: stock.totalInvested,
            // a data do extrato define quem tem direito aos proventos (data-com)
            start_date: stock.firstDate || existing.start_date,
            last_verified_at: now,
            verified_value: stock.totalQuantity,
            b3_source: 'MOVIMENTACAO',
            updated_at: now,
          };
          if (isOnline()) {
            await supabase.from('investments').update(updatePayload).eq('id', existing.id);
          }
          await saveLocalInvestment({ ...existing, ...updatePayload });
          updatedCount++;
        } else {
          const newId = crypto.randomUUID();
          const newStock = {
            id: newId,
            user_id: user.id,
            type: 'ACAO' as InvestmentType,
            name: stock.ticker,
            ticker: stock.ticker,
            institution: stock.institution || 'B3',
            initial_value: stock.totalInvested,
            quantity: stock.totalQuantity,
            rate_type: 'NONE' as RateType,
            rate_value: 0,
            start_date: stock.firstDate || today,
            end_date: stock.lastDate || stock.firstDate || today,
            is_active: true,
            notes: `Importado da B3 (${stock.operationsCount} operações)`,
            last_verified_at: now,
            verified_value: stock.totalQuantity,
            b3_source: 'MOVIMENTACAO',
            created_at: now,
            updated_at: now,
          };
          if (isOnline()) {
            await supabase.from('investments').insert(newStock);
          }
          await saveLocalInvestment(newStock);
          createdCount++;
        }

        // 3.1 Persiste as compras e vendas (para cálculo na Data Com)
        const idCount = new Map<string, number>();
        for (const t of stock.trades) {
          const isBuy = t.operation === 'BUY';
          const baseId = `${user.id}-${stock.ticker}-${t.date}-${isBuy ? 'B' : 'S'}-${t.quantity}-${t.unitPrice ?? 0}`;
          // duas operações idênticas no mesmo dia são transações diferentes
          const repeat = (idCount.get(baseId) ?? 0) + 1;
          idCount.set(baseId, repeat);

          allStockTransactionRows.push({
            id: repeat > 1 ? `${baseId}-${repeat}` : baseId,
            user_id: user.id,
            ticker: stock.ticker.toUpperCase(),
            date: t.date,
            operation: t.operation,
            quantity: t.quantity,
            unit_price: t.unitPrice ?? null,
            total_value: t.inferred ? null : t.value,
            source: 'B3_IMPORT',
            created_at: now,
          });
        }
      }

      // 3.2 Envia todas as transações de uma só vez ao Supabase
      let savedTransactionsCount = 0;
      if (isOnline() && allStockTransactionRows.length > 0) {
        try {
          const dates = stocks.flatMap(s => s.movements.map(m => m.date)).sort();
          await syncB3StockTransactions(allStockTransactionRows, user.id, {
            start: dates[0],
            end: dates[dates.length - 1],
          });
          savedTransactionsCount = allStockTransactionRows.length;
        } catch (err) {
          console.warn('[useImportB3Movements] Falha ao sincronizar transações:', err);
        }
      }

      // 4. Renda fixa ativa
      const activeFixedIncome = fixedIncome.filter(fi => !fi.isZeroBalance && fi.netInvested > 0);
      for (const fi of activeFixedIncome) {
        const existing = fi.existingInvestmentId
          ? existingInvestments.find(inv => inv.id === fi.existingInvestmentId)
          : existingInvestments.find(
              inv =>
                inv.type === fi.type &&
                inv.institution.toLowerCase().includes(fi.institution.toLowerCase()) &&
                inv.rate_type === fi.rateType &&
                inv.rate_value === fi.rateValue
            );

        if (existing) {
          const updatePayload = {
            initial_value: fi.initialAmount,
            start_date: fi.startDate,
            last_verified_at: now,
            verified_value: fi.netInvested,
            b3_source: 'MOVIMENTACAO',
            updated_at: now,
          };
          if (isOnline()) {
            await supabase.from('investments').update(updatePayload).eq('id', existing.id);
          }
          await saveLocalInvestment({ ...existing, ...updatePayload });

          await replaceB3Deposits(existing.id, user.id, fi.deposits, now);
          updatedCount++;
        } else {
          const newId = crypto.randomUUID();
          const newInvestment = {
            id: newId,
            user_id: user.id,
            type: fi.type as InvestmentType,
            name: fi.name,
            institution: fi.institution,
            initial_value: fi.initialAmount,
            rate_type: fi.rateType,
            rate_value: fi.rateValue,
            start_date: fi.startDate || today,
            end_date: fi.endDate || today,
            is_active: true,
            notes: `Importado da B3 (${fi.operationsCount} operações)`,
            last_verified_at: now,
            verified_value: fi.netInvested,
            b3_source: 'MOVIMENTACAO',
            created_at: now,
            updated_at: now,
          };
          if (isOnline()) {
            await supabase.from('investments').insert(newInvestment);
          }
          await saveLocalInvestment(newInvestment);

          await replaceB3Deposits(newId, user.id, fi.deposits, now);
          createdCount++;
        }
      }

      // 5. Log da importação
      if (isOnline()) {
        try {
          await supabase.from('b3_imports').insert({
            user_id: user.id,
            report_type: 'MOVIMENTACAO',
            file_name: fileName,
            row_count: stocks.length + fixedIncome.length + dividends.length,
            mismatch_count: 0,
            summary: {
              createdCount,
              updatedCount,
              dividendsCount: dividends.length,
              totalDividends: dividends.reduce((s, d) => s + d.totalAmount, 0),
              stockTransactionsCount: savedTransactionsCount,
            } as never,
          });
        } catch {
          // segue em frente se o log falhar
        }
      }

      // Descarta o cálculo do dia: as transações importadas mudam os futuros proventos
      await setReconcileCacheState(user.id, { date: '', signature: '' });

      return {
        createdCount,
        updatedCount,
        dividendsCount: dividends.length,
        stockTransactionsCount: savedTransactionsCount,
      };
    },
    onSuccess: data => {
      queryClient.invalidateQueries({ queryKey: ['investments'] });
      queryClient.invalidateQueries({ queryKey: ['all-deposits'] });
      queryClient.invalidateQueries({ queryKey: ['deposits'] });
      queryClient.invalidateQueries({ queryKey: ['dividend-payments'] });
      queryClient.invalidateQueries({ queryKey: ['b3-imports'] });
      queryClient.invalidateQueries({ queryKey: ['stock-transactions'] });
      queryClient.invalidateQueries({ queryKey: ['future-dividends'] });
      toast({
        title: 'Importação concluída com sucesso!',
        description: `${data.createdCount} novos investimentos, ${data.updatedCount} atualizados, ${data.dividendsCount} proventos e ${data.stockTransactionsCount} transações de ações registradas.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Erro na importação',
        description: error.message,
        variant: 'destructive',
      });
    },
  });
}

// ============ Hooks auxiliares ============

function inferRate(indexer?: string): { rate_type: RateType; rate_value: number } {
  const value = (indexer || '').toUpperCase();
  if (value.includes('IPCA')) return { rate_type: 'IPCA', rate_value: 5 };
  if (value.includes('PRÉ') || value.includes('PRE')) return { rate_type: 'PREFIXADO', rate_value: 12 };
  if (value.includes('CDI') || value.includes('DI')) return { rate_type: 'CDI', rate_value: 100 };
  return { rate_type: 'CDI', rate_value: 100 };
}

export function useCreateFromB3() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (position: B3Position) => {
      if (!user) throw new Error('Usuário não autenticado');

      const today = new Date().toISOString().split('T')[0];
      const isStock = !!position.ticker && !position.maturityDate;
      const type: InvestmentType = isStock ? 'ACAO' : 'CDB';
      const rate = isStock
        ? { rate_type: 'NONE' as RateType, rate_value: 0 }
        : inferRate(position.indexer);

      const payload = {
        user_id: user.id,
        type,
        name: position.product,
        institution: position.issuer || position.institution || 'B3',
        initial_value: position.totalValue ?? 0,
        rate_type: rate.rate_type,
        rate_value: rate.rate_value,
        start_date: position.tradeDate ?? today,
        end_date: position.maturityDate ?? today,
        is_active: true,
        ticker: position.ticker ?? null,
        quantity: position.quantity ?? null,
        last_verified_at: new Date().toISOString(),
        verified_value: isStock ? (position.quantity ?? null) : (position.totalValue ?? null),
        b3_source: position.reportType,
      };

      const { error } = await supabase.from('investments').insert(payload);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investments'] });
      toast({ title: 'Investimento criado', description: 'Cadastrado a partir do extrato da B3.' });
    },
    onError: (error: Error) => {
      toast({ title: 'Erro ao criar investimento', description: error.message, variant: 'destructive' });
    },
  });
}

export function useApplyB3Row() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async ({ row, updateValues }: { row: ReconcileRow; updateValues: boolean }) => {
      const investment = row.investment;
      if (!investment) throw new Error('Investimento não encontrado');

      const update: {
        last_verified_at: string;
        verified_value: number | null;
        b3_source: string | null;
        updated_at: string;
        quantity?: number;
        initial_value?: number;
      } = {
        last_verified_at: new Date().toISOString(),
        verified_value: row.b3Value ?? null,
        b3_source: row.position?.reportType ?? null,
        updated_at: new Date().toISOString(),
      };

      if (updateValues && row.b3Value !== undefined) {
        if (row.metric === 'QUANTIDADE') update.quantity = row.b3Value;
        else update.initial_value = row.b3Value;
      }

      const { error } = await supabase.from('investments').update(update).eq('id', investment.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['investments'] });
      toast({
        title: variables.updateValues ? 'Valores atualizados' : 'Investimento conferido',
        description: variables.updateValues
          ? 'O investimento agora reflete o extrato da B3.'
          : 'Marcado como conferido com o extrato da B3.',
      });
    },
    onError: (error: Error) => {
      toast({ title: 'Erro ao atualizar', description: error.message, variant: 'destructive' });
    },
  });
}