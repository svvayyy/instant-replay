/* instant-replay site background. Gradient engine (c) gradients.sh, MIT. Simplex noise (c) Ian McEwan, Stefan Gustavson, Ashima Arts, MIT. Source: third_party/gradients-sh */
var Ir=Object.defineProperty;var P=(e,t,r)=>()=>{if(r)throw r[0];try{return e&&(t=e(e=0)),t}catch(o){throw r=[o],o}};var de=(e,t)=>{for(var r in t)Ir(e,r,{get:t[r],enumerable:!0})};function _t(e,t){return e[t%e.length]??"transparent"}function kt(e,t=0,r=100){let o=Math.max(1,e.length-1);return e.map((n,a)=>`${n} ${(t+(r-t)*a/o).toFixed(1)}%`).join(", ")}var Te=P(()=>{});var Pt={};de(Pt,{wgsl:()=>Br});var Br,Ct=P(()=>{Br=`
fn kindColor(p: vec2f, uv: vec2f) -> vec3f {
  let h = frameHalf();
  let theta = seedAngle();
  let axis = vec2f(cos(theta), sin(theta));
  let side = vec2f(-axis.y, axis.x);
  let span = abs(axis.x) * h.x + abs(axis.y) * h.y;
  let q = p + u.warp * 0.14 * vec2f(
    flowNoise(p * 1.2 * u.scale, 1.0),
    flowNoise(p * 1.2 * u.scale + 4.1, 2.0)
  );
  let sigma = (0.22 + 0.2 * u.blur) / u.scale;
  let inv = 1.0 / (sigma * sigma);
  let count = f32(u.count);
  let wb = 0.06;
  var lab = u.bg * wb;
  var chroma = length(u.bg.yz) * wb;
  var total = wb;
  for (var i = 0; i < 6; i++) {
    if (i >= u.count) { break; }
    let fi = f32(i);
    let k = fi / max(1.0, count - 1.0);
    let zig = (gmod1(fi, 2.0) * 2.0 - 1.0) * (0.25 + 0.5 * fract(fi * 0.618 + 0.3));
    let c = axis * span * (0.9 - 1.8 * k) + side * span * 0.5 * zig
      + 0.25 * h * (rot2(fi * 1.7) * u.loopv);
    var d = q - c;
    d = vec2f(dot(d, axis) * 1.2, dot(d, side) * 0.65);
    let w = exp(-dot(d, d) * inv);
    lab += u.colors[i].xyz * w;
    chroma += length(u.colors[i].yz) * w;
    total += w;
  }
  lab /= total;
  chroma /= total;
  let current = length(lab.yz);
  if (current > 1e-4) {
    lab = vec3f(lab.x, lab.yz * mix(1.0, chroma / current, 0.85));
  }
  lab.x += 0.05 * dot(p, axis) / span;
  let along = dot(q, side);
  let crest = 0.16 * sin(along * 1.6 + 0.8 * dot(u.loopv, vec2f(0.6, 0.8)) + theta)
    + 0.08 * flowNoise(vec2f(along * 0.6, 2.0), 3.0);
  let acrossFold = dot(q, axis) - crest;
  let fw = 0.05 + 0.08 * u.blur;
  lab.x += 0.06 * exp(-acrossFold * acrossFold / (fw * fw)) - 0.07 * smoothstep(0.0, 0.5, -acrossFold);
  lab.x *= vignette(p, 0.18);
  return filmGrade(lab);
}
`});var St,te,ze=P(()=>{Te();St=[[16,20],[84,26],[72,86],[22,80],[52,48],[92,62]],te={defaults:{background:"#0a0d24",blur:.45,colors:["#ecdcf2","#8796ee","#2e45b7","#0e1645"],dither:{cell:3,enabled:!1,levels:8},grain:.1,interaction:{pointer:.2,scroll:.1},loopSeconds:14,scale:1,seed:42,speed:.6,warp:.4},description:"Soft, lit colour fields drifting through each other.",fallbackLayers:e=>e.map((t,r)=>{let[o,n]=St[r%St.length]??[50,50];return`radial-gradient(85% 95% at ${o}% ${n}%, ${_t(e,r)} 0%, transparent 68%)`}),glsl:`
vec3 kindColor(vec2 p, vec2 uv) {
  vec2 h = frameHalf();
  // The palette marches from a lit corner to the far one: colour 0 sits in
  // the light, the last colour in the shadow.
  float theta = seedAngle();
  vec2 axis = vec2(cos(theta), sin(theta));
  vec2 side = vec2(-axis.y, axis.x);
  float span = abs(axis.x) * h.x + abs(axis.y) * h.y;
  vec2 q = p + u_warp * 0.14 * vec2(
    flowNoise(p * 1.2 * u_scale, 1.0),
    flowNoise(p * 1.2 * u_scale + 4.1, 2.0)
  );
  float sigma = (0.22 + 0.2 * u_blur) / u_scale;
  float inv = 1.0 / (sigma * sigma);
  float count = float(u_count);
  float wb = 0.06;
  vec3 lab = u_bg * wb;
  float chroma = length(u_bg.yz) * wb;
  float total = wb;
  for (int i = 0; i < 6; i++) {
    if (i >= u_count) break;
    float fi = float(i);
    float k = fi / max(1.0, count - 1.0);
    float zig = (mod(fi, 2.0) * 2.0 - 1.0) * (0.25 + 0.5 * fract(fi * 0.618 + 0.3));
    vec2 c = axis * span * (0.9 - 1.8 * k) + side * span * 0.5 * zig
      + 0.25 * h * (rot2(fi * 1.7) * u_loop);
    vec2 d = q - c;
    // Fields are wider across the axis than along it: soft bands of light.
    d = vec2(dot(d, axis) * 1.2, dot(d, side) * 0.65);
    float w = exp(-dot(d, d) * inv);
    lab += u_colors[i] * w;
    chroma += length(u_colors[i].yz) * w;
    total += w;
  }
  lab /= total;
  chroma /= total;
  float current = length(lab.yz);
  if (current > 1e-4) {
    lab.yz *= mix(1.0, chroma / current, 0.85);
  }
  lab.x += 0.05 * dot(p, axis) / span;
  // One long silk fold across the frame: a lit crest, then the cloth turns
  // into shadow behind it.
  float along = dot(q, side);
  float crest = 0.16 * sin(along * 1.6 + 0.8 * dot(u_loop, vec2(0.6, 0.8)) + theta)
    + 0.08 * flowNoise(vec2(along * 0.6, 2.0), 3.0);
  float acrossFold = dot(q, axis) - crest;
  float fw = 0.05 + 0.08 * u_blur;
  lab.x += 0.06 * exp(-acrossFold * acrossFold / (fw * fw)) - 0.07 * smoothstep(0.0, 0.5, -acrossFold);
  lab.x *= vignette(p, 0.18);
  return filmGrade(lab);
}
`,label:"Mesh",name:"mesh",wgsl:()=>Promise.resolve().then(()=>(Ct(),Pt)).then(e=>e.wgsl)}});function Ae(e){if(typeof e!="object"||e===null||Array.isArray(e))throw new TypeError("Expected an object");return Object.fromEntries(Object.entries(e))}function R(e,t){if(typeof e!="number"||!Number.isFinite(e))throw new TypeError(`${t} must be a number`);return e}function Wr(e,t){let r=R(e,t);if(!Number.isInteger(r))throw new TypeError(`${t} must be an integer`);return r}function Ie(e,t){if(typeof e!="string")throw new TypeError(`${t} must be a string`);return e}function Fr(e){let t=Ae(e),r=t.colors;if(!Array.isArray(r)||r.length<2||r.length>6)throw new TypeError("colors must contain 2 to 6 entries");let o=Ae(t.dither),n=Ae(t.interaction),a={background:Ie(t.background,"background"),blur:R(t.blur,"blur"),colors:r.map(s=>Ie(s,"colors")),dither:{cell:R(o.cell,"dither.cell"),enabled:Or(o.enabled,"dither.enabled"),levels:R(o.levels,"dither.levels")},grain:R(t.grain,"grain"),interaction:{pointer:R(n.pointer,"interaction.pointer"),scroll:R(n.scroll,"interaction.scroll")},kind:Ie(t.kind,"kind"),loopSeconds:R(t.loopSeconds,"loopSeconds"),scale:R(t.scale,"scale"),seed:Wr(t.seed,"seed"),speed:R(t.speed,"speed"),warp:R(t.warp,"warp")};return t.drift===void 0?a:{...a,drift:R(t.drift,"drift")}}function Or(e,t){if(typeof e!="boolean")throw new TypeError(`${t} must be a boolean`);return e}function T(e){let t=Fr(e),r={...t,blur:G(t.blur,0,1),colors:t.colors.slice(0,6),dither:{cell:Math.round(G(t.dither.cell,1,32)),enabled:t.dither.enabled,levels:Math.round(G(t.dither.levels,2,32))},grain:G(t.grain,0,1),interaction:{pointer:G(t.interaction.pointer,0,1),scroll:G(t.interaction.scroll,0,1)},loopSeconds:G(t.loopSeconds,4,30),scale:G(t.scale,.25,4),speed:G(t.speed,0,2),warp:G(t.warp,0,1)};return t.drift!==void 0&&(r.drift=G(t.drift,0,2)),r}function re(e,t){return T({...e,...t,dither:{...e.dither,...t.dither},interaction:{...e.interaction,...t.interaction}})}var Be,G,q=P(()=>{ze();Be={...te.defaults,kind:"mesh"},G=(e,t,r)=>Math.min(r,Math.max(t,e))});var Et={};de(Et,{wgsl:()=>Nr});var Nr,Lt=P(()=>{Nr=`
fn dbBayer2(a0: vec2f) -> f32 {
  let a = floor(a0);
  return fract(dot(a, vec2f(0.5, a.y * 0.75)));
}

fn dbBayer8(a: vec2f) -> f32 {
  return dbBayer2(0.25 * a) * 0.0625 + dbBayer2(0.5 * a) * 0.25 + dbBayer2(a);
}

// Interleaved gradient noise (Jimenez 2014): ordered, but with no visible
// period, so it reads like blue noise.
fn dbIgn(a: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(floor(a), vec2f(0.06711056, 0.00583715))));
}

// GLSL's vec3(bvec3): 1.0 where true.
fn dbMask(b: vec3<bool>) -> vec3f {
  return select(vec3f(0.0), vec3f(1.0), b);
}

fn dbLabToSrgb(lab: vec3f) -> vec3f {
  var l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  var m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  var s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  var lin = vec3f(
    4.0767416621 * l * l * l - 3.3077115913 * m * m * m + 0.2309699292 * s * s * s,
    -1.2684380046 * l * l * l + 2.6097574011 * m * m * m - 0.3413193965 * s * s * s,
    -0.0041960863 * l * l * l - 0.7034186147 * m * m * m + 1.7076147010 * s * s * s
  );
  lin = clamp(lin, vec3f(0.0), vec3f(1.0));
  return mix(1.055 * pow(lin, vec3f(1.0 / 2.4)) - 0.055, lin * 12.92, dbMask(lin <= vec3f(0.0031308)));
}

fn dbSrgbToLab(c: vec3f) -> vec3f {
  var lin = mix(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, dbMask(c <= vec3f(0.04045)));
  var l = 0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b;
  var m = 0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b;
  var s = 0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b;
  var lms = pow(max(vec3f(l, m, s), vec3f(0.0)), vec3f(1.0 / 3.0));
  return vec3f(
    0.2104542553 * lms.x + 0.7936177850 * lms.y - 0.0040720468 * lms.z,
    1.9779984951 * lms.x - 2.4285922050 * lms.y + 0.4505937099 * lms.z,
    0.0259040371 * lms.x + 0.7827717662 * lms.y - 0.8086757660 * lms.z
  );
}

// How far the palette strays from the background. A flat palette has
// nothing to dither between, so it renders flat.
fn dbSpread() -> f32 {
  var d = 0.0;
  for (var i = 0; i < 6; i++) {
    if (i >= u.count) { break; }
    d = max(d, length(u.colors[i].xyz - u.bg));
  }
  return smoothstep(0.0, 0.04, d);
}

// The light's intensity at q: 0 is the background, 1 the core.
fn dbLight(q: vec2f, h: vec2f, mode: f32, side: f32) -> f32 {
  var s = 1.0 / u.scale;
  var soft = 0.6 + 0.8 * u.blur;
  if (mode < 1.0) {
    // Burst: broad, blurred rays from a point just past one edge.
    var a = 1.5708 + (side - 0.5) * 2.4;
    var src = vec2f(cos(a), -abs(sin(a))) * h * vec2f(1.0, 1.4) + 0.3 * drift(1.0);
    var d = q - src;
    var r = length(d);
    var dir = d / max(r, 1e-4);
    // Rays are noise on the unit circle, low in angle so they stay broad;
    // they fade in away from the source so it never reads as a star.
    var rays = 0.5 + 0.5 * flowNoise(dir * (1.6 + 1.4 * u.warp), 2.0);
    rays = mix(rays, 0.5 + 0.5 * flowNoise(dir * 4.0 + 7.0, 3.0), 0.3);
    var ray = mix(1.0, 0.25 + 1.2 * rays * rays, (0.35 + 0.55 * u.warp) * smoothstep(0.05, 0.7, r));
    var body = exp(-r / (0.62 * s * soft));
    return 1.15 * body * ray + 0.3 * exp(-r / (0.2 * s * soft));
  }
  if (mode < 2.0) {
    // Horizon: a huge disc rising from below, glowing into the dark.
    var tilt = (side - 0.5) * 0.5;
    var t = rot2(tilt) * q;
    var radius = 1.7 * s;
    var lift = (0.12 + 0.18 * u.scale) * h.y + 0.1 * flowNoise(vec2f(0.4, 0.9), 1.0);
    var centre = vec2f(0.45 * drift(2.0).x, -h.y - radius + lift);
    var x = length(t - centre) - radius;
    // The edge undulates, and with warp it drips into vertical streaks.
    x += 0.035 * u.warp * flowNoise(vec2f(t.x * 2.2, 0.3), 3.0);
    x += 0.06 * u.warp * u.warp * flowNoise(vec2f(t.x * 9.0, t.y * 0.6), 4.0) * (1.0 - smoothstep(-0.05, 0.25, x));
    var above = exp(-max(x, 0.0) / (0.14 * soft));
    var below = mix(1.0, 0.72, (1.0 - smoothstep(-0.6, 0.0, x)));
    if (x > 0.0) { return 0.92 * above; }
    return 0.92 + 0.3 * below * (1.0 - smoothstep(-0.08, 0.0, x));
  }
  if (mode < 3.0) {
    // Beam: a long diagonal band, a thin hot core in a wide soft halo.
    var a = 0.45 + (side - 0.5) * 1.1;
    var dir = vec2f(cos(a), sin(a));
    var n = vec2f(-dir.y, dir.x);
    // GLSL calls this u, which would shadow the uniform block here.
    var bu = dot(q, dir);
    var v = dot(q, n) + 0.08 * h.y + 0.14 * u.loopv.y + 0.07 * u.warp * flowNoise(vec2f(bu * 0.9, 0.5), 2.0) - 0.12 * bu * bu;
    var w = 0.05 * s * soft;
    var core = exp(-v * v / (w * w));
    var halo = exp(-abs(v) / (4.0 * w));
    var along = smoothstep(-1.4 * h.x, 0.3 * h.x, bu) * (0.85 + 0.15 * flowNoise(vec2f(bu * 1.2, 1.7), 3.0));
    return (0.75 * core + 0.6 * halo) * along;
  }
  // Bloom: light leaning in from a lower corner, with a hard-ish shoulder
  // where it meets the dark, bent by the flow.
  var corner = vec2f(select(1.0, -1.0, side < 0.5), -1.0) * h;
  var c = corner * 0.92 + 0.3 * drift(3.0);
  var w = q + 0.1 * u.warp * vec2f(flowNoise(q * 1.1, 4.0), flowNoise(q * 1.1 + 3.3, 5.0));
  var d = rot2((side - 0.5) * 1.4) * (w - c);
  var r = length(d * vec2f(0.75, 1.0));
  // The light spills out of the lobe in a long, uneven tail.
  var tail = exp(-r / (0.55 * s * soft)) * (0.7 + 0.3 * flowNoise(d * 1.6 + 2.0, 7.0));
  var edge = 1.0 - smoothstep((1.0 - 0.6 * soft) * s, s, r);
  return 0.95 * edge * exp(-r / (1.1 * s * soft)) + 0.45 * tail;
}

fn kindColor(p: vec2f, uv: vec2f) -> vec3f {
  var h = frameHalf();
  // The built-in dither; the engine's, when on, replaces it.
  var own = u.dither.x < 0.5;
  var cell = select(1.0, 3.0, own);
  var px = uv * u.full;
  var id = floor(px / cell);
  var centre = (id + 0.5) * cell;
  var q = (centre - 0.5 * u.full) / min(u.full.x, u.full.y);
  q.y = -q.y;
  q = interact(q);

  var pick8 = floor(fract(u.seed.x * 0.0731 + 0.5) * 8.0);
  var mode = gmod1(pick8, 4.0);
  var side = fract(u.seed.y * 0.0917 + 0.5);

  var light = dbLight(q, h, mode, side);
  var t = clamp(pow(max(light, 0.0), 1.25), 0.0, 1.0);
  var lab = labMix(u.bg, ramp(t), smoothstep(0.0, 0.4, t));
  // Past the core the light bleaches toward the palette's brightest.
  var hot = paletteColor(u.count - 1);
  lab = labMix(lab, vec3f(min(hot.x + 0.04, 1.0), hot.yz * 0.7), clamp((light - 1.0) * 1.5, 0.0, 1.0));
  var lightBg = smoothstep(0.55, 0.85, u.bg.x);
  lab.x *= vignette(q, 0.25 * (1.0 - lightBg));
  lab = filmGrade(lab);
  if (!own) { return lab; }

  // Ordered dither per sRGB channel, one threshold per cell.
  var spread = dbSpread();
  var threshold = select(dbIgn(id), dbBayer8(id), pick8 < 4.0);
  var steps = 11.0;
  var rgb = dbLabToSrgb(lab);
  var dithered = floor(rgb * steps + threshold) / steps;
  rgb = mix(rgb, dithered, vec3f(spread));
  // The cells read as a display: a faint seam on two edges.
  var local = px - id * cell;
  if (local.x >= cell - 1.0 || local.y >= cell - 1.0) {
    rgb *= 1.0 - 0.1 * spread;
  }
  return dbSrgbToLab(clamp(rgb, vec3f(0.0), vec3f(1.0)));
}
`});var Rt,Mt=P(()=>{Te();Rt={defaults:{background:"#030305",blur:.5,colors:["#1b2cc1","#3d7bff","#bcd3ff","#f6f4ef"],dither:{cell:3,enabled:!1,levels:8},grain:0,interaction:{pointer:.15,scroll:0},loopSeconds:18,scale:1,seed:2,speed:.5,warp:.55},description:"A soft burst of light resolved into crisp dither cells, every hue kept.",fallbackLayers:e=>[`radial-gradient(90% 80% at 50% 108%, ${kt([...e].reverse(),6,62)}, transparent 76%)`],glsl:`
float dbBayer2(vec2 a) {
  a = floor(a);
  return fract(dot(a, vec2(0.5, a.y * 0.75)));
}

float dbBayer8(vec2 a) {
  return dbBayer2(0.25 * a) * 0.0625 + dbBayer2(0.5 * a) * 0.25 + dbBayer2(a);
}

// Interleaved gradient noise (Jimenez 2014): ordered, but with no visible
// period, so it reads like blue noise.
float dbIgn(vec2 a) {
  return fract(52.9829189 * fract(dot(floor(a), vec2(0.06711056, 0.00583715))));
}

vec3 dbLabToSrgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  vec3 lin = vec3(
    4.0767416621 * l * l * l - 3.3077115913 * m * m * m + 0.2309699292 * s * s * s,
    -1.2684380046 * l * l * l + 2.6097574011 * m * m * m - 0.3413193965 * s * s * s,
    -0.0041960863 * l * l * l - 0.7034186147 * m * m * m + 1.7076147010 * s * s * s
  );
  lin = clamp(lin, 0.0, 1.0);
  return mix(1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, lin * 12.92, vec3(lessThanEqual(lin, vec3(0.0031308))));
}

vec3 dbSrgbToLab(vec3 c) {
  vec3 lin = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045))));
  float l = 0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b;
  float m = 0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b;
  float s = 0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b;
  vec3 lms = pow(max(vec3(l, m, s), 0.0), vec3(1.0 / 3.0));
  return vec3(
    0.2104542553 * lms.x + 0.7936177850 * lms.y - 0.0040720468 * lms.z,
    1.9779984951 * lms.x - 2.4285922050 * lms.y + 0.4505937099 * lms.z,
    0.0259040371 * lms.x + 0.7827717662 * lms.y - 0.8086757660 * lms.z
  );
}

// How far the palette strays from the background. A flat palette has
// nothing to dither between, so it renders flat.
float dbSpread() {
  float d = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= u_count) break;
    d = max(d, length(u_colors[i] - u_bg));
  }
  return smoothstep(0.0, 0.04, d);
}

// The light's intensity at q: 0 is the background, 1 the core.
float dbLight(vec2 q, vec2 h, float mode, float side) {
  float s = 1.0 / u_scale;
  float soft = 0.6 + 0.8 * u_blur;
  if (mode < 1.0) {
    // Burst: broad, blurred rays from a point just past one edge.
    float a = 1.5708 + (side - 0.5) * 2.4;
    vec2 src = vec2(cos(a), -abs(sin(a))) * h * vec2(1.0, 1.4) + 0.3 * drift(1.0);
    vec2 d = q - src;
    float r = length(d);
    vec2 dir = d / max(r, 1e-4);
    // Rays are noise on the unit circle, low in angle so they stay broad;
    // they fade in away from the source so it never reads as a star.
    float rays = 0.5 + 0.5 * flowNoise(dir * (1.6 + 1.4 * u_warp), 2.0);
    rays = mix(rays, 0.5 + 0.5 * flowNoise(dir * 4.0 + 7.0, 3.0), 0.3);
    float ray = mix(1.0, 0.25 + 1.2 * rays * rays, (0.35 + 0.55 * u_warp) * smoothstep(0.05, 0.7, r));
    float body = exp(-r / (0.62 * s * soft));
    return 1.15 * body * ray + 0.3 * exp(-r / (0.2 * s * soft));
  }
  if (mode < 2.0) {
    // Horizon: a huge disc rising from below, glowing into the dark.
    float tilt = (side - 0.5) * 0.5;
    vec2 t = rot2(tilt) * q;
    float radius = 1.7 * s;
    float lift = (0.12 + 0.18 * u_scale) * h.y + 0.1 * flowNoise(vec2(0.4, 0.9), 1.0);
    vec2 centre = vec2(0.45 * drift(2.0).x, -h.y - radius + lift);
    float x = length(t - centre) - radius;
    // The edge undulates, and with warp it drips into vertical streaks.
    x += 0.035 * u_warp * flowNoise(vec2(t.x * 2.2, 0.3), 3.0);
    x += 0.06 * u_warp * u_warp * flowNoise(vec2(t.x * 9.0, t.y * 0.6), 4.0) * (1.0 - smoothstep(-0.05, 0.25, x));
    float above = exp(-max(x, 0.0) / (0.14 * soft));
    float below = mix(1.0, 0.72, (1.0 - smoothstep(-0.6, 0.0, x)));
    return x > 0.0 ? 0.92 * above : 0.92 + 0.3 * below * (1.0 - smoothstep(-0.08, 0.0, x));
  }
  if (mode < 3.0) {
    // Beam: a long diagonal band, a thin hot core in a wide soft halo.
    float a = 0.45 + (side - 0.5) * 1.1;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 n = vec2(-dir.y, dir.x);
    float u = dot(q, dir);
    float v = dot(q, n) + 0.08 * h.y + 0.14 * u_loop.y + 0.07 * u_warp * flowNoise(vec2(u * 0.9, 0.5), 2.0) - 0.12 * u * u;
    float w = 0.05 * s * soft;
    float core = exp(-v * v / (w * w));
    float halo = exp(-abs(v) / (4.0 * w));
    float along = smoothstep(-1.4 * h.x, 0.3 * h.x, u) * (0.85 + 0.15 * flowNoise(vec2(u * 1.2, 1.7), 3.0));
    return (0.75 * core + 0.6 * halo) * along;
  }
  // Bloom: light leaning in from a lower corner, with a hard-ish shoulder
  // where it meets the dark, bent by the flow.
  vec2 corner = vec2(side < 0.5 ? -1.0 : 1.0, -1.0) * h;
  vec2 c = corner * 0.92 + 0.3 * drift(3.0);
  vec2 w = q + 0.1 * u_warp * vec2(flowNoise(q * 1.1, 4.0), flowNoise(q * 1.1 + 3.3, 5.0));
  vec2 d = rot2((side - 0.5) * 1.4) * (w - c);
  float r = length(d * vec2(0.75, 1.0));
  // The light spills out of the lobe in a long, uneven tail.
  float tail = exp(-r / (0.55 * s * soft)) * (0.7 + 0.3 * flowNoise(d * 1.6 + 2.0, 7.0));
  float edge = 1.0 - smoothstep((1.0 - 0.6 * soft) * s, s, r);
  return 0.95 * edge * exp(-r / (1.1 * s * soft)) + 0.45 * tail;
}

vec3 kindColor(vec2 p, vec2 uv) {
  vec2 h = frameHalf();
  // The built-in dither; the engine's, when on, replaces it.
  bool own = u_dither.x < 0.5;
  float cell = own ? 3.0 : 1.0;
  vec2 px = uv * u_full;
  vec2 id = floor(px / cell);
  vec2 centre = (id + 0.5) * cell;
  vec2 q = (centre - 0.5 * u_full) / min(u_full.x, u_full.y);
  q.y = -q.y;
  q = interact(q);

  float pick8 = floor(fract(u_seed.x * 0.0731 + 0.5) * 8.0);
  float mode = mod(pick8, 4.0);
  float side = fract(u_seed.y * 0.0917 + 0.5);

  float light = dbLight(q, h, mode, side);
  float t = clamp(pow(max(light, 0.0), 1.25), 0.0, 1.0);
  vec3 lab = labMix(u_bg, ramp(t), smoothstep(0.0, 0.4, t));
  // Past the core the light bleaches toward the palette's brightest.
  vec3 hot = paletteColor(u_count - 1);
  lab = labMix(lab, vec3(min(hot.x + 0.04, 1.0), hot.yz * 0.7), clamp((light - 1.0) * 1.5, 0.0, 1.0));
  float lightBg = smoothstep(0.55, 0.85, u_bg.x);
  lab.x *= vignette(q, 0.25 * (1.0 - lightBg));
  lab = filmGrade(lab);
  if (!own) return lab;

  // Ordered dither per sRGB channel, one threshold per cell.
  float spread = dbSpread();
  float threshold = pick8 < 4.0 ? dbBayer8(id) : dbIgn(id);
  float steps = 11.0;
  vec3 rgb = dbLabToSrgb(lab);
  vec3 dithered = floor(rgb * steps + threshold) / steps;
  rgb = mix(rgb, dithered, spread);
  // The cells read as a display: a faint seam on two edges.
  vec2 local = px - id * cell;
  if (local.x >= cell - 1.0 || local.y >= cell - 1.0) {
    rgb *= 1.0 - 0.1 * spread;
  }
  return dbSrgbToLab(clamp(rgb, 0.0, 1.0));
}
`,wgsl:()=>Promise.resolve().then(()=>(Lt(),Et)).then(e=>e.wgsl),label:"Dither burst",name:"dither-burst"}});function Tt(e){Gt.set(e.name,e)}function z(e){return Gt.get(e)??te}var Gt,$=P(()=>{Mt();ze();Gt=new Map;for(let e of[te,Rt])Tt(e)});function Fe(e){return e<=.04045?e/12.92:((e+.055)/1.055)**2.4}function ne(e){let t=Fe(e[0]),r=Fe(e[1]),o=Fe(e[2]),n=Math.cbrt(.4122214708*t+.5363325363*r+.0514459929*o),a=Math.cbrt(.2119034982*t+.6806995451*r+.1073969566*o),s=Math.cbrt(.0883024619*t+.2817188376*r+.6299787005*o);return[.2104542553*n+.793617785*a-.0040720468*s,1.9779984951*n-2.428592205*a+.4505937099*s,.0259040371*n+.7827717662*a-.808675766*s]}function Yr(e){let t=Number.parseFloat(e);return Number.isNaN(t)?null:e.endsWith("%")?t/100:t/255}function Kr(e){let t=e.trim(),r=Ur.exec(t)?.[1];if(r){let n=r.length<=4?[...r].map(a=>a+a).join(""):r;return n.length!==6&&n.length!==8?null:[Number.parseInt(n.slice(0,2),16)/255,Number.parseInt(n.slice(2,4),16)/255,Number.parseInt(n.slice(4,6),16)/255]}let o=Vr.exec(t)?.[1];if(o){let a=o.split(/[\s,/]+/).filter(Boolean).slice(0,3).map(Yr),[s,i,d]=a;if(a.length===3&&s!=null&&i!=null&&d!=null)return[s,i,d]}return null}function $r(){if(X!==void 0)return X;if(X=null,typeof OffscreenCanvas<"u")X=new OffscreenCanvas(1,1).getContext("2d",{willReadFrequently:!0});else if(typeof document<"u"){let e=document.createElement("canvas");e.width=1,e.height=1,X=e.getContext("2d",{willReadFrequently:!0})}return X}function Xr(e){let t=$r();if(!t)return null;let r="#010203";if(t.fillStyle=r,t.fillStyle=e,t.fillStyle===r&&e.trim().toLowerCase()!==r)return null;t.clearRect(0,0,1,1),t.fillRect(0,0,1,1);let[o=0,n=0,a=0]=t.getImageData(0,0,1,1).data;return[o/255,n/255,a/255]}function Oe(e,t,r=0){let o=jr.exec(e.trim());if(!o||r>8)return e.trim();let[,n="",a]=o,s=t&&typeof getComputedStyle<"u"?getComputedStyle(t).getPropertyValue(n).trim():"";return s?Oe(s,t,r+1):a?Oe(a,t,r+1):""}function oe(e,t){let r=Oe(e,t),o=pe.get(r);if(o)return o;let n=Kr(r)??Xr(r)??Dr;return pe.size>256&&pe.clear(),pe.set(r,n),n}function Ne(e){return e.some(t=>t.includes("var("))}var Dr,Ur,Vr,X,jr,pe,me=P(()=>{Dr=[.5,.5,.5];Ur=/^#([0-9a-f]{3,8})$/i,Vr=/^rgba?\(\s*([^)]+)\)$/i;jr=/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/;pe=new Map});function ve(e,t){let r=(e%t+t)%t;return 2*Math.PI*r/t}function qe(e,t,r,o){let n=o===void 0,a=ve(e,t)*(n?1:r),s=n?r*.6:o;return[Math.cos(a)*s,Math.sin(a)*s]}function De(e,t=.6){return[Math.cos(e)*t,Math.sin(e)*t]}function zt(e,t,r=60){let o=Math.max(1,Math.round(t*r));return(Math.floor(e)%o+o)%o}function ge(e,t){return{fullHeight:t,fullWidth:e,height:t,width:e,x:0,y:0}}var ae=P(()=>{});var At,It,Bt,Wt=P(()=>{At=`#version 300 es
in vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`,It=`#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_full;       // full image size in pixels
uniform vec4 u_tile;       // tile x, y (top-left origin), width, height
uniform vec2 u_loop;       // (cos, sin)(phase) * speed * radius
uniform vec2 u_seed;       // seed offset in noise space
uniform float u_scale;
uniform float u_warp;
uniform float u_blur;
uniform float u_grain;
uniform float u_frame;     // grain seed
uniform vec3 u_dither;     // enabled, cell, levels
uniform vec3 u_colors[6];  // OKLab
uniform int u_count;
uniform vec3 u_bg;         // OKLab
uniform vec3 u_pointer;    // x, y in image uv (top-left origin), influence
uniform float u_scroll;    // smoothed scroll velocity * influence

out vec4 outColor;

// 4D simplex noise. Ian McEwan, Stefan Gustavson, Ashima Arts (MIT).
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float mod289(float x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
float permute(float x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float taylorInvSqrt(float r) { return 1.79284291400159 - 0.85373472095314 * r; }
vec4 grad4(float j, vec4 ip) {
  const vec4 ones = vec4(1.0, 1.0, 1.0, -1.0);
  vec4 p, s;
  p.xyz = floor(fract(vec3(j) * ip.xyz) * 7.0) * ip.z - 1.0;
  p.w = 1.5 - dot(abs(p.xyz), ones.xyz);
  s = vec4(lessThan(p, vec4(0.0)));
  p.xyz = p.xyz + (s.xyz * 2.0 - 1.0) * s.www;
  return p;
}
float snoise(vec4 v) {
  const vec4 C = vec4(0.138196601125011, 0.276393202250021, 0.414589803375032, -0.447213595499958);
  vec4 i = floor(v + dot(v, vec4(0.309016994374947451)));
  vec4 x0 = v - i + dot(i, C.xxxx);
  vec4 i0;
  vec3 isX = step(x0.yzw, x0.xxx);
  vec3 isYZ = step(x0.zww, x0.yyz);
  i0.x = isX.x + isX.y + isX.z;
  i0.yzw = 1.0 - isX;
  i0.y += isYZ.x + isYZ.y;
  i0.zw += 1.0 - isYZ.xy;
  i0.z += isYZ.z;
  i0.w += 1.0 - isYZ.z;
  vec4 i3 = clamp(i0, 0.0, 1.0);
  vec4 i2 = clamp(i0 - 1.0, 0.0, 1.0);
  vec4 i1 = clamp(i0 - 2.0, 0.0, 1.0);
  vec4 x1 = x0 - i1 + C.xxxx;
  vec4 x2 = x0 - i2 + C.yyyy;
  vec4 x3 = x0 - i3 + C.zzzz;
  vec4 x4 = x0 + C.wwww;
  i = mod289(i);
  float j0 = permute(permute(permute(permute(i.w) + i.z) + i.y) + i.x);
  vec4 j1 = permute(permute(permute(permute(
      i.w + vec4(i1.w, i2.w, i3.w, 1.0))
    + i.z + vec4(i1.z, i2.z, i3.z, 1.0))
    + i.y + vec4(i1.y, i2.y, i3.y, 1.0))
    + i.x + vec4(i1.x, i2.x, i3.x, 1.0));
  vec4 ip = vec4(1.0 / 294.0, 1.0 / 49.0, 1.0 / 7.0, 0.0);
  vec4 p0 = grad4(j0, ip);
  vec4 p1 = grad4(j1.x, ip);
  vec4 p2 = grad4(j1.y, ip);
  vec4 p3 = grad4(j1.z, ip);
  vec4 p4 = grad4(j1.w, ip);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  p4 *= taylorInvSqrt(dot(p4, p4));
  vec3 m0 = max(0.6 - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.0);
  vec2 m1 = max(0.6 - vec2(dot(x3, x3), dot(x4, x4)), 0.0);
  m0 = m0 * m0;
  m1 = m1 * m1;
  return 49.0 * (dot(m0 * m0, vec3(dot(p0, x0), dot(p1, x1), dot(p2, x2)))
    + dot(m1 * m1, vec2(dot(p3, x3), dot(p4, x4))));
}

// 2D simplex noise, same authors and licence. About a third of the cost of
// snoise(vec4), so kinds use it for structure and keep the 4D noise for the
// few places that need the field itself to morph.
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 10.0) * x); }
float snoise2(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// Time coordinates for a noise layer. Every layer moves on its own circle.
vec2 loopAt(float layer) {
  return u_loop + vec2(layer * 1.71, layer * -2.37);
}

// Looping noise: spatial position plus a point on the time circle.
float loopNoise(vec2 p, float layer) {
  return snoise(vec4(p + u_seed, loopAt(layer)));
}

// Three octaves; blur fades out the fine ones.
float fbm(vec2 p, float layer) {
  float fine = 1.0 - 0.85 * u_blur;
  float sum = loopNoise(p, layer);
  sum += 0.5 * fine * loopNoise(p * 2.03 + 17.1, layer + 0.5);
  sum += 0.25 * fine * fine * loopNoise(p * 4.07 - 9.7, layer + 1.0);
  return sum / (1.0 + 0.5 * fine + 0.25 * fine * fine);
}

// The loop point rotated per layer. Translating a field by it is seamless,
// and layers drifting in different directions read as slow morphing.
vec2 drift(float layer) {
  float a = layer * 2.39996;
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c) * u_loop;
}

// Cheap looping noise: a 2D field translated around the loop circle.
float flowNoise(vec2 p, float layer) {
  return snoise2(p + u_seed + drift(layer) + vec2(layer * 7.13, layer * 3.71));
}

// The loop angle as a unit vector, so waves can travel a whole period per
// loop. Frozen when speed is 0.
vec2 loopTurn() {
  float r = length(u_loop);
  return r > 1e-6 ? u_loop / r : vec2(1.0, 0.0);
}

// sin(a - angle), where cs = (cos, sin)(angle).
float turnSin(float a, vec2 cs) {
  return sin(a) * cs.x - cos(a) * cs.y;
}

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}

// tanh that stays finite: some GPUs evaluate tanh(x) as a ratio of exps,
// which is inf/inf = NaN for large x.
float safeTanh(float x) {
  return tanh(clamp(x, -9.0, 9.0));
}

// The brightest lightness and strongest chroma among the supplied colours.
vec2 paletteRange() {
  float l = u_bg.x;
  float c = length(u_bg.yz);
  for (int i = 0; i < 6; i++) {
    if (i >= u_count) break;
    l = max(l, u_colors[i].x);
    c = max(c, length(u_colors[i].yz));
  }
  return vec2(l, c);
}

// Filmic grade in OKLab for the light a kind adds. It is an identity map for
// anything inside the palette's own range, so supplied colours and theme
// tokens render as chosen. Only highlights pushed past the brightest colour
// get a soft shoulder, and only chroma pushed past both the most saturated
// colour and a film-like cap (which eases off toward black and white) rolls off.
vec3 filmGrade(vec3 lab) {
  vec2 range = paletteRange();
  float l = max(lab.x, 0.0);
  float shoulder = max(range.x, 0.8);
  if (l > shoulder) {
    float room = max(1.0 - shoulder, 1e-3);
    l = shoulder + room * safeTanh((l - shoulder) / room);
  }
  float c = length(lab.yz);
  float cap = 0.05 + 0.9 * l * (1.0 - l) * (0.5 + 0.5 * l);
  float knee = max(range.y, 0.6 * cap);
  float top = max(cap, knee + 0.02);
  float soft = c <= knee ? c : knee + (top - knee) * safeTanh((c - knee) / (top - knee));
  float k = c > 1e-5 ? soft / c : 1.0;
  return vec3(l, lab.yz * k);
}

// Darkens the corners in OKLab lightness; amount 0..1.
float vignette(vec2 p, float amount) {
  vec2 q = p / (0.5 * u_full / min(u_full.x, u_full.y));
  return 1.0 - amount * smoothstep(0.35, 1.45, dot(q, q) * 0.55);
}

// Half the frame size in p units; the short side spans -0.5..0.5.
vec2 frameHalf() {
  return 0.5 * u_full / min(u_full.x, u_full.y);
}

float seedAngle() {
  return fract(u_seed.x * 0.1371 + u_seed.y * 0.0713) * 6.28318530718;
}

// Mix in OKLab, then pull chroma back toward the endpoints so midpoints stay vivid.
vec3 labMix(vec3 a, vec3 b, float t) {
  vec3 m = mix(a, b, t);
  float target = mix(length(a.yz), length(b.yz), t);
  float current = length(m.yz);
  if (current > 1e-4) {
    m.yz *= mix(1.0, target / current, 0.75);
  }
  return m;
}

vec3 paletteColor(int i) {
  return u_colors[clamp(i, 0, u_count - 1)];
}

// Smooth ramp through the palette, t in 0..1.
vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * float(u_count - 1);
  int i = int(floor(x));
  float f = x - float(i);
  f = f * f * (3.0 - 2.0 * f);
  return labMix(paletteColor(i), paletteColor(i + 1), f);
}

// Pointer: a soft lens that pulls the field toward the cursor.
// Scroll: velocity shears the field vertically.
vec2 interact(vec2 p) {
  vec2 half_ = frameHalf();
  vec2 ptr = (u_pointer.xy - 0.5) * 2.0 * half_;
  ptr.y = -ptr.y;
  vec2 d = p - ptr;
  float f = exp(-dot(d, d) * 5.0) * u_pointer.z;
  p -= d * f * 0.45;
  p.y += u_scroll * 0.08 * (0.6 + 0.4 * sin(p.x * 3.0));
  return p;
}
`,Bt=`
vec3 oklabToLinear(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 linearToSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(hi, lo, vec3(lessThanEqual(c, vec3(0.0031308))));
}

uint hashU(uint x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}

float hash01(uvec2 p, uint s) {
  return float(hashU(p.x ^ hashU(p.y ^ hashU(s)))) / 4294967295.0;
}

const float BAYER[16] = float[16](
  0.0, 8.0, 2.0, 10.0,
  12.0, 4.0, 14.0, 6.0,
  3.0, 11.0, 1.0, 9.0,
  15.0, 7.0, 13.0, 5.0
);

void main() {
  vec2 px = vec2(u_tile.x + gl_FragCoord.x, u_tile.y + (u_tile.w - gl_FragCoord.y));
  bool dither = u_dither.x > 0.5;
  vec2 cell = floor(px / u_dither.y);
  vec2 samplePx = dither ? (cell + 0.5) * u_dither.y : px;

  vec2 uv = samplePx / u_full;
  vec2 p = (samplePx - 0.5 * u_full) / min(u_full.x, u_full.y);
  p.y = -p.y;
  p = interact(p);

  vec3 rgb = linearToSrgb(oklabToLinear(kindColor(p, uv)));

  // Triangular, deterministic grain seeded by the frame. A trace stays on even
  // at grain 0 to break up 8-bit banding.
  uvec2 ip = uvec2(px);
  uint frame = uint(u_frame);
  float n = hash01(ip, frame * 2u + 1u) + hash01(ip, frame * 2u + 2u) - 1.0;
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float amp = u_grain * 0.2 * (0.55 + 0.9 * lum * (1.0 - lum)) + (dither ? 0.0 : 1.0 / 255.0);
  rgb += n * amp;

  if (dither) {
    ivec2 b = ivec2(mod(cell, 4.0));
    float threshold = (BAYER[b.y * 4 + b.x] + 0.5) / 16.0;
    float steps = u_dither.z - 1.0;
    rgb = floor(clamp(rgb, 0.0, 1.0) * steps + threshold) / steps;
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`});function Hr(e){let t=Math.imul(e^2654435769,2246822507);t=Math.imul(t^t>>>13,3266489909),t^=t>>>16;let r=(t&65535)/65535,o=(t>>>16&65535)/65535;return[r*97-48.5,o*97-48.5]}function he(e,t,r,o,n){let[a,s]=o.phase!==void 0&&e.drift!==void 0?De(o.phase,e.drift):qe(o.timeSeconds,e.loopSeconds,e.speed,e.drift),[i,d]=Hr(e.seed),u=Math.tanh((o.scroll?.velocity??0)*e.interaction.scroll)*1.2,m=o.pointer;return{bg:[r[0],r[1],r[2]],blur:e.blur,colors:Array.from({length:6},(f,v)=>{let C=t[v]??[0,0,0];return[C[0],C[1],C[2],0]}),count:e.colors.length,dither:[e.dither.enabled?1:0,e.dither.cell,e.dither.levels],frame:zt(o.frameIndex,e.loopSeconds,o.frameRate),full:[n.fullWidth,n.fullHeight],grain:e.grain,loopv:[a,s],pointer:[m?.x??.5,m?.y??.5,(m?.strength??0)*e.interaction.pointer],scale:e.scale,scroll:u,seed:[i,d],tile:[n.x,n.y,n.width,n.height],warp:Math.min(1.6,e.warp+Math.abs(u)*.5)}}var Ue=P(()=>{ae()});function Qr(e){return typeof OffscreenCanvas<"u"&&e instanceof OffscreenCanvas}function be(e,t){let r={alpha:!0,antialias:!1,depth:!1,powerPreference:"low-power",premultipliedAlpha:!0,preserveDrawingBuffer:t.preserveDrawingBuffer,stencil:!1};try{return Qr(e),e.getContext("webgl2",r)}catch{return null}}function Ft(e,t,r){let o=e.createShader(t);if(!o)throw new j("Unable to create shader");if(e.shaderSource(o,r),e.compileShader(o),!e.getShaderParameter(o,e.COMPILE_STATUS)&&!e.isContextLost()){let n=e.getShaderInfoLog(o)??"";throw e.deleteShader(o),new j(`Shader compile failed: ${n}`)}return o}function Ve(e){let{canvas:t,gl:r}=e,o=e.resolveColor??ie,n=T(e.params),a=[],s=[0,0,0],i=new Map,d=null,u=null,m=()=>{a=n.colors.map(x=>o(x)),s=o(n.background)},f=()=>{d=r.createBuffer(),u=r.createVertexArray(),r.bindVertexArray(u),r.bindBuffer(r.ARRAY_BUFFER,d),r.bufferData(r.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),r.STATIC_DRAW),r.enableVertexAttribArray(0),r.vertexAttribPointer(0,2,r.FLOAT,!1,0,0),r.bindVertexArray(null)},v=x=>{let S=z(x),h=i.get(S.name);if(h)return h;let B=Ft(r,r.VERTEX_SHADER,At),y=Ft(r,r.FRAGMENT_SHADER,`${It}
${S.glsl}
${Bt}`),p=r.createProgram();if(!p)throw new j("Unable to create program");if(r.attachShader(p,B),r.attachShader(p,y),r.bindAttribLocation(p,0,"a_position"),r.linkProgram(p),r.deleteShader(B),r.deleteShader(y),!r.getProgramParameter(p,r.LINK_STATUS)&&!r.isContextLost()){let k=r.getProgramInfoLog(p)??"";throw r.deleteProgram(p),new j(`Program link failed: ${k}`)}let O=Object.fromEntries(Zr.map(k=>[k,r.getUniformLocation(p,k)])),L={program:p,uniforms:O};return i.set(S.name,L),L},C=()=>{i=new Map,f(),v(n.kind)};return m(),C(),{get canvas(){return t},destroy(){if(!r.isContextLost()){for(let{program:x}of i.values())r.deleteProgram(x);r.deleteBuffer(d),r.deleteVertexArray(u)}i=new Map},gl:r,get params(){return n},refreshColors:m,renderFrame(x,S){if(r.isContextLost())return;let h=S??ge(t.width,t.height);(t.width!==h.width||t.height!==h.height)&&(t.width=h.width,t.height=h.height);let{program:B,uniforms:y}=v(n.kind),p=he(n,a,s,x,h),O=new Float32Array(18);p.colors.forEach(([L,k,ee],Y)=>O.set([L,k,ee],Y*3)),r.viewport(0,0,h.width,h.height),r.useProgram(B),r.bindVertexArray(u),r.uniform2f(y.u_full,p.full[0],p.full[1]),r.uniform4f(y.u_tile,p.tile[0],p.tile[1],p.tile[2],p.tile[3]),r.uniform2f(y.u_loop,p.loopv[0],p.loopv[1]),r.uniform2f(y.u_seed,p.seed[0],p.seed[1]),r.uniform1f(y.u_scale,p.scale),r.uniform1f(y.u_warp,p.warp),r.uniform1f(y.u_blur,p.blur),r.uniform1f(y.u_grain,p.grain),r.uniform1f(y.u_frame,p.frame),r.uniform3f(y.u_dither,p.dither[0],p.dither[1],p.dither[2]),r.uniform3fv(y.u_colors,O),r.uniform1i(y.u_count,p.count),r.uniform3f(y.u_bg,p.bg[0],p.bg[1],p.bg[2]),r.uniform3f(y.u_pointer,p.pointer[0],p.pointer[1],p.pointer[2]),r.uniform1f(y.u_scroll,p.scroll),r.drawArrays(r.TRIANGLE_STRIP,0,4),r.bindVertexArray(null)},restore:C,setParams(x){let S=x.colors!==void 0||x.background!==void 0;n=re(n,x),S&&m()}}}var Zr,j,ie,xe=P(()=>{me();$();ae();q();Wt();Ue();Zr=["u_full","u_tile","u_loop","u_seed","u_scale","u_warp","u_blur","u_grain","u_frame","u_dither","u_colors","u_count","u_bg","u_pointer","u_scroll"],j=class extends Error{name="ShaderError"};ie=e=>ne(oe(e,typeof document>"u"?null:document.documentElement))});var $t={};de($t,{composeWgsl:()=>tn,wgslPostlude:()=>Kt,wgslPrelude:()=>Yt});function tn(e){return`${Yt}
${e}
${Kt}`}var Yt,Kt,Xt=P(()=>{Yt=`
struct Uniforms {
  full: vec2f,
  loopv: vec2f,
  tile: vec4f,
  seed: vec2f,
  scale: f32,
  warp: f32,
  blur: f32,
  grain: f32,
  frame: f32,
  count: i32,
  dither: vec3f,
  scroll: f32,
  bg: vec3f,
  pointer: vec3f,
  colors: array<vec4f, 6>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

fn gmod1(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn gmod2(x: vec2f, y: f32) -> vec2f { return x - y * floor(x / y); }

// 4D simplex noise. Ian McEwan, Stefan Gustavson, Ashima Arts (MIT).
fn mod289_4(x: vec4f) -> vec4f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn mod289_1(x: f32) -> f32 { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn permute4(x: vec4f) -> vec4f { return mod289_4(((x * 34.0) + 10.0) * x); }
fn permute1(x: f32) -> f32 { return mod289_1(((x * 34.0) + 10.0) * x); }
fn taylorInvSqrt4(r: vec4f) -> vec4f { return 1.79284291400159 - 0.85373472095314 * r; }
fn taylorInvSqrt1(r: f32) -> f32 { return 1.79284291400159 - 0.85373472095314 * r; }
fn grad4(j: f32, ip: vec4f) -> vec4f {
  let ones = vec4f(1.0, 1.0, 1.0, -1.0);
  var p: vec4f;
  let pxyz = floor(fract(vec3f(j) * ip.xyz) * 7.0) * ip.z - 1.0;
  p = vec4f(pxyz, 1.5 - dot(abs(pxyz), ones.xyz));
  let s = select(vec4f(0.0), vec4f(1.0), p < vec4f(0.0));
  p = vec4f(p.xyz + (s.xyz * 2.0 - 1.0) * s.www, p.w);
  return p;
}
fn snoise(v: vec4f) -> f32 {
  let C = vec4f(0.138196601125011, 0.276393202250021, 0.414589803375032, -0.447213595499958);
  var i = floor(v + dot(v, vec4f(0.309016994374947451)));
  let x0 = v - i + dot(i, C.xxxx);
  let isX = step(x0.yzw, x0.xxx);
  let isYZ = step(x0.zww, x0.yyz);
  var i0 = vec4f(isX.x + isX.y + isX.z, 1.0 - isX);
  i0.y += isYZ.x + isYZ.y;
  i0.z += 1.0 - isYZ.x;
  i0.w += 1.0 - isYZ.y;
  i0.z += isYZ.z;
  i0.w += 1.0 - isYZ.z;
  let i3 = clamp(i0, vec4f(0.0), vec4f(1.0));
  let i2 = clamp(i0 - 1.0, vec4f(0.0), vec4f(1.0));
  let i1 = clamp(i0 - 2.0, vec4f(0.0), vec4f(1.0));
  let x1 = x0 - i1 + C.xxxx;
  let x2 = x0 - i2 + C.yyyy;
  let x3 = x0 - i3 + C.zzzz;
  let x4 = x0 + C.wwww;
  i = mod289_4(i);
  let j0 = permute1(permute1(permute1(permute1(i.w) + i.z) + i.y) + i.x);
  let j1 = permute4(permute4(permute4(permute4(
      i.w + vec4f(i1.w, i2.w, i3.w, 1.0))
    + i.z + vec4f(i1.z, i2.z, i3.z, 1.0))
    + i.y + vec4f(i1.y, i2.y, i3.y, 1.0))
    + i.x + vec4f(i1.x, i2.x, i3.x, 1.0));
  let ip = vec4f(1.0 / 294.0, 1.0 / 49.0, 1.0 / 7.0, 0.0);
  var p0 = grad4(j0, ip);
  var p1 = grad4(j1.x, ip);
  var p2 = grad4(j1.y, ip);
  var p3 = grad4(j1.z, ip);
  var p4 = grad4(j1.w, ip);
  let norm = taylorInvSqrt4(vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  p4 *= taylorInvSqrt1(dot(p4, p4));
  var m0 = max(0.6 - vec3f(dot(x0, x0), dot(x1, x1), dot(x2, x2)), vec3f(0.0));
  var m1 = max(0.6 - vec2f(dot(x3, x3), dot(x4, x4)), vec2f(0.0));
  m0 = m0 * m0;
  m1 = m1 * m1;
  return 49.0 * (dot(m0 * m0, vec3f(dot(p0, x0), dot(p1, x1), dot(p2, x2)))
    + dot(m1 * m1, vec2f(dot(p3, x3), dot(p4, x4))));
}

fn mod289_3(x: vec3f) -> vec3f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn mod289_2(x: vec2f) -> vec2f { return x - floor(x * (1.0 / 289.0)) * 289.0; }
fn permute3(x: vec3f) -> vec3f { return mod289_3(((x * 34.0) + 10.0) * x); }
fn snoise2(v: vec2f) -> f32 {
  let C = vec4f(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  var i = floor(v + dot(v, C.yy));
  let x0 = v - i + dot(i, C.xx);
  let i1 = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), x0.x > x0.y);
  var x12 = x0.xyxy + C.xxzz;
  x12 = vec4f(x12.xy - i1, x12.zw);
  i = mod289_2(i);
  let p = permute3(permute3(i.y + vec3f(0.0, i1.y, 1.0)) + i.x + vec3f(0.0, i1.x, 1.0));
  var m = max(0.5 - vec3f(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3f(0.0));
  m = m * m;
  m = m * m;
  let x = 2.0 * fract(p * C.www) - 1.0;
  let h = abs(x) - 0.5;
  let ox = floor(x + 0.5);
  let a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  let g = vec3f(a0.x * x0.x + h.x * x0.y, a0.yz * x12.xz + h.yz * x12.yw);
  return 130.0 * dot(m, g);
}

fn loopAt(layer: f32) -> vec2f {
  return u.loopv + vec2f(layer * 1.71, layer * -2.37);
}

fn loopNoise(p: vec2f, layer: f32) -> f32 {
  return snoise(vec4f(p + u.seed, loopAt(layer)));
}

fn fbm(p: vec2f, layer: f32) -> f32 {
  let fine = 1.0 - 0.85 * u.blur;
  var sum = loopNoise(p, layer);
  sum += 0.5 * fine * loopNoise(p * 2.03 + 17.1, layer + 0.5);
  sum += 0.25 * fine * fine * loopNoise(p * 4.07 - 9.7, layer + 1.0);
  return sum / (1.0 + 0.5 * fine + 0.25 * fine * fine);
}

// The loop angle as a unit vector, so waves can travel a whole period per
// loop. Frozen when speed is 0.
fn loopTurn() -> vec2f {
  let r = length(u.loopv);
  return select(vec2f(1.0, 0.0), u.loopv / r, r > 1e-6);
}

// sin(a - angle), where cs = (cos, sin)(angle).
fn turnSin(a: f32, cs: vec2f) -> f32 {
  return sin(a) * cs.x - cos(a) * cs.y;
}

fn rot2(a: f32) -> mat2x2f {
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(c, s, -s, c);
}

fn drift(layer: f32) -> vec2f {
  return rot2(layer * 2.39996) * u.loopv;
}

fn flowNoise(p: vec2f, layer: f32) -> f32 {
  return snoise2(p + u.seed + drift(layer) + vec2f(layer * 7.13, layer * 3.71));
}

fn safeTanh(x: f32) -> f32 {
  return tanh(clamp(x, -9.0, 9.0));
}

fn paletteRange() -> vec2f {
  var l = u.bg.x;
  var c = length(u.bg.yz);
  for (var i = 0; i < 6; i++) {
    if (i >= u.count) { break; }
    l = max(l, u.colors[i].x);
    c = max(c, length(u.colors[i].yz));
  }
  return vec2f(l, c);
}

fn filmGrade(lab: vec3f) -> vec3f {
  let range = paletteRange();
  var l = max(lab.x, 0.0);
  let shoulder = max(range.x, 0.8);
  if (l > shoulder) {
    let room = max(1.0 - shoulder, 1e-3);
    l = shoulder + room * safeTanh((l - shoulder) / room);
  }
  let c = length(lab.yz);
  let cap = 0.05 + 0.9 * l * (1.0 - l) * (0.5 + 0.5 * l);
  let knee = max(range.y, 0.6 * cap);
  let top = max(cap, knee + 0.02);
  var soft = c;
  if (c > knee) { soft = knee + (top - knee) * safeTanh((c - knee) / (top - knee)); }
  var k = 1.0;
  if (c > 1e-5) { k = soft / c; }
  return vec3f(l, lab.yz * k);
}

fn vignette(p: vec2f, amount: f32) -> f32 {
  let q = p / (0.5 * u.full / min(u.full.x, u.full.y));
  return 1.0 - amount * smoothstep(0.35, 1.45, dot(q, q) * 0.55);
}

fn frameHalf() -> vec2f {
  return 0.5 * u.full / min(u.full.x, u.full.y);
}

fn seedAngle() -> f32 {
  return fract(u.seed.x * 0.1371 + u.seed.y * 0.0713) * 6.28318530718;
}

fn labMix(a: vec3f, b: vec3f, t: f32) -> vec3f {
  var m = mix(a, b, t);
  let target_ = mix(length(a.yz), length(b.yz), t);
  let current = length(m.yz);
  if (current > 1e-4) {
    m = vec3f(m.x, m.yz * mix(1.0, target_ / current, 0.75));
  }
  return m;
}

fn paletteColor(i: i32) -> vec3f {
  return u.colors[clamp(i, 0, u.count - 1)].xyz;
}

fn ramp(t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0) * f32(u.count - 1);
  let i = i32(floor(x));
  var f = x - f32(i);
  f = f * f * (3.0 - 2.0 * f);
  return labMix(paletteColor(i), paletteColor(i + 1), f);
}

fn interact(p0: vec2f) -> vec2f {
  var p = p0;
  let half_ = frameHalf();
  var ptr = (u.pointer.xy - 0.5) * 2.0 * half_;
  ptr.y = -ptr.y;
  let d = p - ptr;
  let f = exp(-dot(d, d) * 5.0) * u.pointer.z;
  p -= d * f * 0.45;
  p.y += u.scroll * 0.08 * (0.6 + 0.4 * sin(p.x * 3.0));
  return p;
}
`,Kt=`
fn oklabToLinear(lab: vec3f) -> vec3f {
  var l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  var m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  var s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3f(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

fn linearToSrgb(c0: vec3f) -> vec3f {
  let c = clamp(c0, vec3f(0.0), vec3f(1.0));
  let lo = c * 12.92;
  let hi = 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}

fn hashU(x0: u32) -> u32 {
  var x = x0;
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

fn hash01(p: vec2u, s: u32) -> f32 {
  return f32(hashU(p.x ^ hashU(p.y ^ hashU(s)))) / 4294967295.0;
}

const BAYER = array<f32, 16>(
  0.0, 8.0, 2.0, 10.0,
  12.0, 4.0, 14.0, 6.0,
  3.0, 11.0, 1.0, 9.0,
  15.0, 7.0, 13.0, 5.0
);

@fragment
fn fs_main(@builtin(position) fragCoord: vec4f) -> @location(0) vec4f {
  // Top-left origin already, so no flip: GL's (tile.w - fragCoord.y) is this y.
  let px = vec2f(u.tile.x + fragCoord.x, u.tile.y + fragCoord.y);
  let dither = u.dither.x > 0.5;
  let cell = floor(px / u.dither.y);
  let samplePx = select(px, (cell + 0.5) * u.dither.y, dither);

  let uv = samplePx / u.full;
  var p = (samplePx - 0.5 * u.full) / min(u.full.x, u.full.y);
  p.y = -p.y;
  p = interact(p);

  var rgb = linearToSrgb(oklabToLinear(kindColor(p, uv)));

  let ip = vec2u(px);
  let frame = u32(u.frame);
  let n = hash01(ip, frame * 2u + 1u) + hash01(ip, frame * 2u + 2u) - 1.0;
  let lum = dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
  let amp = u.grain * 0.2 * (0.55 + 0.9 * lum * (1.0 - lum)) + select(1.0 / 255.0, 0.0, dither);
  rgb += n * amp;

  if (dither) {
    let b = vec2i(gmod2(cell, 4.0));
    let threshold = (BAYER[b.y * 4 + b.x] + 0.5) / 16.0;
    let steps = u.dither.z - 1.0;
    rgb = floor(clamp(rgb, vec3f(0.0), vec3f(1.0)) * steps + threshold) / steps;
  }

  return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), 1.0);
}
`});var er={};de(er,{UNIFORM_BYTES:()=>je,UNIFORM_OFFSETS:()=>jt,acquireSurface:()=>yn,adapterRefusal:()=>Zt,loseWebGPUDevice:()=>En,preferenceChanged:()=>Cn,releaseSurface:()=>wn,setWebGPUMemoryCap:()=>kn,trimSurfaces:()=>_n,webgpuStats:()=>Sn,webgpuStatus:()=>hn,webgpuUnsupported:()=>Pn});function ln(e){return typeof e=="object"&&e!==null&&"requestAdapter"in e&&"getPreferredCanvasFormat"in e}function cn(){if(typeof navigator>"u")return null;let e=Reflect.get(navigator,"gpu");return ln(e)?e:null}function un(e){return typeof e=="object"&&e!==null&&"configure"in e&&"getCurrentTexture"in e}function Ht(e){let t=e.getContext("webgpu");return un(t)?t:null}function Zt(e){let t=e.info,r=t?.isFallbackAdapter??e.isFallbackAdapter;if(r===!0)return"fallback (software) adapter";if(r!==!1)return"adapter does not say whether it is a fallback adapter";let o=`${t?.vendor??""} ${t?.architecture??""}`.trim();return o===""?"adapter reports no vendor or architecture":fn.test(`${o} ${t?.description??""}`)?`software adapter (${o})`:null}function dn(e){let t=e.info;return[t?.vendor,t?.architecture,t?.description].filter(r=>r&&r.length>0).join(" ")||"unknown adapter"}function pn(e){return new Promise(t=>setTimeout(()=>t("timeout"),e))}function mn(e,t){if(typeof OffscreenCanvas>"u")return"no OffscreenCanvas";let r=new OffscreenCanvas(1,1),o=Ht(r);if(!o)return"OffscreenCanvas has no webgpu context";o.configure({alphaMode:"opaque",device:e,format:t});let n=e.createCommandEncoder();n.beginRenderPass({colorAttachments:[{clearValue:{a:1,b:.4,g:.6,r:.2},loadOp:"clear",storeOp:"store",view:o.getCurrentTexture().createView()}]}).end(),e.queue.submit([n.finish()]);let s=new OffscreenCanvas(1,1).getContext("2d",{willReadFrequently:!0});if(!s)return"no 2D canvas";try{s.drawImage(r,0,0)}catch(f){return`drawImage from a WebGPU canvas threw: ${String(f)}`}let[i=0,d=0,u=0]=s.getImageData(0,0,1,1).data;o.unconfigure();let m=(f,v)=>Math.abs(f-v)<=3;return m(i,51)&&m(d,153)&&m(u,102)?null:`copy read back rgb(${i},${d},${u}), wanted rgb(51,153,102)`}function le(e){g={kind:"failed",reason:e},U.clear(),F()}async function vn(e,t){let r=cn();if(!r){le("navigator.gpu is missing");return}let n=(async()=>{let i=await r.requestAdapter({powerPreference:"low-power"});if(!i)return{error:"no WebGPU adapter"};let d=rr()==="webgpu"?null:Zt(i);if(d)return{error:d};let u=await i.requestDevice();try{if(!(u.lost instanceof Promise))throw new Error("device.lost is not a promise");let m=r.getPreferredCanvasFormat(),f=mn(u,m);if(f)throw new Error(f);return{adapter:dn(i),device:u,format:m}}catch(m){return u.destroy(),{error:m instanceof Error?m.message:String(m)}}})().catch(i=>({error:String(i)})),a=await Promise.race([n,pn(t)]);if(e!==A){n.then(i=>"device"in i&&i.device.destroy());return}if(a==="timeout"){n.then(i=>"device"in i&&i.device.destroy()),le(`no device within ${t}ms`);return}if("error"in a){le(a.error);return}let{device:s}=a;g={...a,generation:e,kind:"ready"},s.lost.then(i=>Jt(e,i.reason)),F()}function Qt(e){A+=1,g={generation:A,kind:"probing"},vn(A,e)}function Jt(e,t){if(g.kind!=="ready"||g.generation!==e)return;let r=g.device;_e+=1,A+=1,U.clear();for(let o of[...E])E.delete(o),o.lease.end();t!=="destroyed"&&_e===1?Qt(on):le(`device lost (${t}); using WebGL for this session`),r.destroy(),F()}function gn(e,t,r){let o=z(e),n=A;U.set(o.name,"pending");let a=o.wgsl;Promise.all([Promise.resolve().then(()=>(Xt(),$t)),a?a():Promise.reject(new Error("no WGSL twin"))]).then(([s,i])=>t.createRenderPipelineAsync({fragment:{entryPoint:"fs_main",module:t.createShaderModule({code:s.composeWgsl(i)}),targets:[{format:r}]},layout:"auto",primitive:{topology:"triangle-list"},vertex:{entryPoint:"vs",module:t.createShaderModule({code:sn})}})).then(s=>{n===A&&U.set(o.name,s)},()=>{n===A&&U.set(o.name,"failed")}).finally(F)}function hn(e){if(g.kind==="idle")return Qt(an),"pending";if(g.kind==="failed")return"unavailable";if(g.kind==="probing")return"pending";let t=z(e).name,r=U.get(t);return r===void 0?(gn(t,g.device,g.format),"pending"):r==="failed"?"unavailable":r==="pending"?"pending":"ready"}function ke(){let e=0;for(let t of E)t.lease.leased&&(e+=t.canvas.width*t.canvas.height*He);return e}function bn(e,t,r,o,n){let a=he(e,t,r,o,n),s=new ArrayBuffer(je),i=new Float32Array(s),d=u=>jt[u]/4;return i.set(a.full,d("full")),i.set(a.loopv,d("loopv")),i.set(a.tile,d("tile")),i.set(a.seed,d("seed")),i[d("scale")]=a.scale,i[d("warp")]=a.warp,i[d("blur")]=a.blur,i[d("grain")]=a.grain,i[d("frame")]=a.frame,new Int32Array(s)[d("count")]=a.count,i.set(a.dither,d("dither")),i[d("scroll")]=a.scroll,i.set(a.bg,d("bg")),i.set(a.pointer,d("pointer")),a.colors.forEach((u,m)=>i.set(u,d("colors")+m*4)),s}function xn(e){for(let t of E)t.lease===e&&E.delete(t)}function yn(e,t=0){if(g.kind!=="ready"||ke()+t*He>we)return null;for(let a of E)if(a.lease.reusable())return a.lease.leased=!0,a.lease.onLost=e,a.lease;if(E.size>=Pe||ke()>=we)return null;let r=new OffscreenCanvas(1,1),o=Ht(r);if(!o)return le("OffscreenCanvas lost its webgpu context"),null;o.configure({alphaMode:"opaque",device:g.device,format:g.format});let n=new Xe(r,o,g.device,A);return n.leased=!0,n.onLost=e,E.add({canvas:r,context:o,lease:n}),n}function wn(e){for(let t of E)t.lease===e&&t.lease.release()}function _n(e){for(let t of[...E]){if(E.size<=e)return;t.lease.leased||(t.lease.retire(),E.delete(t))}}function kn(e){we=e>0?e:Ze,F()}function Pn(){return g.kind==="failed"}function Cn(e){e==="webgpu"&&g.kind==="failed"&&_e===0&&(g={kind:"idle"})}function Sn(){return{adapter:g.kind==="ready"?g.adapter:null,leased:[...E].filter(e=>e.lease.leased).length,leasedBytes:ke(),losses:_e,reason:g.kind==="failed"?g.reason:null,state:g.kind,surfaces:E.size,uniformBuffers:$e}}function En(e="unknown"){return g.kind!=="ready"?!1:(Jt(g.generation,e),!0)}var rn,nn,jt,je,we,He,on,an,sn,g,A,_e,E,$e,U,fn,Xe,tr=P(()=>{$();q();xe();Ue();Ce();rn=64,nn=8,jt={bg:80,blur:48,colors:112,count:60,dither:64,frame:56,full:0,grain:52,loopv:8,pointer:96,scale:40,scroll:76,seed:32,tile:16,warp:44},je=208,we=Ze,He=12,on=2e3,an=5e3,sn=`
@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
`,g={kind:"idle"},A=0,_e=0,E=new Set,$e=0,U=new Map;fn=/swiftshader|llvmpipe|lavapipe|software/i;Xe=class{canvas;resolver=ie;loaded=null;sourceY=0;leased=!1;onLost=null;lost=!1;params=null;colors=[];background=[0,0,0];uniforms;freed=!1;groups=new Map;surface;context;device;gen;constructor(t,r,o,n){this.surface=t,this.context=r,this.device=o,this.gen=n,this.canvas=t,$e+=1,this.uniforms=o.createBuffer({size:je,usage:rn|nn})}isLost(){return this.lost||this.gen!==A||g.kind!=="ready"}setParams(t){this.params=T(t),this.colors=this.params.colors.map(r=>this.resolver(r)),this.background=this.resolver(this.params.background)}renderFrame(t,r){let o=this.params;if(!o||this.isLost())return;let n=U.get(z(o.kind).name);if(!n||typeof n=="string"){this.drop();return}let a=r.height%2,s=r.height+a;if(this.surface.width!==r.width||this.surface.height!==s){let m=(r.width*s-this.surface.width*this.surface.height)*He;if(m>0&&ke()+m>we){this.drop();return}this.surface.width=r.width,this.surface.height=s}this.sourceY=a,this.device.queue.writeBuffer(this.uniforms,0,bn(o,this.colors,this.background,t,{...r,height:s,y:r.y-a}));let i=this.groups.get(n);i||(i=this.device.createBindGroup({entries:[{binding:0,resource:{buffer:this.uniforms}}],layout:n.getBindGroupLayout(0)}),this.groups.set(n,i));let d=this.device.createCommandEncoder(),u=d.beginRenderPass({colorAttachments:[{clearValue:{a:1,b:0,g:0,r:0},loadOp:"clear",storeOp:"store",view:this.context.getCurrentTexture().createView()}]});u.setPipeline(n),u.setBindGroup(0,i),u.draw(3),u.end(),this.device.queue.submit([d.finish()])}drop(){xn(this),this.free(),this.lost=!0;let t=this.onLost;this.onLost=null,this.leased=!1,t&&queueMicrotask(t)}end(){this.drop()}free(){this.freed||(this.freed=!0,$e-=1,this.uniforms.destroy(),g.kind==="ready"&&g.device===this.device&&this.context.unconfigure())}release(){this.leased=!1,this.onLost=null,this.surface.width=1,this.surface.height=1}retire(){this.free()}reusable(){return!this.leased&&!this.lost&&this.gen===A}}});function Qe(e){return e==="auto"||e==="webgpu"||e==="webgl2"}function Ln(){if(typeof window>"u")return"auto";try{let e=new URLSearchParams(window.location.search).get("gradient-backend");if(Qe(e))return e;let t=window.localStorage.getItem(nr),r=t??window.localStorage.getItem(or);return t===null&&Qe(r)&&(window.localStorage.setItem(nr,r),window.localStorage.removeItem(or)),Qe(r)?r:"auto"}catch{return"auto"}}function lr(e){return Je.add(e),()=>Je.delete(e)}function F(){for(let e of Je)e()}function Rn(){return typeof navigator<"u"&&Reflect.get(navigator,"gpu")!==void 0}function Mn(){sr=!0,Promise.resolve().then(()=>(tr(),er)).then(e=>{V=e,ar>0&&e.setWebGPUMemoryCap(ar),F()},e=>{Se=`could not load the WebGPU backend: ${String(e)}`,F()})}function et(e){return ir==="webgl2"||z(e).wgsl===void 0?"unavailable":V?V.webgpuStatus(e):Se!==null?"unavailable":Rn()?(sr||Mn(),"pending"):(Se="navigator.gpu is missing","unavailable")}function cr(e,t=0){return V?.acquireSurface(e,t)??null}function ur(e){V?.releaseSurface(e)}function tt(e){V?.trimSurfaces(e)}function fr(){return Se!==null||(V?.webgpuUnsupported()??!1)}function rr(){return ir}var Pe,Ze,nr,or,ir,V,sr,Se,ar,Je,Ce=P(()=>{$();Pe=16,Ze=96*1024*1024,nr="gradients:gradient-backend",or="gcn:gradient-backend";ir=Ln(),V=null,sr=!1,Se=null,ar=0,Je=new Set});q();$();$();function qr(e){let r=`<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 ${(.06+e*.16).toFixed(3)}'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;return`url("data:image/svg+xml,${encodeURIComponent(r)}") 0 0 / 180px 180px repeat`}function We(e){let t=z(e.kind).fallbackLayers(e.colors,e.background);return e.grain>=.2&&t.unshift(qr(e.grain)),[...t,e.background].join(", ")}me();q();xe();q();xe();var se=8,D=new Set,ye=!1,Ye=new Set;function Nt(e){return Ye.add(e),()=>Ye.delete(e)}function Ot(){for(let e of Ye)e()}function Jr(){return typeof OffscreenCanvas<"u"?new OffscreenCanvas(1,1):document.createElement("canvas")}function en(){if(ye)return null;let e=Jr(),t=be(e,{preserveDrawingBuffer:!1});if(!t&&typeof document<"u"&&!(e instanceof HTMLCanvasElement)&&(e=document.createElement("canvas"),t=be(e,{preserveDrawingBuffer:!1})),!t)return ye=!0,null;let r={resolver:ie},o=Ve({canvas:e,gl:t,params:Be,resolveColor:a=>r.resolver(a)}),n={canvas:e,gl:t,isLost:()=>n.lost||t.isContextLost(),leased:!1,loaded:null,sourceY:0,lost:!1,onLost:null,renderFrame:(a,s)=>o.renderFrame(a,s),renderer:o,setParams:a=>o.setParams(a),get resolver(){return r.resolver},set resolver(a){r.resolver=a}};return e.addEventListener("webglcontextlost",a=>{a.preventDefault(),n.lost=!0,n.loaded=null;let s=n.onLost;n.onLost=null,n.leased=!1,s?.(),Ot()}),e.addEventListener("webglcontextrestored",()=>{if(!D.has(n)){t.getExtension("WEBGL_lose_context")?.loseContext();return}n.lost=!1,n.loaded=null;try{n.renderer.restore()}catch{Vt(n)}Ot()}),D.add(n),n}function qt(){return ye}function Dt(e=null){for(let t of D)if(!t.leased&&!t.lost)return t.leased=!0,t.onLost=e,t;if(D.size>=se)return null;try{let t=en();return t&&(t.leased=!0,t.onLost=e),t}catch{return ye=!0,null}}function Ut(e){e.leased=!1,e.onLost=null}function Vt(e){e.renderer.destroy(),e.gl.getExtension("WEBGL_lose_context")?.loseContext(),D.delete(e)}function Ke(e){for(let t of[...D]){if(D.size<=e)return;t.leased||Vt(t)}}Ce();var Gn={acquire:(e=null)=>Dt(e),name:"webgl2",release:Ut,supports:()=>!0,unsupported:qt},Tn={acquire:(e=null,t=0)=>cr(e,t),name:"webgpu",release:ur,supports:e=>et(e)==="ready",unsupported:fr};function H(e){return et(e)==="unavailable"?Gn:Tn}me();ae();q();Ce();var wr=2e6,_r=45e5,ot=.5,kr=.3,Pr=.5,M=new Map,at=new Set,ce=0,dr=!1,Z=null,zn=wr;function An(e,t,r){let o=Math.max(0,e.left-t,-e.right),n=Math.max(0,e.top-r,-e.bottom);return Math.hypot(o,n)}var ue=1e3/60,In=4,Bn=ue*1.25,pr=24,mr=83e5,Wn=10,vr=5,Fn=250,Cr=30,On=60,l={cap:Number.POSITIVE_INFINITY,ceiling:Number.POSITIVE_INFINITY,ceilingWindows:0,intervals:[],lastTick:null,slowWindows:0,steadyWindows:0,warmup:Cr,targetMs:ue,displaySamples:[],suppressDisplayLearning:!1},Q=0,rt=0,nt=_r,J=!1,gr=0,hr=.65,Nn=150;function qn(){l.lastTick!==null&&(l.suppressDisplayLearning=!0),l.warmup=Cr,l.intervals=[],l.slowWindows=0,l.steadyWindows=0}function br({slots:e,budget:t}){let r=e.reduce((s,[i])=>s+i.pixels(),0),o=r>t?Math.max(ot,Math.sqrt(t/r)):1,n=0,a=e.map(([s])=>{let i=Math.min(1,Math.max(o,s.minScale()));return n+=s.pixels()*i*i,i});return{halfRate:n>t*1.01,rendered:n,scales:a}}function Sr(){let e=!1,t=0;for(let[r,o]of M)!o.live&&!at.has(r)||r.backend()!=="webgpu"||(r.primary()?e=!0:t+=r.pixels());return e?Math.max(0,mr-t):mr}function Ee(){let e=[...M].filter(([a,s])=>(s.live||at.has(a))&&s.visible),t=[{budget:Math.min(nt,Sr())*(J?hr:1),slots:e.filter(([a])=>a.primary())},{budget:zn*(J?hr:1),slots:e.filter(([a])=>!a.primary())}],r=t.map(br),o=r.reduce((a,s)=>a+s.rendered,0);if(o>l.cap){let a=l.cap/o;r=t.map((s,i)=>br({budget:Math.min(s.budget,r[i]?.rendered??0)*a,slots:s.slots}))}Q=0;let n=e.length!==rt;rt=e.length,t.forEach((a,s)=>{let i=r[s];i&&(Q+=i.rendered,a.slots.forEach(([d,u],m)=>{let f=i.scales[m]??1,{halfRate:v}=i;(u.quality.scale!==f||u.quality.halfRate!==v)&&(u.live&&d.primary()&&d.backend()==="webgpu"&&f<u.quality.scale&&(u.live=!1,d.revoke(),_()),u.quality={halfRate:v,scale:f},d.setQuality(u.quality),n=!0)}))}),n&&qn()}function xr(){J||(J=!0,Ee()),typeof window<"u"&&typeof window.setTimeout=="function"&&(window.clearTimeout(gr),gr=window.setTimeout(()=>{J=!1,Ee()},Nn))}function Dn(e){let t=e>l.targetMs*1.12;if(l.slowWindows=t?l.slowWindows+1:0,l.steadyWindows=e<=l.targetMs*1.05?l.steadyWindows+1:0,t&&(e>l.targetMs*2||l.slowWindows>=2)){l.slowWindows=0,l.ceilingWindows=0,l.ceiling=Math.min(l.ceiling,Q);let o=Math.min(.9,Math.max(.5,l.targetMs/e*.9));l.cap=Math.min(l.cap,Q)*o,_();return}if(l.steadyWindows<vr||Number.isFinite(l.cap)&&Q<l.cap*.98)return;if(!Number.isFinite(l.cap)){nt=Math.min(Sr(),nt*1.2),l.steadyWindows=0,_();return}l.steadyWindows=0;let r=l.ceiling*.9;if(l.cap>=r){if(l.ceilingWindows+=vr,l.ceilingWindows<On)return;l.ceilingWindows=0,l.ceiling*=1.15}l.cap=Math.min(l.cap*1.2,l.ceiling*.9),_()}function Un(e){if(!(e<In||e>Bn)&&(l.displaySamples.push(e),l.displaySamples.length>pr&&l.displaySamples.shift(),l.displaySamples.length>=pr/2)){let t=[...l.displaySamples].sort((r,o)=>r-o);l.targetMs=t[Math.floor((t.length-1)*.25)]??ue}}function Er(e){let t=l.lastTick;if(e===t||(l.lastTick=e,t===null))return;let r=e-t,o=Le;if(Le=0,r>Fn){l.intervals=[],l.displaySamples=[],l.targetMs=ue;return}if(l.suppressDisplayLearning||Un(r),l.warmup>0){l.warmup-=1,l.warmup===0&&(l.suppressDisplayLearning=!1);return}if(r>l.targetMs*2&&o>0&&o<l.targetMs*.75){l.intervals=[];return}if(l.intervals.push(r),l.intervals.length>=Wn){let n=l.intervals.reduce((a,s)=>a+s,0);Dn(n/l.intervals.length),l.intervals=[]}}function Vn(){ce=0;let e=window.innerWidth,t=window.innerHeight,r=t*Pr,o=[];for(let[f,v]of M){let C=f.element.getBoundingClientRect(),x=An(C,e,t),S=C.width>0&&C.height>0,h=S&&x===0;h!==v.visible&&(v.visible=h,f.setVisible(h));let B=!h&&f.primary()&&f.backend()==="webgpu";S&&x<=r&&!B&&o.push({distance:x,slot:f})}o.sort((f,v)=>f.distance-v.distance);let n={webgl2:se,webgpu:Pe},a={webgl2:0,webgpu:0},s=new Map(o.map(({slot:f})=>[f,f.backend()]));for(let f of s.values())a[f]+=1;let i=f=>a[f]>n[f]?n[f]-1:n[f],d={webgl2:0,webgpu:0},u=new Set,m=[];for(let{slot:f}of o){let v=s.get(f)??"webgl2";d[v]<i(v)?(d[v]+=1,u.add(f)):m.push(f)}for(let[f,v]of M)v.live&&!u.has(f)&&(v.live=!1,f.revoke());at=u,Ee();for(let f of u){let v=M.get(f);v&&!v.live&&(v.live=f.grant())}for(let f of m)f.paintStill();Ke(d.webgl2+(a.webgl2>n.webgl2?1:0)),tt(d.webgpu+(a.webgpu>n.webgpu?1:0)),Ee()}function _(){ce===0&&typeof window<"u"&&(ce=window.requestAnimationFrame(Vn))}function Re(){l.displaySamples=[],l.targetMs=ue,l.intervals=[]}function yr(){Re(),Le=0,_()}Nt(_);lr(_);function it(e){let t=M.get(e);t&&(t.live=!1),_()}function Lr(e){if(e!==dr)if(dr=e,e){window.addEventListener("scroll",_,{capture:!0,passive:!0}),window.addEventListener("scroll",xr,{capture:!0,passive:!0}),window.addEventListener("resize",yr,{passive:!0}),Z=new IntersectionObserver(_,{rootMargin:`${Pr*100}% 0px`});for(let t of M.keys())Z.observe(t.element)}else window.removeEventListener("scroll",_,{capture:!0}),window.removeEventListener("scroll",xr,{capture:!0}),window.removeEventListener("resize",yr),Z?.disconnect(),Z=null,window.cancelAnimationFrame(ce),ce=0}function Rr(e){M.set(e,{live:!1,quality:{halfRate:!1,scale:1},visible:!1}),Lr(!0),Z?.observe(e.element),_()}function st(e){M.delete(e)&&(Z?.unobserve(e.element),M.size===0?(Lr(!1),Ke(0),tt(0)):_())}var Yn=0,Le=0,Kn=0;function Mr(e){Yn+=e,Le+=e,Kn+=1}function $n(){let e=0,t=0,r=!1;for(let[,o]of M)o.live&&o.visible&&(e+=o.quality.scale,t+=1,r||=o.quality.halfRate);return{animatingMounts:rt,fpsTier:r?"half":"full",gpuTimeMs:null,mounted:M.size,paceCap:l.cap,rafIntervals:l.intervals.slice(),renderScale:t===0?1:e/t,renderedPixels:Math.round(Q),scrolling:J}}typeof globalThis.window<"u"&&(globalThis.window.__gcnEngineStats=$n);function lt(e,t,r={}){let o=r.maxDpr??1.5,n=T(t),a=null,s=H(n.kind),i=!1,d=!1,u=0,m=null,f=0,v=0,C=0,x={halfRate:!1,scale:1},S=!1,h=e.getContext("2d"),B=c=>Math.max(1,Math.round(e.width*c))*Math.max(1,Math.round(e.height*c)),y=e.style.background,p=window.matchMedia("(prefers-reduced-motion: reduce)"),O=()=>r.reducedMotion!=="ignore"&&p.matches,L={strength:0,x:.5,y:.5},k={strength:0,x:.5,y:.5},ee=0,Y=0,Me={t:performance.now(),y:window.scrollY},zr=c=>ne(oe(c,e.isConnected?e:null)),ct=()=>{e.style.background=We(n)},ut=()=>{if(O())return{frameIndex:0,timeSeconds:0};let c={frameIndex:Math.floor(f*60),timeSeconds:f};return n.drift!==void 0&&(c.phase=v),k.strength>.001&&(c.pointer={...k}),Math.abs(Y)>.001&&(c.scroll={velocity:Y}),c},ft=(c,b,w=1)=>{if(!h||c.isLost()||e.width===0)return;(c.loaded?.owner!==W||c.loaded.version!==C)&&(c.resolver=zr,c.setParams(n),c.loaded={owner:W,version:C});let I=Math.max(1,Math.round(e.width*w)),N=Math.max(1,Math.round(e.height*w));c.renderFrame(b,ge(I,N)),!c.isLost()&&(h.clearRect(0,0,e.width,e.height),h.imageSmoothingEnabled=!(n.kind==="dither-field"||n.dither.enabled),h.drawImage(c.canvas,0,c.sourceY,I,N,0,0,e.width,e.height),i=!0)},K=()=>{if(a){let c=performance.now();ft(a,ut(),x.scale),Mr(performance.now()-c)}},Ge=()=>{C+=1,i=!1,a||(h?.clearRect(0,0,e.width,e.height),_())},dt=()=>a!==null&&d&&!document.hidden&&!O(),pt=c=>{u=0,Er(c);let b=m===null?0:Math.min(.1,(c-m)/1e3);m=c,f+=b,n.drift!==void 0&&(v+=b*n.speed*2*Math.PI/n.loopSeconds,v%=2*Math.PI);let w=1-Math.exp(-b*6);k.x+=(L.x-k.x)*w,k.y+=(L.y-k.y)*w,k.strength+=(L.strength-k.strength)*w,ee*=Math.exp(-b*7),Y+=(ee-Y)*(1-Math.exp(-b*5)),S=x.halfRate&&!S,S||K(),dt()&&(u=window.requestAnimationFrame(pt))},fe=()=>{if(dt()){u===0&&(m=null,u=window.requestAnimationFrame(pt));return}u!==0&&(window.cancelAnimationFrame(u),u=0),K()},W={element:e,grant(){return a?!0:h?(s=H(n.kind),a=s.supports(n.kind)?s.acquire(Ar,B(x.scale)):null,a?(K(),fe(),!0):(s.unsupported()&&st(W),!1)):!1},primary(){return r.primary===!0},minScale(){return n.dither.enabled?1:n.grain>=kr?.8:ot},pixels(){return e.width*e.height},backend(){return H(n.kind).name},setQuality(c){x=c,e.dataset.renderScale=c.scale.toFixed(3)},paintStill(){if(a||i||!h)return;let c=H(n.kind),b=c.supports(n.kind)?c.acquire(null,B(1)):null;b&&(ft(b,ut()),c.release(b))},revoke(){u!==0&&(window.cancelAnimationFrame(u),u=0),a&&(s.release(a),a=null)},setVisible(c){d=c,fe()}};function Ar(){a=null,u!==0&&(window.cancelAnimationFrame(u),u=0),it(W)}let mt=()=>{let c=Math.min(o,window.devicePixelRatio||1),b=Math.max(1,Math.round(e.clientWidth*c)),w=Math.max(1,Math.round(e.clientHeight*c));(e.width!==b||e.height!==w)&&(e.width=b,e.height=w,i=!1,K(),Re()),_()},vt=c=>{if(n.interaction.pointer<=0)return;let b=e.getBoundingClientRect();if(b.width===0||b.height===0)return;let w=(c.clientX-b.left)/b.width,I=(c.clientY-b.top)/b.height,N=w>=-.1&&w<=1.1&&I>=-.1&&I<=1.1;L.strength=N?1:0,N&&(L.x=w,L.y=I)},gt=()=>{L.strength=0},ht=()=>{let c=performance.now(),b=Math.max(1,c-Me.t)/1e3,w=window.scrollY-Me.y;if(Me={t:c,y:window.scrollY},n.interaction.scroll<=0)return;let I=w/Math.max(1,window.innerHeight)/b;ee=Math.max(-6,Math.min(6,I))},bt=()=>{Re(),fe()},xt=()=>{f=0,v=0,Ge(),fe()},yt=new MutationObserver(()=>{Ne([...n.colors,n.background])&&(Ge(),K())}),wt=new ResizeObserver(mt);return window.addEventListener("pointermove",vt,{passive:!0}),document.documentElement.addEventListener("pointerleave",gt),window.addEventListener("scroll",ht,{passive:!0}),document.addEventListener("visibilitychange",bt),p.addEventListener("change",xt),yt.observe(document.documentElement,{attributeFilter:["class","style"],attributes:!0}),wt.observe(e),ct(),e.dataset.renderScale=x.scale.toFixed(3),mt(),h&&Rr(W),{setParams(c){let w=c.speed!==void 0&&c.speed!==n.speed&&n.drift===void 0,I="kind"in c&&"colors"in c&&"speed"in c,N=w?{...c,drift:n.speed*.6}:n.drift!==void 0&&c.drift===void 0&&!I?{...c,drift:n.drift}:c;w&&(v=ve(f,n.loopSeconds)),n=re(n,N),ct(),a&&H(n.kind)!==s&&(W.revoke(),it(W)),Ge(),K()},unmount(){W.revoke(),st(W),wt.disconnect(),yt.disconnect(),window.removeEventListener("pointermove",vt),document.documentElement.removeEventListener("pointerleave",gt),window.removeEventListener("scroll",ht),document.removeEventListener("visibilitychange",bt),p.removeEventListener("change",xt),h?.clearRect(0,0,e.width,e.height),e.style.background=y,delete e.dataset.renderScale}}}ae();var jn=T({kind:"dither-burst",blur:.45,dither:{cell:3,enabled:!1,levels:8},grain:0,loopSeconds:13,scale:1,seed:13,speed:1.21,warp:.35,background:"#010714",colors:["#0b2f6e","#2a56b8","#d50a0a","#fbf8f5"],interaction:{pointer:.5,scroll:.2}}),Tr=document.getElementById("burst");Tr instanceof HTMLCanvasElement&&lt(Tr,jn,{maxDpr:1.5});
