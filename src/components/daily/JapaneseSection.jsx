/**
 * JapaneseSection — 오늘의 비즈니스 일본어 원픽
 *
 * ReLearn Phase B-0 추출: DailyDigest의 detailTab==='japanese' 렌더 블록을
 * 동작·마크업 동일하게 컴포넌트화. /daily 와 다이어리(/thinkers-diary)가 공용.
 * 스킨(CSS)은 DailyDigest.css 공유.
 */
import { useState } from 'react';
import { useTranslation } from '../../contexts/LanguageContext';
import { trackRelearn } from '../relearn/funnel';
import Icon from '../common/Icon';
import { speakableJp, plainJp } from '../relearn/picks';
import '../../pages/DailyDigest.css';

export default function JapaneseSection({ study, compact, headerAction }) {
  const { t } = useTranslation();
  const [showAllVocab, setShowAllVocab] = useState(false); // compact = 어휘 4개 상한

  if (!study?.sentence_jp) return null;

  const playAudio = (text) => {
    if (!speakableJp(text) || !window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    // 후리가나 괄호(今期(こんき))까지 읽으면 같은 말을 두 번 한다 — 재생에만 읽기 괄호를 걷는다(화면 표시는 원문)
    const utterance = new SpeechSynthesisUtterance(speakableJp(text));
    utterance.lang = 'ja-JP';
    utterance.rate = 0.85;
    synth.speak(utterance);
  };

  return (
    <div className="daily-section fade-in">
      <div className="daily-section-header">
        <span className="daily-section-icon"><Icon name="globe" /></span>
        <h2 className="daily-section-title">{t('relearn.jpChannel.businessJpOnePick')}</h2>
        <button className="japanese-audio-play-main" onClick={() => playAudio(study.sentence_jp)}>
          <svg viewBox="0 0 24 24" width="14" height="14" className="jp-inline-icon">
            <path fill="currentColor" d="M12 3v18l-6-6H2V9h4l6-6zm4.5 9c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 4.45v2.06c2.89.86 5 3.54 5 6.49s-2.11 5.63-5 6.49v2.06c4.01-.91 7-4.49 7-8.55s-2.99-7.64-7-8.55z"/>
          </svg>
          {t('relearn.jpChannel.playFullAudio')}
        </button>
        {headerAction && <div className="daily-section-action">{headerAction}</div>}
      </div>
      <div className="japanese-study-card">
        <div className="japanese-hero-block">
          <div className="japanese-sentence-box">
            <div className="study-jp">{plainJp(study.sentence_jp)}</div>{/* 읽기는 위 후리가나 줄이 맡는다 — 본문의 괄호 읽기는 중복이라 뺀다(데이터는 그대로) */}
            <div className="study-furigana">{study.sentence_furigana}</div>
          </div>
          {study.sentence_pronunciation_kr && (
            <div className="study-pronunciation">
              <span className="pronunciation-label">{t('relearn.jpChannel.koreanPronunciation')}</span>
              <span className="pronunciation-text">[{study.sentence_pronunciation_kr}]</span>
            </div>
          )}
          <div className="study-translation">
            {study.sentence_kr}
          </div>
        </div>

        {(!study.prompt_snippet && study.business_context) && (
          <div className="signal-insight jp-insight">
            <div className="insight-badge"><Icon name="insight" /> {t('relearn.jpChannel.businessContextTip')}</div>
            <p>{study.business_context}</p>
          </div>
        )}

        {study.vocabulary && study.vocabulary.length > 0 && (
          <div className="vocab-section">
            <h3 className="vocab-title"><Icon name="book" /> {t('relearn.jpChannel.keyVocab')}</h3>
            <div className="study-vocab-grid">
              {(compact && !showAllVocab ? study.vocabulary.slice(0, 4) : study.vocabulary).map((v, i) => (
                <div key={i} className="study-vocab-card">
                  <div className="vocab-card-header">
                    <div className="jp-stack">
                      <span className="vocab-word">{v.word}</span>
                      <span className="vocab-reading">[{v.reading}]</span>
                    </div>
                    <button
                      className="vocab-audio-btn"
                      onClick={() => playAudio(v.word)}
                      title={t('relearn.jpChannel.listenPron')}
                    >
                      <svg className="play-svg" viewBox="0 0 24 24" width="12" height="12">
                        <path fill="currentColor" d="M12 3v18l-6-6H2V9h4l6-6zm4.5 9c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/>
                      </svg>
                    </button>
                  </div>
                  {v.pronunciation_kr && (
                    <span className="vocab-pronunciation">[{v.pronunciation_kr}]</span>
                  )}
                  <div className="vocab-meaning">{v.meaning}</div>
                </div>
              ))}
            </div>
            {compact && !showAllVocab && study.vocabulary.length > 4 && (
              <button
                className="rl-expand-btn"
                onClick={() => { setShowAllVocab(true); trackRelearn('relearn_learn_expand', { block: 'jp_vocab' }); }}
              >
                {t('relearn.jpChannel.moreVocab', { n: study.vocabulary.length - 4 })}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
