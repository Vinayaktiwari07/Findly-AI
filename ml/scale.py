"""Synthetic vector index microbenchmark, separate from actual retrieval accuracy and API load."""

import json, time, os, platform
import faiss
import numpy as np
from server.rank import BASE


def run(n=10000, queries=120):
    rng = np.random.default_rng(422)
    faiss.omp_set_num_threads(1)

    def unit(a):
        return (a / np.linalg.norm(a, axis=1, keepdims=True)).astype("float32")

    data = unit(rng.standard_normal((n, 512), dtype=np.float32))
    q = unit(
        0.5 * data[:queries]
        + 0.03 * rng.standard_normal((queries, 512), dtype=np.float32)
    )
    exact = faiss.IndexFlatIP(512)
    exact.add(data)
    base = exact.search(q, 10)[1]
    index = faiss.IndexHNSWFlat(512, 24, faiss.METRIC_INNER_PRODUCT)
    index.hnsw.efSearch = 96
    start = time.perf_counter()
    index.add(data)
    secs = time.perf_counter() - start
    samples = []
    hits = []
    for i, vec in enumerate(q):
        start = time.perf_counter()
        matches = index.search(vec[None, :], 150)[1][0]
        samples.append(1000 * (time.perf_counter() - start))
        hits.append(len(set(matches[:10]) & set(base[i])) / 10)
    res = dict(
        seed=422,
        gallery=n,
        dimensions=512,
        queries=queries,
        threads=1,
        build_seconds=round(secs, 3),
        p50_ms=round(float(np.median(samples)), 3),
        p95_ms=round(float(np.percentile(samples, 95)), 3),
        mean_top10_overlap=round(float(np.mean(hits)), 4),
        comments="Synthetic vectors. HNSW requests 150 hits. Timings exclude model loading, image encoding, database, service, serialization and reranking.",
    )
    (BASE / "docs/scale.json").write_text(json.dumps(res, indent=2))
    print(res)


if __name__ == "__main__":
    run()
