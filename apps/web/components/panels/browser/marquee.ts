"use client";

import { selectAssetChildren, type AssetId, type AssetNode } from "@workspace/editor-core";

export const MARQUEE_THRESHOLD = 3;

export type MarqueeState = {
  originX: number;
  originY: number;
  x: number;
  y: number;
  additive: boolean;
  baseline: Set<AssetId>;
};

export const rectsIntersect = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export const flattenVisibleTree = (
  assets: AssetNode[],
  parentId: AssetId | null,
  expanded: Set<AssetId>,
): AssetId[] => {
  const ids: AssetId[] = [];
  for (const node of selectAssetChildren(assets, parentId)) {
    ids.push(node.id);
    if (node.kind === "folder" && expanded.has(node.id)) {
      ids.push(...flattenVisibleTree(assets, node.id, expanded));
    }
  }
  return ids;
};

export const marqueeBoxStyle = (marquee: MarqueeState | null) => {
  if (!marquee) return null;
  const left = Math.min(marquee.originX, marquee.x);
  const top = Math.min(marquee.originY, marquee.y);
  const width = Math.abs(marquee.x - marquee.originX);
  const height = Math.abs(marquee.y - marquee.originY);
  if (width < MARQUEE_THRESHOLD && height < MARQUEE_THRESHOLD) return null;
  return { left, top, width, height };
};

export const hitTestMarquee = (list: HTMLElement, state: MarqueeState) => {
  const listRect = list.getBoundingClientRect();
  const left = Math.min(state.originX, state.x);
  const right = Math.max(state.originX, state.x);
  const top = Math.min(state.originY, state.y);
  const bottom = Math.max(state.originY, state.y);
  const marqueeBox = {
    left: listRect.left + left - list.scrollLeft,
    right: listRect.left + right - list.scrollLeft,
    top: listRect.top + top - list.scrollTop,
    bottom: listRect.top + bottom - list.scrollTop,
  };
  const hits = new Set<AssetId>();
  list.querySelectorAll<HTMLElement>("[data-asset-id]").forEach((el) => {
    const id = el.dataset.assetId as AssetId | undefined;
    if (!id) return;
    const box = el.getBoundingClientRect();
    if (
      rectsIntersect(marqueeBox, {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      })
    ) {
      hits.add(id);
    }
  });
  if (!state.additive) return hits;
  const next = new Set(state.baseline);
  for (const id of hits) next.add(id);
  return next;
};
