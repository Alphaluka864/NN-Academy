import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { knowledgeChunks, knowledgeDocuments } from '../../db/schema.ts';
import { CURRICULUM_LEVELS } from '../../data/curriculum.ts';
import { GLOSSARY_TERMS } from '../../engine/glossary.ts';
import { KnowledgeSourceReference } from './types.ts';

interface InMemoryDoc {
  id: string;
  slug: string;
  title: string;
  sourceType: 'curriculum_lesson' | 'glossary' | 'architecture_doc' | 'code_example' | 'research_ref';
  author: string;
  version: number;
  verificationStatus: 'VERIFIED' | 'REVIEW' | 'EXTERNAL';
  curriculumCategory: string;
  relatedConcepts: string[];
  accessLevel: 'PUBLIC' | 'AUTHENTICATED';
  contentSha256: string;
}

interface InMemoryChunk {
  id: string;
  documentId: string;
  chunkIndex: number;
  heading: string;
  content: string;
  tokenEstimate: number;
  relatedConcepts: string[];
  metadata: Record<string, unknown>;
  termFreq: Record<string, number>;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'are', 'was', 'for', 'with',
  'on', 'that', 'this', 'it', 'by', 'as', 'from', 'be', 'can', 'not', 'how', 'why',
  'what', 'when', 'where', 'which', 'into', 'at', 'if', 'then', 'than', 'its', 'your',
]);

export function tokenizeTechnicalText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_+\-*/=^]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function buildTermFreq(text: string): Record<string, number> {
  const tf: Record<string, number> = {};
  for (const tok of tokenizeTechnicalText(text)) {
    tf[tok] = (tf[tok] ?? 0) + 1;
  }
  return tf;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

interface BuiltKnowledgeDoc {
  slug: string;
  title: string;
  sourceType: InMemoryDoc['sourceType'];
  curriculumCategory: string;
  relatedConcepts: string[];
  accessLevel: 'PUBLIC' | 'AUTHENTICATED';
  verificationStatus: 'VERIFIED' | 'REVIEW' | 'EXTERNAL';
  chunks: Array<{
    heading: string;
    content: string;
    relatedConcepts: string[];
    metadata: Record<string, unknown>;
  }>;
}

function buildAcademyKnowledgeCorpus(): BuiltKnowledgeDoc[] {
  const docs: BuiltKnowledgeDoc[] = [];

  for (const level of CURRICULUM_LEVELS) {
    for (const lesson of level.lessons) {
      const symbolLines = lesson.symbols
        .map((s) => `- ${s.symbol} (${s.name}): ${s.meaning}${s.shapeOrUnit ? ` [${s.shapeOrUnit}]` : ''}`)
        .join('\n');
      const workedLines = [
        `Worked Example: ${lesson.workedExample.title}`,
        `Inputs: ${lesson.workedExample.inputs}`,
        ...lesson.workedExample.steps.map((st, idx) => `Step ${idx + 1}: ${st}`),
        `Output: ${lesson.workedExample.output}`,
        `Interpretation: ${lesson.workedExample.interpretation}`,
      ].join('\n');

      const failureLines = lesson.failureAnalysis
        .map(
          (f) =>
            `Failure Mode: ${f.mode}\nCause: ${f.cause}\nSymptom: ${f.symptom}\nRemedy: ${f.remedy}`
        )
        .join('\n\n');

      const relatedConcepts = [
        lesson.labId,
        ...level.topics.slice(0, 4).map((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      ];

      // Chunking preserves semantic boundaries (math + symbol defs stay together, code stays with comparison notes)
      docs.push({
        slug: `lesson:${lesson.id}`,
        title: `Level ${level.levelNumber} — ${lesson.title}`,
        sourceType: 'curriculum_lesson',
        curriculumCategory: level.id,
        relatedConcepts,
        accessLevel: 'PUBLIC',
        verificationStatus: 'VERIFIED',
        chunks: [
          {
            heading: `${lesson.title}: Problem, Mechanism & Mathematical Formulation`,
            content: [
              `Level ${level.levelNumber}: ${level.title}`,
              `Problem: ${lesson.realWorldProblem}`,
              `Concept: ${lesson.fundamentalConcept}`,
              `Why It Exists: ${lesson.whyItExists}`,
              `Internal Mechanism: ${lesson.internalMechanism}`,
              `Equation: ${lesson.equation}`,
              `Symbols:\n${symbolLines}`,
              workedLines,
            ].join('\n\n'),
            relatedConcepts,
            metadata: { levelNumber: level.levelNumber, lessonId: lesson.id, labId: lesson.labId },
          },
          {
            heading: `${lesson.title}: Python Implementation, Engineering & Failure Analysis`,
            content: [
              `Engineering Application: ${lesson.engineeringApplication}`,
              `Framework Comparison: ${lesson.frameworkComparisonNote}`,
              `Python Scratch Reference:\n${lesson.pythonScratchCode}`,
              `PyTorch Reference:\n${lesson.pythonFrameworkCode}`,
              `Common Mistakes:\n${lesson.commonMistakes.map((m) => `- ${m}`).join('\n')}`,
              `Failure Analysis:\n${failureLines}`,
            ].join('\n\n'),
            relatedConcepts,
            metadata: { levelNumber: level.levelNumber, lessonId: lesson.id, labId: lesson.labId },
          },
        ],
      });
    }
  }

  // Glossary concepts
  for (const term of GLOSSARY_TERMS) {
    docs.push({
      slug: `glossary:${term.id}`,
      title: `Glossary — ${term.term}${term.symbol ? ` (${term.symbol})` : ''}`,
      sourceType: 'glossary',
      curriculumCategory: 'glossary',
      relatedConcepts: [term.id, ...term.relatedLabs],
      accessLevel: 'PUBLIC',
      verificationStatus: 'VERIFIED',
      chunks: [
        {
          heading: `${term.term} (${term.mathNotation})`,
          content: [
            `Term: ${term.term}${term.symbol ? ` | Symbol: ${term.symbol}` : ''}`,
            `Beginner Explanation: ${term.beginnerExplanation}`,
            `Technical Definition: ${term.technicalDefinition}`,
            `Notation: ${term.mathNotation}`,
            `Analogy: ${term.analogy}`,
            `Numerical Example: ${term.visualExample}`,
          ].join('\n'),
          relatedConcepts: [term.id, ...term.relatedLabs],
          metadata: { termId: term.id, relatedLabs: term.relatedLabs },
        },
      ],
    });
  }

  // Approved engineering architecture docs (structured sections, avoiding splitting tables/headings)
  const docFiles: Array<{ file: string; slug: string; title: string; category: string }> = [
    {
      file: 'docs/SIMULATION_ENGINE_ARCHITECTURE.md',
      slug: 'arch:simulation-engine',
      title: 'Simulation Engine Architecture (Document 08)',
      category: 'simulation',
    },
    {
      file: 'docs/SECURITY_AND_VERIFICATION.md',
      slug: 'arch:security-verification',
      title: 'Security & Sandbox Execution Architecture',
      category: 'security',
    },
  ];

  for (const spec of docFiles) {
    const abs = path.resolve(process.cwd(), spec.file);
    if (!fs.existsSync(abs)) continue;
    const raw = fs.readFileSync(abs, 'utf8');
    const sections = raw
      .split(/\n(?=##?\s)/g)
      .map((s) => s.trim())
      .filter((s) => s.length > 40)
      .slice(0, 10);
    if (sections.length === 0) continue;

    docs.push({
      slug: spec.slug,
      title: spec.title,
      sourceType: 'architecture_doc',
      curriculumCategory: spec.category,
      relatedConcepts: [spec.category, 'architecture'],
      accessLevel: 'PUBLIC',
      verificationStatus: 'VERIFIED',
      chunks: sections.map((sec, idx) => {
        const firstLine = sec.split('\n')[0]?.replace(/^#+\s*/, '').trim() || `Section ${idx + 1}`;
        return {
          heading: firstLine.slice(0, 220),
          content: sec.slice(0, 2400),
          relatedConcepts: [spec.category],
          metadata: { sourceFile: spec.file, sectionIndex: idx },
        };
      }),
    });
  }

  return docs;
}

class AcademyKnowledgeBase {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private docsById = new Map<string, InMemoryDoc>();
  private docsBySlug = new Map<string, InMemoryDoc>();
  private chunks: InMemoryChunk[] = [];
  private avgChunkTokens = 120;

  async ensureIndexed(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = this.ingestAcademyCorpus()
        .then(() => undefined)
        .finally(() => {
          this.initPromise = null;
        });
    }
    await this.initPromise;
  }

  async ingestAcademyCorpus(): Promise<{ documentsCount: number; chunksCount: number }> {
    const corpus = buildAcademyKnowledgeCorpus();
    const loadedDocs = new Map<string, InMemoryDoc>();
    const loadedBySlug = new Map<string, InMemoryDoc>();
    const loadedChunks: InMemoryChunk[] = [];

    if (isDatabaseConfigured()) {
      const existingDocs = await db.select().from(knowledgeDocuments);
      const existingBySlug = new Map(existingDocs.map((d) => [d.slug, d]));

      for (const spec of corpus) {
        const fullText = spec.chunks.map((c) => `${c.heading}\n${c.content}`).join('\n---\n');
        const contentHash = sha256(fullText);
        const existing = existingBySlug.get(spec.slug);

        let docId: string;
        let version: number;

        if (!existing) {
          const [inserted] = await db
            .insert(knowledgeDocuments)
            .values({
              slug: spec.slug,
              title: spec.title,
              sourceType: spec.sourceType,
              author: 'Neural Network Engineering Academy',
              version: 1,
              verificationStatus: spec.verificationStatus,
              curriculumCategory: spec.curriculumCategory,
              relatedConceptsJson: spec.relatedConcepts,
              accessLevel: spec.accessLevel,
              contentSha256: contentHash,
            })
            .returning();
          docId = inserted.id;
          version = inserted.version;

          for (let i = 0; i < spec.chunks.length; i += 1) {
            const c = spec.chunks[i];
            const tf = buildTermFreq(`${spec.title} ${c.heading} ${c.content}`);
            const tokEst = estimateTokens(c.content);
            const [chunkRow] = await db
              .insert(knowledgeChunks)
              .values({
                documentId: docId,
                chunkIndex: i,
                heading: c.heading,
                content: c.content,
                tokenEstimate: tokEst,
                relatedConceptsJson: c.relatedConcepts,
                metadataJson: c.metadata,
                termFreqJson: tf,
              })
              .returning();
            loadedChunks.push({
              id: chunkRow.id,
              documentId: docId,
              chunkIndex: i,
              heading: c.heading,
              content: c.content,
              tokenEstimate: tokEst,
              relatedConcepts: c.relatedConcepts,
              metadata: c.metadata,
              termFreq: tf,
            });
          }
        } else if (existing.contentSha256 !== contentHash) {
          version = existing.version + 1;
          docId = existing.id;
          await db
            .update(knowledgeDocuments)
            .set({
              title: spec.title,
              version,
              curriculumCategory: spec.curriculumCategory,
              relatedConceptsJson: spec.relatedConcepts,
              contentSha256: contentHash,
              updatedAt: new Date(),
            })
            .where(eq(knowledgeDocuments.id, docId));
          await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, docId));
          for (let i = 0; i < spec.chunks.length; i += 1) {
            const c = spec.chunks[i];
            const tf = buildTermFreq(`${spec.title} ${c.heading} ${c.content}`);
            const tokEst = estimateTokens(c.content);
            const [chunkRow] = await db
              .insert(knowledgeChunks)
              .values({
                documentId: docId,
                chunkIndex: i,
                heading: c.heading,
                content: c.content,
                tokenEstimate: tokEst,
                relatedConceptsJson: c.relatedConcepts,
                metadataJson: c.metadata,
                termFreqJson: tf,
              })
              .returning();
            loadedChunks.push({
              id: chunkRow.id,
              documentId: docId,
              chunkIndex: i,
              heading: c.heading,
              content: c.content,
              tokenEstimate: tokEst,
              relatedConcepts: c.relatedConcepts,
              metadata: c.metadata,
              termFreq: tf,
            });
          }
        } else {
          docId = existing.id;
          version = existing.version;
          const existingChunks = await db
            .select()
            .from(knowledgeChunks)
            .where(eq(knowledgeChunks.documentId, docId));
          for (const c of existingChunks) {
            loadedChunks.push({
              id: c.id,
              documentId: c.documentId,
              chunkIndex: c.chunkIndex,
              heading: c.heading,
              content: c.content,
              tokenEstimate: c.tokenEstimate,
              relatedConcepts: c.relatedConceptsJson,
              metadata: c.metadataJson,
              termFreq: c.termFreqJson,
            });
          }
        }

        const docObj: InMemoryDoc = {
          id: docId,
          slug: spec.slug,
          title: spec.title,
          sourceType: spec.sourceType,
          author: 'Neural Network Engineering Academy',
          version,
          verificationStatus: spec.verificationStatus,
          curriculumCategory: spec.curriculumCategory,
          relatedConcepts: spec.relatedConcepts,
          accessLevel: spec.accessLevel,
          contentSha256: contentHash,
        };
        loadedDocs.set(docId, docObj);
        loadedBySlug.set(spec.slug, docObj);
      }
    } else {
      for (const spec of corpus) {
        const fullText = spec.chunks.map((c) => `${c.heading}\n${c.content}`).join('\n---\n');
        const contentHash = sha256(fullText);
        const docId = `kdoc_${sha256(spec.slug).slice(0, 12)}`;
        const docObj: InMemoryDoc = {
          id: docId,
          slug: spec.slug,
          title: spec.title,
          sourceType: spec.sourceType,
          author: 'Neural Network Engineering Academy',
          version: 1,
          verificationStatus: spec.verificationStatus,
          curriculumCategory: spec.curriculumCategory,
          relatedConcepts: spec.relatedConcepts,
          accessLevel: spec.accessLevel,
          contentSha256: contentHash,
        };
        loadedDocs.set(docId, docObj);
        loadedBySlug.set(spec.slug, docObj);
        spec.chunks.forEach((c, idx) => {
          const tf = buildTermFreq(`${spec.title} ${c.heading} ${c.content}`);
          loadedChunks.push({
            id: `${docId}_c${idx}`,
            documentId: docId,
            chunkIndex: idx,
            heading: c.heading,
            content: c.content,
            tokenEstimate: estimateTokens(c.content),
            relatedConcepts: c.relatedConcepts,
            metadata: c.metadata,
            termFreq: tf,
          });
        });
      }
    }

    this.docsById = loadedDocs;
    this.docsBySlug = loadedBySlug;
    this.chunks = loadedChunks;
    const totalTokens = loadedChunks.reduce((acc, c) => acc + c.tokenEstimate, 0);
    this.avgChunkTokens = loadedChunks.length > 0 ? totalTokens / loadedChunks.length : 120;
    this.initialized = true;

    return { documentsCount: loadedDocs.size, chunksCount: loadedChunks.length };
  }

  async search(params: {
    query: string;
    authenticated: boolean;
    preferredLessonId?: string | null;
    preferredLabId?: string | null;
    topK?: number;
  }): Promise<KnowledgeSourceReference[]> {
    await this.ensureIndexed();
    const topK = Math.max(1, Math.min(10, params.topK ?? 4));
    const queryTokens = tokenizeTechnicalText(params.query);
    if (queryTokens.length === 0) return [];

    // Compute inverse document frequency across accessible chunks
    const accessibleChunks = this.chunks.filter((chunk) => {
      const doc = this.docsById.get(chunk.documentId);
      if (!doc) return false;
      if (doc.accessLevel === 'AUTHENTICATED' && !params.authenticated) return false;
      return true;
    });

    const nDocs = Math.max(1, accessibleChunks.length);
    const df = new Map<string, number>();
    for (const qt of new Set(queryTokens)) {
      let count = 0;
      for (const ch of accessibleChunks) {
        if ((ch.termFreq[qt] ?? 0) > 0) count += 1;
      }
      df.set(qt, count);
    }

    const k1 = 1.4;
    const b = 0.75;
    const scored: Array<{ chunk: InMemoryChunk; doc: InMemoryDoc; score: number }> = [];

    for (const chunk of accessibleChunks) {
      const doc = this.docsById.get(chunk.documentId);
      if (!doc) continue;

      let bm25 = 0;
      const docLen = Math.max(1, chunk.tokenEstimate);
      for (const qt of queryTokens) {
        const tf = chunk.termFreq[qt] ?? 0;
        if (tf === 0) continue;
        const nq = df.get(qt) ?? 0;
        const idf = Math.log(1 + (nDocs - nq + 0.5) / (nq + 0.5));
        const num = tf * (k1 + 1);
        const den = tf + k1 * (1 - b + b * (docLen / this.avgChunkTokens));
        bm25 += idf * (num / den);
      }

      if (bm25 <= 0) continue;

      // Boost matching active lesson / lab context, concept metadata, and title/heading matches
      const titleHeadingTokens = new Set(tokenizeTechnicalText(`${doc.title} ${chunk.heading}`));
      const titleMatchCount = queryTokens.filter((qt) => titleHeadingTokens.has(qt)).length;
      if (titleMatchCount > 0) {
        bm25 *= 1 + Math.min(0.6, titleMatchCount * 0.18);
      }
      if (params.preferredLessonId && doc.slug === `lesson:${params.preferredLessonId}`) {
        bm25 *= 1.35;
      }
      if (
        params.preferredLabId &&
        (chunk.relatedConcepts.includes(params.preferredLabId) ||
          doc.relatedConcepts.includes(params.preferredLabId))
      ) {
        bm25 *= 1.2;
      }
      if (doc.verificationStatus === 'VERIFIED') {
        bm25 *= 1.05;
      }

      scored.push({ chunk, doc, score: bm25 });
    }

    scored.sort((a, bScore) => bScore.score - a.score);

    // Deduplicate by document slug (keep highest-scoring chunk per document)
    const seenSlugs = new Set<string>();
    const uniqueDocs: Array<{ chunk: InMemoryChunk; doc: InMemoryDoc; score: number }> = [];
    for (const entry of scored) {
      if (seenSlugs.has(entry.doc.slug)) continue;
      seenSlugs.add(entry.doc.slug);
      uniqueDocs.push(entry);
      if (uniqueDocs.length >= topK) break;
    }

    return uniqueDocs.map((entry) => ({
      documentId: entry.doc.id,
      slug: entry.doc.slug,
      title: entry.doc.title,
      sourceType: entry.doc.sourceType,
      version: entry.doc.version,
      verificationStatus: entry.doc.verificationStatus,
      chunkIndex: entry.chunk.chunkIndex,
      heading: entry.chunk.heading,
      excerpt: entry.chunk.content.slice(0, 460),
      relevanceScore: Number(entry.score.toFixed(4)),
    }));
  }

  getStats() {
    return {
      initialized: this.initialized,
      documentsCount: this.docsById.size,
      chunksCount: this.chunks.length,
    };
  }
}

export const knowledgeBase = new AcademyKnowledgeBase();

export interface RetrievalBenchmarkResult {
  k: number;
  caseCount: number;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  sourceCoverage: number;
  cases: Array<{
    id: string;
    query: string;
    expectedSlugs: string[];
    retrievedSlugs: string[];
    precision: number;
    recall: number;
    reciprocalRank: number;
  }>;
}

const RETRIEVAL_EVAL_DATASET: Array<{
  id: string;
  query: string;
  expectedSlugs: string[];
}> = [
  {
    id: 'ret-backprop-chain',
    query: 'How does backpropagation apply the chain rule and delta sensitivity across weights?',
    expectedSlugs: ['lesson:l7-backprop', 'glossary:backpropagation', 'glossary:chain-rule'],
  },
  {
    id: 'ret-vanishing-sigmoid',
    query: 'Why do vanishing gradients happen with sigmoid activation functions in deep networks?',
    expectedSlugs: ['lesson:l4-activations', 'glossary:vanishing-gradient'],
  },
  {
    id: 'ret-learning-rate-overshoot',
    query: 'What happens when the learning rate eta is too large during gradient descent optimization?',
    expectedSlugs: ['glossary:learning-rate', 'lesson:l8-optimizers'],
  },
  {
    id: 'ret-loss-bce-vs-mse',
    query: 'Difference between binary cross entropy BCE and MSE loss function for confident mistakes',
    expectedSlugs: ['glossary:loss', 'lesson:l6-losses'],
  },
  {
    id: 'ret-neuron-bias-threshold',
    query: 'How does bias b shift the decision threshold w^T x + b = 0 in an artificial neuron?',
    expectedSlugs: ['lesson:l2-neuron', 'glossary:bias'],
  },
  {
    id: 'ret-sandbox-isolation',
    query: 'How does Python execution sandbox isolation and non-root execution enforce security?',
    expectedSlugs: ['arch:security-verification'],
  },
];

export async function evaluateRetrievalQuality(k = 4): Promise<RetrievalBenchmarkResult> {
  await knowledgeBase.ensureIndexed();
  const cases: RetrievalBenchmarkResult['cases'] = [];

  for (const item of RETRIEVAL_EVAL_DATASET) {
    const refs = await knowledgeBase.search({
      query: item.query,
      authenticated: true,
      topK: k,
    });
    const retrievedSlugs = refs.map((r) => r.slug);
    const hits = item.expectedSlugs.filter((exp) => retrievedSlugs.includes(exp)).length;
    const precision = retrievedSlugs.length > 0 ? hits / retrievedSlugs.length : 0;
    const recall = item.expectedSlugs.length > 0 ? hits / item.expectedSlugs.length : 0;

    let rr = 0;
    for (let idx = 0; idx < retrievedSlugs.length; idx += 1) {
      if (item.expectedSlugs.includes(retrievedSlugs[idx])) {
        rr = 1 / (idx + 1);
        break;
      }
    }

    cases.push({
      id: item.id,
      query: item.query,
      expectedSlugs: item.expectedSlugs,
      retrievedSlugs,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      reciprocalRank: Number(rr.toFixed(4)),
    });
  }

  const count = cases.length;
  const mean = (vals: number[]) =>
    count > 0 ? Number((vals.reduce((a, b) => a + b, 0) / count).toFixed(4)) : 0;

  return {
    k,
    caseCount: count,
    precisionAtK: mean(cases.map((c) => c.precision)),
    recallAtK: mean(cases.map((c) => c.recall)),
    mrr: mean(cases.map((c) => c.reciprocalRank)),
    sourceCoverage: mean(cases.map((c) => (c.recall > 0 ? 1 : 0))),
    cases,
  };
}
