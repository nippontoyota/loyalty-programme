'use server';

import { revalidatePath } from 'next/cache';
import { loadConfigStore } from '../../../../../../src/lib/config';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { adjustPoints, redeemPoints, reverseTransaction } from '../../../../../../src/lib/loyalty';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface AdjustPointsState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

export async function adjustCustomerPointsAction(
  _prev: AdjustPointsState,
  formData: FormData
): Promise<AdjustPointsState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const customerId = String(formData.get('customerId') ?? '');
  const direction = String(formData.get('direction') ?? 'add');
  const amount = Number(formData.get('points'));
  const reason = String(formData.get('reason') ?? '').trim();
  const reference = String(formData.get('reference') ?? '').trim();

  if (!customerId) return { status: 'error', message: 'Missing customer.' };
  if (!Number.isFinite(amount) || amount <= 0) return { status: 'error', message: 'Enter a positive point amount.' };
  if (!reason) return { status: 'error', message: 'A reason is required for every manual adjustment.' };

  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);

  try {
    const result = await adjustPoints(db, config, {
      customerId,
      points: direction === 'remove' ? -amount : amount,
      reason,
      adminActor: admin.email,
      reference: reference || undefined,
    });

    revalidatePath(`/admin/customers/${customerId}`);

    if (result.unallocatedShortfall > 0) {
      return {
        status: 'success',
        message: `Adjustment recorded. Note: ${result.unallocatedShortfall} points exceeded the customer's active lot balance and were removed via ledger only.`,
      };
    }
    return { status: 'success', message: 'Adjustment recorded.' };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Failed to adjust points.' };
  }
}

export interface RedeemPointsState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

/**
 * Staff-mediated redemption (Loyalty_Redemption_Plan.xlsx) — the
 * customer is physically present, staff picks the category and enters
 * the points to deduct, capped server-side by the category's `rewards`
 * row. See src/lib/loyalty/redemption.ts.
 */
export async function redeemCustomerPointsAction(_prev: RedeemPointsState, formData: FormData): Promise<RedeemPointsState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const customerId = String(formData.get('customerId') ?? '');
  const rewardId = String(formData.get('rewardId') ?? '');
  const points = Number(formData.get('redeemPoints'));
  const reference = String(formData.get('redeemReference') ?? '').trim();

  if (!customerId || !rewardId) return { status: 'error', message: 'Missing customer or category.' };
  if (!Number.isFinite(points) || points <= 0) return { status: 'error', message: 'Enter a positive point amount.' };
  if (!reference) return { status: 'error', message: 'A reference is required for every redemption.' };

  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);

  try {
    const result = await redeemPoints(db, config, {
      customerId,
      rewardId,
      points,
      reference,
      adminActor: admin.email,
    });

    revalidatePath(`/admin/customers/${customerId}`);
    return { status: 'success', message: `Redeemed ${result.points} points for ${result.categoryName}.` };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Failed to redeem points.' };
  }
}

export interface ReverseInvoiceState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

/**
 * The admin-action trigger reverseTransaction's own header comment
 * calls out as missing — TopServ's Financial Report shape carries no
 * cancellation signal, so this is currently the only way a reversal
 * happens (brief section 19/24).
 */
export async function reverseInvoiceAction(_prev: ReverseInvoiceState, formData: FormData): Promise<ReverseInvoiceState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const customerId = String(formData.get('customerId') ?? '');
  const transactionId = String(formData.get('transactionId') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (!transactionId) return { status: 'error', message: 'Missing invoice.' };
  if (!reason) return { status: 'error', message: 'A reason is required to reverse an invoice.' };

  const db = getServiceRoleClient();

  try {
    const outcome = await reverseTransaction(db, transactionId, 'cancelled', reason, admin.email);

    if (outcome.kind === 'no_earning_found') {
      return { status: 'error', message: 'No earning entry exists for this invoice — nothing to reverse.' };
    }
    if (outcome.kind === 'already_reversed') {
      return { status: 'error', message: 'This invoice has already been reversed.' };
    }

    await writeAuditLog(db, {
      actorType: 'admin',
      actor: admin.email,
      action: 'transaction.reverse',
      entityType: 'transactions',
      entityId: transactionId,
      // customerId included so the audit log page can link this entry
      // straight to the customer's profile (it otherwise only carries
      // the transaction id, which isn't independently browsable).
      after: { reversedPoints: outcome.points, customerId },
      reason,
    });

    revalidatePath(`/admin/customers/${customerId}`);
    return { status: 'success', message: `Reversed — ${outcome.points} points clawed back.` };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Failed to reverse invoice.' };
  }
}
