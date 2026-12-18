import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { driver, type Driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import './tour.css';
import { getTrainingModule } from './modules';
import { markTrainingCompleted } from './progress';
import type { TrainingStep } from './types';
import { TourContext } from './tourContext';
import { tourSelector } from './tourDom';

/**
 * Tours guiados com driver.js.
 *
 * Os passos apontam para elementos marcados com `data-tour="..."`. Quando o próximo passo é em
 * outra rota, o tour navega, espera o elemento aparecer e só então avança. Passos `waitFor: 'click'`
 * esperam o usuário fazer a ação (ex.: abrir um formulário), em vez de mostrar "Próximo".
 */

const MOBILE_QUERY = '(max-width: 767px)';
/** Depois de trocar de tela, os dados podem demorar para carregar. */
const ELEMENT_TIMEOUT_AFTER_NAVIGATION_MS = 3500;
/** Na mesma tela, um elemento ausente quase sempre continua ausente: não vale esperar muito. */
const ELEMENT_TIMEOUT_SAME_PAGE_MS = 700;

function isVisible(el: Element | null): el is HTMLElement {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

function waitForTarget(target: string | undefined, timeoutMs: number): Promise<void> {
  if (!target) return new Promise(r => setTimeout(r, 150));
  const sel = tourSelector(target);
  return new Promise(resolve => {
    const started = Date.now();
    const check = () => {
      if (isVisible(document.querySelector(sel)) || Date.now() - started > timeoutMs) {
        // um frame a mais para animações de abertura (diálogos, abas) terminarem
        setTimeout(resolve, 120);
        return;
      }
      setTimeout(check, 80);
    };
    check();
  });
}

function filterForDevice(steps: TrainingStep[]): TrainingStep[] {
  const isMobile = window.matchMedia(MOBILE_QUERY).matches;
  return steps.filter(s => (isMobile ? !s.desktopOnly : !s.mobileOnly));
}

function toDriveStep(step: TrainingStep, index: number, steps: TrainingStep[]): DriveStep {
  const prev = steps[index - 1];
  const afterUserAction = !!prev?.waitFor;
  const buttons: ('next' | 'previous' | 'close')[] = ['close'];
  if (index > 0 && !afterUserAction) buttons.unshift('previous');
  if (!step.waitFor) buttons.push('next');

  return {
    element: step.target ? tourSelector(step.target) : undefined,
    // o elemento do passo seguinte a uma ação do usuário (ex.: campo dentro do diálogo) leva um instante para surgir
    waitForElement: afterUserAction ? 4000 : 0,
    advanceOn: step.waitFor
      ? step.waitForSelector
        ? {
            event: 'click',
            when: (_el, _s, opts) =>
              !!(opts.event.target as Element | null)?.closest?.(step.waitForSelector!),
          }
        : 'click'
      : undefined,
    advanceDelay: step.waitFor ? 250 : undefined,
    // com wrongClickHint, cliques em outras partes do elemento destacado (ex.: um CDB na lista) são bloqueados
    onInteraction: step.waitForSelector && step.wrongClickHint
      ? (_el, _s, { event, region, driver: drv }) => {
          if (region !== 'element') return;
          if ((event.target as Element | null)?.closest?.(step.waitForSelector!)) return;
          drv.nudge(step.wrongClickHint);
          return false;
        }
      : undefined,
    data: { target: step.target, route: step.route },
    popover: {
      title: step.title,
      description: step.description,
      instruction: step.instruction,
      side: step.side,
      showButtons: buttons,
    },
  };
}

export function TourProvider({ userId, children }: { userId: string | undefined; children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const driverRef = useRef<Driver | null>(null);
  const stepsRef = useRef<TrainingStep[]>([]);
  const pathRef = useRef(location.pathname);
  const busyRef = useRef(false);

  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  const stopTour = useCallback(() => {
    driverRef.current?.destroy();
    driverRef.current = null;
  }, []);

  useEffect(() => stopTour, [stopTour]);

  /** Navega se o passo for em outra rota, espera o elemento e então mostra o passo. */
  const goTo = useCallback(
    async (index: number) => {
      const d = driverRef.current;
      const step = stepsRef.current[index];
      if (!d || !step || busyRef.current) return;
      busyRef.current = true;
      try {
        const mustNavigate = !!step.route && pathRef.current !== step.route;
        if (mustNavigate) navigate(step.route!);
        await waitForTarget(
          step.target,
          mustNavigate ? ELEMENT_TIMEOUT_AFTER_NAVIGATION_MS : ELEMENT_TIMEOUT_SAME_PAGE_MS,
        );
        if (driverRef.current === d) d.moveTo(index);
      } finally {
        busyRef.current = false;
      }
    },
    [navigate],
  );

  const startTour = useCallback(
    (moduleId: string) => {
      const module = getTrainingModule(moduleId);
      if (!module) return;
      stopTour();

      const steps = filterForDevice(module.steps);
      stepsRef.current = steps;
      let completed = false;
      const complete = () => {
        if (completed) return;
        completed = true;
        markTrainingCompleted(userId, module.id);
      };

      const d = driver({
        steps: steps.map((s, i) => toDriveStep(s, i, steps)),
        showProgress: true,
        progressText: '{{current}} de {{total}}',
        nextBtnText: 'Próximo →',
        prevBtnText: '← Anterior',
        doneBtnText: 'Concluir ✓',
        closeBtnLabel: 'Fechar treinamento',
        popoverClass: 'it-tour',
        overlayClickBehavior: 'none',
        // listas suspensas/menus (Radix) abrem num portal fora do elemento destacado: precisam continuar clicáveis
        allowedElements: () => document.querySelectorAll('[data-radix-popper-content-wrapper]'),
        overlayOpacity: 0.55,
        stagePadding: 6,
        stageRadius: 10,
        smoothScroll: true,
        onPopoverRender: (popover, { state }) => {
          const target = state.activeStep?.data?.target as string | undefined;
          if (target && !isVisible(document.querySelector(tourSelector(target)))) {
            const note = document.createElement('p');
            note.className = 'it-tour-missing';
            note.textContent =
              'Esta área não está visível agora: ela aparece quando há dados cadastrados ou depois de concluir o passo anterior.';
            popover.description.appendChild(note);
          }
        },
        onNextClick: (_el, _step, { driver: drv }) => {
          if (drv.isLastStep()) {
            complete();
            drv.destroy();
            return;
          }
          void goTo((drv.getActiveIndex() ?? 0) + 1);
        },
        onPrevClick: (_el, _step, { driver: drv }) => {
          void goTo(Math.max(0, (drv.getActiveIndex() ?? 0) - 1));
        },
        onDoneClick: (_el, _step, { driver: drv }) => {
          complete();
          drv.destroy();
        },
        onDestroyed: (_el, _step, opts) => {
          if (opts.reason === 'done') complete();
          if (driverRef.current === d) driverRef.current = null;
        },
      });
      driverRef.current = d;

      const first = steps[0];
      void (async () => {
        if (first?.route && pathRef.current !== first.route) navigate(first.route);
        await waitForTarget(first?.target, ELEMENT_TIMEOUT_AFTER_NAVIGATION_MS);
        if (driverRef.current === d) d.drive(0);
      })();
    },
    [goTo, navigate, stopTour, userId],
  );

  const value = useMemo(() => ({ startTour, stopTour }), [startTour, stopTour]);
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
