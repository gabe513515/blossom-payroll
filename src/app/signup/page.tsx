import { SignInScreen } from "@/components/SignInScreen";
import { planByTier } from "@/lib/plans";

type PageProps = {
  searchParams?: Promise<{ portal?: string | string[]; plan?: string | string[] }>;
};

export default async function SignUpPage({ searchParams }: PageProps) {
  const params = searchParams ? await searchParams : {};
  const rawPortal = Array.isArray(params.portal) ? params.portal[0] : params.portal;
  const rawPlan = Array.isArray(params.plan) ? params.plan[0] : params.plan;
  const initialPortal = rawPortal === "employee" ? "employee" : "employer";
  const initialPlan = planByTier((rawPlan ?? "").toLowerCase())?.tier ?? null;
  return (
    <SignInScreen
      initialMode="signup"
      initialPortal={initialPortal}
      initialPlan={initialPlan}
      redirectIfSignedIn
    />
  );
}
