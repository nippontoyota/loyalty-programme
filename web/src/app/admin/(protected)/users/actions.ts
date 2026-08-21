'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export async function setAdminStatusAction(formData: FormData): Promise<void> {
  const admin = await requireAdminRole(['SUPER_ADMIN']);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (!id || !status) return;
  if (id === admin.adminId) throw new Error('Cannot change your own status.');

  const db = getServiceRoleClient();
  const { error } = await db.from('admin_users').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'admin_user.status_change',
    entityType: 'admin_users',
    entityId: id,
    after: { status },
  });

  revalidatePath('/admin/users');
}
