/**
 * 내 기록 .md 내보내기(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, addendum 2장 · CM phase1_copy_v2 ②).
 * 쓰는 면 Run Log 단계에서 계정 메뉴로 옮겼다. 오늘 진행 중인 날 + 타임라인 전체.
 * 결정 기록(B-3): 사용자가 적은 원문(정한 것·이유·날짜·답)만 싣는다. 위기에 걸린 기록은 API 가 원문을 주지 않으므로
 *   싣지 않고, 위기 안내문도 넣지 않는다(PD 12/16). 결정 목록을 못 받으면 결정 묶음 없이 내보낸다.
 * 계측 이벤트 relearn_export_records 는 이름 그대로(funnel 유지).
 */
import { DIARY_FILE_SLUG } from '../../data/diaryBrand.mjs';
import { buildExportMarkdown } from './diaryExportMd.mjs';
import { trackRelearn } from './funnel';

export { buildExportMarkdown };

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
