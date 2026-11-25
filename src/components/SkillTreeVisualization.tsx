import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { CURRICULUM_LEVELS, ALL_LESSONS } from '../data/curriculum';
import { AcademyProgressState, LabId, LessonData } from '../types/academy';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FlaskConical,
  Lock,
  Maximize2,
  RotateCcw,
  Sparkles,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface SkillTreeVisualizationProps {
  progress: AcademyProgressState;
  onOpenLesson: (lessonId: string) => void;
  onOpenLab: (labId: LabId) => void;
}

type SkillStatus = 'mastered' | 'in-progress' | 'unlocked' | 'locked';
type TreeLayoutMode = 'tiered' | 'linear';
type StatusFilter = 'all' | 'unlocked' | 'mastered' | 'locked';

interface SkillNodeDatum {
  id: string;
  lesson: LessonData;
  levelNumber: number;
  levelTitle: string;
  prerequisiteLevelNumbers: number[];
  prerequisiteLessonIds: string[];
  dependentLessonIds: string[];
  tone: 'sand' | 'teal' | 'orange' | 'violet' | 'green';
  toneHex: string;
  status: SkillStatus;
  practicalPassed: boolean;
  quizScore: number | null;
  viewed: boolean;
  children?: SkillNodeDatum[];
}

interface PositionedNode {
  data: SkillNodeDatum;
  x: number;
  y: number;
}

interface PositionedEdge {
  id: string;
  sourceId: string;
  targetId: string;
  pathD: string;
  unlocked: boolean;
  masteredEdge: boolean;
}

function getToneForLevel(levelNumber: number): {
  tone: SkillNodeDatum['tone'];
  hex: string;
  label: string;
} {
  if (levelNumber <= 1) return { tone: 'sand', hex: '#d5b07a', label: 'Foundations' };
  if (levelNumber <= 5) return { tone: 'teal', hex: '#2a9d8f', label: 'Neural Computation' };
  if (levelNumber <= 10) return { tone: 'orange', hex: '#e8834d', label: 'Optimization & Failure' };
  if (levelNumber === 11) return { tone: 'violet', hex: '#7c63d0', label: 'Architectures' };
  return { tone: 'green', hex: '#3fa456', label: 'Systems, MLOps & Research' };
}

function buildTieredBridgePath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  nodeWidth: number
): string {
  const startX = sx + nodeWidth / 2;
  const startY = sy;
  const endX = tx - nodeWidth / 2;
  const endY = ty;
  const midY = (startY + endY) / 2;
  const path = d3.path();
  path.moveTo(startX, startY);
  path.bezierCurveTo(startX + 42, startY, startX + 42, midY, (startX + endX) / 2, midY);
  path.bezierCurveTo(endX - 42, midY, endX - 42, endY, endX, endY);
  return path.toString();
}

export const SkillTreeVisualization: React.FC<SkillTreeVisualizationProps> = ({
  progress,
  onOpenLesson,
  onOpenLab,
}) => {
  const [layoutMode, setLayoutMode] = useState<TreeLayoutMode>('tiered');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedSkillId, setSelectedSkillId] = useState<string>(() => {
    const firstActive = ALL_LESSONS.find((l) => !progress.lessons[l.id]?.mastered);
    return firstActive?.id ?? ALL_LESSONS[0].id;
  });
  const [hoveredSkillId, setHoveredSkillId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomLayerRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  // Build full skill dependency graph + live mastery/unlock state
  const { nodeMap, rootHierarchy } = useMemo(() => {
    const levelLessonsByNum = new Map<number, LessonData[]>();
    const levelTitleByNum = new Map<number, string>();
    const levelPrereqsByNum = new Map<number, number[]>();

    for (const lvl of CURRICULUM_LEVELS) {
      levelLessonsByNum.set(lvl.levelNumber, lvl.lessons);
      levelTitleByNum.set(lvl.levelNumber, lvl.title.replace(/^Level \d+:\s*/, ''));
      levelPrereqsByNum.set(lvl.levelNumber, lvl.prerequisites);
    }

    const map = new Map<string, SkillNodeDatum>();

    for (const lesson of ALL_LESSONS) {
      const prereqLvls = levelPrereqsByNum.get(lesson.levelNumber) ?? [];
      const prereqLessonIds = prereqLvls.flatMap((pNum) =>
        (levelLessonsByNum.get(pNum) ?? []).map((pl) => pl.id)
      );

      const allPrereqsMastered = prereqLessonIds.every(
        (pid) => Boolean(progress.lessons[pid]?.mastered)
      );

      const lp = progress.lessons[lesson.id];
      const status: SkillStatus = lp?.mastered
        ? 'mastered'
        : !allPrereqsMastered
          ? 'locked'
          : lp?.viewed || lp?.practicalPassed || lp?.quizScore !== null
            ? 'in-progress'
            : 'unlocked';

      const toneMeta = getToneForLevel(lesson.levelNumber);

      map.set(lesson.id, {
        id: lesson.id,
        lesson,
        levelNumber: lesson.levelNumber,
        levelTitle: levelTitleByNum.get(lesson.levelNumber) ?? `Level ${lesson.levelNumber}`,
        prerequisiteLevelNumbers: prereqLvls,
        prerequisiteLessonIds: prereqLessonIds,
        dependentLessonIds: [],
        tone: toneMeta.tone,
        toneHex: toneMeta.hex,
        status,
        practicalPassed: Boolean(lp?.practicalPassed),
        quizScore: lp?.quizScore ?? null,
        viewed: Boolean(lp?.viewed),
      });
    }

    // Populate reverse outgoing dependency edges
    for (const node of map.values()) {
      for (const pid of node.prerequisiteLessonIds) {
        const parent = map.get(pid);
        if (parent && !parent.dependentLessonIds.includes(node.id)) {
          parent.dependentLessonIds.push(node.id);
        }
      }
    }

    // Build canonical tree hierarchy via nested children for d3.hierarchy
    // Levels 0..10 form single chain; Level 10 branches into 11.1 (CNN) & 11.2 (RNN/Transformer);
    // Level 12 attaches cleanly under 11.1 in the spanning tree with a convergence edge from 11.2.
    const buildTreeNode = (id: string, visited = new Set<string>()): SkillNodeDatum => {
      const base = map.get(id)!;
      visited.add(id);
      const childIds =
        id === 'l11-rnn-transformer'
          ? []
          : base.dependentLessonIds.filter((cid) => !visited.has(cid));
      return {
        ...base,
        children: childIds.map((cid) => buildTreeNode(cid, visited)),
      };
    };

    const rootDatum = buildTreeNode('l0-foundations');
    const hierarchy = d3.hierarchy(rootDatum);

    return { nodeMap: map, rootHierarchy: hierarchy };
  }, [progress.lessons]);

  const NODE_W = 158;
  const NODE_H = 74;

  // Compute coordinates + D3 Bézier paths for both Tiered Compact Tree and Full Linear D3 Tree
  const { positionedNodes, positionedEdges, viewBoxWidth, viewBoxHeight } = useMemo(() => {
    const linkGen = d3
      .linkHorizontal<{ source: { x: number; y: number }; target: { x: number; y: number } }, { x: number; y: number }>()
      .x((d) => d.x)
      .y((d) => d.y);

    if (layoutMode === 'linear') {
      const treeLayout = d3.tree<SkillNodeDatum>().nodeSize([108, 198]);
      const laidOut = treeLayout(rootHierarchy.copy());

      const nodes: PositionedNode[] = [];
      const coordsById = new Map<string, { x: number; y: number }>();

      let minY = Infinity;
      let maxY = -Infinity;
      let maxX = 0;

      for (const d of laidOut.descendants()) {
        // Horizontal tree: d.y is horizontal axis, d.x is vertical axis
        const px = d.y + 110;
        const py = d.x;
        coordsById.set(d.data.id, { x: px, y: py });
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
        maxX = Math.max(maxX, px);
      }

      const yOffset = -minY + 86;
      for (const d of laidOut.descendants()) {
        const c = coordsById.get(d.data.id)!;
        const shifted = { x: c.x, y: c.y + yOffset };
        coordsById.set(d.data.id, shifted);
        nodes.push({ data: nodeMap.get(d.data.id)!, x: shifted.x, y: shifted.y });
      }

      const edges: PositionedEdge[] = [];
      for (const node of nodes) {
        for (const pid of node.data.prerequisiteLessonIds) {
          const src = coordsById.get(pid);
          const tgt = coordsById.get(node.data.id);
          const srcNode = nodeMap.get(pid);
          if (!src || !tgt || !srcNode) continue;

          const pathD =
            linkGen({
              source: { x: src.x + NODE_W / 2, y: src.y },
              target: { x: tgt.x - NODE_W / 2, y: tgt.y },
            }) ?? '';

          edges.push({
            id: `${pid}->${node.data.id}`,
            sourceId: pid,
            targetId: node.data.id,
            pathD,
            unlocked: node.data.status !== 'locked',
            masteredEdge: srcNode.status === 'mastered' && node.data.status === 'mastered',
          });
        }
      }

      return {
        positionedNodes: nodes,
        positionedEdges: edges,
        viewBoxWidth: Math.max(1100, maxX + 140),
        viewBoxHeight: Math.max(360, maxY - minY + 180),
      };
    }

    // Tiered 3-Row Compact D3 Skill Tree: keeps all 17 nodes immediately crisp without heavy zooming
    const coordsById = new Map<string, { x: number; y: number }>();
    const colStart = 104;
    const colGap = 188;

    const row1Ids = ['l0-foundations', 'l1-linalg-calc', 'l2-neuron', 'l3-mlp-arch', 'l4-activations', 'l5-forward'];
    row1Ids.forEach((id, i) => {
      coordsById.set(id, { x: colStart + i * colGap, y: 88 });
    });

    const row2Ids = ['l6-losses', 'l7-backprop', 'l8-optimizers', 'l9-training', 'l10-failures'];
    row2Ids.forEach((id, i) => {
      coordsById.set(id, { x: colStart + i * colGap, y: 266 });
    });

    // Level 11 specialization fork branching cleanly from Level 10
    coordsById.set('l11-cnn', { x: colStart + 5 * colGap, y: 214 });
    coordsById.set('l11-rnn-transformer', { x: colStart + 5 * colGap, y: 318 });

    const row3Ids = ['l12-python', 'l13-systems', 'l14-mlops', 'l15-research'];
    row3Ids.forEach((id, i) => {
      coordsById.set(id, { x: colStart + (i + 1) * colGap, y: 452 });
    });

    const nodes: PositionedNode[] = [];
    for (const d of rootHierarchy.descendants()) {
      const c = coordsById.get(d.data.id);
      if (c) {
        nodes.push({ data: nodeMap.get(d.data.id)!, x: c.x, y: c.y });
      }
    }

    const edges: PositionedEdge[] = [];
    for (const node of nodes) {
      for (const pid of node.data.prerequisiteLessonIds) {
        const src = coordsById.get(pid);
        const tgt = coordsById.get(node.data.id);
        const srcNode = nodeMap.get(pid);
        if (!src || !tgt || !srcNode) continue;

        const isRowWrap = src.x > tgt.x + 80;
        const pathD = isRowWrap
          ? buildTieredBridgePath(src.x, src.y, tgt.x, tgt.y, NODE_W)
          : linkGen({
              source: { x: src.x + NODE_W / 2, y: src.y },
              target: { x: tgt.x - NODE_W / 2, y: tgt.y },
            }) ?? '';

        edges.push({
          id: `${pid}->${node.data.id}`,
          sourceId: pid,
          targetId: node.data.id,
          pathD,
          unlocked: node.data.status !== 'locked',
          masteredEdge: srcNode.status === 'mastered' && node.data.status === 'mastered',
        });
      }
    }

    return {
      positionedNodes: nodes,
      positionedEdges: edges,
      viewBoxWidth: 1160,
      viewBoxHeight: 540,
    };
  }, [layoutMode, rootHierarchy, nodeMap]);

  // Attach interactive D3 zoom/pan behavior cleanly inside browser effect
  useEffect(() => {
    const svgEl = svgRef.current;
    const layerEl = zoomLayerRef.current;
    if (!svgEl || !layerEl) return;

    const svgSelection = d3.select(svgEl);
    const layerSelection = d3.select(layerEl);

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.4, 2.1])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        layerSelection.attr('transform', event.transform.toString());
        setZoomScale(Number(event.transform.k.toFixed(2)));
      });

    zoomBehaviorRef.current = zoom;
    svgSelection.call(zoom);

    // Default initial fit transform depending on layout mode
    const initialTransform =
      layoutMode === 'linear'
        ? d3.zoomIdentity.translate(16, 40).scale(0.55)
        : d3.zoomIdentity;

    svgSelection.call(zoom.transform, initialTransform);

    return () => {
      svgSelection.on('.zoom', null);
    };
  }, [layoutMode]);

  const handleZoomBy = (factor: number) => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(220).call(zoom.scaleBy, factor);
  };

  const handleResetView = () => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    const resetTransform =
      layoutMode === 'linear'
        ? d3.zoomIdentity.translate(16, 40).scale(0.55)
        : d3.zoomIdentity;
    d3.select(svgEl).transition().duration(250).call(zoom.transform, resetTransform);
  };

  const focusNodeInViewport = (nodeId: string) => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    const target = positionedNodes.find((n) => n.data.id === nodeId);
    if (!svgEl || !zoom || !target) return;
    const targetScale = layoutMode === 'linear' ? 0.95 : 1.1;
    const tx = viewBoxWidth / 2 - target.x * targetScale;
    const ty = viewBoxHeight / 2 - target.y * targetScale;
    d3.select(svgEl)
      .transition()
      .duration(300)
      .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(targetScale));
  };

  const activeSkillId = hoveredSkillId ?? selectedSkillId;

  // Trace ancestor & descendant dependency paths for active skill
  const { ancestorIds, descendantIds } = useMemo(() => {
    const anc = new Set<string>();
    const desc = new Set<string>();

    const walkAncestors = (id: string) => {
      const node = nodeMap.get(id);
      if (!node) return;
      for (const pid of node.prerequisiteLessonIds) {
        if (!anc.has(pid)) {
          anc.add(pid);
          walkAncestors(pid);
        }
      }
    };

    const walkDescendants = (id: string) => {
      const node = nodeMap.get(id);
      if (!node) return;
      for (const cid of node.dependentLessonIds) {
        if (!desc.has(cid)) {
          desc.add(cid);
          walkDescendants(cid);
        }
      }
    };

    if (activeSkillId) {
      walkAncestors(activeSkillId);
      walkDescendants(activeSkillId);
    }

    return { ancestorIds: anc, descendantIds: desc };
  }, [activeSkillId, nodeMap]);

  const selectedSkill = nodeMap.get(selectedSkillId) ?? nodeMap.get('l0-foundations')!;

  const counts = useMemo(() => {
    let mastered = 0;
    let available = 0;
    let locked = 0;
    for (const node of nodeMap.values()) {
      if (node.status === 'mastered') mastered++;
      else if (node.status === 'locked') locked++;
      else available++;
    }
    return { mastered, available, locked, total: nodeMap.size };
  }, [nodeMap]);

  const nextUnlockFrontier = useMemo(() => {
    return Array.from(nodeMap.values()).find(
      (n) => n.status === 'in-progress' || n.status === 'unlocked'
    );
  }, [nodeMap]);

  const matchesFilter = (status: SkillStatus): boolean => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'mastered') return status === 'mastered';
    if (statusFilter === 'unlocked') return status === 'unlocked' || status === 'in-progress';
    return status === 'locked';
  };

  return (
    <section className="studio-card overflow-hidden">
      {/* Header Controls */}
      <div className="px-6 py-5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[var(--ink)]">
            Mastery Dependency Skill Tree
          </h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
            Explore lesson prerequisite dependencies and unlock advanced neural engineering paths by earning practical &amp; assessment mastery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayoutMode('tiered')}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                layoutMode === 'tiered' ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              Compact Skill Tree
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('linear')}
              className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                layoutMode === 'linear' ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              Linear D3 Tree
            </button>
          </div>
        </div>
      </div>

      {/* Status Filter & Viewport Controls */}
      <div className="px-6 py-3 border-b border-[var(--line)] bg-[var(--sheet)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: `All Skills (${counts.total})` },
            { id: 'unlocked' as const, label: `Unlocked Frontier (${counts.available})` },
            { id: 'mastered' as const, label: `Mastered (${counts.mastered})` },
            { id: 'locked' as const, label: `Locked (${counts.locked})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                statusFilter === f.id ? 'btn-pop' : 'btn-studio text-[var(--ink-2)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {nextUnlockFrontier && (
            <button
              type="button"
              onClick={() => {
                setSelectedSkillId(nextUnlockFrontier.id);
                focusNodeInViewport(nextUnlockFrontier.id);
              }}
              className="btn-studio inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[var(--teal)]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Focus Next Unlock (L{nextUnlockFrontier.levelNumber})
            </button>
          )}
          <button
            type="button"
            onClick={() => handleZoomBy(1.22)}
            aria-label="Zoom in skill tree"
            className="btn-studio p-1.5"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomBy(0.82)}
            aria-label="Zoom out skill tree"
            className="btn-studio p-1.5"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            aria-label="Reset skill tree zoom"
            className="btn-studio inline-flex items-center gap-1 px-2 py-1 text-xs font-mono"
          >
            <RotateCcw className="w-3 h-3" />
            {Math.round(zoomScale * 100)}%
          </button>
        </div>
      </div>

      {/* Main Split: Interactive D3 SVG Canvas + Right Skill Path Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        <div className="xl:col-span-8 p-4 min-w-0 relative">
          {/* Tier Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-3 text-[11px] text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--emerald)] inline-block" />
                Mastered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--pop-bg)] border border-[var(--ink)] inline-block" />
                Unlocked / Ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-[var(--muted)] inline-block" />
                Locked Prerequisite
              </span>
            </div>
            <span className="font-mono hidden sm:inline">
              Drag canvas to pan · Scroll to zoom · Click any node
            </span>
          </div>

          <div className="studio-card-inset overflow-hidden bg-[var(--paper)]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
              className="w-full h-[460px] sm:h-[520px] cursor-grab active:cursor-grabbing select-none"
              role="img"
              aria-label="Interactive D3 Skill Tree illustrating lesson dependencies and mastery paths"
            >
              <defs>
                <marker
                  id="skill-arrow-unlocked"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--ink)" />
                </marker>
                <marker
                  id="skill-arrow-mastered"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--emerald)" />
                </marker>
                <marker
                  id="skill-arrow-locked"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--muted-2)" />
                </marker>
                <pattern
                  id="skill-drafting-grid"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" fillOpacity="0.45" />
                </pattern>
              </defs>

              {/* Subtle drafting grid backdrop */}
              <rect width={viewBoxWidth} height={viewBoxHeight} fill="url(#skill-drafting-grid)" />

              <g ref={zoomLayerRef}>
                {/* Dependency Links rendered with D3 path generators */}
                <g>
                  {positionedEdges.map((edge) => {
                    const touchesActive =
                      edge.sourceId === activeSkillId ||
                      edge.targetId === activeSkillId ||
                      (ancestorIds.has(edge.sourceId) &&
                        (ancestorIds.has(edge.targetId) || edge.targetId === activeSkillId)) ||
                      ((edge.sourceId === activeSkillId || descendantIds.has(edge.sourceId)) &&
                        descendantIds.has(edge.targetId));

                    const stroke = edge.masteredEdge
                      ? 'var(--emerald)'
                      : edge.unlocked
                        ? 'var(--ink)'
                        : 'var(--muted-2)';

                    const markerEnd = edge.masteredEdge
                      ? 'url(#skill-arrow-mastered)'
                      : edge.unlocked
                        ? 'url(#skill-arrow-unlocked)'
                        : 'url(#skill-arrow-locked)';

                    return (
                      <path
                        key={edge.id}
                        d={edge.pathD}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={touchesActive ? 2.6 : 1.7}
                        strokeOpacity={touchesActive ? 0.95 : edge.unlocked ? 0.55 : 0.4}
                        strokeDasharray={edge.unlocked ? undefined : '5 4'}
                        markerEnd={markerEnd}
                        className="transition-all duration-150"
                      />
                    );
                  })}
                </g>

                {/* Skill Nodes */}
                <g>
                  {positionedNodes.map(({ data, x, y }) => {
                    const isSelected = data.id === selectedSkillId;
                    const isHovered = data.id === hoveredSkillId;
                    const isRelated =
                      isSelected ||
                      isHovered ||
                      ancestorIds.has(data.id) ||
                      descendantIds.has(data.id);
                    const filteredIn = matchesFilter(data.status);

                    const cardBg =
                      data.status === 'mastered'
                        ? 'var(--emerald-soft)'
                        : data.status === 'in-progress' || data.status === 'unlocked'
                          ? 'var(--pop-bg)'
                          : 'var(--sheet)';

                    const strokeColor = isSelected
                      ? 'var(--ink)'
                      : data.status === 'mastered'
                        ? 'var(--emerald)'
                        : data.status === 'locked'
                          ? 'var(--line-strong)'
                          : 'var(--ink)';

                    const shortTitle = data.lesson.title.replace(/^\d+\.\d+\s*/, '');
                    const truncatedTitle =
                      shortTitle.length > 22 ? `${shortTitle.slice(0, 20)}…` : shortTitle;

                    const statusLabel =
                      data.status === 'mastered'
                        ? 'MASTERED'
                        : data.status === 'in-progress'
                          ? 'IN PROGRESS'
                          : data.status === 'unlocked'
                            ? 'UNLOCKED'
                            : 'LOCKED';

                    return (
                      <g
                        key={data.id}
                        transform={`translate(${x - NODE_W / 2}, ${y - NODE_H / 2})`}
                        onClick={() => setSelectedSkillId(data.id)}
                        onMouseEnter={() => setHoveredSkillId(data.id)}
                        onMouseLeave={() => setHoveredSkillId(null)}
                        className="cursor-pointer"
                        opacity={filteredIn ? (isRelated ? 1 : 0.72) : 0.28}
                      >
                        {/* Tactile offset shadow for unlocked/selected nodes */}
                        {(isSelected || data.status !== 'locked') && (
                          <rect
                            x={2.5}
                            y={3}
                            width={NODE_W}
                            height={NODE_H}
                            rx={10}
                            fill="var(--drop)"
                            fillOpacity={isSelected ? 0.9 : 0.55}
                          />
                        )}

                        <rect
                          width={NODE_W}
                          height={NODE_H}
                          rx={10}
                          fill={cardBg}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.4 : 1.5}
                          strokeDasharray={data.status === 'locked' && !isSelected ? '4 3' : undefined}
                        />

                        {/* Top color-coded pillar stripe */}
                        <rect
                          x={8}
                          y={7}
                          width={26}
                          height={4}
                          rx={2}
                          fill={data.toneHex}
                        />

                        {/* Level badge */}
                        <text
                          x={40}
                          y={13}
                          fontSize="10"
                          fontWeight="700"
                          style={{ fill: 'var(--ink-2)', fontFamily: 'var(--font-mono)' }}
                        >
                          {`L${data.levelNumber}`}
                        </text>

                        {/* Status tag */}
                        <text
                          x={NODE_W - 10}
                          y={13}
                          textAnchor="end"
                          fontSize="9"
                          fontWeight="700"
                          style={{
                            fill:
                              data.status === 'mastered'
                                ? 'var(--emerald)'
                                : data.status === 'locked'
                                  ? 'var(--muted)'
                                  : 'var(--ink)',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {statusLabel}
                        </text>

                        {/* Skill Title */}
                        <text
                          x={10}
                          y={37}
                          fontSize="11.5"
                          fontWeight="700"
                          style={{ fill: 'var(--ink)', fontFamily: 'var(--font-display)' }}
                        >
                          {truncatedTitle}
                        </text>

                        {/* Bottom Mastery Metrics */}
                        <text
                          x={10}
                          y={58}
                          fontSize="9.5"
                          style={{ fill: 'var(--muted)', fontFamily: 'var(--font-mono)' }}
                        >
                          {`Lab:${data.practicalPassed ? '✓' : '·'}  Quiz:${
                            data.quizScore !== null ? `${data.quizScore}%` : '—'
                          }`}
                        </text>

                        {/* Lock / Check glyph */}
                        {data.status === 'mastered' ? (
                          <g transform={`translate(${NODE_W - 22}, 48)`}>
                            <circle cx={6} cy={6} r={6} fill="var(--emerald)" />
                            <path
                              d="M3.5 6 L5.2 7.8 L8.8 4.2"
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth={1.6}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </g>
                        ) : data.status === 'locked' ? (
                          <g transform={`translate(${NODE_W - 21}, 48)`}>
                            <rect
                              x={2}
                              y={5.5}
                              width={8}
                              height={6}
                              rx={1.5}
                              fill="none"
                              stroke="var(--muted)"
                              strokeWidth={1.3}
                            />
                            <path
                              d="M4 5.5 V4 A2 2 0 0 1 8 4 V5.5"
                              fill="none"
                              stroke="var(--muted)"
                              strokeWidth={1.3}
                            />
                          </g>
                        ) : (
                          <circle
                            cx={NODE_W - 15}
                            cy={54}
                            r={4.5}
                            fill="var(--amber)"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              </g>
            </svg>
          </div>
        </div>

        {/* Right Skill Node & Unlock Path Inspector */}
        <div className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-[var(--line)] bg-[var(--sheet)] p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--ink-2)]">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block"
                  style={{ backgroundColor: selectedSkill.toneHex }}
                />
                Level {selectedSkill.levelNumber} · {selectedSkill.levelTitle}
              </span>

              {selectedSkill.status === 'mastered' ? (
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--emerald)]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mastered
                </span>
              ) : selectedSkill.status === 'locked' ? (
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--muted)]">
                  <Lock className="w-3.5 h-3.5" /> Locked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--teal)]">
                  <Unlock className="w-3.5 h-3.5" /> Unlocked
                </span>
              )}
            </div>

            <div>
              <h3 className="font-display text-base font-bold text-[var(--ink)]">
                {selectedSkill.lesson.title}
              </h3>
              <p className="text-xs text-[var(--ink-2)] mt-1.5 leading-relaxed">
                {selectedSkill.lesson.subtitle}
              </p>
            </div>

            {/* Mastery Checklist for Selected Skill */}
            <div className="studio-card-inset p-3.5 space-y-2">
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Mastery Requirements
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-2)]">Prerequisites Satisfied</span>
                  <span
                    className={`font-mono font-semibold ${
                      selectedSkill.status !== 'locked'
                        ? 'text-[var(--emerald)]'
                        : 'text-[var(--amber)]'
                    }`}
                  >
                    {selectedSkill.status !== 'locked' ? 'Yes' : 'Locked'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-2)]">Practical Lab Verification</span>
                  <span
                    className={`font-mono font-semibold ${
                      selectedSkill.practicalPassed
                        ? 'text-[var(--emerald)]'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {selectedSkill.practicalPassed ? 'Verified' : 'Pending'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-2)]">Assessment Score (≥ 80%)</span>
                  <span
                    className={`font-mono font-semibold ${
                      selectedSkill.quizScore !== null && selectedSkill.quizScore >= 80
                        ? 'text-[var(--emerald)]'
                        : 'text-[var(--ink)]'
                    }`}
                  >
                    {selectedSkill.quizScore !== null ? `${selectedSkill.quizScore}%` : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Upstream Prerequisites */}
            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Required Prerequisites ({selectedSkill.prerequisiteLessonIds.length})
              </div>
              {selectedSkill.prerequisiteLessonIds.length === 0 ? (
                <div className="text-xs text-[var(--muted)] flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[var(--teal)]" />
                  Entry root node — unlocked immediately.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {selectedSkill.prerequisiteLessonIds.map((pid) => {
                    const pNode = nodeMap.get(pid);
                    if (!pNode) return null;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setSelectedSkillId(pid)}
                        className="studio-card-inset w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs hover:border-[var(--ink)] transition-colors"
                      >
                        <span className="font-medium text-[var(--ink)] truncate">
                          {pNode.lesson.title}
                        </span>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            pNode.status === 'mastered'
                              ? 'text-[var(--emerald)] font-semibold'
                              : 'text-[var(--amber)]'
                          }`}
                        >
                          {pNode.status === 'mastered' ? 'Mastered' : 'Required'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Downstream Unlocks */}
            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="text-[11px] font-display font-bold uppercase tracking-wider text-[var(--muted)]">
                Unlocks Next ({selectedSkill.dependentLessonIds.length})
              </div>
              {selectedSkill.dependentLessonIds.length === 0 ? (
                <div className="text-xs text-[var(--muted)]">
                  Capstone research level — completes the engineering track.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {selectedSkill.dependentLessonIds.map((cid) => {
                    const cNode = nodeMap.get(cid);
                    if (!cNode) return null;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setSelectedSkillId(cid)}
                        className="studio-card-inset w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs hover:border-[var(--ink)] transition-colors"
                      >
                        <span className="font-medium text-[var(--ink)] truncate">
                          {cNode.lesson.title}
                        </span>
                        <span className="font-mono text-[11px] shrink-0 text-[var(--muted)]">
                          L{cNode.levelNumber}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Direct Action CTAs */}
          <div className="pt-4 border-t border-[var(--line)] flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenLesson(selectedSkill.id)}
              className="btn-pop flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap"
            >
              Open Lesson
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenLab(selectedSkill.lesson.labId)}
              className="btn-studio inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Lab
            </button>
            <button
              type="button"
              onClick={() => focusNodeInViewport(selectedSkill.id)}
              aria-label="Center selected skill node"
              className="btn-studio p-2"
              title="Center node in viewport"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
