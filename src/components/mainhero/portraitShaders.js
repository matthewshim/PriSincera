/* 별 초상 셰이더 — 시안 v2.7 portrait.js VERT·FRAG 그대로(어깨 흐림 fade 포함). WL:5SIwnbaCn4R57s8EVv0r */
export const PVERT = `
attribute vec2 w; attribute vec2 p; attribute vec4 r; attribute vec2 l; attribute vec3 c3;
uniform vec2 res; uniform float dpr, sz, pad, a1, a2, t, ref, amp, fade; uniform vec3 push;
varying float va; varying vec3 vc; varying float vs; varying float vg;
void main(){
  vec2 c = res * .5;
  /* 흩어진 자리: seat.js 은하 식을 납작하게 */
  float rad = .06 + pow(r.x, .85) * .62;
  float arm = floor(r.y * 2.) * 3.14159 + (r.z - .5) * (r.w - .5) * 5.2;
  float a = arm + 5.4 * log(1. + rad * 5.) - t * .05 / (rad + .25);
  vec2 gal = vec2(cos(a) * rad, sin(a) * rad * .55);
  float f1 = smoothstep(r.y * .45, r.y * .45 + .55, a1); f1 = f1 * f1 * (3. - 2. * f1);
  float f2 = smoothstep(r.z * .35, r.z * .35 + .65, a2); f2 = f2 * f2 * (3. - 2. * f2);
  vec2 q = mix(gal, w, f1);
  vec2 dir = normalize(p - w + vec2(.0001));
  vec2 side = vec2(-dir.y, dir.x) * (r.w - .5) * 2.;
  q = mix(q, p, f2) + side * sin(f2 * 3.1415927) * .07 * amp;   /* v2.4: 반복 때 휘는 폭 0.7배 */          /* 흐름: 곧게 가지 않고 조금 휘어 간다 */
  q += .0009 * sin(vec2(1., 1.3) * t * (.6 + r.y) + r.w * 6.283);  /* 살아 있는 떨림 */
  vec2 px = c + q * sz;
  vec2 dv = px - push.xy; float dl = length(dv);
  float u = clamp(dl / 64., 0., 1.);
  px += dv / max(dl, .001) * 40. * u * (1. - u) * (1. - u) * push.z;  /* v2.3: 커서에 물결처럼 밀림(반경 64, 최대 약 6px). 가운데는 0이라 빈 구멍이 나지 않는다 — v2.2의 "가까울수록 14px"을 대신함(별이 촘촘해져 가운데가 검은 구멍으로 보였다) */
  gl_Position = vec4(px.x / res.x * 2. - 1., 1. - px.y / res.y * 2., 0., 1.);
  float big = pow(r.z, 22.);
  float f2e = smoothstep(r.z * .35, r.z * .35 + .65, a2);
  float tw = 1. - mix(.22, .08, f2e) * (.5 + .5 * sin(t * (.7 + r.y * 1.8) + r.w * 40.));   /* v2.3: 초상에선 반짝임 폭을 줄여 피부가 잡티처럼 보이지 않게 */
  float sWord = (1.2 + r.w * .9 + big * 5.) * (sz / 480.);
  float sPor = l.y * (sz / ref);                                     /* v2.3: 크기는 배열 값(영역별), 상자 크기에 비례 */
  float sGal = .9 + r.w * .8 + big * 3.;
  vs = mix(mix(sGal, sWord, f1), sPor, f2);
  vg = mix(step(3.5, vs), step(.999, l.x), f2);                    /* v2.3: 초상에선 빛 번짐을 캐치라이트(밝기 255)에만 — 크기로 가르지 않는다 */
  float aWord = (.55 + .45 * r.w), aPor = l.x, aGal = .35 + .4 * r.x;   /* v2.3: 밝기는 배열 값(휴대폰 배열은 이미 밝게 만듦) */
  va = mix(mix(aGal, aWord, f1), aPor, f2) * tw;
  /* v2.7 어깨 흐림(오너 "왼쪽 어깨가 잘려 보인다"): 크롭 경계(좌·우·아래, 위는 머리라 제외)에서 fade(상자 폭 비율) 안쪽으로 들어갈수록 성기고 어둡게,
     얼굴 중심 타원 바깥도 같이 — 둘 중 작은 값이라 경계 직선이 아니라 어깨 곡선을 따라 흩어진다. 초상 단계(f2)에만, 낱말 단계는 그대로 */
  if (fade > 0.) {
    float ed = min(min(p.x + .5, .5 - p.x), .5 - p.y);
    float fw = min(smoothstep(0., fade, ed), 1. - smoothstep(.82, 1.02, length((p - vec2(0., -.06)) / vec2(.6, .66))));
    float keep = step(fract(r.x * 7.13 + r.y * 3.71), fw * 1.05);        /* 성기게: 흐림 값보다 큰 별은 뺀다 */
    va *= mix(1., fw * keep, f2);
  }
  vec3 warm = mix(vec3(1., .78, .5), vec3(1., .96, .9), r.w);
  vec3 cool = mix(vec3(.56, .67, 1.), vec3(.93, .95, 1.), r.w);
  vec3 gc = mix(vec3(1., .8, .56), vec3(.5, .64, 1.), smoothstep(.05, .34, rad));
  vec3 word = warm;                                                 /* SINCERITY 는 seat 정면(따뜻한 빛)과 같게 */
  vec3 por = c3;                                                    /* v2.3: 원본에서 뽑아 별빛에 섞은 색(피부 살구·머리 남색·치아 흰색) */
  vc = mix(mix(gc, word, f1), por, f2);
  gl_PointSize = max(1., vs * dpr);
}`;
export const PFRAG = `precision highp float;
varying float va; varying vec3 vc; varying float vs; varying float vg;
void main(){
  float l = length(gl_PointCoord - .5) * 2.;
  if (l > 1.) discard;
  float core = vg > .5 ?
     smoothstep(.34, .1, l) + .3 * pow(1. - l, 2.) : smoothstep(1., .25, l);
  vec3 col = vc * core * va;
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));   /* 투명 바탕: 유리 상자가 비쳐 보이게(미리 곱한 알파) */
}`;
