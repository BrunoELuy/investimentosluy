import * as XLSX from 'xlsx';
import type {
  B3ParseResult,
  B3Position,
  B3ReportType,
  B3MovementRow,
  DividendPayment,
  DividendType,
  B3AggregatedStock,
  B3AggregatedFixedIncome,
  B3StockTrade,
  B3MovementsConsolidation,
} from '@/types/b3';

/** início da observação dos aportes criados pela importação; identifica o que pode ser substituído */
export const B3_DEPOSIT_NOTE = 'Aporte importado da B3';

/** remove accents / lowercase / trim so header matching is resilient */
export function normalizeKey(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function findKey(row: Record<string, unknown>, candidates: string[]): string | undefined {
  const entries = Object.keys(row).map(k => [normalizeKey(k), k] as const);
  for (const candidate of candidates) {
    const target = normalizeKey(candidate);
    const exact = entries.find(([n]) => n === target);
    if (exact) return exact[1];
  }
  for (const candidate of candidates) {
    const target = normalizeKey(candidate);
    const partial = entries.find(([n]) => n.includes(target));
    if (partial) return partial[1];
  }
  return undefined;
}

function getValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const key = findKey(row, candidates);
  return key ? row[key] : undefined;
}

export function parseNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const cleaned = String(value)
    .replace(/[R$\s]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** B3 files use dd/MM/yyyy; xlsx may also hand us a serial date */
export function parseDate(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) return value.toISOString().split('T')[0];
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return undefined;
    const iso = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d));
    return iso.toISOString().split('T')[0];
  }
  const text = String(value).trim();
  const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  return undefined;
}

function detectReportType(headers: string[]): B3ReportType {
  const normalized = headers.map(normalizeKey);
  const has = (needle: string) => normalized.some(h => h.includes(normalizeKey(needle)));

  if (has('entrada/saida') || has('entrada / saida') || (has('movimentacao') && (has('valor da operacao') || has('entrada')))) {
    return 'MOVIMENTACAO';
  }
  if (has('data do negocio') || has('tipo de movimentacao')) return 'NEGOCIACAO';
  if (has('vencimento') && (has('emissor') || has('indexador'))) return 'RENDA_FIXA';
  if (has('codigo de negociacao') || has('escriturador') || has('preco de fechamento')) return 'ACOES';
  return 'DESCONHECIDO';
}

/** the header row is not always the first row of the sheet */
function extractRows(sheet: XLSX.WorkSheet): { headers: string[]; rows: Record<string, unknown>[] } {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: true });

  let headerIndex = -1;
  for (let i = 0; i < Math.min(matrix.length, 20); i++) {
    const row = (matrix[i] || []).map(c => normalizeKey(String(c ?? '')));
    const filled = row.filter(Boolean).length;
    const looksLikeHeader = filled >= 3 && row.some(c =>
      ['produto', 'instituicao', 'quantidade', 'codigo de negociacao', 'data do negocio', 'emissor', 'entrada', 'movimentacao'].some(k => c.includes(k))
    );
    if (looksLikeHeader) {
      headerIndex = i;
      break;
    }
  }

  if (headerIndex === -1) return { headers: [], rows: [] };

  const headers = (matrix[headerIndex] || []).map(c => String(c ?? '').trim());
  const rows: Record<string, unknown>[] = [];

  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const values = matrix[i] || [];
    if (values.every(v => v === null || v === undefined || String(v).trim() === '')) continue;
    const row: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      if (header) row[header] = values[index];
    });
    rows.push(row);
  }

  return { headers, rows };
}

function parseMovementRow(row: Record<string, unknown>): B3MovementRow | null {
  const product = String(getValue(row, ['Produto', 'Ativo', 'Código de Negociação']) ?? '').trim();
  if (!product) return null;

  const rawDateVal = getValue(row, ['Data', 'Data do Negócio', 'Data da Operação']);
  const date = parseDate(rawDateVal);
  if (!date) return null;

  const entryExit = String(getValue(row, ['Entrada/Saída', 'Entrada/Saida', 'Entrada / Saída', 'Entrada / Saida', 'Tipo']) ?? 'Credito').trim();
  const movementType = String(getValue(row, ['Movimentação', 'Movimentacao', 'Tipo de Movimentação']) ?? '').trim();
  const institution = String(getValue(row, ['Instituição', 'Instituicao', 'Corretora']) ?? 'B3').trim();
  const quantity = parseNumber(getValue(row, ['Quantidade', 'Quantidade Disponível', 'Qtd']));
  const unitPrice = parseNumber(getValue(row, ['Preço unitário', 'Preço Unitário', 'Preco unitario', 'Preço']));
  let operationValue = parseNumber(getValue(row, ['Valor da Operação', 'Valor da Operacao', 'Valor Total', 'Valor']));

  if (operationValue === undefined && unitPrice !== undefined && quantity !== undefined) {
    operationValue = unitPrice * quantity;
  }

  return {
    entryExit,
    date,
    rawDate: String(rawDateVal ?? date),
    movementType,
    product,
    institution,
    quantity,
    unitPrice,
    operationValue,
    raw: row,
  };
}

export function extractAssetPrefix(product: string): { prefix: string; fullName: string; isFixedIncome: boolean; type: 'CDB' | 'LCA' | 'ACAO' } {
  const clean = String(product || '').trim();
  const parts = clean.split('-');
  const firstPart = parts[0].trim().toUpperCase();

  if (firstPart === 'CDB') {
    return { prefix: 'CDB', fullName: clean, isFixedIncome: true, type: 'CDB' };
  }
  if (firstPart === 'LCA' || firstPart === 'LCI') {
    return { prefix: 'LCA', fullName: clean, isFixedIncome: true, type: 'LCA' };
  }

  // Stock ticker (e.g. BBSE3, ITUB4, ALOS3, TIMS3, RANI3, LEVE3)
  return { prefix: firstPart, fullName: clean, isFixedIncome: false, type: 'ACAO' };
}

function detectDividendType(movementType: string): { isDividend: boolean; type: DividendType; typeLabel: string } {
  const norm = normalizeKey(movementType);
  if (norm.includes('dividendo')) {
    return { isDividend: true, type: 'DIVIDENDO', typeLabel: 'Dividendo' };
  }
  if (norm.includes('juros sobre capital') || norm.includes('jcp')) {
    return { isDividend: true, type: 'JCP', typeLabel: 'Juros Sobre Capital Próprio' };
  }
  if (norm.includes('rendimento')) {
    return { isDividend: true, type: 'RENDIMENTO', typeLabel: 'Rendimento' };
  }
  if (norm.includes('pagamento de juros') || norm.includes('juros')) {
    return { isDividend: true, type: 'JUROS_RF', typeLabel: 'Pagamento de Juros' };
  }
  return { isDividend: false, type: 'OUTRO', typeLabel: movementType };
}

/** prazo para as ações saírem ou voltarem depois que um empréstimo começa ou termina */
const LOAN_SETTLEMENT_DAYS = 7;

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/**
 * Separa compras e vendas reais das movimentações de empréstimo (aluguel) de um ativo.
 *
 * No extrato, emprestar ações gera um débito de "Transferência - Liquidação", e recebê-las de
 * volta gera um crédito do mesmo tipo, às vezes com preço e valor, igual a uma compra. O que
 * diferencia são as linhas "Empréstimo" da mesma quantidade:
 * - início: sem valor, com um par de "Transferência" (débito e crédito) no mesmo dia;
 * - fim: com o valor da remuneração (ou sem valor, quando ela é menor que um centavo);
 * - renovação: sem valor, com a remuneração em uma linha separada de quantidade zero.
 */
export function extractStockTrades(
  movements: B3MovementRow[],
  fileEndDate: string,
): { trades: B3StockTrade[]; lentQuantity: number } {
  const trades: B3StockTrade[] = [];
  const deliveries: Array<{ date: string; quantity: number }> = [];
  let returns: Array<{ date: string; quantity: number; certain: boolean }> = [];
  let lentQuantity = 0;

  const takeMatch = (list: Array<{ date: string; quantity: number }>, quantity: number, date: string) => {
    const index = list.findIndex(
      p => p.quantity === quantity && daysBetween(p.date, date) <= LOAN_SETTLEMENT_DAYS
    );
    if (index >= 0) list.splice(index, 1);
    return index >= 0;
  };

  // Empréstimo encerrado sem as ações voltarem: foram vendidas, e a B3 compensou a venda com a
  // devolução. Sem certeza do encerramento, era uma renovação.
  const expireReturns = (date: string) => {
    returns = returns.filter(r => {
      if (daysBetween(r.date, date) <= LOAN_SETTLEMENT_DAYS) return true;
      if (r.certain) {
        trades.push({ date: r.date, operation: 'SELL', quantity: r.quantity, value: 0, inferred: true });
      } else {
        lentQuantity += r.quantity;
      }
      return false;
    });
  };

  const byDate = new Map<string, B3MovementRow[]>();
  for (const mov of movements) {
    if (!byDate.has(mov.date)) byDate.set(mov.date, []);
    byDate.get(mov.date)!.push(mov);
  }

  for (const date of [...byDate.keys()].sort()) {
    expireReturns(date);

    const rows = byDate.get(date)!.map(mov => ({
      type: normalizeKey(mov.movementType),
      isDebit: normalizeKey(mov.entryExit || 'Credito') === 'debito',
      quantity: mov.quantity ?? 0,
      unitPrice: mov.unitPrice,
      value: mov.operationValue ?? (mov.unitPrice ?? 0) * (mov.quantity ?? 0),
    }));
    const isLoan = (r: (typeof rows)[number]) => r.type.startsWith('emprestimo');
    const transferDebits = rows.filter(r => r.type === 'transferencia' && r.isDebit).map(r => r.quantity);

    // 1. Empréstimos do dia: inícios antes dos encerramentos (os dois podem cair no mesmo dia)
    const loans = rows.filter(r => isLoan(r) && r.quantity > 0);
    const feeRows = rows.filter(r => isLoan(r) && r.quantity === 0 && r.value > 0).length;
    const startLoan = (quantity: number) => {
      lentQuantity += quantity;
      deliveries.push({ date, quantity });
    };
    const endLoan = (quantity: number, certain: boolean) => {
      lentQuantity -= quantity;
      returns.push({ date, quantity, certain });
    };

    const unpairedTransfers = [...transferDebits];
    const undefinedLoans: number[] = [];
    for (const loan of loans.filter(r => !(r.value > 0))) {
      const pair = unpairedTransfers.indexOf(loan.quantity);
      if (pair >= 0) {
        unpairedTransfers.splice(pair, 1);
        startLoan(loan.quantity);
      } else {
        undefinedLoans.push(loan.quantity);
      }
    }
    for (const loan of loans.filter(r => r.value > 0)) {
      // sem empréstimo em aberto, ele começou antes do período do extrato
      if (lentQuantity >= loan.quantity) endLoan(loan.quantity, true);
    }
    const allRenewed = undefinedLoans.length <= feeRows;
    for (const quantity of undefinedLoans) {
      if (lentQuantity < quantity) startLoan(quantity);
      else if (!allRenewed) endLoan(quantity, false);
    }

    // 2. Compras, vendas e demais entradas
    for (const row of rows) {
      if (isLoan(row) || row.type.startsWith('reembolso') || row.quantity <= 0) continue;
      const { quantity, unitPrice, value } = row;
      const isSettlement = row.type.includes('liquidacao');

      if (row.isDebit) {
        if (!isSettlement && !row.type.includes('venda')) continue;
        if (isSettlement && takeMatch(deliveries, quantity, date)) continue;
        // venda sempre tem preço; sem ele é a entrega de ações emprestadas
        if (!(value > 0)) continue;
        trades.push({ date, operation: 'SELL', quantity, unitPrice, value });
      } else {
        if (isSettlement && takeMatch(returns, quantity, date)) continue;
        const isPurchase = isSettlement || row.type.includes('compra') || row.type.includes('aplicacao');
        // outras entradas com valor (ex.: bonificação); transferência entre corretoras não conta
        const isMovedBetweenBrokers = row.type === 'transferencia' && transferDebits.includes(quantity);
        if (!isPurchase && (!(value > 0) || isMovedBetweenBrokers)) continue;
        trades.push({ date, operation: 'BUY', quantity, unitPrice, value });
      }
    }
  }

  expireReturns(fileEndDate);
  for (const pending of returns) lentQuantity += pending.quantity; // ainda vão voltar

  trades.sort(
    (a, b) => a.date.localeCompare(b.date) || a.operation.localeCompare(b.operation) // BUY antes de SELL
  );
  return { trades, lentQuantity };
}

interface FixedIncomeLot {
  code: string;
  date: string;
  principal: number;
  units: number;
}

/** "CDB - CDB32657GRD - BANCO X" -> "CDB32657GRD" */
function extractFixedIncomeCode(product: string): string {
  return (product.split(' - ')[1] ?? '').trim().toUpperCase();
}

/**
 * Abate um resgate das aplicações do mesmo título e devolve o valor que não encontrou aplicação.
 * O valor resgatado inclui juros, então o principal é reduzido pela quantidade, não pelo valor.
 */
function redeemFromLots(lots: FixedIncomeLot[], code: string, units: number, amount: number): number {
  const byUnits = units > 0;
  const total = byUnits ? units : amount;
  let left = total;
  for (const lot of lots) {
    if (lot.code !== code || left <= 0) continue;
    const available = byUnits && lot.units > 0 ? lot.units : lot.principal;
    if (available <= 0) continue;
    const taken = Math.min(left, available);
    const remaining = 1 - taken / available;
    lot.principal *= remaining;
    lot.units *= remaining;
    left -= taken;
  }
  return total > 0 ? (amount * left) / total : 0;
}

/**
 * Consolidates all movements from spreadsheet in strict chronological order.
 * - Stocks: computes net quantity and weighted average purchase price.
 * - Stock lending rows are not purchases or sales (see extractStockTrades).
 * - Fixed Income (CDB/LCA): groups by institution; each redemption is matched to its own title.
 * - Zero balance positions (e.g. bought 260 and sold 260) are marked as isZeroBalance: true.
 * - Proventos (Dividends/JCP) are extracted and preserved 100% even for zero balance assets.
 */
export function consolidateMovements(movements: B3MovementRow[]): B3MovementsConsolidation {
  // 1. Sort strictly chronological: oldest date to newest date
  const sorted = [...movements].sort((a, b) => a.date.localeCompare(b.date));

  const dividends: DividendPayment[] = [];
  const stockMap = new Map<string, B3MovementRow[]>();

  const fixedIncomeMap = new Map<string, {
    key: string;
    type: 'CDB' | 'LCA';
    institution: string;
    name: string;
    totalApplied: number;
    totalRedeemed: number;
    startDate: string;
    lots: FixedIncomeLot[];
    unmatchedRedemptions: Array<{ code: string; date: string; amount: number }>;
    operationsCount: number;
    movements: B3MovementRow[];
  }>();

  for (const mov of sorted) {
    const { prefix, fullName, isFixedIncome, type } = extractAssetPrefix(mov.product);
    const divCheck = detectDividendType(mov.movementType);

    // 1. Check if this is a Provento (Dividendo, JCP, Rendimento, Juros)
    if (divCheck.isDividend) {
      dividends.push({
        id: `div-${mov.date}-${prefix}-${dividends.length}`,
        date: mov.date,
        ticker: prefix,
        assetName: fullName,
        type: divCheck.type,
        typeLabel: divCheck.typeLabel,
        institution: mov.institution,
        quantity: mov.quantity ?? 0,
        unitPrice: mov.unitPrice ?? 0,
        totalAmount: mov.operationValue ?? ((mov.quantity ?? 0) * (mov.unitPrice ?? 0)),
      });
      continue;
    }

    // 2. Fixed Income Movements (CDB / LCA)
    if (isFixedIncome) {
      const groupKey = `${type}_${normalizeKey(mov.institution)}`;
      const existing = fixedIncomeMap.get(groupKey) || {
        key: groupKey,
        type,
        institution: mov.institution,
        name: `${mov.institution} ${type}`,
        totalApplied: 0,
        totalRedeemed: 0,
        startDate: mov.date,
        lots: [],
        unmatchedRedemptions: [],
        operationsCount: 0,
        movements: [],
      };

      existing.operationsCount += 1;
      existing.movements.push(mov);

      const normMov = normalizeKey(mov.movementType);
      const entryExitLower = (mov.entryExit || 'Credito').toLowerCase();
      const isRedemption = normMov.includes('resgate') || normMov.includes('vencimento') || entryExitLower === 'debito';

      const code = extractFixedIncomeCode(mov.product);
      const amount = mov.operationValue ?? 0;
      if (isRedemption) {
        existing.totalRedeemed += amount;
        const unmatched = redeemFromLots(existing.lots, code, mov.quantity ?? 0, amount);
        if (unmatched > 0.01) {
          existing.unmatchedRedemptions.push({ code, date: mov.date, amount: Math.round(unmatched * 100) / 100 });
        }
      } else {
        existing.lots.push({ code, date: mov.date, principal: amount, units: mov.quantity ?? 0 });
        existing.totalApplied += amount;
      }

      fixedIncomeMap.set(groupKey, existing as typeof existing & { type: 'CDB' | 'LCA' });
      continue;
    }

    // 3. Stock Movements (Ações / BDRs / FIIs)
    if (!stockMap.has(prefix)) stockMap.set(prefix, []);
    stockMap.get(prefix)!.push(mov);
  }

  // Finalize Stocks Consolidation
  const fileEndDate = sorted.length > 0 ? sorted[sorted.length - 1].date : '';
  const stocks: B3AggregatedStock[] = Array.from(stockMap.entries()).map(([ticker, stockMovements]) => {
    const { trades, lentQuantity } = extractStockTrades(stockMovements, fileEndDate);
    let totalQuantity = 0;
    let totalInvested = 0;
    let totalBoughtQty = 0;
    let totalSoldQty = 0;
    let firstDate = stockMovements[0].date;

    for (const trade of trades) {
      if (trade.operation === 'BUY') {
        // firstDate = início da posição atual: recomeça se a ação foi zerada e recomprada
        if (totalQuantity === 0) firstDate = trade.date;
        totalBoughtQty += trade.quantity;
        totalQuantity += trade.quantity;
        totalInvested += trade.value;
      } else {
        totalSoldQty += trade.quantity;
        const currentAvgPrice = totalQuantity > 0 ? totalInvested / totalQuantity : 0;
        totalQuantity = Math.max(0, totalQuantity - trade.quantity);
        totalInvested = totalQuantity * currentAvgPrice;
      }
    }

    const rawAvg = totalQuantity > 0 ? totalInvested / totalQuantity : 0;
    return {
      ticker,
      productName: extractAssetPrefix(stockMovements[0].product).fullName,
      institution: stockMovements[0].institution,
      totalQuantity,
      averagePrice: Math.round(rawAvg * 10000) / 10000,
      totalInvested,
      isZeroBalance: totalQuantity <= 0 || totalInvested <= 0.01,
      firstDate,
      lastDate: stockMovements[stockMovements.length - 1].date,
      totalBoughtQty,
      totalSoldQty,
      operationsCount: stockMovements.length,
      lentQuantity,
      trades,
      movements: stockMovements,
    };
  });

  // Finalize Fixed Income Consolidation
  const fixedIncome: B3AggregatedFixedIncome[] = Array.from(fixedIncomeMap.values()).map(fi => {
    // Cada aplicação que ainda tem saldo rende desde a sua própria data
    const openLots = fi.lots
      .map(lot => ({ ...lot, principal: Math.round(lot.principal * 100) / 100 }))
      .filter(lot => lot.principal > 0.01);
    const netInvested = Math.round(openLots.reduce((sum, lot) => sum + lot.principal, 0) * 100) / 100;
    const isZeroBalance = openLots.length === 0;
    const startDate = openLots[0]?.date ?? fi.startDate;

    // Default maturity date = 2 years after start date
    const startYear = startDate ? parseInt(startDate.split('-')[0], 10) : new Date().getFullYear();
    const defaultEndYear = (Number.isNaN(startYear) ? new Date().getFullYear() : startYear) + 2;
    const defaultEndDate = startDate
      ? `${defaultEndYear}-${startDate.split('-')[1] || '12'}-${startDate.split('-')[2] || '31'}`
      : `${new Date().getFullYear() + 2}-12-31`;

    return {
      key: fi.key,
      type: fi.type,
      institution: fi.institution,
      name: `${fi.institution} ${fi.type} 100% CDI`,
      totalApplied: Math.round(fi.totalApplied * 100) / 100,
      totalRedeemed: Math.round(fi.totalRedeemed * 100) / 100,
      netInvested,
      initialAmount: openLots[0]?.principal ?? 0,
      unmatchedRedemptions: fi.unmatchedRedemptions,
      isZeroBalance,
      startDate: startDate || new Date().toISOString().split('T')[0],
      endDate: defaultEndDate,
      rateType: 'CDI',
      rateValue: 100,
      deposits: openLots.slice(1).map(lot => ({
        amount: lot.principal,
        deposit_date: lot.date,
        notes: `${B3_DEPOSIT_NOTE} (${lot.code || fi.type})`,
      })),
      operationsCount: fi.operationsCount,
      movements: fi.movements,
    };
  });

  const zeroPositionsCount = stocks.filter(s => s.isZeroBalance).length + fixedIncome.filter(fi => fi.isZeroBalance).length;

  const totalInvestedStocks = stocks.filter(s => !s.isZeroBalance).reduce((acc, s) => acc + s.totalInvested, 0);
  const totalInvestedFixedIncome = fixedIncome.filter(fi => !fi.isZeroBalance).reduce((acc, fi) => acc + fi.netInvested, 0);
  const totalDividends = dividends.reduce((acc, d) => acc + d.totalAmount, 0);

  return {
    stocks,
    fixedIncome,
    dividends,
    zeroPositionsCount,
    summary: {
      totalInvestedStocks,
      totalInvestedFixedIncome,
      totalDividends,
      totalOperations: movements.length,
    },
  };
}

function toPosition(row: Record<string, unknown>, reportType: B3ReportType, index: number): B3Position | null {
  const product = String(getValue(row, ['Produto', 'Código de Negociação', 'Ativo']) ?? '').trim();
  if (!product) return null;

  const tickerRaw = getValue(row, ['Código de Negociação', 'Codigo de Negociacao', 'Ticker']);
  const ticker = tickerRaw ? String(tickerRaw).trim().toUpperCase() : undefined;

  const base: B3Position = {
    id: `${reportType}-${index}-${product}`,
    reportType,
    product,
    ticker: ticker || (reportType === 'ACOES' ? product.split('-')[0].trim().toUpperCase() : undefined),
    institution: getValue(row, ['Instituição']) ? String(getValue(row, ['Instituição'])).trim() : undefined,
    issuer: getValue(row, ['Emissor']) ? String(getValue(row, ['Emissor'])).trim() : undefined,
    indexer: getValue(row, ['Indexador']) ? String(getValue(row, ['Indexador'])).trim() : undefined,
    quantity: parseNumber(getValue(row, ['Quantidade Disponível', 'Quantidade'])),
    price: parseNumber(getValue(row, ['Preço de Fechamento', 'Preço Atualizado MTM', 'Preço Atualizado CURVA', 'Preço', 'Preço unitário'])),
    totalValue: parseNumber(getValue(row, ['Valor Atualizado', 'Valor Atualizado MTM', 'Valor Atualizado CURVA', 'Valor', 'Valor da Operação'])),
    maturityDate: parseDate(getValue(row, ['Vencimento', 'Prazo/Vencimento', 'Data de Vencimento'])),
    tradeDate: parseDate(getValue(row, ['Data do Negócio', 'Data', 'Data da Operação'])),
    movementType: getValue(row, ['Tipo de Movimentação', 'Movimentação']) ? String(getValue(row, ['Tipo de Movimentação', 'Movimentação'])).trim() : undefined,
    raw: row,
  };

  if (base.totalValue === undefined && base.price !== undefined && base.quantity !== undefined) {
    base.totalValue = base.price * base.quantity;
  }

  return base;
}

export async function parseB3File(file: File): Promise<B3ParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

  let best: { sheetName: string; headers: string[]; rows: Record<string, unknown>[] } | null = null;

  for (const sheetName of workbook.SheetNames) {
    const { headers, rows } = extractRows(workbook.Sheets[sheetName]);
    if (rows.length && (!best || rows.length > best.rows.length)) {
      best = { sheetName, headers, rows };
    }
  }

  if (!best) {
    return { reportType: 'DESCONHECIDO', positions: [], headers: [], rawRows: [], sheetName: workbook.SheetNames[0] ?? '' };
  }

  const reportType = detectReportType(best.headers);

  if (reportType === 'MOVIMENTACAO') {
    const movements = best.rows
      .map(row => parseMovementRow(row))
      .filter((m): m is B3MovementRow => m !== null);

    const consolidation = consolidateMovements(movements);

    const positions = best.rows
      .map((row, index) => toPosition(row, reportType, index))
      .filter((p): p is B3Position => p !== null);

    return {
      reportType,
      positions,
      movements,
      consolidation,
      headers: best.headers,
      rawRows: best.rows,
      sheetName: best.sheetName,
    };
  }

  const positions = best.rows
    .map((row, index) => toPosition(row, reportType, index))
    .filter((p): p is B3Position => p !== null);

  return { reportType, positions, headers: best.headers, rawRows: best.rows, sheetName: best.sheetName };
}

export const REPORT_TYPE_LABEL: Record<B3ReportType, string> = {
  MOVIMENTACAO: 'Extrato de Movimentação (Completo)',
  ACOES: 'Posição - Ações / BDRs',
  RENDA_FIXA: 'Posição - Renda Fixa',
  NEGOCIACAO: 'Negociação',
  DESCONHECIDO: 'Formato não reconhecido',
};