'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface RewardFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

export async function createRewardAction(_prev: RewardFormState, formData: FormData): Promise<RewardFormState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const name = String(formData.get('name') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const requiredPoints = Number(formData.get('requiredPoints'));
  const eligibleTierId = String(formData.get('eligibleTierId') ?? '').trim() || null;
  const quantityAvailableRaw = String(formData.get('quantityAvailable') ?? '').trim();
  const quantityAvailable = quantityAvailableRaw ? Number(quantityAvailableRaw) : null;

  if (!name) return { status: 'error', message: 'Name is required.' };
  if (!Number.isFinite(requiredPoints) || requiredPoints <= 0) {
    return { status: 'error', message: 'Required points must be a positive number.' };
  }

  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('rewards')
    .insert({
      name,
      description: description || null,
      required_points: requiredPoints,
      eligible_tier_id: eligibleTierId,
      quantity_available: quantityAvailable,
      status: 'active',
    })
    .select('id')
    .single();
  if (error) return { status: 'error', message: error.message };

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'reward.create',
    entityType: 'rewards',
    entityId: data.id,
    after: { name, requiredPoints, eligibleTierId, quantityAvailable },
  });

  revalidatePath('/admin/rewards');
  return { status: 'success', message: 'Reward created.' };
}

export async function setRewardStatusAction(formData: FormData): Promise<void> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!id || !status) return;

  const db = getServiceRoleClient();
  const { error } = await db.from('rewards').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'reward.status_change',
    entityType: 'rewards',
    entityId: id,
    after: { status },
  });

  revalidatePath('/admin/rewards');
}
