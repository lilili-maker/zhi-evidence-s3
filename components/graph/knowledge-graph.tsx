"use client";

import {
  Background, BackgroundVariant, Panel, ReactFlow, useNodesState, useReactFlow,
} from "@xyflow/react";
import type { FitViewOptions, NodeMouseHandler, ReactFlowInstance } from "@xyflow/react";
import { Maximize, Minus, Plus } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { GraphDetail } from "@/components/graph/graph-detail";
import { GraphNode } from "@/components/graph/graph-node";
import { buildGraph, questionNodeId, stanceColors, type ResearchNode } from "@/lib/graph-layout";
import { stanceLabels } from "@/lib/research-view";
import type { EvidenceRelation, ResearchResult } from "@/types/research";

const nodeTypes = { research: GraphNode };
const workspaceFit = { padding: "20px", maxZoom: 1.05 } satisfies FitViewOptions;
const stageFit = { padding: "24px", maxZoom: 1 } satisfies FitViewOptions;
const narrowCanvas = "(max-width: 640px)";
const viewportMotion = () => ({ duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240 });
const flowLabels = {
  "node.a11yDescription.default": "按回车或空格选择节点，按方向键移动，按退出键取消选择。",
  "node.a11yDescription.keyboardDisabled": "按回车或空格选择节点，按退出键取消选择。",
  "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }: { direction: string; x: number; y: number }) => {
    const label = { left: "左", right: "右", up: "上", down: "下" }[direction.toLowerCase()];
    return `节点向${label ?? "指定方向"}移动，当前位置 ${x}、${y}`;
  },
  "edge.a11yDescription.default": "按回车或空格选择连线，按退出键取消选择。",
};

function ViewportControls({ fit }: { fit: FitViewOptions }) {
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  return (
    <Panel position="bottom-left" className="flow-controls">
      <button type="button" aria-label="放大图谱" title="放大图谱" onClick={() => void zoomIn(viewportMotion())}><Plus size={19} /></button>
      <button type="button" aria-label="缩小图谱" title="缩小图谱" onClick={() => void zoomOut(viewportMotion())}><Minus size={19} /></button>
      <button type="button" aria-label="适应画布" title="适应画布" onClick={() => void fitView({ ...fit, ...viewportMotion() })}><Maximize size={17} /></button>
    </Panel>
  );
}

export function KnowledgeGraph({ result, presentation = "workspace" }: {
  result: ResearchResult;
  presentation?: "workspace" | "stage";
}) {
  const fit = presentation === "stage" ? stageFit : workspaceFit;
  const frame = useRef<HTMLDivElement>(null);
  const [isNarrow] = useState(() => window.matchMedia(narrowCanvas).matches);
  const focusQuestion = useCallback((instance: ReactFlowInstance<ResearchNode>) => {
    if (!isNarrow || !frame.current) return;
    const node = instance.getNode(questionNodeId);
    if (!node) return;
    const { clientWidth } = frame.current;
    const zoom = Math.min(1, clientWidth / 316);
    const nodeWidth = node.measured?.width ?? 221;
    void instance.setViewport({ x: (clientWidth - nodeWidth * zoom) / 2 - node.position.x * zoom, y: 28 - node.position.y * zoom, zoom });
  }, [isNarrow]);
  const model = useMemo(() => buildGraph(result), [result]);
  const [nodes, setNodes, onNodesChange] = useNodesState(model.nodes);
  const [selectedId, setSelectedId] = useState(questionNodeId);
  const selected = nodes.find(({ id }) => id === selectedId) ?? nodes[0];
  const selectNode = useCallback((id: string) => {
    setSelectedId(id);
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === id })));
  }, [setNodes]);
  const onNodeClick: NodeMouseHandler<ResearchNode> = useCallback((_, node) => {
    setSelectedId(node.id);
  }, []);
  const onSelectionChange = useCallback(({ nodes: selectedNodes }: { nodes: ResearchNode[] }) => {
    if (selectedNodes.length === 1) setSelectedId(selectedNodes[0].id);
  }, []);

  return (
    <section className={presentation === "stage" ? "graph-layout graph-stage" : "graph-layout"} aria-label="证据关系网络">
      <div className="graph-panel">
        <div className="graph-toolbar">
          {presentation === "workspace" && <h2>证据关系网络</h2>}
          <ul className="graph-legend" aria-label="连线图例">
            {(Object.keys(stanceColors) as EvidenceRelation["stance"][]).map((stance) => <li key={stance}><span style={{ background: stanceColors[stance] }} />{stanceLabels[stance]}</li>)}
          </ul>
        </div>
        <div className="flow-wrap" ref={frame}>
          <ReactFlow
            nodes={nodes}
            edges={model.edges}
            onNodesChange={onNodesChange}
            onNodeClick={onNodeClick}
            onSelectionChange={onSelectionChange}
            nodeTypes={nodeTypes}
            fitView={!isNarrow}
            fitViewOptions={fit}
            onInit={focusQuestion}
            minZoom={0.1}
            maxZoom={2}
            nodesConnectable={false}
            deleteKeyCode={null}
            zoomOnScroll={false}
            ariaLabelConfig={flowLabels}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={0.85} color="#cbd4e0" />
            <ViewportControls fit={fit} />
          </ReactFlow>
        </div>
      </div>
      {selected && <GraphDetail node={selected} result={result} select={selectNode} presentation={presentation} />}
    </section>
  );
}
