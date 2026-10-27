export {
  applyMatrix,
  bendSegment,
  boundsCorners,
  childNodes,
  createVectorNodeId,
  distanceToPath,
  findNode,
  hitNode,
  hitPathHandle,
  hitPathSegment,
  identityMatrix,
  insertOnSegment,
  invertMatrix,
  isSimpleClosedPath,
  localPointOf,
  matrixFromTransform,
  mirrorHandle,
  multiplyMatrix,
  nextOrder,
  nodeLocalBounds,
  pathBounds,
  pointInNode,
  samplePath,
  sceneContentBounds,
  selectionRoots,
  vectorTransform,
  worldBounds,
  worldMatrix,
} from "./geometry";
export type { Bounds, HandleHit, Mat, Vec } from "./geometry";
export { combineClosedPaths, combinePolygons } from "./boolean";
export type { PolygonOp } from "./boolean";
export {
  booleanNodes,
  cloneNodes,
  deleteNodes,
  duplicateNodes,
  emptyVectorScene,
  folderContainsVectorLibrary,
  groupNodes,
  insertNodes,
  isVectorLibraryAsset,
  moveNode,
  offsetRoots,
  placedBounds,
  sceneFromDrawing,
  ungroupNodes,
  vectorSceneSize,
  withNode,
} from "./scene";
export { parseSvg, serializeVectorScene } from "./svg-io";
export { renderVectorScene } from "./render";
export type { VectorImageSource } from "./render";
