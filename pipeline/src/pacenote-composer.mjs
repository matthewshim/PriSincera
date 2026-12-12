import { callGemini } from './lib/gemini.mjs';
import { db, COLLECTIONS } from './lib/firestore.mjs';
import { kstDateOf, computePractice } from './lib/practice-stats.mjs';
import { withJobRun, reportDegraded } from './lib/job-run.mjs';
import { runPurge, composeThenPurge } from './lib/purge.mjs';
import { exitAfter } from './lib/exit-after.mjs';

/**
 * Gemini 503(구글 측 과부하) 장기 재시도의 시간 상한. 이 잡의 Gemini 호출은 추천 궤도 생성 1건뿐이다.
 * 근거: 2026-12-12 00:00 실행이 상한 0(기본값)이라 503 에서 5회 시도(백오프 합 약 30초)를 다 쓰고 실패했다.
 * 예산: 잡 taskTimeout 1800초·maxRetries 0 — 운영 실측(2026-12-12 gcloud run jobs describe).
 *   저장소에서는 pipeline/setup-infra.sh(생성 시)와 cloudbuild.yaml Step 10(배포마다 jobs update 로 다시 지정)이 같은 값을 정한다.
 *   - 503 구간 최악 ≈ 600초(마지막 대기는 상한 안에서 끝난다) + 마지막 1사이클(백오프 최대 34초 + 5회 호출 응답)
 *     ≈ 600 + 34 + 5×30 ≈ 785초. 503 응답이 30초를 넘게 끄는 경우는 2026-12-01 실측에서 지금 쓰지 않는 모델에서만 나왔다.
 *   - 앞 단계(사용자 프로필 재계산)와 뒤 단계(purge, 1회 쓰기 상한 500건)에 남는 몫 ≈ 1800 − 785 = 1015초.
 * 공용 기본값(gemini.mjs overloadMaxMs=0)은 바꾸지 않는다 — 이 호출만 opt-in 한다.
 */
const POOL_OVERLOAD_MAX_MS = 600_000;

// 카테고리/도메인 → affinity 키 ('AI/LLM'→'ai_llm') — pacenote-api와 동일 규칙
function affinityKey(category) {
  return String(category || 'general').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'general';
}

/** 추천 풀 갱신 — Gemini 를 부른다(503 으로 실패하는 날이 있다) */
async function composePool() {
  console.log('🚀 [PaceNote Composer] 매일 새로운 AI 추천 궤도 생성 시작 (Phase 3 적용)...');

  try {
    // 1. 기존 추천 풀 조회 및 통계 수집
    console.log('📡 기존 추천 풀 및 통계(Picks) 가져오는 중...');
    const poolRef = db.collection('config').doc('pacenote_daily_pool');
    const doc = await poolRef.get();
    let currentPool = [];
    if (doc.exists && doc.data().pool) {
      currentPool = doc.data().pool;
    }

    const userDocs = await db.collection('pacenotes').listDocuments();
    const todayKst = kstDateOf(new Date().toISOString());
    const poolStats = {}; // { id: { picks, completes } }
    const CHUNK_SIZE = 50;
    for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
      const chunk = userDocs.slice(i, i + CHUNK_SIZE);
      await Promise.all(chunk.map(async (docRef) => {
        try {
          // 일자축 Phase 3 — 순회 윈도우 "최근 10주" → 일 단위 재정의(70일, 통계 연속성 유지).
          // 이원 스키마(§6): 일 문서(신규)와 주 문서(레거시 아카이브, 정적)를 합류해 경계 시점을 잇는다.
          const ACTIVITY_WINDOW_DAYS = 70;
          const [daysSnap, weeksSnap] = await Promise.all([
            docRef.collection('days').orderBy('date', 'desc').limit(ACTIVITY_WINDOW_DAYS).get(),
            docRef.collection('weeks').orderBy('weekId', 'desc').limit(10).get(),
          ]);
          const activityDocs = [
            ...daysSnap.docs.map(d => ({ data: d.data(), kind: 'day' })),
            ...weeksSnap.docs.map(d => ({ data: d.data(), kind: 'week' })),
          ];

          // (a) 추천 풀 통계 — Phase 2: 선택(pick) + 완료(complete) 모두 집계 (일+주 합산)
          activityDocs.forEach(({ data }) => {
            (data.currentPace || []).forEach(task => {
              if (task.id && !task.id.startsWith('custom-')) {
                const s = (poolStats[task.id] ||= { picks: 0, completes: 0 });
                s.picks++;
                if (task.completed) s.completes++;
              }
            });
          });

          // (b) Growth Loop Phase 1: 성장 프로파일 권위 재계산 (days+weeks → profile)
          const affinity = {};
          let picked = 0, completed = 0;
          const reflections = {};
          const weekFlags = []; // 최신순: 주차별 완료 여부 (레거시 streak 전용 — Phase 4 제거 예정)
          const practiceDates = []; // completedAt → KST 실천일 (일자축 Phase 1)
          activityDocs.forEach(({ data, kind }) => {
            let dc = 0;
            (data.currentPace || []).forEach(task => {
              picked++;
              affinity[affinityKey(task.category)] = (affinity[affinityKey(task.category)] || 0) + (task.completed ? 3 : 1);
              if (task.completed) { completed++; dc++; }
              // 실천일: completedAt(일 해상도) 우선, 일 문서는 문서 일자로 폴백(그날의 활동이므로)
              if (task.completed) {
                if (task.completedAt) practiceDates.push(kstDateOf(task.completedAt));
                else if (kind === 'day' && data.date) practiceDates.push(data.date);
              }
            });
            if (kind === 'week' && data.weekId) weekFlags.push(dc > 0);
            const key = kind === 'day' ? data.date : data.weekId;   // 회고 키 — 일자(신규)/주차(레거시)
            if (key && data.statement && String(data.statement).trim()) {
              reflections[key] = { text: String(data.statement).trim(), ts: data.createdAt || null };
            }
          });
          // streak: 최신 주차부터 연속 완료 주 수(current) + 최장 연속(best)
          let streakCurrent = 0;
          for (const has of weekFlags) { if (has) streakCurrent++; else break; }
          let best = 0, run = 0;
          for (const has of weekFlags) { if (has) { run++; best = Math.max(best, run); } else run = 0; }
          const rate = picked > 0 ? +(completed / picked).toFixed(3) : 0;

          await docRef.set({ profile: {
            domainAffinity: affinity,
            completion: { picked, completed, rate },
            streak: { current: streakCurrent, best, lastReconciled: new Date().toISOString() }, // DEPRECATED(주 단위) — practice가 대체, Phase 4 제거 예정
            practice: computePractice(practiceDates, todayKst),
            reflections,
            updatedAt: new Date().toISOString(),
          } }, { merge: true });
        } catch (e) {
          // 개별 유저 오류는 무시 (전체 파이프라인 보호)
        }
      }));
    }

    // 현재 풀에 Velocity Score 부여
    const now = new Date();
    const scoredPool = currentPool.map(item => {
      const createdAt = item.createdAt ? new Date(item.createdAt) : now;
      const daysAlive = Math.max(1, (now - createdAt) / (1000 * 60 * 60 * 24)); // 최소 1일로 설정
      const s = poolStats[item.id] || { picks: 0, completes: 0 };
      // Phase 2: 완료 가중 — '완료'가 '선택'보다 3배 가치 (저완료·고선택 = 고인물 → velocity 낮음)
      const velocity = (s.completes * 3 + s.picks) / daysAlive;
      return { ...item, daysAlive, picks: s.picks, completes: s.completes, velocity };
    });

    // 2. 명예의 전당(Hall of Fame) 추출 (프롬프트 주입용)
    // 완료 가중 Velocity 기준 상위 정렬
    const sortedForHOF = [...scoredPool].sort((a, b) => b.velocity - a.velocity);
    // Phase 2: 실제 '완료된' 궤도를 우수 사례로 우선 (콜드 스타트 시 선택 2회 이상으로 폴백)
    const hallOfFame = sortedForHOF
      .filter(item => item.completes > 0 || item.picks >= 2)
      .slice(0, 3);
    
    let hofPromptText = '';
    if (hallOfFame.length > 0) {
      hofPromptText = `\n아래는 유저들에게 가장 폭발적인 반응을 얻은 우수 궤도(Best Practices)들입니다. 
이 톤앤매너와 구조, 난이도를 참고하여 이와 유사하게 매력적인 새로운 목표들을 생성해주세요:\n` +
      hallOfFame.map((item, idx) => `[${idx+1}] 카테고리: ${item.category} / 목표: ${item.title}`).join('\n');
    }

    const validCategories = [
      'Mindset', 'Branding', 'Deep Work', 'Networking', 'Productivity', 
      'AI & Future', 'Vision', 'Inspiration', 'Environment', 'Problem Solving', 
      'Learning', 'Health & Wellness'
    ].join(', ');

    // 3. Gemini 호출
    const promptSystemPrompt = `당신은 성공적인 커리어 성장과 웰니스를 돕는 코치입니다.
현대 직장인들을 위한 실질적이고 통찰력 있는 '데일리 미션(궤도)'을 3개 생성해주세요.
반드시 아래 JSON 형식으로만 응답하세요. (마크다운 백틱 없이 순수 JSON 배열만 반환)

[
  {
    "title": {
      "ko": "목표 내용 (20자~40자 내외의 한국어)",
      "en": "English translation of the goal",
      "ja": "Japanese translation of the goal"
    },
    "category": "다음 카테고리 중 반드시 하나만 선택하세요: ${validCategories}",
    "color": "카테고리에 어울리는 세련된 HEX 색상코드 (예: #34D399, #60A5FA)"
  }
]`;

    const promptUserTask = `최근 IT 업계 트렌드나 개인의 멘탈 웰니스에 어울리는 새로운 미션을 3개 만들어주세요.${hofPromptText}`;
    
    console.log(`🤖 Gemini Flash AI에게 추천 궤도 생성 요청 중 (명예의 전당 ${hallOfFame.length}개 주입)...`);
    const combinedPrompt = `${promptSystemPrompt}\n\nUser Task: ${promptUserTask}`;
    
    const generatedData = await callGemini(combinedPrompt, 5, {}, { overloadMaxMs: POOL_OVERLOAD_MAX_MS });
    
    let newRecs = [];
    if (Array.isArray(generatedData)) {
      newRecs = generatedData;
    } else {
      console.log('⚠️ 응답이 배열이 아닙니다. 강제로 배열로 변환합니다.');
      newRecs = [generatedData];
    }

    console.log('✅ 생성된 궤도 데이터:', JSON.stringify(newRecs, null, 2));

    const timestamp = Date.now();
    const formattedRecs = newRecs.map((rec, index) => ({
      id: `ai-rec-${timestamp}-${index}`,
      title: typeof rec.title === 'string' ? { ko: rec.title, en: '', ja: '' } : rec.title,
      category: rec.category || 'Inspiration',
      color: rec.color || '#A78BFA',
      isActive: true,
      createdAt: new Date().toISOString(),
    }));

    // 4. 복합 퇴출 알고리즘 적용 (TTL 45일 및 Velocity 기준)
    console.log('🧹 [PaceNote Composer] 고인물 방지 동적 퇴출(Dynamic Ejection) 진행...');
    const MAX_POOL_SIZE = 150;
    const TTL_DAYS = 45;

    // 1순위 퇴출: 수명(TTL) 초과 항목 삭제
    let survivingPool = scoredPool.filter(item => item.daysAlive <= TTL_DAYS);
    const ttlEvicted = currentPool.length - survivingPool.length;

    // 2순위 퇴출: 최대 용량을 초과한다면, Velocity가 낮은 순서대로 삭제
    const excessCount = (survivingPool.length + formattedRecs.length) - MAX_POOL_SIZE;
    let velocityEvicted = 0;
    
    if (excessCount > 0) {
      // Velocity 오름차순 정렬 (낮은 게 먼저 옴)
      // 단, 생성된 지 7일 미만인 신규 궤도는 평가 기간이 짧으므로 보호
      survivingPool.sort((a, b) => {
        const aProtected = a.daysAlive < 7 ? 1 : 0;
        const bProtected = b.daysAlive < 7 ? 1 : 0;
        if (aProtected !== bProtected) return aProtected - bProtected; // 보호되지 않은 것(0)이 앞에 옴
        return a.velocity - b.velocity; 
      });
      
      // 하위 excessCount 개수만큼 삭제 (앞에서부터 자름)
      survivingPool = survivingPool.slice(excessCount);
      velocityEvicted = excessCount;
    }

    // 최종 풀 조합: 최신 궤도 + 살아남은 기존 궤도 (임시 필드 제거)
    const cleanedSurvivingPool = survivingPool.map(({ daysAlive, velocity, picks, completes, ...rest }) => rest);
    const updatedPool = [...formattedRecs, ...cleanedSurvivingPool];
    
    console.log(`📊 퇴출 결과: TTL 만료 ${ttlEvicted}개 삭제, 실적 저조 ${velocityEvicted}개 삭제`);

    // 5. Firestore 업데이트
    const runLog = `✅ 3개 신규 생성 (명예의 전당 ${hallOfFame.length}개 참조). TTL 퇴출: ${ttlEvicted}개, 실적 저조 퇴출: ${velocityEvicted}개.`;
    await poolRef.set({
      pool: updatedPool,
      updatedAt: new Date().toISOString(),
      lastRunTime: new Date().toISOString(),
      lastRunLog: runLog
    }, { merge: true });

    console.log(`🎉 [PaceNote Composer] 성공적으로 업데이트 완료. (현재 풀 크기: ${updatedPool.length})`);

  } catch (error) {
    console.error('❌ [PaceNote Composer] 실패:', error.message);
    try {
      const poolRef = db.collection('config').doc('pacenote_daily_pool');
      await poolRef.set({
        lastRunTime: new Date().toISOString(),
        lastRunLog: `❌ 에러 발생: ${error.message}`
      }, { merge: true });
    } catch (e) {}
    throw error; // 즉시 exit 하지 않는다 — 파기 단계는 그래도 돌고, job_runs 에 failed 가 남는다
  }
}

/** 풀 갱신의 성패와 무관하게 파기 단계를 돌린다(Gemini 실패일에도 purge 가 빠지지 않게) */
async function main() {
  await composeThenPurge(composePool, () => runPurge(db, COLLECTIONS), {
    onPurgeError: (err) => {
      console.error('⚠️ [purge] 실패 — 다음 실행에서 다시 시도:', err.message);
      reportDegraded('purge_failed', 1);
    },
  });
}

exitAfter(() => withJobRun('pacenote-composer', main), { label: '[PaceNote Composer]' });
