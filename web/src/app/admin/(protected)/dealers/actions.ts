'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface DealerFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

export async function createDealerAction(_prev: DealerFormState, formData: FormData): Promise<DealerFormState> {
  const admin = await requireAdminRole(['SUPER_ADMIN']);

  const name = String(formData.get('name') ?? '').trim();
  const branchCode = String(formData.get('branchCode') ?? '').trim().toUpperCase();
  const location = String(formData.get('location') ?? '').trim();

  if (!name) return { status: 'error', message: 'Showroom name is required.' };
  if (!branchCode) return { status: 'error', message: 'Branch code is required — this must match the code TopServ exports use for this branch.' };

  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('dealers')
    .insert({ name, branch_code: branchCode, location: location || null })
    .select('id')
    .single();
  if (error) {
    return {
      status: 'error',
      message: error.message.includes('duplicate key') ? `Branch code '${branchCode}' is already in use.` : error.message,
    };
  }

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'dealer.create',
    entityType: 'dealers',
    entityId: data.id,
    after: { name, branchCode, location },
  });

  revalidatePath('/admin/dealers');
  return { status: 'success', message: 'Showroom added.' };
}

export async function setDealerStatusAction(formData: FormData): Promise<void> {
  const admin = await requireAdminRole(['SUPER_ADMIN']);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!id || !status) return;

  const db = getServiceRoleClient();
  const { error } = await db.from('dealers').update({ status }).eq('id', id);
  if (error) throw new Error(error.message);

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'dealer.status_change',
    entityType: 'dealers',
    entityId: id,
    after: { status },
  });

  revalidatePath('/admin/dealers');
}
