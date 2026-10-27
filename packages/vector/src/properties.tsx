"use client";

import React from "react";
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
} from "lucide-react";
import {
  findNode,
  normalizePaint,
  withNode,
  edit,
  vector as vectorActions,
  type Paint,
  type VectorNode,
  type VectorScene,
} from "@workspace/editor-core";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { FontPicker, PcColor, PcField, PcNumber, PcText, PcTextArea, TEXT_WEIGHTS, fontEntryFor } from "@workspace/canvas/fields";

const SIZING = [
  { value: "auto", label: "Automatic" },
  { value: "fixed", label: "Manual" },
];

const paintOf = (node: VectorNode, kind: "fill" | "stroke"): Paint => {
  const paint = kind === "fill" ? node.fill : node.stroke?.paint;
  return normalizePaint(paint, "#111111");
};

const strokeWith = (node: VectorNode, paint: Paint, width = node.stroke?.width ?? 2) => ({
  paint,
  width,
  cap: node.stroke?.cap ?? ("round" as const),
  join: node.stroke?.join ?? ("round" as const),
  dash: node.stroke?.dash,
});

const AlignButtons = ({
  value,
  options,
  onChange,
}: {
  value: string;
  options: ReadonlyArray<readonly [string, string, typeof AlignStartVerticalIcon]>;
  onChange: (value: string) => void;
}) => (
  <div className="flex overflow-hidden rounded-md bg-muted">
    {options.map(([id, label, Icon], index) => (
      <Button
        key={id}
        type="button"
        size="icon-xs"
        variant={value === id ? "secondary" : "ghost"}
        className={`size-5 rounded-none ${index ? "border-l" : ""}`}
        aria-label={label}
        title={label}
        onClick={() => onChange(id)}
      >
        <Icon className="size-3" />
      </Button>
    ))}
  </div>
);

const SharedAppearance = ({
  scene,
  nodes,
  onScene,
}: {
  scene: VectorScene;
  nodes: VectorNode[];
  onScene: (scene: VectorScene, label: string) => void;
}) => {
  const patchAll = (value: (node: VectorNode) => Record<string, unknown>, label: string) => {
    let next = scene;
    for (const node of nodes) next = withNode(next, node.id, value(node));
    onScene(next, label);
  };
  const first = nodes[0];
  if (!first) return null;
  const paintable = (node: VectorNode) => node.type !== "group" && node.type !== "image";
  return (
    <>
      <PcField label="Opacity">
        <PcNumber
          variant="bare"
          value={first.opacity}
          min={0}
          max={1}
          step={0.05}
          onChange={(opacity) => patchAll(() => ({ opacity }), "Opacity")}
        />
      </PcField>
      <PcField label="Fill">
        <PcColor
          value={paintOf(first, "fill")}
          onChange={(fill) => patchAll((node) => (paintable(node) ? { fill } : {}), "Fill")}
        />
      </PcField>
      <PcField label="Stroke">
        <PcColor
          value={paintOf(first, "stroke")}
          onChange={(paint) =>
            patchAll((node) => (paintable(node) ? { stroke: strokeWith(node, paint) } : {}), "Stroke")
          }
        />
      </PcField>
      <PcField label="Stroke width">
        <PcNumber
          variant="bare"
          value={first.stroke?.width ?? 0}
          min={0}
          step={1}
          onChange={(width) =>
            patchAll(
              (node) =>
                paintable(node) ? { stroke: strokeWith(node, paintOf(node, "stroke"), width) } : {},
              "Stroke width",
            )
          }
        />
      </PcField>
    </>
  );
};

export const VectorProperties = ({
  scene,
  selection,
  onScene,
}: {
  scene: VectorScene;
  selection: string[];
  onScene: (scene: VectorScene, label: string) => void;
}) => {
  const nodes = selection
    .map((id) => findNode(scene, id))
    .filter((node): node is VectorNode => Boolean(node));
  const primary = nodes.length === 1 ? nodes[0] : null;
  const paths = nodes.filter((node) => node.type === "path" && node.closed);

  const patch = (id: string, value: Record<string, unknown>, label: string) => {
    onScene(withNode(scene, id, value), label);
  };

  const weightSource =
    primary?.type === "text" ? fontEntryFor(primary.text.style.fontFamily)?.weights : undefined;
  const weights = weightSource
    ? TEXT_WEIGHTS.filter((option) => weightSource.includes(option.value))
    : TEXT_WEIGHTS;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto py-2 text-sm">
      <div className="flex flex-wrap gap-1 px-2 pb-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!vectorActions.groupLayers.enabled()}
          onClick={() => vectorActions.groupLayers()}
        >
          Group
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!vectorActions.ungroupLayers.enabled()}
          onClick={() => vectorActions.ungroupLayers()}
        >
          Ungroup
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!edit.duplicate.enabled()}
          onClick={() => edit.duplicate()}
        >
          Duplicate
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!edit.deleteSelection.enabled()}
          onClick={() => edit.deleteSelection()}
        >
          Delete
        </Button>
      </div>
      {paths.length === 2 ? (
        <div className="flex flex-wrap gap-1 px-2 pb-2">
          {(["union", "subtract", "intersect"] as const).map((op) => (
            <Button
              key={op}
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => vectorActions[op]()}
            >
              {op === "union" ? "Union" : op === "subtract" ? "Subtract" : "Intersect"}
            </Button>
          ))}
        </div>
      ) : null}
      {nodes.length > 1 ? <SharedAppearance nodes={nodes} scene={scene} onScene={onScene} /> : null}
      {!primary ? (
        <p className="px-2 text-[11px] text-muted-foreground">
          {nodes.length > 1
            ? `${nodes.length} layers selected. Shared appearance is above; position stays per layer.`
            : "Select a layer to edit its properties."}
        </p>
      ) : (
        <>
          <PcField label="Name">
            <PcText
              value={primary.name}
              onChange={(name) => vectorActions.renameLayer(name, primary.id)}
            />
          </PcField>
          <PcField label="X">
            <PcNumber
              variant="bare"
              value={primary.transform.position.x}
              step={1}
              onChange={(x) =>
                patch(
                  primary.id,
                  { transform: { ...primary.transform, position: { ...primary.transform.position, x } } },
                  "Move",
                )
              }
            />
          </PcField>
          <PcField label="Y">
            <PcNumber
              variant="bare"
              value={primary.transform.position.y}
              step={1}
              onChange={(y) =>
                patch(
                  primary.id,
                  { transform: { ...primary.transform, position: { ...primary.transform.position, y } } },
                  "Move",
                )
              }
            />
          </PcField>
          <PcField label="Rotation">
            <PcNumber
              variant="bare"
              value={primary.transform.rotation}
              step={1}
              onChange={(rotation) =>
                patch(primary.id, { transform: { ...primary.transform, rotation } }, "Rotate")
              }
            />
          </PcField>
          <PcField label="Opacity">
            <PcNumber
              variant="bare"
              value={primary.opacity}
              min={0}
              max={1}
              step={0.05}
              onChange={(opacity) => patch(primary.id, { opacity }, "Opacity")}
            />
          </PcField>
          {"width" in primary && primary.type !== "text" ? (
            <>
              <PcField label="Width">
                <PcNumber
                  variant="bare"
                  value={primary.width}
                  min={1}
                  step={1}
                  onChange={(width) => patch(primary.id, { width: Math.max(1, width) }, "Size")}
                />
              </PcField>
              <PcField label="Height">
                <PcNumber
                  variant="bare"
                  value={primary.height}
                  min={1}
                  step={1}
                  onChange={(height) => patch(primary.id, { height: Math.max(1, height) }, "Size")}
                />
              </PcField>
            </>
          ) : null}
          {primary.type === "rectangle" ? (
            <PcField label="Corner radius">
              <PcNumber
                variant="bare"
                value={primary.cornerRadius}
                min={0}
                step={1}
                onChange={(cornerRadius) =>
                  patch(primary.id, { cornerRadius: Math.max(0, cornerRadius) }, "Corner radius")
                }
              />
            </PcField>
          ) : null}
          {primary.type === "polygon" ? (
            <PcField label="Sides">
              <PcNumber
                variant="bare"
                value={primary.sides}
                min={3}
                step={1}
                onChange={(sides) => patch(primary.id, { sides: Math.max(3, Math.round(sides)) }, "Sides")}
              />
            </PcField>
          ) : null}
          {primary.type !== "image" && primary.type !== "group" ? (
            <>
              <PcField label="Fill">
                <PcColor
                  value={paintOf(primary, "fill")}
                  onChange={(fill) => patch(primary.id, { fill }, "Fill")}
                />
              </PcField>
              <PcField label="Stroke">
                <PcColor
                  value={paintOf(primary, "stroke")}
                  onChange={(paint) => patch(primary.id, { stroke: strokeWith(primary, paint) }, "Stroke")}
                />
              </PcField>
              <PcField label="Stroke width">
                <PcNumber
                  variant="bare"
                  value={primary.stroke?.width ?? 0}
                  min={0}
                  step={1}
                  onChange={(width) =>
                    patch(
                      primary.id,
                      { stroke: strokeWith(primary, paintOf(primary, "stroke"), Math.max(0, width)) },
                      "Stroke width",
                    )
                  }
                />
              </PcField>
              {primary.type === "path" ? (
                <PcField label="Closed">
                  <Button
                    type="button"
                    size="sm"
                    variant={primary.closed ? "secondary" : "outline"}
                    onClick={() => patch(primary.id, { closed: !primary.closed }, "Close path")}
                  >
                    {primary.closed ? "Closed" : "Open"}
                  </Button>
                </PcField>
              ) : null}
            </>
          ) : null}
          {primary.type === "text" ? (
            <>
              <PcField label="Text">
                <PcTextArea
                  value={primary.text.content}
                  rows={2}
                  onChange={(content) =>
                    patch(primary.id, { text: { ...primary.text, content } }, "Text")
                  }
                />
              </PcField>
              <PcField label="Font">
                <FontPicker
                  value={primary.text.style.fontFamily}
                  onChange={(fontFamily) => {
                    const available = fontEntryFor(fontFamily)?.weights ?? TEXT_WEIGHTS.map((option) => option.value);
                    const fontWeight = available.includes(primary.text.style.fontWeight)
                      ? primary.text.style.fontWeight
                      : (available.includes(400) ? 400 : available[0] ?? 400);
                    patch(
                      primary.id,
                      { text: { ...primary.text, style: { ...primary.text.style, fontFamily, fontWeight } } },
                      "Font",
                    );
                  }}
                />
              </PcField>
              <PcField label="Size">
                <PcNumber
                  variant="bare"
                  value={primary.text.style.fontSize}
                  min={1}
                  step={1}
                  onChange={(fontSize) =>
                    patch(
                      primary.id,
                      { text: { ...primary.text, style: { ...primary.text.style, fontSize: Math.max(1, fontSize) } } },
                      "Font size",
                    )
                  }
                />
              </PcField>
              <PcField label="Weight">
                <Select
                  value={String(primary.text.style.fontWeight)}
                  items={weights.map((option) => ({ value: String(option.value), label: option.label }))}
                  onValueChange={(value) => {
                    if (!value) return;
                    patch(
                      primary.id,
                      {
                        text: {
                          ...primary.text,
                          style: { ...primary.text.style, fontWeight: Number(value) },
                        },
                      },
                      "Weight",
                    );
                  }}
                >
                  <SelectTrigger size="sm" className="h-6 w-full min-w-0 text-[10px]">
                    <SelectValue>
                      {(value) =>
                        weights.find((option) => String(option.value) === value)?.label ??
                        (value == null ? null : String(value))
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {weights.map((option) => (
                      <SelectItem key={option.value} value={String(option.value)}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </PcField>
              <PcField label="Color">
                <PcColor
                  value={normalizePaint(primary.text.style.color, "#111111")}
                  onChange={(color) =>
                    patch(
                      primary.id,
                      { text: { ...primary.text, style: { ...primary.text.style, color } } },
                      "Text color",
                    )
                  }
                />
              </PcField>
              <PcField label="Align">
                <AlignButtons
                  value={primary.text.style.align}
                  options={[
                    ["left", "Align text left", AlignStartVerticalIcon],
                    ["center", "Align text center", AlignCenterVerticalIcon],
                    ["right", "Align text right", AlignEndVerticalIcon],
                  ]}
                  onChange={(align) => {
                    if (align !== "left" && align !== "center" && align !== "right") return;
                    patch(
                      primary.id,
                      { text: { ...primary.text, style: { ...primary.text.style, align } } },
                      "Align",
                    );
                  }}
                />
              </PcField>
              <PcField label="Sizing">
                <Select
                  value={primary.text.sizing ?? "auto"}
                  items={SIZING}
                  onValueChange={(value) => {
                    if (value !== "auto" && value !== "fixed") return;
                    patch(primary.id, { text: { ...primary.text, sizing: value } }, "Text sizing");
                  }}
                >
                  <SelectTrigger size="sm" className="h-6 w-full min-w-0 text-[10px]">
                    <SelectValue>
                      {(value) =>
                        SIZING.find((option) => option.value === value)?.label ??
                        (value == null ? null : String(value))
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {SIZING.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </PcField>
              {(primary.text.sizing ?? "auto") === "fixed" ? (
                <>
                  <PcField label="Box width">
                    <PcNumber
                      variant="bare"
                      value={primary.width}
                      min={8}
                      step={1}
                      onChange={(width) => patch(primary.id, { width: Math.max(8, width) }, "Box width")}
                    />
                  </PcField>
                  <PcField label="Box height">
                    <PcNumber
                      variant="bare"
                      value={primary.height}
                      min={8}
                      step={1}
                      onChange={(height) => patch(primary.id, { height: Math.max(8, height) }, "Box height")}
                    />
                  </PcField>
                  <PcField label="V align">
                    <AlignButtons
                      value={primary.text.style.verticalAlign ?? "top"}
                      options={[
                        ["top", "Align text top", AlignStartHorizontalIcon],
                        ["middle", "Align text middle", AlignCenterHorizontalIcon],
                        ["bottom", "Align text bottom", AlignEndHorizontalIcon],
                      ]}
                      onChange={(verticalAlign) => {
                        if (verticalAlign !== "top" && verticalAlign !== "middle" && verticalAlign !== "bottom") return;
                        patch(
                          primary.id,
                          {
                            text: {
                              ...primary.text,
                              style: { ...primary.text.style, verticalAlign },
                            },
                          },
                          "Vertical align",
                        );
                      }}
                    />
                  </PcField>
                </>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </div>
  );
};
