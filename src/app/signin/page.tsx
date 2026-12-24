import { SignInScreen } from "@/components/SignInScreen";

type PageProps = {
  searchParams?: Promise<{ portal?: string | string[] }>;
};

export default async function SignInPage({ searchParams }: PageProps) {
  const params = searchParams ? await searchParams : {};
  const rawPortal = Array.isArray(params.portal) ? params.portal[0] : params.portal;
  const initialPortal = rawPortal === "employee" ? "employee" : "employer";
  return <SignInScreen initialMode="signin" initialPortal={initialPortal} redirectIfSignedIn />;
}
