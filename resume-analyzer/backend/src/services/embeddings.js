import { pipeline } from '@xenova/transformers';

class EmbeddingService {
  constructor() {
    this.extractor = null;
    this.modelName = 'Xenova/all-MiniLM-L6-v2';
    this.isLoading = false;
  }

  async getExtractor() {
    if (this.extractor) return this.extractor;
    if (this.isLoading) {
      // Wait if another request is currently initializing
      while (this.isLoading) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (this.extractor) return this.extractor;
    }

    this.isLoading = true;
    try {
      console.log(`[Embeddings] Loading model ${this.modelName} (quantized)...`);
      this.extractor = await pipeline('feature-extraction', this.modelName, {
        quantized: true,
      });
      console.log(`[Embeddings] Model ${this.modelName} loaded successfully!`);
    } catch (err) {
      console.error('[Embeddings] Failed to load embedding model:', err);
      throw err;
    } finally {
      this.isLoading = false;
    }

    return this.extractor;
  }

  /**
   * Generates a normalized 384-dimensional embedding vector for a given text string.
   */
  async generateEmbedding(text) {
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
    split(text.replace(/\s+/g, ' ').trim());
    if (!chunks.length || chunks.length > 32) throw Error('Unsupported semantic input length');

    // Run serially per document to bound memory on small instances.
    const vector = new Float64Array(384);
    for (const { part, weight } of chunks) {
      const { data } = await extractor(part, { pooling: 'mean', normalize: true });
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
