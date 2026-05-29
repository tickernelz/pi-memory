import type { EmbeddingConfig } from "./types.js";

// Lazy-loaded transformers pipeline. We avoid importing at module load so the
// (potentially heavy) ONNX runtime + model download don't happen at extension
// boot, only on first use.
type FeatureExtractor = (
  text: string | string[],
  options?: { pooling?: "mean" | "cls" | "none"; normalize?: boolean }
) => Promise<{ data: Float32Array | number[]; dims: number[] }>;

export type EmbeddingProgressEvent = {
  status: string;
  name?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
};

export type EmbeddingProgressListener = (event: EmbeddingProgressEvent) => void;

export class EmbeddingService {
  private config: EmbeddingConfig;
  private pipelinePromise: Promise<FeatureExtractor> | null = null;
  private dim: number | null = null;
  private listeners: Set<EmbeddingProgressListener> = new Set();

  constructor(config: EmbeddingConfig) {
    this.config = config;
  }

  onProgress(listener: EmbeddingProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: EmbeddingProgressEvent): void {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
        // Swallow listener errors so they can't break embedding flow
      }
    }
  }

  private async loadPipeline(): Promise<FeatureExtractor> {
    if (!this.pipelinePromise) {
      this.pipelinePromise = (async () => {
        // Dynamic import: keeps cold start light and lets us tolerate the
        // dep being missing until first embedding call.
        const transformers = (await import("@huggingface/transformers")) as unknown as {
          pipeline: (
            task: string,
            model: string,
            options?: {
              cache_dir?: string | null;
              progress_callback?: (e: EmbeddingProgressEvent) => void;
            }
          ) => Promise<FeatureExtractor>;
          env?: {
            cacheDir?: string;
            allowLocalModels?: boolean;
            allowRemoteModels?: boolean;
          };
        };

        if (transformers.env && this.config.cacheDir) {
          transformers.env.cacheDir = this.config.cacheDir;
        }

        const extractor = await transformers.pipeline("feature-extraction", this.config.model, {
          cache_dir: this.config.cacheDir ?? undefined,
          progress_callback: (e) => this.emit(e),
        });
        return extractor;
      })();
    }
    return this.pipelinePromise;
  }

  async embed(text: string): Promise<number[]> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error("Cannot embed empty text");
    }
    const extractor = await this.loadPipeline();
    const output = await extractor(trimmed, { pooling: "mean", normalize: true });
    const arr = Array.from(output.data as Float32Array);
    if (this.dim === null) this.dim = arr.length;
    return arr;
  }

  async embedMany(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (const t of texts) {
      results.push(await this.embed(t));
    }
    return results;
  }

  dimension(): number | null {
    return this.dim;
  }

  static cosine(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      const av = a[i];
      const bv = b[i];
      dot += av * bv;
      na += av * av;
      nb += bv * bv;
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    if (denom === 0) return 0;
    return dot / denom;
  }
}
