/* 히어로 셰이더 — 시안 v2.6 seat.js VERT·FRAG 그대로. */
export const VERT = `
attribute vec3 p; attribute vec3 d; attribute vec4 r;
uniform vec2 res; uniform float dpr, w, cy, u, form, t, amb, glow, tall, amp;
varying float va; varying vec3 vc; varying float vs;
void main(){
  float yaw = u * 1.5707963 + sin(t * .5) * .0025;
  float ch = pow(sin(u * 3.1415927), 2.);
  float f = smoothstep(r.y * .45, r.y * .45 + .55, form);
  f = f * f * (3. - 2. * f);
  vec3 q = p; float k; float g = 0.; float vr = 0.; vec3 p2 = vec3(p.x, p.y * tall, p.z);
  if (amb > .5) { yaw = u * .55 + t * .004; k = .55; }
  else {
    /* 어긋난 자리에서는 같은 별들이 은하로 풀린다 */
    g = max(smoothstep(.01, .8, ch) * amp, 1. - f);   /* v2.4: 반복 때는 풀림 0.7배 */
    float rad = .03 + pow(r.x, .85) * .62;
    float arm = floor(r.y * 2.) * 3.14159 + (r.z - .5) * (r.w - .5) * 5.2;
    float a = arm + 5.4 * log(1. + rad * 5.) - t * .05 / (rad + .25);
    float bulge = step(.8, fract(r.y * 17.3));
    vec3 gal = vec3(cos(a) * rad, d.y * (.012 + .05 * exp(-rad * 7.)), sin(a) * rad);
    gal = mix(gal, d * .15 * pow(r.x, 1.6) * vec3(1., .6, 1.), bulge);
    gal += d * .03 * r.w * rad;
    vr = mix(rad, .0, bulge);
    q = mix(p2, gal, g) + d * sin(g * 3.1415927) * .09 * r.x;
    q += .0007 * sin(vec3(1., 1.3, .8) * t * (.6 + r.y) + r.w * 6.283);
    k = .75 * g;
  }
  float c = cos(yaw), s = sin(yaw);
  vec3 v = vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
  float tl = .62 * g, ct = cos(tl), st = sin(tl);
  v = vec3(v.x, v.y * ct + v.z * st, -v.y * st + v.z * ct);
  float den = 1. + v.z * k;
  float per = 1. / max(.12, den);
  vec2 px = vec2(res.x * .5 + v.x * per * w, res.y * cy + v.y * per * w);
  gl_Position = vec4(px.x / res.x * 2. - 1., 1. - px.y / res.y * 2., 0., 1.);
  float big = pow(r.z, 22.);
  float size = (1.5 + r.w * 1.1 + big * 8.) * clamp(per, .5, 2.6);
  if (amb > .5) size = .8 + big * 3.5 + r.x * .7;
  float tw = .78 + .22 * sin(t * (.7 + r.y * 1.8) + r.w * 40.);
  va = (amb > .5 ? .3 + r.x * .5 : .6 + .5 * r.w) * tw;
  float sweep = v.x + v.y * .35 - (fract(t * .11) * 2.4 - 1.2);
  if (amb < .5) va *= 1. + (1. - g) * 1.1 * exp(-sweep * sweep * 55.) - g * .28;
  va *= mix(1., .28, smoothstep(.6, .74, px.y / res.y));
  if (den < .14) va = 0.;
  vec3 warm = mix(vec3(1., .78, .5), vec3(1., .96, .9), r.w);
  vec3 cool = mix(vec3(.56, .67, 1.), vec3(.93, .95, 1.), r.w);
  vc = mix(warm, cool, smoothstep(.25, .75, u + (r.y - .5) * .4));
  vec3 gc = mix(vec3(1., .8, .56), vec3(.5, .64, 1.), smoothstep(.05, .34, vr));
  gc = mix(gc, vec3(.95, .6, .78), step(.9, r.w) * .7);
  vc = mix(vc, gc, g * .9);
  if (amb > .5) vc = mix(cool, warm, step(.8, r.y));
  if (glow > .5) { size = mix(36., 74., g) * (res.x <= 768. ? .6 : 1.); va *= mix(.085, .042, g); }
  vs = size;
  gl_PointSize = max(1.2, size * dpr);
}`;
export const FRAG = `
precision mediump float;
varying float va; varying vec3 vc; varying float vs;
void main(){
  float l = length(gl_PointCoord - .5) * 2.;
  if (l > 1.) discard;
  float core = vs > 3.5 ? smoothstep(.34, .1, l) + .3 * pow(1. - l, 2.) : smoothstep(1., .25, l);
  if (vs > 20.) core = pow(1. - l, 2.);
  gl_FragColor = vec4(vc * core * va, 1.);
}`;
