#include <algorithm>
#include <cmath>
#include <cstdio>
using namespace std;
constexpr int N = 224, H = 72, L = N * N * H;
float field[L], cloud[L];
unsigned char packed[L * 4];
int idx(int x, int y, int z) {
  return y * N * N + ((z + N * 4) % N) * N + (x + N * 4) % N;
}
float sat(float v) { return min(1.f, max(0.f, v)); }
float ler(float a, float b, float t) { return a + t * (b - a); }
float sample(float x, float y, float z) {
  if (y >= H - 1 || y < 0)
    return 0;
  int i = floor(x), j = floor(y), k = floor(z);
  float a = x - i, b = y - j, c = z - k;
  auto row = [&](int u, int v) {
    return ler(cloud[idx(i, u, v)], cloud[idx(i + 1, u, v)], a);
  };
  return ler(ler(row(j, k), row(j, k + 1), c),
             ler(row(j + 1, k), row(j + 1, k + 1), c), b);
}
float sun(int x, int y, int z, float hour, float noon) {
  float e = 65 * M_PI / 180 * sin((hour - 6) * M_PI / 12),
        a = (noon + (hour - 12) * 15) * M_PI / 180;
  float dx = cos(e) * cos(a) / 40, dy = sin(e) / 32, dz = cos(e) * sin(a) / 40;
  float tau = 0, d = 0;
  for (float ds = 16; d < 9200 && tau < 14; ds = min(182.f, ds * 1.11f)) {
    float r = d + ds * .5;
    if (y + r * dy >= H - 1)
      break;
    tau += sample(x + r * dx, y + r * dy, z + r * dz) * ds * .013;
    d += ds;
  }
  return .61 * exp(-tau) + .29 * exp(-tau * .31) + .10 * exp(-tau * .085);
}
int main() {
  FILE *f = fopen("map.bin", "rb");
  if (!f || fread(field, sizeof(float), L, f) != L)
    return 1;
  for (int i = 0; i < L; i++) {
    float q = sat((field[i] + 30) / 122);
    cloud[i] = q * q * (3 - 2 * q);
  }
#pragma omp parallel for schedule(dynamic)
  for (int y = 0; y < H; y++)
    for (int z = 0; z < N; z++)
      for (int x = 0; x < N; x++) {
        int i = idx(x, y, z);
        packed[i * 4] = round(255 * sat((field[i] + 640) / 870));
        if (field[i] < -150 && y > 0)
          continue;
        float openness = 0;
        for (int j = 0; j < 10; j++) {
          float theta = j * 2.39996, dy = (j + .75) / 10.f,
                w = sqrt(1 - dy * dy), tau = 0;
          for (float r = 44; r < 985; r *= 1.62)
            tau += sample(x + cos(theta) * w * r / 40, y + dy * r / 32,
                          z + sin(theta) * w * r / 40) *
                   r * .0036;
          openness += exp(-tau) * .1;
        }
        packed[i * 4 + 1] = round(255 * sat(openness));
        packed[i * 4 + 2] = round(255 * sat(sun(x, y, z, 15.7, 100)));
        packed[i * 4 + 3] = round(255 * sat(sun(x, y, z, 17.55, 140)));
      }
  fwrite(packed, 1, sizeof packed, stdout);
}
