import { PLANS } from "@/lib/plans";

const TEAM_SIZES = [5, 10, 15, 25, 50];
const TYPICAL_BASE = 49;
const TYPICAL_PER_EMPLOYEE = 6;

function blossomMonthly(employees: number): number {
  const plan = PLANS.find((item) => item.employeeLimit == null || employees <= item.employeeLimit);
  return (plan ?? PLANS[PLANS.length - 1]).monthlyPrice;
}

function typicalMonthly(employees: number): number {
  return TYPICAL_BASE + TYPICAL_PER_EMPLOYEE * employees;
}

const ROWS = TEAM_SIZES.map((employees) => {
  const blossom = blossomMonthly(employees);
  const typical = typicalMonthly(employees);
  return { employees, blossom, typical, saved: Math.max(0, typical - blossom) };
});

const WIDTH = 560;
const HEIGHT = 340;
const MARGIN = { top: 28, right: 12, bottom: 46, left: 52 };
const PLOT_W = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const Y_MAX = 400;
const Y_TICKS = [0, 100, 200, 300, 400];

const BLOSSOM_COLOR = "var(--pine)";
const TYPICAL_COLOR = "#b9c3d1";

function y(value: number): number {
  return MARGIN.top + PLOT_H - (value / Y_MAX) * PLOT_H;
}

export function PricingComparisonChart() {
  const groupW = PLOT_W / ROWS.length;
  const barW = Math.min(34, groupW * 0.32);
  const gap = 6;

  return (
    <figure className="w-full rounded-2xl border border-line bg-white p-4 text-ink shadow-sm sm:p-5">
      <figcaption>
        <p className="font-display text-lg leading-snug text-pine-deep sm:text-xl">Monthly payroll software cost by team size</p>
        <p className="mt-1 text-xs leading-5 text-muted">Blossom Payroll flat rate compared with typical per-employee pricing</p>
      </figcaption>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: BLOSSOM_COLOR }} />
          Blossom Payroll
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: TYPICAL_COLOR }} />
          Typical per-employee pricing
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-labelledby="pricing-chart-title pricing-chart-desc"
        className="mt-2 h-auto w-full"
        fontFamily="var(--font-outfit), system-ui, sans-serif"
      >
        <title id="pricing-chart-title">Monthly cost: Blossom Payroll vs. typical per-employee pricing</title>
        <desc id="pricing-chart-desc">
          {ROWS.map((row) => `${row.employees} employees: Blossom $${row.blossom}, typical $${row.typical}.`).join(" ")}
        </desc>

        {Y_TICKS.map((tick) => (
          <g key={tick}>
            <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
            <text x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={12} fill="var(--muted)">
              ${"$"}{tick}
            </text>
          </g>
        ))}

        {ROWS.map((row, index) => {
          const center = MARGIN.left + groupW * index + groupW / 2;
          const blossomX = center - gap / 2 - barW;
          const typicalX = center + gap / 2;
          return (
            <g key={row.employees}>
              <rect x={blossomX} y={y(row.blossom)} width={barW} height={y(0) - y(row.blossom)} fill={BLOSSOM_COLOR} rx={2} />
              <text x={blossomX + barW / 2} y={y(row.blossom) - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--pine-deep)">
                ${"$"}{row.blossom}
              </text>
              <rect x={typicalX} y={y(row.typical)} width={barW} height={y(0) - y(row.typical)} fill={TYPICAL_COLOR} rx={2} />
              <text x={typicalX + barW / 2} y={y(row.typical) - 6} textAnchor="middle" fontSize={12} fill="var(--ink)">
                ${"$"}{row.typical}
              </text>
              <text x={center} y={HEIGHT - MARGIN.bottom + 20} textAnchor="middle" fontSize={13} fill="var(--ink)">
                {row.employees}
              </text>
            </g>
          );
        })}

        <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(0)} y2={y(0)} stroke="var(--muted)" strokeWidth={1} />
        <text x={MARGIN.left + PLOT_W / 2} y={HEIGHT - 6} textAnchor="middle" fontSize={12} fill="var(--muted)">
          Employees on payroll
        </text>
      </svg>

      <table className="mt-3 w-full border-collapse text-left text-xs sm:text-sm">
        <caption className="sr-only">Monthly cost comparison by number of employees</caption>
        <thead>
          <tr className="border-b border-line text-muted">
            <th scope="col" className="py-2 pr-2 font-medium">Employees</th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">Blossom</th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">Typical</th>
            <th scope="col" className="py-2 text-right font-medium">You save</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.employees} className="border-b border-line/70 last:border-0">
              <th scope="row" className="py-1.5 pr-2 font-medium text-ink">{row.employees}</th>
              <td className="py-1.5 pr-2 text-right font-semibold text-pine-deep">${"$"}{row.blossom}/mo</td>
              <td className="py-1.5 pr-2 text-right text-muted">${"$"}{row.typical}/mo</td>
              <td className="py-1.5 text-right text-ink">${"$"}{row.saved}/mo</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 text-[11px] leading-4 text-muted">
        Blossom Payroll: $49/mo up to 15 employees, $99/mo up to 50, $199/mo unlimited. Typical per-employee pricing is an illustrative estimate of $49 base + $6 per employee per month, not a quote from any specific company.
      </p>
    </figure>
  );
}
