export const COVER_WALL_VIEW = {
  baseRotateX: 2,
  baseRotateY: -2,
  maxRotateX: 14,
  maxRotateY: 30,
  maxFlowRoll: 3,
  scale: 1.035,
  minPerspective: 1200,
} as const;

const radians = Math.PI / 180;
const maxX = (Math.abs(COVER_WALL_VIEW.baseRotateX) + COVER_WALL_VIEW.maxRotateX) * radians;
const maxY = (Math.abs(COVER_WALL_VIEW.baseRotateY) + COVER_WALL_VIEW.maxRotateY) * radians;
const sinX = Math.sin(maxX);
const sinY = Math.sin(maxY);
const sinZ = Math.sin(COVER_WALL_VIEW.maxFlowRoll * radians);
const normalZ = Math.cos(maxX) * Math.cos(maxY);

export function getCoverWallViewBounds(width: number, height: number) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const depthDemand = sinY * halfWidth + sinX * halfHeight;
  const perspective = Math.max(
    COVER_WALL_VIEW.minPerspective,
    width,
    height,
    2 * depthDemand / normalZ,
  );
  const denominator = COVER_WALL_VIEW.scale * (normalZ - depthDemand / perspective);

  // Bound the inverse projection of the viewport for P * Rx * Ry * Rz * scale.
  // The perspective choice keeps the denominator positive throughout the allowed pose range.
  return {
    perspective,
    halfWidth: (halfWidth + halfHeight * sinZ) / denominator,
    halfHeight: (halfHeight + halfWidth * (sinZ + sinX * sinY)) / denominator,
  };
}
