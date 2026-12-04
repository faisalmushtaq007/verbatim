// verbatim-diarize: voice grouping for single-track consultations (feature 007, contracts/diarize-helper.md).
//
// A one-shot helper: 16 kHz mono float32 samples on stdin until EOF, JSON lines on stdout. No network, no files
// written, no sockets. Runs sherpa-onnx's offline speaker diarisation (pyannote segmentation + a speaker-embedding
// model + threshold clustering) and, for enrolment, a single speaker embedding.
//
//   verbatim-diarize --version
//   verbatim-diarize diarize --segmentation SEG.onnx --embedding EMB.onnx --threads N --cluster-threshold F
//                          [--min-region-ms N] [--max-voices 6] [--centroids]
//                          [--merge-threshold F] [--fold-threshold F] [--min-voice-ms N]   (merge.h; off unless given)
//   verbatim-diarize embed   --embedding EMB.onnx --threads N
//
// Exit codes: 0 ok, 2 bad arguments, 3 a model failed to load, 4 less than a second of audio, 5 internal error.
// stderr carries one-line diagnostics only, never audio or text.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "merge.h"
#include <map>
#include <string>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#include "sherpa-onnx/c-api/c-api.h"

namespace {

constexpr int kRate = 16000;

struct Args {
  std::string mode, segmentation, embedding;
  int threads = 1, minRegionMs = 300, maxVoices = 6;
  float clusterThreshold = 0.5f;
  bool centroids = false;
  verbatim::MergeParams merge;
};

[[noreturn]] void fail(int code, const char *msg) {
  std::fprintf(stderr, "verbatim-diarize: %s\n", msg);
  std::exit(code);
}

Args parse(int argc, char **argv) {
  Args a;
  if (argc < 2) fail(2, "no mode");
  a.mode = argv[1];
  for (int i = 2; i < argc; i++) {
    std::string k = argv[i];
    auto value = [&]() -> std::string {
      if (i + 1 >= argc) fail(2, "missing value");
      return argv[++i];
    };
    if (k == "--segmentation") a.segmentation = value();
    else if (k == "--embedding") a.embedding = value();
    else if (k == "--threads") a.threads = std::max(1, std::atoi(value().c_str()));
    else if (k == "--cluster-threshold") a.clusterThreshold = static_cast<float>(std::atof(value().c_str()));
    else if (k == "--min-region-ms") a.minRegionMs = std::max(0, std::atoi(value().c_str()));
    else if (k == "--max-voices") a.maxVoices = std::clamp(std::atoi(value().c_str()), 1, 6);
    else if (k == "--centroids") a.centroids = true;
    else if (k == "--merge-threshold") a.merge.merge = static_cast<float>(std::atof(value().c_str()));
    else if (k == "--fold-threshold") a.merge.fold = static_cast<float>(std::atof(value().c_str()));
    else if (k == "--min-voice-ms") a.merge.minVoiceMs = std::max(0, std::atoi(value().c_str()));
    else fail(2, "unknown argument");
  }
  if (a.mode == "diarize" && (a.segmentation.empty() || a.embedding.empty())) fail(2, "diarize needs both models");
  if (a.mode == "embed" && a.embedding.empty()) fail(2, "embed needs the embedding model");
  if (a.mode != "diarize" && a.mode != "embed") fail(2, "unknown mode");
  return a;
}

std::vector<float> readStdin() {
#ifdef _WIN32
  _setmode(_fileno(stdin), _O_BINARY);
#endif
  std::vector<float> samples;
  float buf[8192];
  size_t n;
  while ((n = std::fread(buf, sizeof(float), 8192, stdin)) > 0) samples.insert(samples.end(), buf, buf + n);
  return samples;
}

void printVector(const char *prefix, const float *v, int dims) {
  std::fputs(prefix, stdout);
  for (int i = 0; i < dims; i++) std::printf(i ? ",%.5f" : "%.5f", v[i]);
  std::fputs("]", stdout);
}

/** one embedding of the samples [from, to), L2-normalised; empty when the model can't make one */
std::vector<float> embed(const SherpaOnnxSpeakerEmbeddingExtractor *ex, const float *samples, int32_t n) {
  int dims = SherpaOnnxSpeakerEmbeddingExtractorDim(ex);
  const SherpaOnnxOnlineStream *s = SherpaOnnxSpeakerEmbeddingExtractorCreateStream(ex);
  SherpaOnnxOnlineStreamAcceptWaveform(s, kRate, samples, n);
  SherpaOnnxOnlineStreamInputFinished(s);
  std::vector<float> out;
  if (SherpaOnnxSpeakerEmbeddingExtractorIsReady(ex, s)) {
    const float *v = SherpaOnnxSpeakerEmbeddingExtractorComputeEmbedding(ex, s);
    double norm = 0;
    for (int i = 0; i < dims; i++) norm += double(v[i]) * v[i];
    norm = std::sqrt(norm);
    if (norm > 0) for (int i = 0; i < dims; i++) out.push_back(static_cast<float>(v[i] / norm));
    SherpaOnnxSpeakerEmbeddingExtractorDestroyEmbedding(v);
  }
  SherpaOnnxDestroyOnlineStream(s);
  return out;
}

const SherpaOnnxSpeakerEmbeddingExtractor *extractor(const Args &a) {
  SherpaOnnxSpeakerEmbeddingExtractorConfig c;
  std::memset(&c, 0, sizeof(c));
  c.model = a.embedding.c_str();
  c.num_threads = a.threads;
  c.provider = "cpu";
  const SherpaOnnxSpeakerEmbeddingExtractor *ex = SherpaOnnxCreateSpeakerEmbeddingExtractor(&c);
  if (!ex) fail(3, "the embedding model did not load");
  return ex;
}

int32_t progress(int32_t done, int32_t total, void *) {
  if (total > 0) std::printf("{\"type\":\"progress\",\"stage\":\"grouping\",\"percent\":%d}\n", int(100.0 * done / total));
  std::fflush(stdout);
  return 0;
}

struct Region { int32_t startMs, endMs, speaker; float confidence; int voice = 0; bool overlap = false; };

/**
 * Each cluster's centroid from up to five of its longest stretches that no other cluster talks over (each at most 10 s,
 * at least 1.5 s, or 0.75 s when it has nothing longer), then merge.h joins the clusters of one voice: their regions
 * take the surviving cluster's id.
 */
void mergeSplitVoices(const Args &a, const std::vector<float> &samples, std::vector<Region> &regions) {
  std::map<int32_t, int64_t> talk;
  for (const Region &g : regions) talk[g.speaker] += g.endMs - g.startMs;
  auto clean = [&](const Region &g) {
    for (const Region &o : regions) if (o.speaker != g.speaker && g.startMs < o.endMs && o.startMs < g.endMs) return false;
    return true;
  };
  const SherpaOnnxSpeakerEmbeddingExtractor *ex = extractor(a);
  std::vector<verbatim::Cluster> clusters;
  for (auto &[sp, ms] : talk) {
    std::vector<const Region *> mine;
    for (int32_t least : {1500, 750}) {
      for (const Region &g : regions) if (g.speaker == sp && g.endMs - g.startMs >= least && clean(g)) mine.push_back(&g);
      if (!mine.empty()) break;
    }
    std::sort(mine.begin(), mine.end(), [](auto x, auto y) { return x->endMs - x->startMs > y->endMs - y->startMs; });
    if (mine.size() > 5) mine.resize(5);
    std::vector<double> sum;
    for (const Region *g : mine) {
      int64_t from = int64_t(g->startMs) * kRate / 1000;
      int64_t to = std::min<int64_t>({int64_t(g->endMs) * kRate / 1000, from + 10 * int64_t(kRate), int64_t(samples.size())});
      if (to - from < kRate / 2) continue;
      std::vector<float> e = embed(ex, samples.data() + from, int32_t(to - from));
      if (e.empty()) continue;
      double n = 0;
      for (float x : e) n += double(x) * x;
      n = std::sqrt(n);
      if (n <= 0) continue;
      if (sum.empty()) sum.assign(e.size(), 0);
      for (size_t k = 0; k < e.size(); k++) sum[k] += e[k] / n;
    }
    std::vector<float> centroid;
    double n = 0;
    for (double x : sum) n += x * x;
    if (n > 0) for (double x : sum) centroid.push_back(static_cast<float>(x / std::sqrt(n)));
    clusters.push_back({sp, ms, centroid});
  }
  SherpaOnnxDestroySpeakerEmbeddingExtractor(ex);
  std::map<int, int> to = verbatim::mergeClusters(clusters, a.merge);
  for (Region &g : regions) g.speaker = to[g.speaker];
}

int diarize(const Args &a, const std::vector<float> &samples) {
  SherpaOnnxOfflineSpeakerDiarizationConfig c;
  std::memset(&c, 0, sizeof(c));
  c.segmentation.pyannote.model = a.segmentation.c_str();
  c.segmentation.num_threads = a.threads;
  c.segmentation.provider = "cpu";
  c.embedding.model = a.embedding.c_str();
  c.embedding.num_threads = a.threads;
  c.embedding.provider = "cpu";
  c.clustering.num_clusters = 0;  // unknown: threshold clustering, so one voice stays one voice
  c.clustering.threshold = a.clusterThreshold;
  c.clustering.compute_confidence = 1;
  c.min_duration_on = a.minRegionMs / 1000.0f;
  c.min_duration_off = 0.5f;
  const SherpaOnnxOfflineSpeakerDiarization *sd = SherpaOnnxCreateOfflineSpeakerDiarization(&c);
  if (!sd) fail(3, "the voice models did not load");

  const SherpaOnnxOfflineSpeakerDiarizationResult *r = SherpaOnnxOfflineSpeakerDiarizationProcessWithCallback(
      sd, samples.data(), static_cast<int32_t>(samples.size()), progress, nullptr);
  if (!r) fail(5, "grouping failed");
  int32_t n = SherpaOnnxOfflineSpeakerDiarizationResultGetNumSegments(r);
  const SherpaOnnxOfflineSpeakerDiarizationSegment *segs = SherpaOnnxOfflineSpeakerDiarizationResultSortByStartTime(r);

  std::vector<Region> regions;
  for (int32_t i = 0; i < n; i++)
    regions.push_back({int32_t(std::lround(segs[i].start * 1000)), int32_t(std::lround(segs[i].end * 1000)),
                       segs[i].speaker, segs[i].confidence});
  SherpaOnnxOfflineSpeakerDiarizationDestroySegment(segs);
  SherpaOnnxOfflineSpeakerDiarizationDestroyResult(r);
  SherpaOnnxDestroyOfflineSpeakerDiarization(sd);

  // one person split into several clusters: merge them back (merge.h) before the cap leaves any out
  if (a.merge.merge <= 1 || a.merge.fold <= 1) mergeSplitVoices(a, samples, regions);

  // more speakers than the cap: the ones who speak least are left out (voice 0, so their words stay Unassigned)
  std::map<int32_t, int64_t> talk;
  for (const Region &g : regions) talk[g.speaker] += g.endMs - g.startMs;
  std::vector<std::pair<int64_t, int32_t>> byTalk;
  for (auto &[sp, ms] : talk) byTalk.push_back({ms, sp});
  std::sort(byTalk.rbegin(), byTalk.rend());
  std::map<int32_t, bool> kept;
  for (size_t i = 0; i < byTalk.size() && int(i) < a.maxVoices; i++) kept[byTalk[i].second] = true;
  // voices numbered by first speech
  std::map<int32_t, int> voiceOf;
  int voices = 0;
  for (Region &g : regions) {
    if (!kept.count(g.speaker)) continue;
    if (!voiceOf.count(g.speaker)) voiceOf[g.speaker] = ++voices;
    g.voice = voiceOf[g.speaker];
  }
  // overlap: only the stretch where another speaker talks over this one is marked, so a region that touches the next
  // speaker's for a moment at a turn keeps the rest of its words (each region becomes clean and overlapped parts)
  std::vector<Region> parts;
  for (size_t i = 0; i < regions.size(); i++) {
    const Region &g = regions[i];
    std::vector<std::pair<int32_t, int32_t>> over;
    for (size_t j = 0; j < regions.size(); j++)
      if (i != j && regions[j].speaker != g.speaker && g.startMs < regions[j].endMs && regions[j].startMs < g.endMs)
        over.push_back({std::max(g.startMs, regions[j].startMs), std::min(g.endMs, regions[j].endMs)});
    std::sort(over.begin(), over.end());
    std::vector<std::pair<int32_t, int32_t>> merged;
    for (auto &o : over) {
      if (!merged.empty() && o.first <= merged.back().second) merged.back().second = std::max(merged.back().second, o.second);
      else merged.push_back(o);
    }
    int32_t at = g.startMs;
    auto piece = [&](int32_t from, int32_t to, bool overlap) {
      if (to <= from) return;
      Region p = g;
      p.startMs = from; p.endMs = to; p.overlap = overlap;
      parts.push_back(p);
    };
    for (auto &m : merged) { piece(at, m.first, false); piece(m.first, m.second, true); at = m.second; }
    piece(at, g.endMs, false);
  }
  std::stable_sort(parts.begin(), parts.end(), [](const Region &x, const Region &y) { return x.startMs < y.startMs; });
  regions = std::move(parts);

  for (const Region &g : regions)
    std::printf("{\"type\":\"region\",\"startMs\":%d,\"endMs\":%d,\"voice\":%d,\"overlap\":%s,\"confidence\":%.4f}\n",
                g.startMs, g.endMs, g.voice, g.overlap ? "true" : "false", g.confidence);

  if (a.centroids && voices > 0) {
    // each voice's centroid from up to five of its longest clean regions, for matching an enrolled voice in memory
    const SherpaOnnxSpeakerEmbeddingExtractor *ex = extractor(a);
    for (int v = 1; v <= voices; v++) {
      std::vector<const Region *> mine;
      for (const Region &g : regions) if (g.voice == v && !g.overlap && g.endMs - g.startMs >= 1500) mine.push_back(&g);
      std::sort(mine.begin(), mine.end(), [](auto x, auto y) { return x->endMs - x->startMs > y->endMs - y->startMs; });
      if (mine.size() > 5) mine.resize(5);
      std::vector<double> sum;
      int used = 0;
      for (const Region *g : mine) {
        int64_t from = int64_t(g->startMs) * kRate / 1000, to = std::min<int64_t>(int64_t(g->endMs) * kRate / 1000, samples.size());
        if (to - from < kRate) continue;
        std::vector<float> e = embed(ex, samples.data() + from, int32_t(to - from));
        if (e.empty()) continue;
        if (sum.empty()) sum.assign(e.size(), 0);
        for (size_t k = 0; k < e.size(); k++) sum[k] += e[k];
        used++;
      }
      if (!used) continue;
      double norm = 0;
      for (double x : sum) norm += x * x;
      norm = std::sqrt(norm);
      std::vector<float> centroid;
      for (double x : sum) centroid.push_back(static_cast<float>(x / norm));
      std::printf("{\"type\":\"centroid\",\"voice\":%d,", v);
      printVector("\"vector\":[", centroid.data(), int(centroid.size()));
      std::puts("}");
    }
    SherpaOnnxDestroySpeakerEmbeddingExtractor(ex);
  }
  return voices;
}

/** speech time and a rough signal-to-noise ratio from 30 ms frames, to turn away short or noisy enrolment passages */
void speechStats(const std::vector<float> &samples, int64_t &speechMs, double &snr) {
  const size_t frame = kRate * 30 / 1000;
  std::vector<double> energy;
  for (size_t i = 0; i + frame <= samples.size(); i += frame) {
    double e = 0;
    for (size_t k = 0; k < frame; k++) e += double(samples[i + k]) * samples[i + k];
    energy.push_back(e / frame + 1e-12);
  }
  speechMs = 0;
  snr = 0;
  if (energy.empty()) return;
  std::vector<double> sorted = energy;
  std::sort(sorted.begin(), sorted.end());
  double noise = 0;
  size_t quiet = std::max<size_t>(1, sorted.size() / 10);
  for (size_t i = 0; i < quiet; i++) noise += sorted[i];
  noise /= quiet;
  double speech = 0;
  int64_t frames = 0;
  for (double e : energy) if (e > noise * 10) { speech += e; frames++; }
  speechMs = frames * 30;
  snr = frames ? 10 * std::log10(speech / frames / noise) : 0;
}

}  // namespace

int main(int argc, char **argv) {
  if (argc == 2 && std::strcmp(argv[1], "--version") == 0) {
    std::printf("verbatim-diarize 1 sherpa-onnx %s onnxruntime %s\n", SherpaOnnxGetVersionStr(), SherpaOnnxGetOnnxruntimeVersionStr());
    return 0;
  }
  Args a = parse(argc, argv);
  auto started = std::chrono::steady_clock::now();
  std::vector<float> samples = readStdin();
  if (samples.size() < size_t(kRate)) fail(4, "less than a second of audio");
  int64_t audioMs = int64_t(samples.size()) * 1000 / kRate;

  if (a.mode == "embed") {
    const SherpaOnnxSpeakerEmbeddingExtractor *ex = extractor(a);
    std::vector<float> e = embed(ex, samples.data(), int32_t(samples.size()));
    SherpaOnnxDestroySpeakerEmbeddingExtractor(ex);
    if (e.empty()) fail(5, "no embedding");
    int64_t speechMs;
    double snr;
    speechStats(samples, speechMs, snr);
    std::printf("{\"type\":\"embedding\",\"dims\":%d,", int(e.size()));
    printVector("\"vector\":[", e.data(), int(e.size()));
    std::printf(",\"speechMs\":%lld,\"snr\":%.1f}\n", (long long)speechMs, snr);
    return 0;
  }

  int voices = diarize(a, samples);
  auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - started).count();
  std::printf("{\"type\":\"done\",\"voices\":%d,\"audioMs\":%lld,\"elapsedMs\":%lld}\n", voices, (long long)audioMs, (long long)elapsed);
  return 0;
}
