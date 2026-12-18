import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Clock, GraduationCap, PlayCircle, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/hooks/useAuth';
import { useInvestments } from '@/hooks/useInvestments';
import { cn } from '@/lib/utils';
import { CATEGORY_LABEL, TRAINING_MODULES } from '@/training/modules';
import { resetTrainingProgress, useTrainingProgress } from '@/training/progress';
import { useTour } from '@/training/tourContext';
import type { TrainingCategory, TrainingModule } from '@/training/types';

const CATEGORY_ORDER: TrainingCategory[] = ['primeiros-passos', 'carteira', 'analise', 'ferramentas'];

export default function Training() {
  const { user } = useAuth();
  const progress = useTrainingProgress(user?.id);
  const { startTour } = useTour();
  const { data: investments = [] } = useInvestments();
  const hasStock = investments.some(i => i.type === 'ACAO');

  const doneCount = TRAINING_MODULES.filter(m => progress.completed[m.id]).length;
  const percent = Math.round((doneCount / TRAINING_MODULES.length) * 100);
  const nextModule = TRAINING_MODULES.find(m => !progress.completed[m.id] && (m.requires !== 'stock' || hasStock));

  const grouped = useMemo(
    () =>
      CATEGORY_ORDER.map(cat => ({
        cat,
        modules: TRAINING_MODULES.filter(m => m.category === cat),
      })).filter(g => g.modules.length > 0),
    [],
  );

  return (
    <div className="space-y-6">
      <Card className="bg-gradient-to-br from-primary/10 to-transparent">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
            <GraduationCap className="h-5 w-5 shrink-0 text-primary" />
            Treinamentos
          </CardTitle>
          <CardDescription>
            Tours guiados que acompanham você pelas telas reais do sistema. As caixas de texto explicam cada
            parte e, em alguns passos, esperam você fazer a ação para continuar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              {doneCount} de {TRAINING_MODULES.length} concluídos
            </span>
            <span className="font-semibold">{percent}%</span>
          </div>
          <Progress value={percent} className="h-2" />
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          {nextModule && (
            <Button onClick={() => startTour(nextModule.id)} className="gap-2">
              <PlayCircle className="h-4 w-4" />
              {doneCount === 0 ? 'Começar pelo básico' : `Continuar: ${nextModule.title}`}
            </Button>
          )}
          {doneCount > 0 && (
            <Button variant="ghost" size="sm" className="gap-2" onClick={() => resetTrainingProgress(user?.id)}>
              <RotateCcw className="h-4 w-4" />
              Zerar progresso
            </Button>
          )}
        </CardFooter>
      </Card>

      {grouped.map(({ cat, modules }) => (
        <section key={cat} className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {CATEGORY_LABEL[cat]}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {modules.map(m => (
              <TrainingCard
                key={m.id}
                module={m}
                completedAt={progress.completed[m.id]}
                blockedReason={
                  m.requires === 'stock' && !hasStock
                    ? 'Cadastre ao menos uma ação para fazer este tour.'
                    : undefined
                }
                onStart={() => startTour(m.id)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function TrainingCard({
  module: m,
  completedAt,
  blockedReason,
  onStart,
}: {
  module: TrainingModule;
  completedAt?: string;
  blockedReason?: string;
  onStart: () => void;
}) {
  const [open, setOpen] = useState(false);
  const Icon = m.icon;
  const interactive = m.steps.some(s => s.waitFor);

  return (
    <Card className={cn('flex min-w-0 flex-col', completedAt && 'border-success/40')}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <Icon className="h-5 w-5 text-primary" />
          </div>
          {completedAt ? (
            <Badge variant="outline" className="gap-1 border-success/40 text-success">
              <CheckCircle2 className="h-3 w-3" />
              Concluído
            </Badge>
          ) : interactive ? (
            <Badge variant="secondary">Interativo</Badge>
          ) : null}
        </div>
        <CardTitle className="pt-2 text-base">{m.title}</CardTitle>
        <CardDescription>{m.summary}</CardDescription>
      </CardHeader>

      <CardContent className="flex-1 space-y-3 pb-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          ~{m.minutes} min · {m.steps.length} passos
        </p>

        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="link" size="sm" className="h-auto gap-1 p-0 text-xs">
              {open ? 'Esconder' : 'Ler'} o passo a passo
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="mt-3 space-y-3 border-l pl-4">
              {m.steps.map((s, i) => (
                <li key={i} className="text-sm">
                  <p className="font-medium">
                    {i + 1}. {s.title}
                  </p>
                  {/* Conteúdo estático definido em src/training/modules.ts (não vem do usuário). */}
                  <p
                    className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground [&_b]:text-foreground"
                    dangerouslySetInnerHTML={{ __html: s.instruction ? `${s.description} ${s.instruction}` : s.description }}
                  />
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      <CardFooter className="flex-col items-stretch gap-2">
        <Button
          onClick={onStart}
          disabled={!!blockedReason}
          variant={completedAt ? 'outline' : 'default'}
          className="gap-2"
        >
          <PlayCircle className="h-4 w-4" />
          {completedAt ? 'Refazer tour' : 'Iniciar tour guiado'}
        </Button>
        {blockedReason && <p className="text-center text-xs text-muted-foreground">{blockedReason}</p>}
      </CardFooter>
    </Card>
  );
}
