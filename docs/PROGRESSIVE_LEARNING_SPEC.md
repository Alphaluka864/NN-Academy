# Document 04: Progressive Learning Experience & Laboratory Design Specification
**Project:** Neural Network Engineering Academy  
**Status:** Implemented & Verified Against Document 04 Baseline (`src/engine/progressiveLab.ts`, `src/engine/glossary.ts`, `src/components/GlossaryModal.tsx`, `src/components/labs/ProgressiveLabComponents.tsx`, `src/components/LaboratoriesHub.tsx`)  
**Document Order:** Followed by `ARCHITECTURE.md` (Document 05), `API_SPECIFICATION.md` (Document 06), and `SECURITY_AND_VERIFICATION.md` (Document 07)

---

## 1. Purpose & Learning Design Principles
Every laboratory in the Neural Network Engineering Academy accommodates beginners through advanced researchers without diluting mathematical precision, implementing:
1. **Context Before Terminology:** Motivates the real engineering problem before introducing symbols or formal definitions.
2. **Mechanism Before Abstraction:** Explains internal computational steps sequentially before introducing matrix/algebraic abstractions.
3. **Prediction Before Execution (`FR-026`):** Learners enter numerical predictions before running guided calculations, recording Predicted, Actual, Signed Delta, and Reasoning Explanations separately.
4. **Actual Computation Over Decorative Animation:** All visuals, metrics, and deltas compute dynamically from pure TypeScript engines or isolated server Python workers.
5. **Progressive Complexity & Reorderable Panels (`FR-038`):** Learners can expand, collapse, reorder (`Move Up` / `Move Down`), and adjust typography scale (`Standard` / `Large Reading Type`).
6. **Competence Over Completion:** Progression tracks verifiable evidence—including distinguishing **Independent** vs **Assisted** wins (`FR-037`).

## 2. Four Progressive Laboratory Modes
Every laboratory exposes a single unified workspace that adapts panel emphasis across four modes:
- **Mode 1 · Learn** (`learn`): Context, mechanism steps, terminology, symbol breakdowns, and live simulator (`Learning + Experiment`).
- **Mode 2 · Guided Experiment** (`guided`): Single-variable experimentation, prediction-before-execution, reassessment instances, 5-level hints, inspection, and notebook (`Learning + Experiment + Inspection + Notebook`).
- **Mode 3 · Engineering** (`engineering`): Interactive simulator, complexity inspection, isolated Python/PyTorch execution, and L5 debugging challenges (`Experiment + Inspection + Execution`).
- **Mode 4 · Research** (`research`): Hypothesis testing, immutable experiment run logs, side-by-side run comparison, limitations, and Markdown/JSON export (`Experiment + Inspection + Execution + Notebook`).

## 3. Laboratory Interface Architecture (Six Functional Areas)
`LaboratoriesHub.tsx` implements all six Document 04 areas:
1. **Laboratory Header:** Lab name, group, active mode, competence level (`L1–L7`), verified milestone counter, notebook save status, typography accessibility toggle, orientation trigger, glossary, and quick search.
2. **Learning Panel (`LearningAndGuidedPanel`):** Problem context, numbered internal mechanism, symbol-by-symbol equation breakdown, hover/click terminology, prediction-before-execution check, reassessment generator, 5-level progressive hint ladder, and context-aware learning coach.
3. **Experiment Panel (`LabRouter`):** Real-time interactive simulation specific to the selected lab (`neuron` through `research-lab`).
4. **Inspection Panel (`InspectionPanel`):** Real-time `PerformanceMetricsDashboard` (parameters, FLOPs, activation memory) plus intermediate tensor state & selected component telemetry.
5. **Execution Panel (`ExecutionAndChallengePanel`):** Preconfigured server Python 3.11 worker (`POST /api/python/execute`), worker capabilities probe, resource cap transparency (`6s CPU · 256MB RAM`), starter NumPy/PyTorch/buggy scripts, categorized error translator, and code snapshot restoration.
6. **Laboratory Notebook (`NotebookPanel`):** Full 13-section scientific notebook, auto-tracked parameter changes, immutable `LabExperimentRun` records, side-by-side run comparison (`compareExperimentRuns`), and Markdown/JSON export.

## 4. Ten-Point Laboratory Onboarding (`LabOrientationCard`)
Dismissible and repeatable onboarding explaining: (1) lab goal, (2) problem investigated, (3) build target, (4) where explanations appear, (5) visible components & controls, (6) execution behavior, (7) computational inspection, (8) 5-level hint progression, (9) notebook auto-saving, and (10) experiment reset & key discovery.

## 5. Contextual Terminology & Symbol-by-Symbol Equation Breakdowns
- `GLOSSARY_TERMS` + `enrichGlossaryTerm` provide **Beginner Explanation**, **Why It Matters**, **Intuition Analogy** (marked intuition-only), **Mathematical Notation**, **How It Operates / Numerical Example**, **Prerequisites**, **Related Concepts**, and **Technical Definition**.
- Every guided experiment decomposes equations into individual symbol roles, operations, assumptions, and interpretations (`EquationSymbolSpec`).

## 6. Guided Experiment Engine, Algorithmic Reassessment & 5-Level Hints
- **Predict → Execute → Compare (`evaluatePredictionBeforeExecution`):** Computes exact expected values via `runGuidedExperimentCalculation`, signed delta, tolerance check, and mechanistic explanation.
- **Reassessment (`generateReassessmentInstance`):** Produces deterministic fresh parameter configurations on retry so learners prove reasoning rather than memorization.
- **Five Progressive Assistance Levels (`normalizeFiveTierHints`):**
  1. Conceptual direction
  2. Next step
  3. Guided reasoning
  4. Similar worked example
  5. Full explanation & solution
- **Assistance Accounting (`LabAssistanceStats`):** Records hints used, max tier revealed, attempts, and independent vs. assisted wins.

## 7. Categorized Error Recovery & Reproducibility
`translateExecutionError` classifies errors across Document 04 categories (`Conceptual Error`, `Syntax Error`, `Runtime Error`, `Shape Mismatch`, `Numerical Instability`, `Resource Limitation`, `Sandbox Security Restriction`, `Infrastructure Failure`) and explicitly distinguishes learner implementation issues from execution environment limits while preserving editor code and notebooks.

## 8. Seven Competence Levels & Adaptive Dependency Graph
Tracks L1 Foundation (`Explain`) → L2 Exploration (`Observe`) → L3 Application (`Apply`) → L4 Implementation (`Build`) → L5 Debugging (`Diagnose`) → L6 Optimization (`Optimize`) → L7 Research (`Discover`) per laboratory, paired with `computeAdaptiveRecommendations` for prerequisite lesson gap detection.

## 9. Contextual Learning Coach
`buildContextualAssistantReply` adapts tone and rigor to the active mode (`learn`, `guided`, `engineering`, `research`), explicitly distinguishing verified computed state, established principles, and hypotheses, with optional remote enrichment via `/api/assistant`.

## 10. Functional & Nonfunctional Traceability (`FR-021`..`FR-040`, `NFR-LE-001`..`NFR-LE-010`)
- All requirements FR-021 through FR-040 (4 modes, 10-point orientation, contextual terminology, symbol breakdowns, guided experiments, prediction-before-execution, 5-level hints, 7 difficulty levels, 13-field notebook, run comparison, reassessment, adaptive recommendations, hybrid coach, glossary/search, failure recovery, independent/assisted tracking, panel reorder & large text accessibility) are implemented and tested.

## 11. Separation of Environments & Transparency Contract
Guided simulations label `BROWSER JS SIMULATION`; theoretical complexity cards label `THEORETICAL ESTIMATE`; server script runs probe `/api/python/capabilities` and label `SERVER PYTHON WORKER`.

## 12. Verification Requirements
Verified automatically via `npm run build`, `npm run lint` (`tsc --noEmit`), and `npx tsx --test tests/academy.test.ts`.
