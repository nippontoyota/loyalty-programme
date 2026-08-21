'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface OfferFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

export async function createOfferAction(_prev: OfferFormState, formData: FormData): Promise<OfferFormState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const title = String(formData.get('title') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const eligibleTierId = String(formData.get('eligibleTierId') ?? '').trim() || null;
  const startsAt = String(formData.get('startsAt') ?? '').trim() || null;
  const endsAt = String(formData.get('endsAt') ?? '').trim() || null;

  if (!title || !description) {
    return { status: 'error', message: 'Title and description are required.' };
  }

  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('offers')
    .insert({
      title,
      description,
      eligible_tier_id: eligibleTierId,
      starts_at: startsAt,
      ends_at: endsAt,
      status: 'active',
      created_by: admin.email,
    })
    .select('id')
    .single();
  if (error) return { status: 'error', message: error.message };

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'offer.create',
    entityType: 'offers',
    entityId: data.id,
    after: { title, eligibleTierId, startsAt, endsAt },
  });

  revalidatePath('/admin/offers');
  return { status: 'success', message: 'Offer created.' };
}

export async function setOfferStatusAction(formData: FormData): Promise<void> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!id || !status) return;

  const db = getServiceRoleClient();
  const { error } = await db.from('offers').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'offer.status_change',
    entityType: 'offers',
    entityId: id,
    after: { status },
  });

  revalidatePath('/admin/offers');
}
