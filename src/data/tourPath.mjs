/* 체험형 대시보드의 주소 — 서버와 글 화면이 같이 쓴다 */
export const TOUR_PATH = '/samples/dashboard.html';

/** 글 안의 링크가 이 페이지로 가면 새 창으로 연다. 다른 링크는 그대로 */
export const tourLinkProps = (href) => (href === TOUR_PATH ? { target: '_blank', rel: 'noopener' } : {});
