import { getServiceRoleClient } from '../../../../src/lib/db';

export interface Offer {
  id: string;
  title: string;
  description: string;
  bannerImageUrl: string | null;
  terms: string | null;
  eligibleTierName: string | null;
  endsAt: string | null;
}

export async function getActiveOffers(currentTierId: string | null): Promise<Offer[]> {
  const db = getServiceRoleClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await db
    .from('offers')
    .select('id, title, description, banner_image_url, terms, ends_at, starts_at, eligible_tier_id, loyalty_tiers(name)')
    .eq('status', 'active')
    .or(`starts_at.is.null,starts_at.lte.${nowIso}`)
    .or(`ends_at.is.null,ends_at.gte.${nowIso}`);
  if (error) throw new Error(`Failed to load offers: ${error.message}`);

  return (data as any[])
    .filter((o) => !o.eligible_tier_id || o.eligible_tier_id === currentTierId)
    .map((o) => ({
      id: o.id,
      title: o.title,
      description: o.description,
      bannerImageUrl: o.banner_image_url,
      terms: o.terms,
      eligibleTierName: o.loyalty_tiers?.name ?? null,
      endsAt: o.ends_at,
    }));
}

export interface Reward {
  id: string;
  name: string;
  description: string | null;
  /** Max points redeemable against this category per visit (Loyalty_Redemption_Plan.xlsx). */
  cap: number;
  eligibleTierName: string | null;
  terms: string | null;
}

/**
 * Redemption is 100% staff-mediated (Loyalty_Redemption_Plan.xlsx,
 * confirmed with the business) — customers never redeem themselves here,
 * they only see what's available and take it up with their Service
 * Advisor in person. See RedemptionForm in the admin customer profile.
 */
export async function getActiveRewards(currentTierId: string | null): Promise<Reward[]> {
  const db = getServiceRoleClient();

  const { data, error } = await db
    .from('rewards')
    .select('id, name, description, required_points, eligible_tier_id, terms, loyalty_tiers(name)')
    .eq('status', 'active');
  if (error) throw new Error(`Failed to load rewards: ${error.message}`);

  return (data as any[])
    .filter((r) => !r.eligible_tier_id || r.eligible_tier_id === currentTierId)
    .map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      cap: r.required_points,
      eligibleTierName: r.loyalty_tiers?.name ?? null,
      terms: r.terms,
    }));
}
