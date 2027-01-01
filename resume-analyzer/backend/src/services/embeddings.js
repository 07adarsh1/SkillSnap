import { pipeline } from '@xenova/transformers';

class EmbeddingService {
  constructor() {
    this.extractor = null;
    this.modelName = 'Xenova/all-MiniLM-L6-v2';
    this.loading = null;
  }

  async getExtractor() {
    if (this.extractor) return this.extractor;
    if (!this.loading) {
      this.loading = pipeline('feature-extraction', this.modelName, { quantized: true })
        .then(model => { this.extractor = model; return model; })
        .finally(() => { this.loading = null; });
    }
    return this.loading;
  }

  /**
   * Generates a normalized 384-dimensional embedding vector for a given text string.
   */
  async generateEmbedding(text, cache = new Map()) {
    const key = 'document:' + text;
    if (!cache.has(key)) cache.set(key, this.embedDocument(text, cache));
    return cache.get(key);
  }

  async embedDocument(text, cache) {
    if (!text || typeof text !== 'string' || !text.trim()) {
      return new Array(384).fill(0);
    }

    // Never silently grade only the beginning of an oversized document.
    if (text.length > 96000) throw Error('Document exceeds semantic analysis limit');
    const extractor = await this.getExtractor();
    const chunks = [];
    function split(part) {
      const weight = extractor.tokenizer.encode(part, null, { add_special_tokens: false }).length;
      if (!weight) return;
      if (weight <= 240) {
        chunks.push({ part, weight });
        return;
      }
      const middle = Math.floor(part.length / 2);
      const space = part.lastIndexOf(' ', middle);
      const cut = space > middle / 2 ? space : middle;
      split(part.slice(0, cut).trim());
      split(part.slice(cut).trim());
    }
    // Stable boundaries let an appended bullet reuse the unchanged prefix.
    const words = text.trim().split(/\s+/);
    for (let i = 0; i < words.length; i += 160) {
      split(words.slice(i, i + 160).join(' '));
      if (chunks.length > 32) throw Error('Unsupported semantic input length');
    }
    if (!chunks.length || chunks.length > 32) throw Error('Unsupported semantic input length');

    // Run serially per document to bound memory on small instances.
    const vector = new Float64Array(384);
    for (const { part, weight } of chunks) {
      const key = 'chunk:' + part;
      if (!cache.has(key)) cache.set(key, extractor(part, { pooling: 'mean', normalize: true }));
      const { data } = await cache.get(key);
      if (data.length !== vector.length) throw Error('Unexpected embedding size');
      for (let i = 0; i < vector.length; i++) vector[i] += data[i] * weight;
    }
    const norm = Math.hypot(...vector);
    if (!norm || !Number.isFinite(norm)) throw Error('Invalid document embedding');
    return Array.from(vector, value => value / norm);
  }

  /**
   * Computes the cosine similarity between two vector arrays.
   * Returns a score between 0.0 and 1.0 (or -1.0 to 1.0).
   */
  cosineSimilarity(vecA, vecB) {
    if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) {
      return 0;
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }

    const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
    if (magnitude === 0) return 0;

    const similarity = dotProduct / magnitude;
    // Bound between 0 and 1 for positive score percentage representation
    return Math.max(0, Math.min(1, similarity));
  }
}

export const embeddingService = new EmbeddingService();
