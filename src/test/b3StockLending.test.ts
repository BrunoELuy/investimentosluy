import { describe, it, expect } from 'vitest';
import { consolidateMovements } from '@/lib/b3Parser';
import type { B3MovementRow } from '@/types/b3';

const row = (
  date: string,
  entryExit: 'Credito' | 'Debito',
  movementType: string,
  quantity: number,
  operationValue?: number,
  product = 'XPTO3 - EMPRESA XPTO S.A.',
): B3MovementRow => ({
  entryExit,
  date,
  rawDate: date,
  movementType,
  product,
  institution: 'CORRETORA',
  quantity,
  unitPrice: operationValue && quantity ? operationValue / quantity : undefined,
  operationValue,
  raw: {},
});

const LIQ = 'Transferência - Liquidação';
const buy = (date: string, qty: number, value: number) => row(date, 'Credito', LIQ, qty, value);
const sell = (date: string, qty: number, value: number) => row(date, 'Debito', LIQ, qty, value);
/** início de empréstimo como a B3 lista: contrato, par de transferências e saída das ações */
const lend = (date: string, qty: number, outDate = date, outValue?: number) => [
  row(date, 'Credito', 'Empréstimo', qty),
  row(date, 'Credito', 'Transferência', qty),
  row(date, 'Debito', 'Transferência', qty),
  row(outDate, 'Debito', LIQ, qty, outValue),
];
const loanEnd = (date: string, qty: number, fee?: number) => row(date, 'Credito', 'Empréstimo', qty, fee);

const stockOf = (rows: B3MovementRow[]) => consolidateMovements(rows).stocks[0];

describe('empréstimo (aluguel) de ações no extrato da B3', () => {
  it('ida e volta do empréstimo não altera quantidade nem preço médio', () => {
    const stock = stockOf([
      buy('2026-03-02', 100, 1000),
      ...lend('2026-04-01', 100),
      loanEnd('2026-04-10', 100, 0.13),
      buy('2026-04-13', 100, 1500), // devolução, com o preço de mercado
    ]);
    expect(stock).toMatchObject({
      totalQuantity: 100, averagePrice: 10, totalInvested: 1000, lentQuantity: 0, firstDate: '2026-03-02',
    });
    expect(stock.trades).toHaveLength(1);
  });

  it('empréstimo que começa e termina no mesmo dia', () => {
    const stock = stockOf([
      buy('2026-03-02', 100, 1000),
      ...lend('2026-04-01', 100),
      loanEnd('2026-04-01', 100, 0.02),
      buy('2026-04-02', 100, 1500),
    ]);
    expect(stock).toMatchObject({ totalQuantity: 100, averagePrice: 10, lentQuantity: 0 });
  });

  it('ações ainda emprestadas continuam na carteira', () => {
    const stock = stockOf([buy('2026-03-02', 100, 1000), ...lend('2026-04-01', 100)]);
    expect(stock).toMatchObject({ totalQuantity: 100, lentQuantity: 100, isZeroBalance: false });
  });

  it('saída do empréstimo no dia seguinte e com preço não é venda', () => {
    const stock = stockOf([
      buy('2026-03-02', 100, 1000),
      ...lend('2026-04-01', 100, '2026-04-02', 1200),
      buy('2026-06-01', 10, 120),
    ]);
    expect(stock).toMatchObject({ totalQuantity: 110, totalSoldQty: 0, lentQuantity: 100 });
  });

  it('renovação do empréstimo não conta como devolução', () => {
    const stock = stockOf([
      buy('2026-03-02', 100, 1000),
      ...lend('2026-04-01', 100),
      loanEnd('2026-05-04', 100), // renovação: remuneração em linha separada
      row('2026-05-04', 'Credito', 'Empréstimo', 0, 0.48),
      buy('2026-05-06', 100, 2000), // compra de verdade, com a mesma quantidade
    ]);
    expect(stock).toMatchObject({ totalQuantity: 200, totalInvested: 3000, lentQuantity: 100 });
  });

  it('encerramento sem remuneração (menor que um centavo) ainda reconhece a devolução', () => {
    const stock = stockOf([
      buy('2026-03-02', 50, 500),
      ...lend('2026-04-01', 50),
      loanEnd('2026-04-06', 50),
      buy('2026-04-07', 50, 600),
    ]);
    expect(stock).toMatchObject({ totalQuantity: 50, averagePrice: 10, lentQuantity: 0 });
  });

  it('empréstimo encerrado sem as ações voltarem é considerado venda', () => {
    const stock = stockOf([
      buy('2026-03-02', 30, 300),
      ...lend('2026-04-01', 30),
      loanEnd('2026-04-20', 30, 0.01),
      row('2026-06-01', 'Credito', 'Reembolso', 0, 5),
    ]);
    expect(stock.isZeroBalance).toBe(true);
    expect(stock.trades[1]).toMatchObject({ operation: 'SELL', quantity: 30, inferred: true });
  });

  it('encerramento no fim do extrato: as ações ainda estão voltando', () => {
    const stock = stockOf([
      buy('2026-03-02', 30, 300),
      ...lend('2026-04-01', 30),
      loanEnd('2026-04-20', 30, 0.01),
    ]);
    expect(stock).toMatchObject({ totalQuantity: 30, lentQuantity: 30 });
  });

  it('venda depois da devolução e recompra: preço médio só da posição atual', () => {
    const stock = stockOf([
      buy('2026-03-02', 100, 1000),
      ...lend('2026-04-01', 100),
      loanEnd('2026-04-10', 100, 0.1),
      buy('2026-04-13', 100, 1500),
      sell('2026-04-20', 100, 1600),
      buy('2026-12-03', 40, 480),
    ]);
    expect(stock).toMatchObject({ totalQuantity: 40, averagePrice: 12, firstDate: '2026-12-03' });
  });
});

describe('renda fixa por título no extrato da B3', () => {
  const cdb = (date: string, type: string, code: string, units: number, value: number) =>
    row(date, type === 'APLICAÇÃO' ? 'Credito' : 'Debito', type, units, value, `CDB - ${code} - BANCO X`);

  it('abate cada resgate do próprio título e mantém os aportes que sobraram', () => {
    const [fi] = consolidateMovements([
      cdb('2026-01-05', 'APLICAÇÃO', 'CDBA', 1000, 1000),
      cdb('2026-02-05', 'APLICAÇÃO', 'CDBB', 2000, 2000),
      cdb('2026-03-05', 'APLICAÇÃO', 'CDBC', 500, 500),
      cdb('2026-04-05', 'RESGATE ANTECIPADO/', 'CDBA', 1000, 1050), // total, com juros
      cdb('2026-05-05', 'RESGATE ANTECIPADO/', 'CDBB', 500, 540), // 25% do título
    ]).fixedIncome;

    expect(fi).toMatchObject({ netInvested: 2000, initialAmount: 1500, startDate: '2026-02-05' });
    expect(fi.deposits).toEqual([
      expect.objectContaining({ amount: 500, deposit_date: '2026-03-05' }),
    ]);
    expect(fi.unmatchedRedemptions).toEqual([]);
  });

  it('resgate de título sem aplicação no extrato não reduz os outros e é sinalizado', () => {
    const [fi] = consolidateMovements([
      cdb('2026-01-05', 'APLICAÇÃO', 'CDBA', 1000, 1000),
      cdb('2026-02-05', 'RESGATE ANTECIPADO/', 'CDBZ', 300, 310),
    ]).fixedIncome;

    expect(fi.netInvested).toBe(1000);
    expect(fi.unmatchedRedemptions).toEqual([{ code: 'CDBZ', date: '2026-02-05', amount: 310 }]);
  });
});
