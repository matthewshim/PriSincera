/**
 * DiaryPanels — 다이어리 4판 읽는 면: 인덱스 탭 + 패널 4개(WL:XnnsfVhm5demZxzhlzXM, 인계 v4b 2·3·7·8·11장)
 *
 * 탭: 익히기(track)·읽기(signal)·써보기(prompt)·말하기(jp). 점·개수 없음. 키는 지금 채널 키 그대로(rl.channel, GA).
 * 패널 4개는 **한 grid 칸에 겹쳐 두고** 안 고른 패널은 visibility:hidden(인계 3-2 규칙, PD 12/16) —
 *   책 높이가 그날 가장 긴 탭에 맞춰져 탭을 바꿔도 흔들리지 않는다. display:none 금지(높이가 빠진다).
 *   데이터는 셸이 이미 받은 일간 응답과 고른 수준의 트랙 피드뿐이라 4개를 그려도 요청이 늘지 않는다.
 * 패널 안: 패널 머리(채널 이름 · 수준 메뉴는 익히기만), 추천, 목록, 더 보기 차례.
 * 줄 수: 추천 제목 2줄. 요약·학습 포인트·목록 제목은 ≥1280 1줄, 그 아래 2줄(CSS).
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import {
  trackPanel, readPanel, catLabel, signalSummary, promptTitle, plainJp, kanaLine, speakableJp,
  TRACK_DOMAIN_LABEL, READ_MORE_STEP,
} from './picks';
import AddButton from './AddButton';
import CheckMark from './CheckMark';
import { trackRelearn } from './funnel';

export const DIARY_TABS = ['track', 'signal', 'prompt', 'jp'];
const LEVELS = ['junior', 'senior'];
const tabId = (k) => `dy-tab-${k}`;
const panelId = (k) => `dy-panel-${k}`;

function LevelMenu({ level, onLevel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const close = (focus = true) => { setOpen(false); if (focus) btnRef.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector('[aria-checked="true"]')?.focus();
    const onDown = (e) => { if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onMenuKey = (e) => {
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitemradio"]') || [])];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); return; }
    const next = { ArrowDown: (i + 1) % items.length, ArrowUp: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[next]?.focus();
  };
  const name = t(`relearn.app.level.${level}`);

  return (
    <span className="dy-lv">
      <button
        type="button" ref={btnRef} className="dy-lvb haptic-trigger"
        aria-haspopup="menu" aria-expanded={open} aria-label={t('relearn.dy.levelBtn', { level: name })}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}
      >
        {name}
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      </button>
      {open && (
        <span className="dy-menu" role="menu" aria-label={t('relearn.app.levelAria')} ref={menuRef} onKeyDown={onMenuKey}>
          {LEVELS.map((k) => (
            <button
              key={k} type="button" role="menuitemradio" aria-checked={level === k} tabIndex={-1}
              className="haptic-trigger" onClick={() => { onLevel(k); close(); }}
            >
              <i aria-hidden="true">{level === k ? <CheckMark /> : null}</i>{t(`relearn.app.level.${k}`)}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/** 추천 한 건 — 머리(분류) · 제목(원문 링크) · 본문 · 담기 */
/** 새 창 링크 — 링크 이름 뒤에 숨은 글 "(새 창)"(addendum_d B5). 아이콘은 쓰지 않는다 */
function ExtLink({ href, children }) {
  const { t } = useTranslation();
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}<span className="dy-sr"> {t('relearn.dy.newWindow')}</span></a>;
}

function Pick({ kicker, title, href, lang, children, action, solo }) {
  return (
    <article className={`dy-pick${solo ? ' solo' : ''}`}>
      <div>
        <p className="dy-k">{kicker}</p>
        <h3 className="dy-pt" lang={lang}>
          {href ? <ExtLink href={href}>{title}</ExtLink> : title}
        </h3>
        {children}
      </div>
      {action && <span className="dy-act">{action}</span>}
    </article>
  );
}

function Item({ kicker, title, href, action }) {
  return (
    <div className="dy-it">
      <div>
        <p className="dy-k">{kicker}</p>
        <p className="dy-it-t dy-clamp">{href ? <ExtLink href={href}>{title}</ExtLink> : title}</p>
      </div>
      {action}
    </div>
  );
}

export default function DiaryPanels({
  daily, trackFeed, trackLoading, level, onLevel, affinity, isToday, user,
  curCh, onSelect, addFor, chs, tabFoot = null,
}) {
  const { t } = useTranslation();
  const [readShown, setReadShown] = useState(0);   // 더 보기로 펼친 기사 수(10개 단위)
  const moreRef = useRef(null);
  useEffect(() => { setReadShown(0); }, [daily]);

  const tabs = DIARY_TABS.filter((k) => chs.includes(k));
  const onTabKey = (e) => {
    const vertical = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;
    const i = tabs.indexOf(curCh);
    const n = tabs.length;
    const keys = vertical ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
    let next;
    if (keys[e.key]) next = (i + keys[e.key] + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === undefined || !n) return;
    e.preventDefault();
    onSelect(tabs[next]);
    document.getElementById(tabId(tabs[next]))?.focus();
  };

  const study = daily?.study;
  const track = trackPanel(trackFeed, isToday ? affinity : null);
  const read = readPanel(daily?.signal?.articles);
  const sigKey = (a) => `sig:${a.id || a.url}`;

  const panels = {
    track: () => (
      <>
        <div className="dy-ph">
          <span className="dy-ch">Tech Track</span><span aria-hidden="true">·</span>
          <LevelMenu level={level} onLevel={onLevel} />
        </div>
        {trackLoading && <p className="dy-status">{t('relearn.track.loading')}</p>}
        {!trackLoading && !track.pick && <p className="dy-status">{t('relearn.app.track.noFeed')}</p>}
        {track.pick && (() => {
          const c = track.pick;
          const n = (c.action_challenge?.tasks || []).length;
          const kp = (c.learning?.key_points || []).slice(0, 3);
          return (
            <Pick
              kicker={[TRACK_DOMAIN_LABEL[c.domain] || c.domain, n ? t('relearn.dy.steps', { n }) : ''].filter(Boolean).join(' · ')}
              title={c.title} href={c.sourceUrl}
              action={n ? addFor(`track:${c.id}`, c.title, { card: c }) : null}
            >
              {c.summary && <p className="dy-ps dy-clamp">{c.summary}</p>}
              {kp.length > 0 && <ul className="dy-kp">{kp.map((p, i) => <li key={i} className="dy-clamp">{p}</li>)}</ul>}
            </Pick>
          );
        })()}
        {track.list.map((c) => (
          <Item
            key={c.id} kicker={TRACK_DOMAIN_LABEL[c.domain] || c.domain} title={c.title} href={c.sourceUrl}
            action={(c.action_challenge?.tasks || []).length ? addFor(`track:${c.id}`, c.title, { card: c }) : null}
          />
        ))}
      </>
    ),
    signal: () => {
      const extra = read.more.slice(0, readShown);
      const left = read.more.length - readShown;
      const p = read.pick;
      return (
        <>
          <div className="dy-ph"><span className="dy-ch">IT Signal</span></div>
          {p && (
            <Pick
              kicker={[catLabel(p.category), p.source].filter(Boolean).join(' · ')}
              title={p.title} href={p.url} action={addFor('signal', p.title, { article: p })}
            >
              {signalSummary(p) && <p className="dy-ps dy-clamp">{signalSummary(p)}</p>}
              {p.editorComment && <p className="dy-cm">{p.editorComment}</p>}
            </Pick>
          )}
          {[...read.list, ...extra].map((a) => (
            <Item key={sigKey(a)} kicker={catLabel(a.category)} title={a.title} href={a.url}
              action={addFor(sigKey(a), a.title, { article: a })} />
          ))}
          {read.more.length > 0 && (
            <div className="dy-more" id="dy-more">
              {left > 0 && (
                <button type="button" ref={readShown === 0 ? moreRef : undefined} className="dy-textbtn haptic-trigger"
                  aria-expanded={readShown > 0} aria-controls={panelId('signal')}
                  onClick={() => setReadShown((s) => s + READ_MORE_STEP)}>
                  {readShown === 0 ? t('relearn.dy.moreArticles', { n: left }) : t('relearn.dy.moreArticlesAgain', { n: Math.min(left, READ_MORE_STEP) })}
                </button>
              )}
              {readShown > 0 && (
                <button type="button" className="dy-textbtn haptic-trigger"
                  onClick={() => { setReadShown(0); requestAnimationFrame(() => moreRef.current?.focus()); }}>
                  {t('relearn.dy.showLess')}
                </button>
              )}
            </div>
          )}
        </>
      );
    },
    prompt: () => (
      <>
        <div className="dy-ph"><span className="dy-ch">AI Prompt</span></div>
        <Pick solo kicker={t('relearn.dy.promptKicker')} title={promptTitle(study)} action={addFor('prompt', promptTitle(study))}>
          {/* 해설 — 3판 PromptSection 62행(PD 판정 12/16 B7). 자리는 제목 아래·프롬프트 상자 위, 자르지 않음(addendum_d 1장).
              prompt_title 이 없는 날은 해설이 제목이 되므로 겹쳐 쓰지 않는다.
              3판의 Practical Tip(study.business_context)은 말하기 문장의 쓰임 필드라 되살리지 않는다(PD 판정 12/16) — 프롬프트 쓰임은 business_context_prompt(아래 "쓰는 때") */}
          {typeof study.explanation === 'string' && study.explanation.trim() && promptTitle(study) !== study.explanation.trim() && <p className="dy-ps">{study.explanation}</p>}
          <div className="dy-prebox">
            <pre className="dy-pre">{study.prompt_snippet}</pre>
            <CopyButton text={study.prompt_snippet} />
          </div>
          {(study.business_context_prompt || '').trim() && (
            <p className="dy-use"><b>{t('relearn.dy.useWhen')}</b>{study.business_context_prompt}</p>
          )}
          {/* 프롬프트 변수 표 — 3판 앱(compact)과 같이 접어 둔다. origin/main PromptSection 69~102행 */}
          {Array.isArray(study.parameters) && study.parameters.length > 0 && (
            <details className="dy-sub dy-params" onToggle={(e) => e.currentTarget.open && trackRelearn('relearn_learn_expand', { block: 'prompt_params' })}>
              <summary className="dy-fold">
                {t('relearn.prompt.paramsCount', { n: study.parameters.length })}
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
              </summary>
              <dl className="dy-params-l">
                {study.parameters.map((p, i) => (
                  <div key={i}><dt>[{p.name}]</dt><dd>{p.description}</dd></div>
                ))}
              </dl>
            </details>
          )}
        </Pick>
      </>
    ),
    jp: () => (
      <>
        <div className="dy-ph"><span className="dy-ch">Business Japanese</span></div>
        <Pick solo kicker={study.theme || ''} title={plainJp(study.sentence_jp)} lang="ja" action={addFor('jp', plainJp(study.sentence_jp))}>
          {study.sentence_furigana && <p className="dy-pron" lang="ja">{kanaLine(study.sentence_furigana)}</p>}
          {study.sentence_pronunciation_kr && <p className="dy-pron">{study.sentence_pronunciation_kr}</p>}
          {/* 할 일 머리말에서 뺀 "×3"을 탭 안 한 줄로(구조안 v2 5장, CM 2-3) */}
          <p className="dy-hint">{t('relearn.dy.speakHint')}</p>
          <SpeakButton text={study.sentence_jp} />
          {study.sentence_kr && <p className="dy-ps">{study.sentence_kr}</p>}
          {(study.vocabulary || []).length > 0 && (
            <div className={`dy-voc${canSpeak() ? ' has-speak' : ''}`} lang="ja">
              {study.vocabulary.map((v, i) => (
                <span key={i} className="dy-voc-r">
                  <span className="dy-voc-w">{v.word}</span><span className="dy-voc-rd">{v.reading}</span><span className="dy-voc-m" lang="ko">{v.meaning}</span>
                  {/* 어휘별 발음 듣기 — 3판 JapaneseSection 81~90행(PD 판정 12/16 B8). 아이콘 없이 글자 단추 "듣기"(addendum_d 0장) */}
                  {canSpeak() && <SpeakButton text={v.word} small label={t('relearn.dy.listen')} ariaLabel={`${v.word} ${t('relearn.jpChannel.listenPron')}`} />}
                </span>
              ))}
            </div>
          )}
          {(study.business_context || '').trim() && <p className="dy-use"><b>{t('relearn.dy.useWhen')}</b>{study.business_context}</p>}
        </Pick>
      </>
    ),
  };

  return (
    <>
      {/* 탭 열: 탭 목록 + 맨 아래 설정 단추(tablist 밖, 구조안 v2 3장) */}
      <div className="dy-tabcol">
      <div className="dy-tabs" role="tablist" aria-label={t('relearn.dy.tabsAria')} aria-orientation="vertical" onKeyDown={onTabKey}>
        {tabs.map((k) => (
          <button
            key={k} type="button" role="tab" id={tabId(k)} data-ch={k}
            aria-selected={curCh === k} aria-controls={panelId(k)} tabIndex={curCh === k ? 0 : -1}
            aria-label={t('relearn.dy.tabAria', { tab: t(`relearn.dy.tab.${k}`), channel: t(`relearn.dy.channel.${k}`) })}
            className="dy-tab haptic-trigger" onClick={() => onSelect(k)}
          >
            {t(`relearn.dy.tab.${k}`)}
          </button>
        ))}
      </div>
      {tabFoot}
      </div>
      <div className="dy-panels">
        {tabs.map((k) => (
          <div
            key={k} id={panelId(k)} role="tabpanel" aria-labelledby={tabId(k)}
            className={`dy-panel${curCh === k ? ' on' : ''}`} inert={curCh !== k}
          >
            {panels[k]()}
          </div>
        ))}
      </div>
    </>
  );
}

function CopyButton({ text }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  return (
    <button type="button" className="dy-textbtn dy-copy haptic-trigger" onClick={copy} aria-live="polite">
      {copied ? t('relearn.prompt.copied') : t('relearn.prompt.copy')}
    </button>
  );
}

/** 브라우저 음성이 되는가 — 안 되면 듣기 단추와 어휘 듣기 칸을 통째로 숨긴다(addendum_c ④ 공통) */
const canSpeak = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';

function SpeakButton({ text, small = false, label, ariaLabel }) {
  const { t, locale } = useTranslation();
  if (!canSpeak()) return null;
  if (!speakableJp(text)) return small ? <span /> : null;   /* 어휘 표에서는 칸 자리를 지킨다 */
  const play = () => {
    const s = speakableJp(text);
    if (!s) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(s);
    u.lang = 'ja-JP'; u.rate = 0.85;
    window.speechSynthesis.speak(u);
  };
  return (
    <button type="button" className={`dy-textbtn ${small ? 'dy-speak-w' : 'dy-speak'} haptic-trigger`} onClick={play} aria-label={ariaLabel} lang={locale}>   {/* 어휘 칸(lang=ja) 안이라도 단추 글자는 화면 언어 */}
      {label || t('relearn.jpChannel.playFullAudio')}
    </button>
  );
}
