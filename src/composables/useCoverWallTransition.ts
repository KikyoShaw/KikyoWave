import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue';

interface CameraPose {
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  scale: number;
  perspective: number;
}

interface RowGeometry {
  source: string;
  offset: number;
  height: number;
}

interface ColumnPlacement {
  x: number;
  width: number;
}

interface ColumnGeometry extends ColumnPlacement {
  trackY: number;
  scrollTravel: number;
  focused: boolean;
  track: HTMLElement;
  groupHeight: number;
  groups: HTMLElement[];
  cardsByGroup: HTMLElement[][];
  rows: RowGeometry[];
  rowsBySource: Map<string, RowGeometry>;
}

interface ColumnSnapshot extends ColumnGeometry {
  cards: Set<HTMLElement>;
  clickedRow?: { source: string; cycle: number };
}

interface Snapshot {
  revision: number;
  root: HTMLElement | null;
  scene: HTMLElement | null;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  pose: CameraPose;
  columns: Map<HTMLElement, ColumnSnapshot>;
}

interface AnimationPlan {
  element: HTMLElement;
  from: string;
  to: string;
  origin?: string;
}

const TRANSITION_DURATION_MS = 500;
const GEOMETRY_PADDING_PX = 4;
const TRANSITION_OPTIONS: KeyframeAnimationOptions = {
  duration: TRANSITION_DURATION_MS,
  easing: 'cubic-bezier(.22,.7,.25,1)',
  fill: 'none',
};

function customNumber(style: CSSStyleDeclaration, name: string, fallback: number) {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

function cameraPose(root: HTMLElement, flat = root.classList.contains('is-card-focus')): CameraPose {
  const style = getComputedStyle(root);
  return {
    rotateX: flat ? 0 : customNumber(style, '--wall-base-rotate-x', 0)
      + customNumber(style, '--wall-drag-rotate-x', 0),
    rotateY: flat ? 0 : customNumber(style, '--wall-base-rotate-y', 0)
      + customNumber(style, '--wall-drag-rotate-y', 0),
    rotateZ: flat ? 0 : customNumber(style, '--wall-drag-rotate-z', 0),
    scale: flat ? 1 : customNumber(style, '--wall-scene-scale', 1),
    perspective: Math.max(1, customNumber(style, '--wall-perspective', 1000)),
  };
}

function sceneTransform(pose: CameraPose, perspective: number) {
  // Keep matching function lists, including the flat endpoint, so rotations interpolate.
  // Percentage centering must use the NEW scene width, never an old matrix's pixel offset.
  return `translateX(-50%) perspective(${perspective}px) rotateX(${pose.rotateX}deg) rotateY(${pose.rotateY}deg) rotateZ(${pose.rotateZ}deg) scale(${pose.scale})`;
}

function transitionViewBounds(width: number, height: number, from: CameraPose, to: CameraPose) {
  const radians = Math.PI / 180;
  const angleX = Math.max(Math.abs(from.rotateX), Math.abs(to.rotateX)) * radians;
  const angleY = Math.max(Math.abs(from.rotateY), Math.abs(to.rotateY)) * radians;
  const angleZ = Math.max(Math.abs(from.rotateZ), Math.abs(to.rotateZ)) * radians;
  const scale = Math.min(from.scale, to.scale);
  const unbounded = { halfWidth: Infinity, halfHeight: Infinity };
  if (![angleX, angleY, angleZ, scale, to.perspective].every(Number.isFinite)
    || Math.max(angleX, angleY, angleZ) >= Math.PI / 2 || scale <= 0 || to.perspective <= 0) return unbounded;
  const sinX = Math.sin(angleX);
  const sinY = Math.sin(angleY);
  const sinZ = Math.sin(angleZ);
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const denominator = scale * (Math.cos(angleX) * Math.cos(angleY)
    - (sinY * halfWidth + sinX * halfHeight) / to.perspective);
  if (denominator <= 0) return unbounded;
  // The matching transform lists interpolate inside this angle/scale envelope.
  return {
    halfWidth: (halfWidth + halfHeight * sinZ) / denominator + GEOMETRY_PADDING_PX,
    halfHeight: (halfHeight + halfWidth * (sinZ + sinX * sinY)) / denominator + GEOMETRY_PADDING_PX,
  };
}

function columnPlacement(column: HTMLElement): ColumnPlacement | null {
  const width = column.offsetWidth;
  if (width <= 0) return null;
  const style = getComputedStyle(column);
  const x = column.offsetLeft + customNumber(style, '--wall-column-x',
    customNumber(style, '--wall-column-initial-x', 0));
  return Number.isFinite(x) ? { x, width } : null;
}

function columnGeometry(column: HTMLElement, placement: ColumnPlacement, maxPlaybackRate: number, previous?: ColumnSnapshot): ColumnGeometry | null {
  const track = previous?.track.parentElement === column
    ? previous.track
    : column.querySelector<HTMLElement>('.cover-wall__track');
  if (!track) return null;
  // Source/size changes cancel the snapshot; only unchanged repeated nodes are reused here.
  const reuseNodes = previous?.track === track
    && previous.groups.length === track.childElementCount
    && previous.groups.every((group, index) => track.children[index] === group
      && group.childElementCount === previous.cardsByGroup[index]!.length);
  const groups = reuseNodes
    ? previous.groups
    : Array.from(track.querySelectorAll<HTMLElement>('.cover-wall__group'));
  const firstGroup = groups[0];
  if (!firstGroup) return null;
  const { x, width } = placement;
  const focused = column.classList.contains('is-focus-column');
  const trackStyle = getComputedStyle(track);
  const transform = trackStyle.transform;
  // Position and scrolling phase remain live even when the local row layout is unchanged.
  const trackY = transform === 'none' ? 0 : new DOMMatrix(transform).m42;
  if (!Number.isFinite(trackY)) return null;
  const cardsByGroup = reuseNodes
    ? previous.cardsByGroup
    : groups.map(group => Array.from(group.querySelectorAll<HTMLElement>('.cover-card')));
  // Both focus endpoints are remeasured: switching the enlarged row can preserve the width.
  const reuseRows = reuseNodes && !previous.focused && !focused && previous.width === width;
  const groupHeight = reuseRows ? previous.groupHeight : firstGroup.offsetHeight;
  if (groupHeight <= 0) return null;
  let rows: RowGeometry[];
  let rowsBySource: Map<string, RowGeometry>;
  if (reuseRows) {
    rows = previous.rows;
    rowsBySource = previous.rowsBySource;
  } else {
    const groupOffset = firstGroup.offsetTop;
    rows = cardsByGroup[0]!.map(card => ({
      source: card.querySelector<HTMLImageElement>('img')?.src ?? '',
      // The group and card share an offsetParent; subtract the repeated group's layout offset.
      offset: card.offsetTop - groupOffset,
      height: card.offsetHeight,
    }));
    rowsBySource = new Map(rows.filter(row => row.source).map(row => [row.source, row]));
  }
  const duration = customNumber(trackStyle, '--column-duration', 0);
  // Use the permitted rate ceiling, including a speed request not applied by WAAPI yet.
  const scrollTravel = duration > 0
    ? groupHeight / duration * maxPlaybackRate * TRANSITION_DURATION_MS
    : Infinity;
  return { x, width, trackY, scrollTravel, focused, track, groupHeight, groups, cardsByGroup, rows, rowsBySource };
}

function intersects(start: number, end: number, minimum: number, maximum: number) {
  return end >= minimum && start <= maximum;
}

export function useCoverWallTransition(wall: Ref<HTMLElement | null>, motionAllowed: () => boolean, maxPlaybackRate: number) {
  let mounted = false;
  let disposed = false;
  let revision = 0;
  let captured: Snapshot | null = null;
  let animations: Animation[] = [];

  function releaseSnapshot(snapshot: Snapshot | null) {
    if (!snapshot) return;
    snapshot.columns.clear();
    snapshot.root = null;
    snapshot.scene = null;
  }

  function cancel() {
    revision += 1;
    releaseSnapshot(captured);
    captured = null;
    for (const animation of animations) animation.cancel();
    animations = [];
  }

  function canAnimate(root: HTMLElement | null): root is HTMLElement {
    return mounted && !disposed && motionAllowed() && root !== null && root.isConnected
      && typeof root.animate === 'function' && typeof DOMMatrix !== 'undefined';
  }

  function capture(clickedCard?: HTMLElement, nextFocusWidth?: number): Snapshot | null {
    // Interruptions deliberately reveal canonical geometry before taking the next snapshot.
    cancel();
    const root = wall.value;
    if (!canAnimate(root)) return null;
    const scene = root.querySelector<HTMLElement>('.cover-wall__scene');
    if (!scene || scene.offsetWidth <= 0 || scene.offsetHeight <= 0) return null;
    const snapshot: Snapshot = {
      revision,
      root,
      scene,
      width: scene.offsetWidth,
      height: scene.offsetHeight,
      viewportWidth: root.clientWidth,
      viewportHeight: root.clientHeight,
      pose: cameraPose(root),
      columns: new Map(),
    };
    const nextPose = cameraPose(root, nextFocusWidth !== undefined);
    const bounds = transitionViewBounds(snapshot.viewportWidth, snapshot.viewportHeight, snapshot.pose, nextPose);
    const placements = new Map<HTMLElement, ColumnPlacement>();
    for (const column of scene.querySelectorAll<HTMLElement>('.cover-wall__column')) {
      const placement = columnPlacement(column);
      if (placement) placements.set(column, placement);
    }
    const ordered = [...placements.entries()].sort((left, right) => left[1].x - right[1].x);
    const centerX = snapshot.width / 2;
    const nextColumn = clickedCard?.closest<HTMLElement>('.cover-wall__column');
    let anchor = nextColumn ? placements.get(nextColumn) : undefined;
    if (nextFocusWidth === undefined) {
      for (const [, placement] of ordered) {
        if (!anchor || Math.abs(placement.x + placement.width / 2 - centerX)
          < Math.abs(anchor.x + anchor.width / 2 - centerX)) anchor = placement;
      }
    }
    const gap = customNumber(getComputedStyle(root), '--wall-gap', 12);
    const contiguous = ordered.every(([, placement], index) => index === 0
      || Math.abs(placement.x - ordered[index - 1]![1].x - ordered[index - 1]![1].width - gap) <= GEOMETRY_PADDING_PX);
    const coversCenter = ordered.length > 0 && ordered[0]![1].x <= centerX
      && ordered[ordered.length - 1]![1].x + ordered[ordered.length - 1]![1].width >= centerX;
    // Focus re-centers one anchor and changes at most the old/new focus widths.
    // If those layout assumptions cannot be established, keep all old columns.
    let travel = Infinity;
    if (anchor && contiguous && coversCenter && (nextFocusWidth === undefined
      || Number.isFinite(nextFocusWidth) && nextFocusWidth > 0)) {
      const maxWidth = Math.max(nextFocusWidth ?? 0, ...ordered.map(([, placement]) => placement.width));
      travel = Math.abs(anchor.x + anchor.width / 2 - centerX) + maxWidth * 2 + GEOMETRY_PADDING_PX;
    }
    const minimumX = centerX - bounds.halfWidth - travel;
    const maximumX = centerX + bounds.halfWidth + travel;
    for (const [column, placement] of placements) {
      if (!intersects(placement.x, placement.x + placement.width, minimumX, maximumX)) continue;
      const geometry = columnGeometry(column, placement, maxPlaybackRate);
      if (!geometry) continue;
      const clickedGroup = clickedCard && column.contains(clickedCard)
        ? clickedCard.closest<HTMLElement>('.cover-wall__group') : null;
      const clickedCycle = clickedGroup ? geometry.groups.indexOf(clickedGroup) : -1;
      snapshot.columns.set(column, {
        ...geometry,
        cards: new Set(geometry.cardsByGroup.flat()),
        clickedRow: clickedCycle >= 0 ? {
          source: clickedCard?.querySelector<HTMLImageElement>('img')?.src ?? '',
          cycle: clickedCycle,
        } : undefined,
      });
    }
    captured = snapshot;
    return snapshot;
  }

  async function play(snapshot: Snapshot | null): Promise<void> {
    if (!snapshot || snapshot !== captured || snapshot.revision !== revision) return;
    const root = wall.value;
    const scene = snapshot.scene;
    if (!canAnimate(root) || root !== snapshot.root || !scene || !root.contains(scene)
      || root.clientWidth !== snapshot.viewportWidth || root.clientHeight !== snapshot.viewportHeight
      || scene.offsetHeight !== snapshot.height) {
      cancel();
      return;
    }
    const playRevision = revision;
    const nextWidth = scene.offsetWidth;
    if (nextWidth <= 0) {
      cancel();
      return;
    }
    const pose = cameraPose(root);
    const plans: AnimationPlan[] = [{
      element: scene,
      from: sceneTransform(snapshot.pose, pose.perspective),
      to: sceneTransform(pose, pose.perspective),
    }];
    const bounds = transitionViewBounds(root.clientWidth, root.clientHeight, snapshot.pose, pose);
    const minimumX = nextWidth / 2 - bounds.halfWidth;
    const maximumX = nextWidth / 2 + bounds.halfWidth;
    const centerY = snapshot.height / 2;
    const centerShift = (nextWidth - snapshot.width) / 2;

    // Reject a column's entire swept interval before querying its groups or row geometry.
    // Finish every geometry read before starting WAAPI effects on any element.
    for (const [column, previous] of snapshot.columns) {
      if (!scene.contains(column)) continue;
      const placement = columnPlacement(column);
      if (!placement) continue;
      const oldX = previous.x + centerShift;
      if (!intersects(Math.min(oldX, placement.x), Math.max(oldX + previous.width, placement.x + placement.width),
        minimumX, maximumX)) continue;
      const next = columnGeometry(column, placement, maxPlaybackRate, previous);
      if (!next) continue;
      // A track can wrap by one full group while the geometry interpolates. Keep all rows
      // in that case; a simple velocity margin alone would omit the arriving copies.
      const mayWrap = !Number.isFinite(next.scrollTravel)
        || next.trackY - next.scrollTravel <= -next.groupHeight
        || next.trackY + next.scrollTravel >= 0;
      const minimumY = mayWrap ? -Infinity : centerY - bounds.halfHeight - next.scrollTravel;
      const maximumY = mayWrap ? Infinity : centerY + bounds.halfHeight + next.scrollTravel;
      if (oldX !== next.x || previous.width !== next.width) {
        plans.push({
          element: column,
          from: `translate3d(${oldX}px, 0, 0) scaleX(${previous.width / next.width})`,
          to: `translate3d(${next.x}px, 0, 0) scaleX(1)`,
          origin: '0 0',
        });
      }
      // Match every repeated group with one common cycle shift. Independent nearest-row
      // rounding can skip or overlap visible copies when a short sequence changes height.
      let anchorRow: RowGeometry | undefined;
      let anchorGroup = 0;
      let anchorDistance = Infinity;
      for (const row of next.rows) {
        if (!previous.rowsBySource.has(row.source)) continue;
        if (previous.clickedRow && row.source !== previous.clickedRow.source) continue;
        const group = Math.round((centerY - next.trackY - row.offset - row.height / 2) / next.groupHeight);
        const y = next.trackY + group * next.groupHeight + row.offset + row.height / 2;
        const distance = Math.abs(y - centerY);
        if (distance < anchorDistance) {
          anchorRow = row;
          anchorGroup = group;
          anchorDistance = distance;
        }
      }
      const oldAnchor = anchorRow && previous.rowsBySource.get(anchorRow.source);
      const oldAnchorGroup = previous.clickedRow?.cycle ?? (oldAnchor
        ? Math.round((centerY - previous.trackY - oldAnchor.offset - oldAnchor.height / 2) / previous.groupHeight)
        : anchorGroup);
      const cycleShift = oldAnchorGroup - anchorGroup;
      for (const [groupIndex] of next.groups.entries()) {
        const groupY = next.trackY + groupIndex * next.groupHeight;
        const oldGroupY = previous.trackY + (groupIndex + cycleShift) * previous.groupHeight;
        if (!intersects(Math.min(groupY, oldGroupY),
          Math.max(groupY + next.groupHeight, oldGroupY + previous.groupHeight), minimumY, maximumY)) continue;
        const cards = next.cardsByGroup[groupIndex]!;
        for (const [rowIndex, card] of cards.entries()) {
          if (!previous.cards.has(card)) continue;
          const row = next.rows[rowIndex];
          const oldRow = row && previous.rowsBySource.get(row.source);
          if (!row || !oldRow || row.height <= 0 || oldRow.height <= 0) continue;
          const newY = groupY + row.offset;
          const oldY = oldGroupY + oldRow.offset;
          if (!intersects(Math.min(oldY, newY), Math.max(oldY + oldRow.height, newY + row.height),
            minimumY, maximumY)) continue;
          const deltaY = oldY - newY;
          if (deltaY === 0 && oldRow.height === row.height) continue;
          plans.push({
            element: card,
            from: `translate3d(0, ${deltaY}px, 0) scaleY(${oldRow.height / row.height})`,
            to: 'translate3d(0, 0, 0) scaleY(1)',
            origin: '0 0',
          });
        }
      }
    }
    captured = null;
    releaseSnapshot(snapshot);

    try {
      const finished: Promise<void>[] = [];
      for (const plan of plans) {
        const origin = plan.origin ? { transformOrigin: plan.origin } : {};
        const animation = plan.element.animate([
          { transform: plan.from, ...origin },
          { transform: plan.to, ...origin },
        ], TRANSITION_OPTIONS);
        animations.push(animation);
        // Attach immediately: cancel and partial setup failure must never reject unhandled.
        finished.push(animation.finished.then(() => {}, () => {}));
      }
      plans.length = 0;
      await Promise.all(finished);
    } catch {
      // A detached/unsupported target leaves the fully committed canonical layout visible.
      if (playRevision === revision) cancel();
    } finally {
      if (playRevision === revision) {
        for (const animation of animations) animation.cancel();
        animations = [];
      }
    }
  }

  watch(motionAllowed, (allowed) => {
    if (!allowed) cancel();
  }, { flush: 'sync' });

  onMounted(() => { mounted = true; });
  onBeforeUnmount(() => {
    mounted = false;
    disposed = true;
    cancel();
  });

  return { capture, play, cancel };
}
