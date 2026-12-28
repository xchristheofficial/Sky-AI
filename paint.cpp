// CPU-only SANA-Sprint inference for Sky Image. The three passes are separate
// short-lived processes so memory is returned to the OS between models. No
// network, paths, external programs or user-supplied code in the renderer.
#include <algorithm>
#include <cblas.h>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <immintrin.h>
#include <random>
#include <vector>
using namespace std;
using Floats = vector<float>;
using Bytes = vector<unsigned char>;
struct Spec {
  int offset, rows, cols, bits;
};
#include "layout.h"

static void require(bool ok) {
  if (!ok) exit(2);
}
static void readAll(void *p, size_t size) { require(fread(p, 1, size, stdin) == size); }
static void save(const Floats &x) {
  require(fwrite(x.data(), sizeof(float), x.size(), stdout) == x.size());
}
static int integer() {
  int v;
  readAll(&v, 4);
  return v;
}
static float fp16(const unsigned char *p) {
  uint16_t value;
  memcpy(&value, p, 2);
  return _cvtsh_ss(value);
}

// Read encoder weights just once as they arrive. Only the image transformer
// needs random access, since the sampler visits it twice.
struct Model {
  const Spec *spec;
  Bytes cache;
  int pos = 0;
  Model(const Spec *s, int preload = 0) : spec(s), cache(preload) {
    if (preload) readAll(cache.data(), cache.size());
  }
  Floats get(int id) {
    const auto [offset, m, n, bits] = spec[id];
    int total = m * n;
    int bytes = total * bits / 8;
    int packed = bytes + (bits == 32 ? 0 : m * bits / 8 + 2 * m);
    Bytes local;
    const unsigned char *p;
    if (!cache.empty()) {
      require(offset + packed <= int(cache.size()));
      p = cache.data() + offset;
    } else {
      require(pos <= offset);
      local.resize(offset - pos + packed);
      readAll(local.data(), local.size());
      p = local.data() + offset - pos;
      pos = offset + packed;
    }
    Floats data(total);
    if (bits == 32) {
      memcpy(data.data(), p, bytes);
      return data;
    }
    const auto *zero = p + bytes, *scale = zero + m * bits / 8;
    for (int i = 0; i < m; i++) {
      auto *row = data.data() + i * n;
      float a = fp16(scale + 2 * i);
      if (bits == 8) {
        int z = zero[i];
        for (int j = 0; j < n; j++) row[j] = a * (p[i * n + j] - z);
      } else {
        int z = (zero[i / 2] >> (4 * (i & 1))) & 15;
        for (int j = 0; j < n; j += 2) {
          int pair = p[(i * n + j) / 2];
          row[j] = a * ((pair & 15) - z);
          row[j + 1] = a * ((pair >> 4) - z);
        }
      }
    }
    return data;
  }
  Floats linear(const Floats &x, int id, bool bias = false) {
    int k = spec[id].cols, n = spec[id].rows, m = int(x.size()) / k;
    require(m > 0 && m * k == int(x.size()));
    Floats weight = get(id), out(m * n);
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, m, n, k, 1, x.data(), k, weight.data(), k, 0,
                out.data(), n);
    if (bias) {
      auto b = get(id + 1);
      require(int(b.size()) == n);
      for (int i = 0; i < m; i++)
        for (int j = 0; j < n; j++) out[i * n + j] += b[j];
    }
    return out;
  }
};
static void add(Floats &x, const Floats &y, const float *gate = nullptr, int d = 0) {
  require(x.size() == y.size());
  if (!gate) {
    for (size_t j = 0; j < x.size(); j++) x[j] += y[j];
    return;
  }
  for (size_t j = 0; j < x.size(); j += d)
    for (int i = 0; i < d; i++) x[j + i] += y[j + i] * gate[i];
}
static void rms(float *x, int d, const float *scale, const float *bias = nullptr, float eps = 1e-5f) {
  float v = 0;
  for (int j = 0; j < d; j++) v += x[j] * x[j];
  v = 1.f / sqrtf(v / d + eps);
  if (bias) {
    for (int j = 0; j < d; j++) x[j] = x[j] * v * scale[j] + bias[j];
  } else
    for (int j = 0; j < d; j++) x[j] *= v * scale[j];
}
static void norm(Floats &x, const Floats &scale, const Floats &bias = {}, float eps = 1e-5f) {
  int d = scale.size();
  for (size_t i = 0; i < x.size(); i += d)
    rms(x.data() + i, d, scale.data(), bias.empty() ? nullptr : bias.data(), eps);
}
// Very negative decoder activations should tend to zero, not overflow the
// vector exponent and poison subsequent layers with non-finite values.
static void silu(float *x, int n) {
  for (int i = 0; i < n; i++) x[i] = x[i] / (1.f + expf(min(75.f, -x[i])));
}
static void gelu(Floats &x) {
  for (float &a : x) a = .5f * a * (1.f + tanhf(.79788456f * a * (1.f + .044715f * a * a)));
}
static Floats attend(const Floats &q, const Floats &k, const Floats &v, int d, int head, bool causal) {
  int dim = causal ? d / 2 : d, m = q.size() / d, n = k.size() / dim;
  Floats out(q.size()), logit(m * n);
  for (int h = 0; h < d; h += head) {
    int base = causal ? h / (2 * head) * head : h;
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, m, n, head, 1.f / sqrtf(head), q.data() + h, d,
                k.data() + base, dim, 0, logit.data(), n);
    for (int i = 0; i < m; i++) {
      auto *s = logit.data() + i * n;
      int end = causal ? i + 1 : n;
      float top = *max_element(s, s + end), sum = 0;
      for (int j = 0; j < end; j++) {
        s[j] = expf(s[j] - top);
        sum += s[j];
      }
      for (int j = 0; j < end; j++) s[j] /= sum;
      fill(s + end, s + n, 0.f);
    }
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans, m, head, n, 1, logit.data(), n,
                v.data() + base, dim, 0, out.data() + h, d);
  }
  return out;
}
static void rope(Floats &x, int dim) {
  for (int i = 0; i < int(x.size()) / dim; i++)
    for (int j = 0; j < 128; j++) {
      float theta = i * powf(10000, -j / 128.f), c = cosf(theta), s = sinf(theta);
      for (int h = 0; h < dim; h += 256) {
        float *p = &x[i * dim + h + j];
        float a = *p, b = p[128];
        *p = c * a - s * b;
        p[128] = s * a + c * b;
      }
    }
}
static void encode() {
  const int d = 2304, count = integer(), prefix = integer();
  require(count >= 2 && count <= 507 && prefix >= 1 && prefix < count);
  vector<int> ids(count);
  readAll(ids.data(), 4 * count);
  for (int t : ids) require(t >= 0 && t < 256000);
  // Gather only the requested embedding rows out of the 256k-token vocabulary.
  Bytes rows(count * d), page(1024 * d), quant(3 * 256000);
  for (int i = 0; i < 256000; i += 1024) {
    readAll(page.data(), page.size());
    for (int j = 0; j < count; j++)
      if (ids[j] >= i && ids[j] < i + 1024)
        memcpy(rows.data() + j * d, page.data() + (ids[j] - i) * d, d);
  }
  readAll(quant.data(), quant.size());
  Floats x(count * d);
  for (int i = 0; i < count; i++) {
    int t = ids[i], z = quant[t];
    float scale = 48.f * fp16(quant.data() + 256000 + 2 * t);
    for (int j = 0; j < d; j++) x[i * d + j] = scale * (rows[i * d + j] - z);
  }
  Model m(text_encoder);
  m.pos = 590592000;
  auto normalize = [&](Floats &a, int id) { norm(a, m.get(id), {}, 1e-6f); };
  for (int layer = 0; layer < 26; layer++) {
    int a = layer * 11 + 1;
    Floats r = x;
    normalize(r, a);
    auto q = m.linear(r, a + 1), k = m.linear(r, a + 2), v = m.linear(r, a + 3);
    rope(q, 2048);
    rope(k, 1024);
    auto h = m.linear(attend(q, k, v, 2048, 256, true), a + 4);
    normalize(h, a + 5);
    add(x, h);
    r = x;
    normalize(r, a + 6);
    auto gate = m.linear(r, a + 7), u = m.linear(r, a + 8);
    gelu(gate);
    for (size_t j = 0; j < u.size(); j++) u[j] *= gate[j];
    auto y = m.linear(u, a + 9);
    normalize(y, a + 10);
    add(x, y);
  }
  normalize(x, 287);
  // SANA attends to BOS and to the actual description, not the instruction text.
  x.erase(x.begin() + d, x.begin() + prefix * d);
  save(x);
}

static void depthwise(Floats &x, int side, int k, const Floats &w, const Floats &b = {}) {
  int c = x.size() / (side * side);
  require(int(w.size()) == c * k * k);
  Floats wt(w.size()), out(x.size());
  for (int i = 0; i < k * k; i++)
    for (int j = 0; j < c; j++) wt[i * c + j] = w[j * k * k + i];
  for (int i = 0; i < side * side; i++) {
    float *dst = out.data() + i * c;
    if (!b.empty()) copy(b.begin(), b.end(), dst);
    for (int j = 0; j < k * k; j++) {
      int y = i / side + j / k - k / 2, z = i % side + j % k - k / 2;
      if (y < 0 || z < 0 || y >= side || z >= side) continue;
      const float *src = x.data() + (y * side + z) * c, *a = wt.data() + j * c;
      for (int h = 0; h < c; h++) dst[h] += src[h] * a[h];
    }
  }
  x.swap(out);
}
static Floats glu(Model &m, int a, const Floats &x, int side) {
  auto u = m.linear(x, a, true);
  silu(u.data(), u.size());
  auto w = m.get(a + 2), b = m.get(a + 3);
  depthwise(u, side, 3, w, b);
  int half = b.size() / 2;
  for (int i = 0; i < side * side; i++) {
    float *p = u.data() + 2 * half * i;
    silu(p + half, half);
    for (int j = 0; j < half; j++) u[i * half + j] = p[j] * p[half + j];
  }
  u.resize(u.size() / 2);
  return m.linear(u, a + 4);
}
// ReLU linear attention, accumulating K^T V and the normalization channel
// before multiplying by Q. Memory stays linear in the number of pixels.
static void linearHead(float *out, int stride, const float *q, const float *k, const float *v, int step,
                       int n) {
  alignas(64) float acc[32][32] = {}, z[32] = {};
  for (int i = 0; i < n; i++, k += step, v += step)
    for (int j = 0; j < 32; j++) {
      float t = max(0.f, k[j]);
      z[j] += t;
      for (int s = 0; s < 32; s++) acc[j][s] += t * v[s];
    }
  for (int i = 0; i < n; i++, q += step, out += stride) {
    alignas(64) float value[32] = {};
    float den = 1e-15f;
    for (int j = 0; j < 32; j++) {
      float t = max(0.f, q[j]);
      den += t * z[j];
      for (int s = 0; s < 32; s++) value[s] += t * acc[j][s];
    }
    for (int j = 0; j < 32; j++) out[j] = value[j] / den;
  }
}
static Floats modulate(const Floats &x, int d, const float *mod) {
  Floats out(x.size());
  for (int i = 0; i < int(x.size()); i += d) {
    float mu = 0, v = 0;
    for (int j = 0; j < d; j++) mu += x[i + j];
    mu /= d;
    for (int j = 0; j < d; j++) {
      float a = x[i + j] - mu;
      v += a * a;
    }
    v = 1.f / sqrtf(v / d + 1e-6f);
    for (int j = 0; j < d; j++) out[i + j] = (x[i + j] - mu) * v * (1.f + mod[j + d]) + mod[j];
  }
  return out;
}
static Floats denoise(Model &m, const Floats &latent, const Floats &caption, int side, float t) {
  int d = 1152, n = side * side;
  auto x = m.linear(latent, 0, true);
  auto frequencies = m.get(3);
  auto embed = [&](int index, float value) {
    Floats e(256);
    for (int i = 0; i < 128; i++) {
      e[i] = cosf(value * frequencies[i]);
      e[i + 128] = sinf(value * frequencies[i]);
    }
    auto h = m.linear(e, index, true);
    silu(h.data(), d);
    return m.linear(h, index + 2, true);
  };
  auto temb = embed(4, t);
  add(temb, embed(8, .45f));
  auto conditioning = temb;
  silu(conditioning.data(), d);
  auto shift = m.linear(conditioning, 12, true);
  for (int layer = 0; layer < 28; layer++) {
    int base = layer ? 41 + 23 * (layer - 1) : 2;
    auto mod = m.get(base);
    add(mod, shift);
    int i = layer ? base + 1 : 14;
    {
      auto h = modulate(x, d, mod.data());
      auto v = m.linear(h, i), k = m.linear(h, i + 1), q = m.linear(h, i + 3);
      norm(k, m.get(i + 2));
      norm(q, m.get(i + 4));
      for (int j = 0; j < d; j += 32)
        linearHead(h.data() + j, d, q.data() + j, k.data() + j, v.data() + j, d, n);
      add(x, m.linear(h, i + 5, true), mod.data() + 2 * d, d);
    }
    auto q = m.linear(x, i + 7, true);
    norm(q, m.get(i + 9));
    i += layer ? 10 : 15;
    auto k = m.linear(caption, i, true), v = m.linear(caption, i + 3, true);
    norm(k, m.get(i + 2));
    add(x, m.linear(attend(q, k, v, d, 72, false), i + 5, true));
    add(x, glu(m, i + 7, modulate(x, d, mod.data() + 3 * d), side), mod.data() + 5 * d, d);
  }
  auto end = m.get(662);
  for (int i = 0; i < 2 * d; i++) end[i] += temb[i % d];
  return m.linear(modulate(x, d, end.data()), 663, true);
}
static void compose(int side) {
  int count = integer();
  require(count >= 2 && count <= 300);
  unsigned seed = integer();
  Floats context(count * 2304);
  readAll(context.data(), context.size() * 4);
  Model m(transformer, 597860388);
  auto caption = m.linear(context, 24, true);
  gelu(caption);
  caption = m.linear(caption, 26, true);
  norm(caption, m.get(28));
  mt19937 rng(seed);
  normal_distribution<float> normal;
  Floats z(side * side * 32);
  for (float &v : z) v = normal(rng);
  // Two-step stochastic consistency sampler in normalized flow coordinates.
  for (float angle : {1.57080f, 1.30f}) {
    float t = sinf(angle) / (sinf(angle) + cosf(angle)), scale = sqrtf(t * t + (1 - t) * (1 - t));
    for (float &v : z) v *= scale;
    auto velocity = denoise(m, z, caption, side, t);
    for (size_t i = 0; i < z.size(); i++) z[i] -= t * velocity[i];
    if (angle > 1.5f)
      for (float &v : z) v = cosf(1.3f) * v + sinf(1.3f) * normal(rng);
  }
  save(z);
}

// DC-AE uses multiscale linear attention on the first three feature maps.
static void multiScale(Model &m, int id, Floats &x, int side, int d) {
  int n = side * side;
  Floats h(n * d * 2), qkv(n * d * 3);
  for (int j = 0; j < 3; j++) {
    auto plane = m.linear(x, id + j);
    for (int i = 0; i < n; i++) memcpy(qkv.data() + (3 * i + j) * d, plane.data() + i * d, d * 4);
  }
  auto attention = [&](int shift) {
    for (int j = 0; j < d; j += 32) {
      const float *p = qkv.data() + 3 * j;
      linearHead(h.data() + shift + j, 2 * d, p, p + 32, p + 64, 3 * d, n);
    }
  };
  attention(0);
  depthwise(qkv, side, 5, m.get(id + 3));
  auto proj = m.get(id + 4);
  for (int i = 0; i < n * 3 * d; i += 32) {
    alignas(64) float out[32];
    const float *w = proj.data() + (i % (3 * d)) * 32;
    for (int j = 0; j < 32; j++) {
      float v = 0;
      for (int u = 0; u < 32; u++) v += qkv[i + u] * w[32 * j + u];
      out[j] = v;
    }
    memcpy(qkv.data() + i, out, sizeof(out));
  }
  attention(d);
  auto y = m.linear(h, id + 5);
  auto weight = m.get(id + 6), bias = m.get(id + 7);
  norm(y, weight, bias);
  add(x, y);
}
using Half = uint16_t;
using Grid = vector<Half>;
static void pack(const float *p, Half *h, int n) {
  for (int j = 0; j < n; j += 8)
    _mm_storeu_si128((__m128i *)(h + j), _mm256_cvtps_ph(_mm256_loadu_ps(p + j), 0));
}
static void unpack(const Half *h, float *p, int n) {
  for (int j = 0; j < n; j += 8)
    _mm256_storeu_ps(p + j, _mm256_cvtph_ps(_mm_loadu_si128((__m128i *)(h + j))));
}
// Winograd F(4x4,3x3). Keep only a strip of transformed tiles in memory,
// rather than allocating a full-resolution im2col matrix on the host.
using V = __m256;
static inline void bt(V *r, int s) {
  V a = r[0], b = r[s], c = r[2 * s], d = r[3 * s], e = r[4 * s], f = r[5 * s];
  r[0] = 4.f * a - 5.f * c + e;
  r[s] = -4.f * (b + c) + d + e;
  r[2 * s] = 4.f * (b - c) - d + e;
  r[3 * s] = 2.f * (d - b) - c + e;
  r[4 * s] = 2.f * (b - d) - c + e;
  r[5 * s] = 4.f * b - 5.f * d + f;
}
static inline void at(V *r, int s) {
  V a = r[0], b = r[s], c = r[2 * s], d = r[3 * s], e = r[4 * s], f = r[5 * s];
  r[0] = a + b + c + d + e;
  r[s] = b - c + 2.f * (d - e);
  r[2 * s] = b + c + 4.f * (d + e);
  r[3 * s] = b - c + 8.f * (d - e) + f;
}
struct Conv {
  int c, d;
  Floats transformed;
  Conv(const Floats &w, int c, int d) : c(c), d(d), transformed(36 * c * d) {
    require(int(w.size()) == 9 * c * d);
    const float g[6][3] = {{.25f, 0, 0},
                           {-1.f / 6, -1.f / 6, -1.f / 6},
                           {-1.f / 6, 1.f / 6, -1.f / 6},
                           {1.f / 24, 1.f / 12, 1.f / 6},
                           {1.f / 24, -1.f / 12, 1.f / 6},
                           {0, 0, 1}};
    for (int i = 0; i < c * d; i++) {
      float a[6][3] = {};
      for (int y = 0; y < 6; y++)
        for (int x = 0; x < 3; x++)
          for (int k = 0; k < 3; k++) a[y][x] += g[y][k] * w[9 * i + 3 * k + x];
      for (int j = 0; j < 36; j++) {
        float v = 0;
        for (int k = 0; k < 3; k++) v += a[j / 6][k] * g[j % 6][k];
        transformed[j * c * d + i] = v;
      }
    }
  }
  // Upsampling, SiLU and residual + RMSNorm are fused into the output transform.
  void apply(const Grid &x, Grid &out, int side, const Floats &bias, bool up,
             const Floats &weight = {}) const {
    const int dim = up ? side / 2 : side, tiles = side * side / 16, batch = min(tiles, 512);
    Floats a(batch * 36 * c), b(batch * 36 * d), res(max(c, d));
    for (int start = 0; start < tiles; start += batch) {
      int size = min(batch, tiles - start);
      for (int i = 0; i < size; i++) {
        int y = (i + start) / (side / 4) * 4 - 1, z = (i + start) % (side / 4) * 4 - 1;
        const Half *src[36];
        for (int j = 0; j < 36; j++) {
          int p = y + j / 6, q = z + j % 6;
          src[j] = p < 0 || q < 0 || p >= side || q >= side
                       ? nullptr
                       : x.data() + ((p >> up) * dim + (q >> up)) * c;
        }
        for (int k = 0; k < c; k += 8) {
          V v[36];
          for (int j = 0; j < 36; j++)
            v[j] =
                src[j] ? _mm256_cvtph_ps(_mm_loadu_si128((__m128i *)(src[j] + k))) : _mm256_setzero_ps();
          for (int j = 0; j < 6; j++) bt(v + 6 * j, 1);
          for (int j = 0; j < 6; j++) bt(v + j, 6);
          for (int j = 0; j < 36; j++) _mm256_storeu_ps(a.data() + (j * size + i) * c + k, v[j]);
        }
      }
      for (int j = 0; j < 36; j++)
        cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, size, d, c, 1, a.data() + j * size * c, c,
                    transformed.data() + j * c * d, c, 0, b.data() + j * size * d, d);
      Floats tile(16 * d);
      for (int i = 0; i < size; i++) {
        int y = (start + i) / (side / 4) * 4, z = (start + i) % (side / 4) * 4;
        for (int k = 0; k < d; k += 8) {
          V v[36];
          for (int j = 0; j < 36; j++) v[j] = _mm256_loadu_ps(b.data() + (j * size + i) * d + k);
          for (int j = 0; j < 6; j++) at(v + 6 * j, 1);
          for (int j = 0; j < 4; j++) at(v + j, 6);
          for (int j = 0; j < 16; j++) _mm256_storeu_ps(tile.data() + j * d + k, v[(j / 4) * 6 + j % 4]);
        }
        for (int j = 0; j < 16; j++) {
          int p = y + j / 4, q = z + j % 4;
          float *r = tile.data() + j * d;
          Half *target = out.data() + (p * side + q) * d;
          if (!weight.empty()) {
            rms(r, d, weight.data(), bias.data());
            unpack(target, res.data(), d);
            for (int k = 0; k < d; k++) r[k] += res[k];
          } else if (up) {
            unpack(x.data() + ((p / 2) * dim + q / 2) * c, res.data(), c);
            if (d == c)
              for (int k = 0; k < d; k++) r[k] += bias[k] + res[k];
            else
              for (int k = 0; k < d; k++) r[k] += bias[k] + res[2 * k + q % 2];
          } else {
            for (int k = 0; k < d; k++) r[k] += bias[k];
            silu(r, d);
          }
          pack(r, target, d);
        }
      }
    }
  }
};
static void decode(int side) {
  int n = side * side, c = 1024;
  Floats z(n * 32);
  readAll(z.data(), z.size() * 4);
  for (float &v : z) v /= .41407f;
  Model m(vae_decoder, 160368129);
  auto conv = m.get(0), bias = m.get(1);
  Floats x(n * c), flat(n * 32 * 9);
  for (int i = 0; i < n; i++)
    for (int j = 0; j < 9; j++) {
      int p = i / side + j / 3 - 1, q = i % side + j % 3 - 1;
      if (p >= 0 && q >= 0 && p < side && q < side)
        for (int t = 0; t < 32; t++) flat[(i * 32 + t) * 9 + j] = z[(p * side + q) * 32 + t];
    }
  cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, n, c, 288, 1, flat.data(), 288, conv.data(), 288,
              0, x.data(), c);
  for (int i = 0; i < n; i++)
    for (int j = 0; j < c; j++) x[i * c + j] += bias[j] + z[i * 32 + j / 32];
  Grid data;
  int id = 2;
  for (int stage = 0; stage < 6; stage++) {
    if (stage) {
      int d = stage == 1 || stage == 3 ? c : c / 2;
      side *= 2;
      n *= 4;
      Grid out(n * d);
      Conv(m.get(id), c, d).apply(data, out, side, m.get(id + 1), true);
      id += 2;
      data.swap(out);
      c = d;
    }
    if (stage < 3) {
      if (stage) {
        x.resize(n * c);
        unpack(data.data(), x.data(), n * c);
        Grid().swap(data);
      }
      for (int k = 0; k < 3; k++) {
        multiScale(m, id, x, side, c);
        auto y = glu(m, id + 8, x, side);
        auto w = m.get(id + 13), b = m.get(id + 14);
        norm(y, w, b);
        add(x, y);
        id += 15;
      }
      data.resize(n * c);
      pack(x.data(), data.data(), n * c);
      Floats().swap(x);
    } else {
      Grid temp(n * c);
      for (int k = 0; k < 3; k++) {
        Conv(m.get(id), c, c).apply(data, temp, side, m.get(id + 1), false);
        Conv(m.get(id + 2), c, c).apply(temp, data, side, m.get(id + 4), false, m.get(id + 3));
        id += 5;
      }
    }
  }
  require(id == 192 && c == 128);
  auto w = m.get(id), b = m.get(id + 1), rgb = m.get(id + 2), offset = m.get(id + 3);
  Floats p(c);
  for (int i = 0; i < n; i++) {
    auto *h = data.data() + i * c;
    unpack(h, p.data(), c);
    rms(p.data(), c, w.data(), b.data());
    for (float &v : p) v = max(v, 0.f);
    pack(p.data(), h, c);
  }
  Floats filter(3 * 9 * c);
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 9; j++)
      for (int k = 0; k < c; k++) filter[(i * 9 + j) * c + k] = rgb[(i * c + k) * 9 + j];
  Bytes result(n * 3);
  for (int i = 0; i < n; i++) {
    float value[3] = {offset[0], offset[1], offset[2]};
    for (int j = 0; j < 9; j++) {
      int y = i / side + j / 3 - 1, z = i % side + j % 3 - 1;
      if (y < 0 || z < 0 || y >= side || z >= side) continue;
      unpack(data.data() + (y * side + z) * c, p.data(), c);
      for (int ch = 0; ch < 3; ch++) {
        auto *f = filter.data() + (ch * 9 + j) * c;
        float dot = 0;
        for (int k = 0; k < c; k++) dot += f[k] * p[k];
        value[ch] += dot;
      }
    }
    for (int ch = 0; ch < 3; ch++)
      result[i * 3 + ch] = (unsigned char)clamp(value[ch] * 127.5f + 128.f, 0.f, 255.f);
  }
  require(fwrite(result.data(), 1, result.size(), stdout) == result.size());
}
int main(int argc, char **argv) {
  require(argc == 3);
  int side = atoi(argv[2]);
  require(side >= 12 && side <= 32 && side % 4 == 0);
  openblas_set_num_threads(2);
  switch (argv[1][0]) {
  case 'e':
    encode();
    break;
  case 'c':
    compose(side);
    break;
  case 'd':
    decode(side);
    break;
  default:
    return 1;
  }
}
