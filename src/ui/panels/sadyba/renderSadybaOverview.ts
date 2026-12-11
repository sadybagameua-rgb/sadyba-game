import { renderStatTile } from '../../components';
import { renderButton } from '../../components';
import { formatHudDate } from '../../format';
import { escapeHtml } from '../../html';
import type { SadybaOverviewView } from '../../selectors/sadyba';

export function renderSadybaOverview(view: SadybaOverviewView): string {
  const tasks = view.activeTasks.filter((task) => task.kind === 'task' || task.kind === 'growth');
  return `<div class="sadyba-overview">
    <section class="sadyba-goal-detail"><h3>${view.loopStep.title}</h3>${view.loopStep.detail ? `<p>${view.loopStep.detail}</p>` : ''}</section>
    <section aria-labelledby="sadyba-tasks-title"><h3 id="sadyba-tasks-title">Активні роботи</h3>
      ${tasks.map((task) => task.kind === 'task'
        ? `<article class="sadyba-task"><strong>${task.title}</strong><div role="progressbar" aria-label="Прогрес задачі" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${task.progressPct}"><span style="transform:scaleX(${task.progressPct / 100})"></span></div><time>${task.etaDateTime}</time></article>`
        : task.kind === 'growth'
          ? `<article class="sadyba-task"><strong>${task.cropName} · ріст</strong><div role="progressbar" aria-label="Ріст культури" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${task.progressPct}"><span style="transform:scaleX(${task.progressPct / 100})"></span></div></article>`
          : '').join('') || '<p>Немає активних робіт.</p>'}
    </section>
    <div class="sadyba-stats">${view.stats.map(renderStatTile).join('')}</div>
    <section class="sadyba-latest-events"><h3>Останні події</h3>
      ${view.latestEvents.map((event) => `<p>${event.date && event.time ? `<time>${formatHudDate(event.date, Number(event.time.slice(0, 2)) * 60 + Number(event.time.slice(3, 5)))}</time> · ` : ''}${escapeHtml(event.text)}</p>`).join('') || '<p>Подій поки немає.</p>'}
      <button type="button" class="button" data-action="open-journal" data-focus-key="journal-open">Увесь журнал</button>
    </section>
  </div>`;
}
