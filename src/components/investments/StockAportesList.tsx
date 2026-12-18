import { ArrowDownLeft, ArrowUpRight, History } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useStockTransactions } from '@/hooks/useB3';
import { formatCurrency, formatDate } from '@/utils/investmentCalculations';

interface StockAportesListProps {
  ticker: string;
}

export function StockAportesList({ ticker }: StockAportesListProps) {
  const { data: transactions = [], isLoading } = useStockTransactions(ticker);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 text-muted-foreground animate-pulse">
          Carregando aportes...
        </CardContent>
      </Card>
    );
  }

  if (transactions.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4 text-[hsl(280,70%,50%)]" />
          Histórico de aportes
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* Celular: lista em cartões (a tabela de 6 colunas não cabe em ~360px) */}
        <ul className="space-y-2 sm:hidden">
          {transactions.map((tx) => {
            const isBuy = tx.operation === 'BUY';
            return (
              <li key={tx.id} className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <OperationBadge isBuy={isBuy} />
                  <span className="font-mono text-xs text-muted-foreground">{formatDate(tx.date)}</span>
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    <span className="font-mono text-foreground">{tx.quantity}</span> ×{' '}
                    <span className="font-mono">{tx.unit_price != null ? formatCurrency(tx.unit_price) : '—'}</span>
                    {tx.source && <span className="block truncate">Origem: {tx.source}</span>}
                  </div>
                  <span className="shrink-0 font-mono font-semibold">
                    {tx.total_value != null ? formatCurrency(tx.total_value) : '—'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="hidden border rounded-lg overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-muted-foreground text-left">
                <th className="p-2.5">Data</th>
                <th className="p-2.5">Operação</th>
                <th className="p-2.5 text-right">Qtd</th>
                <th className="p-2.5 text-right">Preço</th>
                <th className="p-2.5 text-right">Total</th>
                <th className="p-2.5">Origem</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id} className="border-b last:border-0">
                  <td className="p-2.5 font-mono">{formatDate(tx.date)}</td>
                  <td className="p-2.5">
                    <OperationBadge isBuy={tx.operation === 'BUY'} />
                  </td>
                  <td className="p-2.5 text-right font-mono">{tx.quantity}</td>
                  <td className="p-2.5 text-right font-mono">
                    {tx.unit_price != null ? formatCurrency(tx.unit_price) : '—'}
                  </td>
                  <td className="p-2.5 text-right font-mono">
                    {tx.total_value != null ? formatCurrency(tx.total_value) : '—'}
                  </td>
                  <td className="p-2.5 text-xs text-muted-foreground">{tx.source ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function OperationBadge({ isBuy }: { isBuy: boolean }) {
  return (
    <Badge
      variant="outline"
      className={
        isBuy
          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 gap-1'
          : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-300 gap-1'
      }
    >
      {isBuy ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
      {isBuy ? 'Compra' : 'Venda'}
    </Badge>
  );
}
