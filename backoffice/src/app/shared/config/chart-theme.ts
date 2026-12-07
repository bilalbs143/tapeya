import type { ApexOptions } from 'apexcharts';

/**
 * App-wide ApexCharts defaults (ApexCharts merges `window.Apex` into every
 * chart). Page configs only declare what is specific to that chart — series,
 * type, height, colours — and inherit the house style from here:
 *
 * - quiet axes (no axis line/ticks, 11px muted labels), dashed horizontal grid
 * - rounded bar ends, round legend dots, no data-label drop shadows
 * - short ease-out animations, no staggered "gradual" entry
 *
 * Colours are CSS variables so light/dark flips without re-rendering.
 * Tooltip / legend chrome lives in globals.css (`.apexcharts-*`), also tokenised.
 */
export const CHART_THEME: ApexOptions = {
  chart: {
    fontFamily: 'inherit',
    foreColor: 'var(--n-60)',
    parentHeightOffset: 0,
    toolbar: { show: false },
    zoom: { enabled: false },
    animations: {
      enabled: true,
      speed: 420,
      animateGradually: { enabled: false },
      dynamicAnimation: { enabled: true, speed: 280 },
    },
  },
  grid: {
    borderColor: 'var(--n-20)',
    strokeDashArray: 3,
    xaxis: { lines: { show: false } },
    padding: { top: -4, left: 4, right: 8, bottom: 0 },
  },
  xaxis: {
    axisBorder: { show: false },
    axisTicks: { show: false },
    labels: { style: { fontSize: '11px' } },
    crosshairs: { stroke: { color: 'var(--n-30)', dashArray: 3, width: 1 } },
    tooltip: { enabled: false },
  },
  yaxis: {
    labels: { style: { fontSize: '11px' } },
  },
  dataLabels: {
    style: { fontSize: '11px', fontWeight: 600 },
    dropShadow: { enabled: false },
  },
  legend: {
    fontSize: '12px',
    fontWeight: 500,
    labels: { colors: 'var(--n-70)' },
    markers: { size: 5, shape: 'circle', strokeWidth: 0 },
    itemMargin: { horizontal: 10, vertical: 4 },
  },
  markers: {
    strokeColors: 'var(--n-00)',
    strokeWidth: 2,
    hover: { sizeOffset: 2 },
  },
  plotOptions: {
    bar: { borderRadius: 4, borderRadiusApplication: 'end' },
    pie: {
      expandOnClick: false,
      donut: {
        labels: {
          name: { fontSize: '12px', fontWeight: 500 },
          value: { fontSize: '22px', fontWeight: 600 },
          total: { fontSize: '12px', fontWeight: 500 },
        },
      },
    },
  },
  states: {
    hover: { filter: { type: 'darken' } },
    active: { filter: { type: 'none' } },
  },
  tooltip: {
    style: { fontSize: '12px' },
  },
};

/** Install the defaults once, before any chart renders (called from `main.ts`). */
export function applyChartTheme(): void {
  (globalThis as unknown as { Apex?: ApexOptions }).Apex = CHART_THEME;
}
