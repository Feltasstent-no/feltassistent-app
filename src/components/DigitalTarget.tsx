import { useId, type ReactNode } from 'react';
import {
  BLACK_FROM_RING,
  DIRECTION_GLYPH,
  ESTIMATE_NOTICE,
  INNER_TEN_RADIUS,
  RING_VALUES,
  formatDecimal,
  estimatedPlacements,
  pinToWindow,
  ringLabels,
  ringOuterRadius,
  scoreZone,
  visibleExtent,
  type MeasuredHit,
  type ScoreZone,
  type ShotPlacement,
  type TargetSeriesView,
  type TargetShotView,
  type ZoomMode,
} from '../lib/target-display';

interface Props {
  view: TargetSeriesView;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  showNumbers?: boolean;
  highlightLast?: boolean;
  compact?: boolean;
  zoom?: ZoomMode;
  /** Real hit positions from an electronic target, aligned with view.shots. Never derived. */
  measuredHits?: (MeasuredHit | null)[];
  /** When given and shots are pinned to the edge, a tappable «Vis hele skiva» is shown. */
  onShowFull?: () => void;
  label?: string;
  className?: string;
}

const SIZE = 200;
const C = SIZE / 2;
const R = 94;
const WINDOW = C - 1;
const PAPER = '#f3f0e7';
const BLACK = '#1c1f24';
const INK = '#2a2e35';
const LINE_ON_BLACK = '#d9d4c5';
const SELECT = '#0369a1';
const LAST = '#f59e0b';
const INNER = '#10b981';
const MARKER = '#fbfaf6';
const TEXT_DARK = '#111827';
const STRIP_LABEL_W = 62;
const STRIP_ROW = 15;
const CAPTION_H = 10;

const UNPLACED_LABELS: Record<Extract<ShotPlacement, { kind: 'unplaced' }>['reason'], string> = {
  no_direction: 'Uten retning',
  miss: 'Bom',
  invalid: 'Ugyldig',
};

function pt(r: number, deg: number): string {
  const a = (deg * Math.PI) / 180;
  return `${(C + r * Math.sin(a)).toFixed(2)},${(C - r * Math.cos(a)).toFixed(2)}`;
}

/** `scale` is SVG units per full face radius; zoom changes it, marker sizes stay fixed. */

function circlePath(r: number, reverse = false): string {
  const sweep = reverse ? 1 : 0;
  return `M${C - r},${C}A${r},${r} 0 1 ${sweep} ${C + r},${C}A${r},${r} 0 1 ${sweep} ${C - r},${C}Z`;
}

function zonePath(zone: ScoreZone, scale: number): string {
  const ro = zone.outer * scale;
  const ri = zone.inner * scale;
  if (!zone.sector) return ri > 0 ? `${circlePath(ro)}${circlePath(ri, true)}` : circlePath(ro);
  const { start, end } = zone.sector;
  if (ri === 0) return `M${C},${C}L${pt(ro, start)}A${ro},${ro} 0 0 1 ${pt(ro, end)}Z`;
  return `M${pt(ro, start)}A${ro},${ro} 0 0 1 ${pt(ro, end)}L${pt(ri, end)}A${ri},${ri} 0 0 0 ${pt(ri, start)}Z`;
}

function valueText(shot: TargetShotView): string {
  if (!shot.valid || shot.points === null) return '?';
  if (shot.notation.trim().toUpperCase() === 'M') return 'M';
  return String(shot.points);
}

function polar(radius: number, angle: number, scale: number) {
  const a = (angle * Math.PI) / 180;
  return { x: C + radius * scale * Math.sin(a), y: C - radius * scale * Math.cos(a) };
}

/**
 * Digital target view. Each shot is drawn at its read arrow, at the distance its decimal gives inside
 * the ring it scored in; this is an estimate, not a measured hit. Shots without an arrow are listed
 * below the face instead of being guessed. Shots with identical data share one position and are drawn
 * on top of each other unchanged; the selected shot is drawn last. Real measured hits, when supplied,
 * are drawn at their position with a distinct style.
 */
export default function DigitalTarget({
  view,
  selectedIndex = null,
  onSelect,
  showNumbers = true,
  highlightLast = true,
  compact = false,
  zoom = 'auto',
  measuredHits,
  onShowFull,
  label,
  className = '',
}: Props) {
  const titleId = useId();
  const clipId = `face${titleId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const n = view.shots.length;
  const extent = visibleExtent(view, zoom, measuredHits);
  const scale = R / extent;
  const zoomed = extent < 1;
  const placements = estimatedPlacements(view);
  const markerR = compact ? 6.2 : n > 15 ? 4.4 : 5.4;
  const showLabels = !compact || n <= 10;
  const selected = selectedIndex !== null ? view.shots[selectedIndex] ?? null : null;

  const unplaced = view.shots.filter((s) => placements[s.index].kind === 'unplaced' && !measuredHits?.[s.index]);
  const perRow = Math.max(1, Math.floor((SIZE - STRIP_LABEL_W - 4) / (markerR * 2 + 3)));
  const rows = Math.ceil(unplaced.length / perRow);
  const stripHeight = rows > 0 ? 6 + rows * STRIP_ROW : 0;
  const height = SIZE + stripHeight + (compact ? 0 : CAPTION_H);
  const reasons = [...new Set(unplaced.map((s) => (placements[s.index] as { reason: keyof typeof UNPLACED_LABELS }).reason))];
  const anyMeasured = measuredHits?.some(Boolean) ?? false;

  const onFace = (x: number, y: number, measured: boolean) => {
    const pinned = pinToWindow(x - C, y - C, WINDOW - markerR - 1);
    return { x: C + pinned.dx, y: C + pinned.dy, measured, outside: pinned.outside };
  };

  const position = (shot: TargetShotView): { x: number; y: number; measured: boolean; outside?: boolean } | null => {
    const hit = measuredHits?.[shot.index];
    if (hit) return onFace(C + hit.x * scale, C - hit.y * scale, true);
    const p = placements[shot.index];
    if (p.kind === 'placed') {
      const at = polar(p.radius, p.angle, scale);
      return onFace(at.x, at.y, false);
    }
    const k = unplaced.indexOf(shot);
    return {
      x: STRIP_LABEL_W + markerR + 2 + (k % perRow) * (markerR * 2 + 3),
      y: SIZE + 6 + Math.floor(k / perRow) * STRIP_ROW + STRIP_ROW / 2,
      measured: false,
    };
  };

  const outsideCount = view.shots.filter((s) => position(s)?.outside).length;

  const marker = (shot: TargetShotView): ReactNode => {
    const at = position(shot);
    if (!at) return null;
    const placement = placements[shot.index];
    const isSelected = shot.index === selectedIndex;
    const isLast = highlightLast && shot.isLast;
    const uncertainDirection = !at.measured && placement.kind === 'placed' && placement.directionUncertain;
    const pinnedOutside = Boolean(at.outside);
    const r = isSelected ? markerR + 1.2 : markerR;
    const fill = isSelected ? SELECT : isLast ? LAST : MARKER;
    const stroke = isSelected ? '#e0f2fe' : !shot.valid ? '#dc2626' : shot.innerTen ? INNER : BLACK;
    const interactive = Boolean(onSelect);
    const text = showNumbers ? String(shot.number) : valueText(shot);

    return (
      <g
        key={shot.index}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={interactive ? `Skudd ${shot.number}: ${shot.notation || 'mangler'}` : undefined}
        aria-pressed={interactive ? isSelected : undefined}
        onClick={interactive ? () => onSelect?.(shot.index) : undefined}
        onKeyDown={
          interactive
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(shot.index);
                }
              }
            : undefined
        }
        className={interactive ? 'cursor-pointer' : undefined}
      >
        {at.measured ? (
          <rect x={at.x - r} y={at.y - r} width={r * 2} height={r * 2} rx={1.2} fill={fill} stroke={stroke} strokeWidth={1} />
        ) : (
          <circle
            cx={at.x}
            cy={at.y}
            r={r}
            fill={fill}
            fillOpacity={(uncertainDirection || pinnedOutside) && !isSelected ? 0.78 : 1}
            stroke={stroke}
            strokeWidth={shot.innerTen || isSelected ? 1.4 : 0.8}
            strokeDasharray={uncertainDirection || pinnedOutside || !shot.valid ? '1.6 1.2' : undefined}
          />
        )}
        {pinnedOutside && (() => {
          const d = Math.hypot(at.x - C, at.y - C) || 1;
          const ux = (at.x - C) / d;
          const uy = (at.y - C) / d;
          return <line x1={at.x + ux * (r + 0.4)} y1={at.y + uy * (r + 0.4)} x2={at.x + ux * (r + 2.6)} y2={at.y + uy * (r + 2.6)} stroke={isSelected ? SELECT : LAST} strokeWidth={1.6} strokeLinecap="round" pointerEvents="none" />;
        })()}
        {showLabels && (
          <text
            x={at.x}
            y={at.y}
            dy="0.36em"
            textAnchor="middle"
            fontSize={text.length > 1 ? r * 1.05 : r * 1.25}
            fontWeight={700}
            fill={isSelected ? '#ffffff' : TEXT_DARK}
            style={{ fontVariantNumeric: 'tabular-nums' }}
            pointerEvents="none"
          >
            {text}
          </text>
        )}
        {shot.uncertain && <circle cx={at.x + r * 0.78} cy={at.y - r * 0.78} r={1.5} fill="#d97706" stroke={MARKER} strokeWidth={0.4} pointerEvents="none" />}
      </g>
    );
  };

  const ordered = [...view.shots].sort((a, b) => rank(a) - rank(b));
  function rank(s: TargetShotView) {
    if (s.index === selectedIndex) return 2;
    if (highlightLast && s.isLast) return 1;
    return 0;
  }

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${height}`}
      role="img"
      aria-labelledby={titleId}
      className={`block w-full h-auto select-none ${className}`}
      shapeRendering="geometricPrecision"
    >
      <title id={titleId}>
        {`${label ? `${label}: ` : ''}${view.sum} poeng, ${view.innerTens} innertiere, ${n} skudd. Estimert treffplassering etter registrert pilretning og poengverdi, ikke målte treffpunkter.`}
      </title>

      <defs>
        <clipPath id={clipId}>
          <circle cx={C} cy={C} r={WINDOW} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
      {RING_VALUES.map((v) => (
        <circle
          key={v}
          cx={C}
          cy={C}
          r={ringOuterRadius(v) * scale}
          fill={v === 1 ? PAPER : v === BLACK_FROM_RING ? BLACK : 'none'}
          stroke={v > BLACK_FROM_RING ? LINE_ON_BLACK : INK}
          strokeWidth={v === 1 ? 0.9 : 0.55}
        />
      ))}
      <circle cx={C} cy={C} r={INNER_TEN_RADIUS * scale} fill="none" stroke={LINE_ON_BLACK} strokeWidth={0.5} strokeDasharray="1.2 1.2" />

      {ringLabels(extent, R, WINDOW, compact).map(({ value: v, offset, fontSize }) => {
          const fill = v >= BLACK_FROM_RING ? LINE_ON_BLACK : INK;
          return [-1, 1].map((side) => (
            <text key={`${v}${side}`} x={C + side * offset} y={C} dy="0.35em" textAnchor="middle" fontSize={fontSize} fontWeight={600} fill={fill} opacity={0.8} pointerEvents="none" data-ring={v}>
              {v}
            </text>
          ));
        })}
      </g>
      {zoomed && <circle cx={C} cy={C} r={WINDOW} fill="none" stroke={INK} strokeWidth={0.9} pointerEvents="none" />}

      {selected && (() => {
        const zone = scoreZone(selected);
        return zone ? (
          <path
            d={zonePath(zone, scale)}
            clipPath={`url(#${clipId})`}
            fillRule="evenodd"
            fill={SELECT}
            fillOpacity={zone.directionUncertain ? 0.22 : 0.38}
            stroke={SELECT}
            strokeWidth={0.8}
            strokeDasharray={zone.directionUncertain ? '2 2' : undefined}
            pointerEvents="none"
          />
        ) : null;
      })()}

      {ordered.map(marker)}

      {rows > 0 && (
        <g>
          <line x1={4} x2={SIZE - 4} y1={SIZE + 2} y2={SIZE + 2} style={{ stroke: 'var(--border-default)' }} strokeWidth={0.6} />
          <text x={4} y={SIZE + 6 + STRIP_ROW / 2} dy="0.35em" fontSize={compact ? 7 : 5.6} fontWeight={600} style={{ fill: 'var(--text-muted)' }}>
            {reasons.map((r) => UNPLACED_LABELS[r]).join(' / ')}
          </text>
        </g>
      )}

      {!compact && selected && (
        <g pointerEvents="none">
          <rect x={2} y={2} width={56} height={13} rx={6.5} fill={SELECT} />
          <text x={30} y={8.5} dy="0.35em" textAnchor="middle" fontSize={6} fontWeight={700} fill="#ffffff" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {`#${selected.number}  ${selected.decimal !== null ? formatDecimal(selected.decimal) : valueText(selected)}${selected.innerTen ? '*' : ''}  ${
              selected.direction ? DIRECTION_GLYPH[selected.direction] : '–'
            }${selected.directionStatus === 'uncertain' ? '?' : ''}`}
          </text>
        </g>
      )}

      {!compact && (
        <text x={4} y={SIZE + stripHeight + CAPTION_H / 2} dy="0.35em" fontSize={4.6} fontWeight={600} style={{ fill: 'var(--text-muted)' }}>
          {ESTIMATE_NOTICE}
        </text>
      )}
      {zoomed && (
        <text x={SIZE - 4} y={compact ? 9 : 12} textAnchor="end" fontSize={compact ? 7.5 : 5} fontWeight={600} style={{ fill: 'var(--text-muted)' }}>
          {`Zoom ${Math.round(100 / extent) / 100}×`.replace('.', ',')}
        </text>
      )}
      {outsideCount > 0 && (
        <text x={SIZE - 4} y={compact ? 18 : 19} textAnchor="end" fontSize={compact ? 7 : 5.4} fontWeight={600} style={{ fill: 'var(--text-muted)' }}>
          {`${outsideCount} utenfor utsnittet – vist i kanten`}
        </text>
      )}
      {outsideCount > 0 && onShowFull && (
        <g
          role="button"
          tabIndex={0}
          aria-label="Vis hele skiva"
          onClick={onShowFull}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onShowFull();
            }
          }}
          className="cursor-pointer"
        >
          <rect x={SIZE - 50} y={23} width={46} height={12} rx={6} fill="#ffffff" stroke={INK} strokeWidth={0.6} />
          <text x={SIZE - 27} y={29} dy="0.35em" textAnchor="middle" fontSize={5.4} fontWeight={700} fill={TEXT_DARK}>
            Vis hele skiva
          </text>
        </g>
      )}
      {!compact && anyMeasured && (
        <text x={SIZE - 4} y={SIZE - 4} textAnchor="end" fontSize={5} fontWeight={600} style={{ fill: 'var(--text-muted)' }}>
          ■ Målt treff
        </text>
      )}
    </svg>
  );
}
