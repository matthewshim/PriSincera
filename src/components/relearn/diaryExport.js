/**
 * 내 기록 .md 내보내기(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, addendum 2장 · CM phase1_copy_v2 ②).
 * 쓰는 면 Run Log 단계에서 계정 메뉴로 옮겼다. 오늘 진행 중인 날 + 타임라인 전체.
 * 결정 기록은 2단계에서 더한다(사용자 원문만, 위기 안내문 제외 — PD 12/16).
 * 계측 이벤트 relearn_export_records 는 이름 그대로(funnel 유지).
 */
import { DIARY_NAME, DIARY_FILE_SLUG } from '../../data/diaryBrand.mjs';
import { trackRelearn } from './funnel';

const tt = (v) => (typeof v === 'object' && v ? (v.ko || v.en || v.ja || '') : v);

/** 내보낼 본문(순수 함수 — ci/diaryExport.test.mjs) */
export function buildExportMarkdown({ t, date, current, timeline }) {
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
  return lines.join('\n');
}

export const exportFileName = (date) => `${DIARY_FILE_SLUG}-${date}.md`;

export function downloadExport(args) {
  const blob = new Blob([buildExportMarkdown(args)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = exportFileName(args.date);
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  trackRelearn('relearn_export_records');
}
