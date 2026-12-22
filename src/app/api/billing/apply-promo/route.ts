import { requireOwner, viewerJson } from "@/lib/access";
import { complimentaryUnlockFromPromo, readCompanyBilling } from "@/lib/billing";
import { planByTier } from "@/lib/plans";
import { lookupPromoCode, normalizePromoCode, partialPromoAppliedMessage } from "@/lib/promo";
import { accountKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    if (!(await rateLimit(accountKey("billing-apply-promo", owner.email), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many promo code attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const code = normalizePromoCode(body.promoCode);
    if (!code) throw new HttpError(400, "Enter a promo code.");

    const promo = await lookupPromoCode(code);
    if (!promo) throw new HttpError(400, "That promo code is not valid.");

    if (promo.percentOff >= 100) {
      const billing = await readCompanyBilling(owner.companyId);
      const requestedPlan = typeof body.planTier === "string" ? planByTier(body.planTier) : null;
      const planTier = requestedPlan?.tier ?? billing.planTier ?? "scale";
      await complimentaryUnlockFromPromo({
        companyId: owner.companyId,
        planTier,
        promo,
      });
      return viewerJson({
        unlocked: true,
        posUnlocked: true,
        promoCode: promo.code,
        percentOff: promo.percentOff,
        planTier,
        message: `Promo code ${promo.code} unlocked this company, including Blossom POS.`,
      });
    }

    return viewerJson({
      unlocked: false,
      applied: true,
      promoCode: promo.code,
      percentOff: promo.percentOff,
      duration: promo.duration,
      message: partialPromoAppliedMessage(promo.code, promo.percentOff),
    });
  } catch (error) {
    return jsonError(error);
  }
}
