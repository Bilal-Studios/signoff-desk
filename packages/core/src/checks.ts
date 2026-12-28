import type { CallCheckCode, CapitalCall, CapitalCallCheck, Commitment, Fund } from "./schemas.ts";

/**
 * Deterministic arithmetic check for a single capital call against its fund commitment.
 * The code performs all arithmetic; the language model never calculates expected amounts.
 */
export function evaluateCapitalCall(
  call: CapitalCall,
  fund: Fund,
  commitment: Commitment,
): CapitalCallCheck {
  const expectedEur = Math.round((commitment.committed_eur * call.call_pct) / 100);
  const differenceEur = call.amount_eur - expectedEur;
  const remainingCommitmentEur = commitment.committed_eur - commitment.called_to_date_eur;
  const excessOverCommitmentEur = Math.max(0, call.amount_eur - remainingCommitmentEur);

  let reasonCode: CallCheckCode = "ok";
  if (call.amount_eur > remainingCommitmentEur) {
    reasonCode = "over_commitment";
  } else if (differenceEur !== 0) {
    reasonCode = "amount_mismatch";
  }

  return {
    call_id: call.id,
    fund_id: fund.id,
    fund_name: fund.name,
    vehicle: commitment.vehicle,
    due_date: call.due_date,
    call_pct: call.call_pct,
    amount_eur: call.amount_eur,
    expected_eur: expectedEur,
    difference_eur: differenceEur,
    committed_eur: commitment.committed_eur,
    called_to_date_eur: commitment.called_to_date_eur,
    remaining_commitment_eur: remainingCommitmentEur,
    excess_over_commitment_eur: excessOverCommitmentEur,
    reason_code: reasonCode,
    notice_doc_id: call.notice_doc_id,
  };
}
