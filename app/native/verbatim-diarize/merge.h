// verbatim-diarize: merging the clusters threshold clustering splits one person into (research: "Offline diarization
// accuracy improvements", Q2). sherpa-onnx clusters with complete linkage and keeps every small cluster, so one voice
// often comes back as several. Here each cluster is one centroid (the speaker embedding of its clearest speech):
//   1. while two groups' centroids are at least `merge` alike, the most alike pair becomes one group;
//   2. a group that spoke less than `minVoiceMs` joins the most alike group that spoke at least that long, but only when
//      they are at least `fold` alike. A quiet speaker who sounds like no one else stays a voice of their own.
// A cluster without a centroid (no clean speech long enough to embed) is left as it is. Pure, so it is tested alone
// (test/diarize/merge.test.ts compiles merge_test.cpp).
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <map>
#include <vector>

namespace verbatim {

struct Cluster {
  int id;
  int64_t talkMs;
  std::vector<float> centroid;  // unit length; empty: unknown
};

struct MergeParams {
  float merge = 2;  // > 1: off
  float fold = 2;   // > 1: off
  int64_t minVoiceMs = 0;
};

namespace detail {
struct Group {
  std::vector<int> members;
  int64_t talkMs;
  std::vector<double> sum;  // talk-weighted sum of member centroids
};
inline double cosine(const std::vector<double> &a, const std::vector<double> &b) {
  double ab = 0, aa = 0, bb = 0;
  for (size_t k = 0; k < a.size() && k < b.size(); k++) { ab += a[k] * b[k]; aa += a[k] * a[k]; bb += b[k] * b[k]; }
  return aa > 0 && bb > 0 ? ab / std::sqrt(aa * bb) : -1;
}
inline void join(Group &into, Group &from) {
  into.members.insert(into.members.end(), from.members.begin(), from.members.end());
  into.talkMs += from.talkMs;
  for (size_t k = 0; k < into.sum.size(); k++) into.sum[k] += from.sum[k];
  from.members.clear();
}
}  // namespace detail

/** cluster id → the id of the cluster it now belongs to (the one in its group that spoke most) */
inline std::map<int, int> mergeClusters(const std::vector<Cluster> &clusters, const MergeParams &p) {
  using detail::Group;
  std::map<int, int> to;
  std::vector<Group> groups;
  for (const Cluster &c : clusters) {
    to[c.id] = c.id;
    if (c.centroid.empty()) continue;
    // weighted by speech time (at least 1 ms), so a long-speaking voice moves its group's centroid most
    double w = double(std::max<int64_t>(1, c.talkMs));
    std::vector<double> s;
    for (float x : c.centroid) s.push_back(w * x);
    groups.push_back({{c.id}, c.talkMs, s});
  }
  auto live = [](const Group &g) { return !g.members.empty(); };

  if (p.merge <= 1) for (;;) {
    double best = -2; size_t bi = 0, bj = 0;
    for (size_t i = 0; i < groups.size(); i++) if (live(groups[i]))
      for (size_t j = i + 1; j < groups.size(); j++) if (live(groups[j])) {
        double s = detail::cosine(groups[i].sum, groups[j].sum);
        if (s > best) { best = s; bi = i; bj = j; }
      }
    if (best < p.merge) break;
    detail::join(groups[bi], groups[bj]);
  }

  if (p.fold <= 1) {
    // smallest first, so a tiny fragment cannot make another small one look big
    std::vector<size_t> small;
    for (size_t i = 0; i < groups.size(); i++) if (live(groups[i]) && groups[i].talkMs < p.minVoiceMs) small.push_back(i);
    std::sort(small.begin(), small.end(), [&](size_t a, size_t b) { return groups[a].talkMs < groups[b].talkMs; });
    for (size_t i : small) {
      double best = -2; size_t bj = i;
      for (size_t j = 0; j < groups.size(); j++)
        if (j != i && live(groups[j]) && groups[j].talkMs >= p.minVoiceMs) {
          double s = detail::cosine(groups[i].sum, groups[j].sum);
          if (s > best) { best = s; bj = j; }
        }
      if (bj != i && best >= p.fold) detail::join(groups[bj], groups[i]);
    }
  }

  std::map<int, int64_t> talk;
  for (const Cluster &c : clusters) talk[c.id] = c.talkMs;
  for (const Group &g : groups) {
    if (!live(g)) continue;
    int head = g.members[0];
    for (int m : g.members) if (talk[m] > talk[head]) head = m;
    for (int m : g.members) to[m] = head;
  }
  return to;
}

}  // namespace verbatim
