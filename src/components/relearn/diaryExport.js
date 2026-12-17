/**
 * 내 기록 .md 내보내기(다이어리 4판, WL:XnnsfVhm5demZxzhlzXM, addendum 2장 · CM phase1_copy_v2 ②).
 * 쓰는 면 Run Log 단계에서 계정 메뉴로 옮겼다. 오늘 진행 중인 날 + 타임라인 전체.
 * 결정 기록(B-3): 사용자가 적은 원문(정한 것·이유·날짜·답)만 싣는다. 내보내기 전용 GET /api/pacenote/decisions/export 가
 *   위기에 걸린 기록도 원문 그대로 주고(본인 기기로 받는 본인 사본), 위기 표시·안내문·순서 구분 없이 다른 기록과 같은 꼴로
 *   싣는다(PD 12/17 판정·ISO 동의 — 옛 "위기 기록은 싣지 않는다"를 대신함). 결정 목록을 못 받으면 결정 묶음 없이 내보낸다.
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
