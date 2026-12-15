/**
 * TodayPicks — 오늘의 픽 띠 (개편 4단계, 추진계획서 v1.7.1 §앱 화면 B)
 *
 * 채널별 대표 1개씩 4장: 트랙(관심 도메인 1위, 없으면 첫 카드) · 시그널(DM 1순위) · 프롬프트 · 일본어.
 * 카드마다 버튼은 하나 — Add to Run(트랙은 Add all N). 담은 카드는 Added로 바뀐다.
 * 4장이 모두 추천이라 배지는 무채색(§9-18 — 한 장만 칠하면 거짓 위계).
 * 지난 날짜는 "Picks of the Day" + 자세히 보기(해당 채널 Deep Dive로 이동) — 담기는 오늘만.
 * 데이터는 셸(DailyView)이 받은 공개 API 응답을 그대로 쓴다(신규 API 없음).
 */
import { useTranslation } from '../../contexts/LanguageContext';
import { catLabel, TRACK_DOMAIN_LABEL } from './picks';
import AddButton from './AddButton';
import Icon from '../common/Icon';

const PICK_ICONS = { track: 'satellite', signal: 'news', prompt: 'prompt', jp: 'globe' };

export default function TodayPicks({ picks, isToday, loading, addState, onAdd, onOpen, hintKey, onLogin, user }) {
  const { t } = useTranslation();

  const badgeExtra = (p) => (p.ch === 'track' ? TRACK_DOMAIN_LABEL[p.domain] || '' : p.ch === 'signal' ? catLabel(p.category) : '');

  return (
    <section className="rl-picks-sec" aria-labelledby="rlPicksTitle">
      <div className="rl-ptitle">
        <h2 id="rlPicksTitle">{isToday ? t('relearn.app.picksTitle') : t('relearn.app.picksPastTitle')}</h2>
        <span>{isToday ? t('relearn.app.picksSub') : t('relearn.app.picksPastSub')}</span>
      </div>
      {loading && <p className="rl-status">{t('relearn.status.loading')}</p>}
      {!loading && picks.length > 0 && (
        <ul className="rl-picks" aria-label={t('relearn.app.picksAria')}>
          {picks.map(p => {
            const extra = badgeExtra(p);
            return (
              <li key={p.ch} className="rl-pk">
                <span className="rl-badge">
                  <Icon name={PICK_ICONS[p.ch]} /> {t(`relearn.app.channel.${p.ch}`)}{extra ? ` · ${extra}` : ''}
                </span>
                <span className="rl-pk-t" lang={p.lang} title={p.title}>{p.title}</span>
                {(p.ch === 'prompt' ? t('relearn.app.promptPickSub') : p.sub) && (
                  <span className="rl-pk-s">{p.ch === 'prompt' ? t('relearn.app.promptPickSub') : p.sub}</span>
                )}
                <span className="rl-pk-f">
                  {isToday ? (
                    <AddButton
                      state={addState(p)}
                      label={p.ch === 'track' ? t('relearn.app.btn.addAll', { n: (p.card?.action_challenge?.tasks || []).length }) : t('relearn.app.btn.add')}
                      onClick={() => onAdd(p.key, 'pick')}
                      hint={!user && hintKey === p.key}
                      onLogin={onLogin}
                    />
                  ) : (
                    <button type="button" className="rl-abtn haptic-trigger" onClick={() => onOpen(p.ch)}>{t('relearn.app.open')}</button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
