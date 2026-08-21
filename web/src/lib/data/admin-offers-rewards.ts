// Admin-side offers/rewards listing — shows every status (draft/active/
// expired/deactivated for offers; draft/active/inactive for rewards),
// unlike the customer-facing offers-rewards.ts which only surfaces
// currently-active ones.

import { getServiceRoleClient } from '../../../../src/lib/db';

export interface AdminOffer {
  id: string;
  title: string;
  description: string;
  eligibleTierId: string | null;
  eligibleTierName: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: string;
}

export async function listAllOffers(): Promise<AdminOffer[]> {
  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('offers')
    .select('id, title, description, eligible_tier_id, starts_at, ends_at, status, loyalty_tiers(name)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Failed to load offers: ${error.message}`);

  return (data as any[]).map((o) => ({
    id: o.id,
    title: o.title,
    description: o.description,
    eligibleTierId: o.eligible_tier_id,
    eligibleTierName: o.loyalty_tiers?.name ?? null,
    startsAt: o.starts_at,
    endsAt: o.ends_at,
    status: o.status,
  }));
}

export interface AdminReward {
  id: string;
  name: string;
  description: string | null;
  requiredPoints: number;
  eligibleTierId: string | null;
  eligibleTierName: string | null;
  quantityAvailable: number | null;
  quantityRedeemed: number;
  status: string;
}

export async function listAllRewards(): Promise<AdminReward[]> {
  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('rewards')
    .select(
      'id, name, description, required_points, eligible_tier_id, quantity_available, quantity_redeemed, status, loyalty_tiers(name)'
    )
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Failed to load rewards: ${error.message}`);

  return (data as any[]).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    requiredPoints: r.required_points,
    eligibleTierId: r.eligible_tier_id,
    eligibleTierName: r.loyalty_tiers?.name ?? null,
    quantityAvailable: r.quantity_available,
    quantityRedeemed: r.quantity_redeemed,
    status: r.status,
  }));
}
