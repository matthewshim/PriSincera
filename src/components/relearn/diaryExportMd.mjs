/**
 * 내 기록 .md 본문 — 순수 함수(브라우저·GA 의존 없음, ci/diaryExport.test.mjs). 다운로드·계측은 diaryExport.js.
 * 결정 기록(B-3): 사용자가 적은 원문(정한 것·이유·날짜·답)만 싣는다. 위기에 걸린 기록은 API 가 원문을 주지 않으므로
 *   싣지 않고, 위기 안내문도 넣지 않는다(PD 12/16).
 */
import { DIARY_NAME } from '../../data/diaryBrand.mjs';

const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);

export function buildExportMarkdown({ t, date, current, timeline, decisions }) {
  const lines = [`# ${t('relearn.diary.exportHeader', { name: DIARY_NAME })}`, '', t('relearn.diary.exportDate', { date }), ''];
  const rows = [];
  if (current?.date) {
    rows.push({ label: t('relearn.diary.exportInProgress', { date: current.date }), tasks: (current.currentPace || []).filter((p) => p.completed && !p.excluded), statement: current.statement || '' });
  }
  (timeline || []).forEach((e) => rows.push({
    label: e.kind === 'day' ? e.date : `${e.weekId} (${e.startDate} – ${e.endDate})`,
    tasks: e.tasks || [], statement: e.statement || '',
  }));
  rows.forEach((r) => {
    lines.push(`## ${r.label}`, t('relearn.app.loop.exportDoneCount', { n: r.tasks.length }));
    r.tasks.forEach((task) => lines.push(`- [x] ${tt(task.title)}`));
    if (r.tasks.length === 0) lines.push(`- ${t('relearn.app.loop.exportNoTasks')}`);
    lines.push('', `### ${t('relearn.diary.exportReflect')}`, r.statement ? `> ${r.statement}` : `> ${t('relearn.diary.exportNoReflect')}`, '');
  });
  const decs = (Array.isArray(decisions) ? decisions : []).filter((d) => d && !d.crisis && typeof d.text === 'string' && d.text.trim());
  if (decs.length) {
    lines.push(`## ${t('relearn.diary.exportDecisions')}`);
    decs.forEach((d) => {
      const answerKey = { keep: 'aKeep', revise: 'aRevise', unsure: 'aUnsure' }[d.answer];
      lines.push(`- ${d.text}`);
      lines.push(`  - ${t('relearn.dec.meta', { created: d.createdDate, revisit: d.revisitDate })}${answerKey ? ` · ${t(`relearn.dec.${answerKey}`)}` : ''}`);
      if (d.reason) lines.push(`  - ${t('relearn.dec.fReason')}: ${String(d.reason).replace(/\n+/g, ' ')}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}

