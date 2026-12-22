import { accountSub, verifyPasswordAccount } from "@/lib/accounts";
import { appOrigin, createSessionCookie, redirectWithCookies } from "@/lib/session";
import { signedInHomePath } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  try {
    const account = await verifyPasswordAccount(token);
    return redirectWithCookies(new URL(signedInHomePath(account.email, true), appOrigin(request)), [
      await createSessionCookie(request, {
        sub: accountSub(account),
        email: account.email,
        name: account.name,
        emailVerified: true,
      }),
    ]);
  } catch {
    const failed = new URL("/signin", appOrigin(request));
    failed.searchParams.set("error", "verify");
    return redirectWithCookies(failed, []);
  }
}
