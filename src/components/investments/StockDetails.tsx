import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  ArrowLeft,
  Edit,
  Trash2,
  TrendingUp,
  TrendingDown,
  Calendar,
  Building2,
  Hash,
  DollarSign,
  Coins,
  RefreshCw,
  NotebookPen,
  Check,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import type { InvestmentCalculation } from '@/types/investment';
import { formatCurrency } from '@/utils/investmentCalculations';
import { useStockQuotes } from '@/hooks/useStockQuotes';
import { useUpdateInvestment } from '@/hooks/useInvestments';
// ← Feature 4
import { StockAporteForm } from '@/components/investments/StockAporteForm';
import { StockAportesList } from '@/components/investments/StockAportesList';

interface StockDetailsProps {
  calculation: InvestmentCalculation;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}

export function StockDetails({ calculation, onBack, onEdit, onDelete }: StockDetailsProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState(calculation.investment.notes ?? '');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const { investment } = calculation;

  const tickers = investment.ticker ? [investment.ticker] : [];
  const { quotes, isLoading: quotesLoading, lastUpdated, refetch } = useStockQuotes(tickers);
  const quote = investment.ticker ? quotes[investment.ticker] : undefined;
  const updateInvestment = useUpdateInvestment();

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete();
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveNotes = async () => {
    setIsSavingNotes(true);
    try {
      await updateInvestment.mutateAsync({
        id: investment.id,
        type: investment.type,
        institution: investment.institution,
        name: investment.name,
        initial_value: investment.initial_value,
        rate_type: investment.rate_type,
        rate_value: investment.rate_value,
        start_date: investment.start_date,
        end_date: investment.end_date,
        notes: notesValue.trim() || undefined,
        ticker: investment.ticker ?? undefined,
        quantity: investment.quantity ?? undefined,
      });
      setEditingNotes(false);
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleCancelNotes = () => {
    setNotesValue(investment.notes ?? '');
    setEditingNotes(false);
  };

  const averagePrice = investment.quantity
    ? investment.initial_value / investment.quantity
    : 0;

  const currentMarketValue = quote && investment.quantity
    ? quote.price * investment.quantity
    : null;

  const totalGainLoss = currentMarketValue !== null
    ? currentMarketValue - investment.initial_value
    : null;

  const totalGainLossPercent = totalGainLoss !== null && investment.initial_value > 0
    ? (totalGainLoss / investment.initial_value) * 100
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" onClick={onBack} className="gap-2 px-2 sm:px-4">
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onEdit} className="gap-2" aria-label="Editar">
            <Edit className="h-4 w-4" />
            <span className="hidden sm:inline">Editar</span>
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" className="gap-2" aria-label="Excluir">
                <Trash2 className="h-4 w-4" />
                <span className="hidden sm:inline">Excluir</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                  Tem certeza que deseja excluir a ação "{investment.name}"? Esta ação não pode ser desfeita.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} disabled={isDeleting}>
                  {isDeleting ? 'Excluindo...' : 'Excluir'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Header Card - Purple theme for stocks */}
      <Card className="border-l-4 border-l-[hsl(280,70%,50%)] bg-gradient-to-br from-[hsl(280,70%,50%)]/5 to-transparent">
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Badge className="text-sm bg-[hsl(280,70%,50%)] hover:bg-[hsl(280,70%,45%)]">
                  Ação
                </Badge>
                {investment.ticker && (
                  <Badge variant="outline" className="text-[hsl(280,70%,50%)] border-[hsl(280,70%,50%)]">
                    {investment.ticker}
                  </Badge>
                )}
              </div>
              <CardTitle className="text-xl sm:text-2xl break-words">{investment.name}</CardTitle>
              <div className="flex items-start gap-1 text-muted-foreground mt-1 break-words">
                <Building2 className="h-4 w-4 mt-0.5 shrink-0" />
                {investment.institution}
              </div>
            </div>
            <div className="sm:text-right sm:shrink-0">
              <p className="text-sm text-muted-foreground">Valor Investido</p>
              <p className="text-2xl sm:text-3xl font-bold text-[hsl(280,70%,50%)] break-words">
                {formatCurrency(investment.initial_value)}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-1 text-muted-foreground">
            <Calendar className="h-4 w-4 mt-0.5 shrink-0" />
            <span>Comprado em {format(parseISO(investment.start_date), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}</span>
          </div>
        </CardContent>
      </Card>

      {/* Real-time Quote Card */}
      {investment.ticker && (
        <Card data-tour="stock-quote" className="border-[hsl(280,70%,50%)]/30 bg-gradient-to-r from-[hsl(280,70%,50%)]/10 to-transparent">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                📈 Cotação em Tempo Real
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={refetch}
                disabled={quotesLoading}
                className="gap-2 shrink-0"
                aria-label="Atualizar cotação"
              >
                <RefreshCw className={`h-4 w-4 ${quotesLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Atualizar</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {quote ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-4 [&>div]:min-w-0">
                  <div>
                    <p className="text-xs text-muted-foreground">Preço Atual</p>
                    <p className="text-base min-[400px]:text-lg sm:text-2xl font-bold break-words">{formatCurrency(quote.price)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Variação do Dia</p>
                    <div className="flex items-center gap-1">
                      {quote.changePercent >= 0 ? (
                        <TrendingUp className="h-4 w-4 shrink-0 text-success" />
                      ) : (
                        <TrendingDown className="h-4 w-4 text-destructive" />
                      )}
                      <p className={`text-base min-[400px]:text-lg sm:text-2xl font-bold ${quote.changePercent >= 0 ? 'text-success' : 'text-destructive'}`}>
                        {quote.changePercent >= 0 ? '+' : ''}{quote.changePercent.toFixed(2)}%
                      </p>
                    </div>
                    <p className={`text-xs ${quote.change >= 0 ? 'text-success' : 'text-destructive'}`}>
                      {quote.change >= 0 ? '+' : ''}{formatCurrency(quote.change)}
                    </p>
                  </div>
                  {currentMarketValue !== null && (
                    <div>
                      <p className="text-xs text-muted-foreground">Valor de Mercado</p>
                      <p className="text-base min-[400px]:text-lg sm:text-2xl font-bold text-[hsl(280,70%,50%)] break-words">
                        {formatCurrency(currentMarketValue)}
                      </p>
                    </div>
                  )}
                  {totalGainLoss !== null && (
                    <div>
                      <p className="text-xs text-muted-foreground">Ganho/Perda Total</p>
                      <div className="flex items-center gap-1">
                        {totalGainLoss >= 0 ? (
                          <TrendingUp className="h-4 w-4 shrink-0 text-success" />
                        ) : (
                          <TrendingDown className="h-4 w-4 text-destructive" />
                        )}
                        <p className={`text-base min-[400px]:text-lg sm:text-2xl font-bold break-words ${totalGainLoss >= 0 ? 'text-success' : 'text-destructive'}`}>
                          {totalGainLoss >= 0 ? '+' : ''}{formatCurrency(totalGainLoss)}
                        </p>
                      </div>
                      {totalGainLossPercent !== null && (
                        <p className={`text-xs ${totalGainLoss >= 0 ? 'text-success' : 'text-destructive'}`}>
                          {totalGainLossPercent >= 0 ? '+' : ''}{totalGainLossPercent.toFixed(2)}%
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {lastUpdated && (
                  <p className="text-xs text-muted-foreground sm:text-right">
                    Atualizado às {format(lastUpdated, 'HH:mm:ss', { locale: ptBR })} • Auto-refresh a cada 3 min
                  </p>
                )}
              </div>
            ) : quotesLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Carregando cotação...</span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar a cotação. Tente atualizar.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <div data-tour="stock-summary" className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 [&>*]:min-w-0">
        <Card className="border-[hsl(280,70%,50%)]/20 bg-[hsl(280,70%,50%)]/5">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              <Hash className="h-4 w-4 text-[hsl(280,70%,50%)]" />
              <span className="text-sm">Quantidade</span>
            </div>
            <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">
              {investment.quantity || 0}
            </p>
            <p className="text-xs text-muted-foreground">papéis</p>
          </CardContent>
        </Card>

        <Card className="border-[hsl(280,70%,50%)]/20 bg-[hsl(280,70%,50%)]/5">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              <Coins className="h-4 w-4 text-[hsl(280,70%,50%)]" />
              <span className="text-sm">Preço Médio</span>
            </div>
            <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">
              {formatCurrency(averagePrice)}
            </p>
            <p className="text-xs text-muted-foreground">por ação</p>
          </CardContent>
        </Card>

        <Card className="border-[hsl(280,70%,50%)]/20 bg-[hsl(280,70%,50%)]/5 col-span-2 md:col-span-1">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              <DollarSign className="h-4 w-4 text-[hsl(280,70%,50%)]" />
              <span className="text-sm">Total Investido</span>
            </div>
            <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">
              {formatCurrency(investment.initial_value)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ← Feature 4: Aportes */}
      {investment.ticker && (
        <div data-tour="stock-aportes" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">Aportes</h3>
            <StockAporteForm
              ticker={investment.ticker}
              institution={investment.institution}
            />
          </div>
          <StockAportesList ticker={investment.ticker} />
        </div>
      )}

      {/* Stock Info Card */}
      <Card className="border-[hsl(280,70%,50%)]/30 bg-[hsl(280,70%,50%)]/5">
        <CardContent className="pt-6">
          <div className="flex items-start gap-3 sm:items-center">
            <div className="p-3 rounded-full bg-[hsl(280,70%,50%)]/20 shrink-0">
              <TrendingUp className="h-6 w-6 text-[hsl(280,70%,50%)]" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-[hsl(280,70%,50%)]">Renda Variável</p>
              <p className="text-sm text-muted-foreground">
                Ações são investimentos de renda variável. O valor de mercado pode oscilar diariamente.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Ticker Info */}
      {investment.ticker && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg sm:text-2xl text-[hsl(280,70%,50%)]">
              <Hash className="h-5 w-5 shrink-0" />
              Informações do Ativo
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Código (Ticker)</p>
                <p className="text-lg sm:text-xl font-bold text-[hsl(280,70%,50%)]">{investment.ticker}</p>
              </div>
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Corretora</p>
                <p className="text-lg sm:text-xl font-semibold break-words">{investment.institution}</p>
              </div>
            </div>
            <Separator />
            <div className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3 sm:gap-4">
              <div className="min-w-0">
                <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">{investment.quantity || 0}</p>
                <p className="text-xs text-muted-foreground">Papéis</p>
              </div>
              <div className="min-w-0">
                <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">{formatCurrency(averagePrice)}</p>
                <p className="text-xs text-muted-foreground">Preço Médio</p>
              </div>
              <div className="min-w-0">
                <p className="text-xl md:text-2xl font-bold text-[hsl(280,70%,50%)] truncate">{formatCurrency(investment.initial_value)}</p>
                <p className="text-xs text-muted-foreground">Total</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Notes — Minha Tese */}
      <Card data-tour="stock-thesis">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <NotebookPen className="h-4 w-4 text-[hsl(280,70%,50%)]" />
              Minha Tese / Anotações
            </CardTitle>
            {!editingNotes && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 h-8 text-xs"
                onClick={() => { setNotesValue(investment.notes ?? ''); setEditingNotes(true); }}
              >
                <Edit className="h-3 w-3" />
                {investment.notes ? 'Editar' : 'Adicionar anotação'}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {editingNotes ? (
            <div className="space-y-3">
              <Textarea
                value={notesValue}
                onChange={e => setNotesValue(e.target.value)}
                placeholder="Registre sua tese de investimento, indicadores relevantes, preço-teto, estratégia de saída..."
                className="min-h-[120px] resize-y text-sm"
                autoFocus
              />
              <div className="flex flex-wrap gap-2 justify-end">
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCancelNotes} disabled={isSavingNotes}>
                  <X className="h-3 w-3" />
                  Cancelar
                </Button>
                <Button size="sm" className="gap-1.5" onClick={handleSaveNotes} disabled={isSavingNotes}>
                  <Check className="h-3 w-3" />
                  {isSavingNotes ? 'Salvando...' : 'Salvar'}
                </Button>
              </div>
            </div>
          ) : investment.notes ? (
            <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{investment.notes}</p>
          ) : (
            <p className="text-sm text-muted-foreground/60 italic">
              Nenhuma anotação ainda. Registre sua tese de investimento, indicadores de entrada/saída, preço-teto...
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}