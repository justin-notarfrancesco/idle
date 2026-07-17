/**
 * Public entry point for the opportunity-cost analysis. Client-safe: pure
 * math over ledger entries and rate strings — rate types come from
 * `lib/rates/types`, never the server-only `lib/rates` index.
 */

export {
  CHECKING_APY_PCT,
  accrualOverMs,
  annualizedYieldLost,
  monthToDateWindow,
  thirteenWeekBillYield,
  trailingYearWindow,
  yieldLost,
  type BillYield,
  type DailyBalance,
  type DateWindow,
  type OpportunityRates,
  type YieldLost,
} from "./opportunity-cost";

export { dailyAccountBalances } from "./balances";

export {
  ACTIVITY_CSV_HEADER,
  AUDIT_LOG_CSV_HEADER,
  activityActors,
  activityCsv,
  auditLogCsv,
  buildActivityRows,
  filterActivity,
  isEmptyFilter,
  type ActivityDirection,
  type ActivityFilter,
  type ActivityRow,
} from "./activity";

export {
  BURN_BUFFER_MONTHS,
  LADDER_PRESETS,
  blendedYieldPct,
  faceFromPrice,
  ladderGuardrails,
  monthlyBurnCents,
  planLadder,
  presetWeights,
  rebalanceWeights,
  type LadderGuardrails,
  type LadderPlan,
  type LadderPlanInput,
  type LadderPresetId,
  type LadderRung,
  type LadderWeights,
  type YieldPart,
} from "./ladder";
