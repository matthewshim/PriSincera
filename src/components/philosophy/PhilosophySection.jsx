import BeliefIntro from './PhilosophyIntro';
import BeliefCards from './ConceptCards';
import StarPortrait from '../mainhero/StarPortrait';
import useScrollReveal from '../../hooks/useScrollReveal';
import './PhilosophySection.css';

/**
 * Belief Section — personal philosophy and core convictions.
 * Merges the original Philosophy (CI story) and Belief (personal values)
 * into a single powerful section.
 *
 * Layout: Left narrative intro + brand declaration / Right: three belief cards.
 */
export default function BeliefSection() {
  const [sectionRef, revealed] = useScrollReveal({ threshold: 0.08 });

  return (
    <section className={`philosophy reveal-section${revealed ? ' revealed' : ''}`} id="belief" ref={sectionRef}>
      <div className="philosophy-container">
        <div className="section-label">Belief</div>
        {/* 메인 리뉴얼 v2.7(WL:5SIwnbaCn4R57s8EVv0r): 「글 열 | 별 초상」 두 줄 격자, 선언은 초상 쪽으로 옮김(문구 그대로), 카드는 절 아래 가로 줄 */}
        <div className="philosophy-layout pf-grid">
          <BeliefIntro withDeclaration={false} />
          <StarPortrait />
        </div>
        <div className="pf-cards">
          <BeliefCards />
        </div>
      </div>
    </section>
  );
}

