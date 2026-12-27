import { requireManager, viewerJson } from "@/lib/access";
import { DEFAULT_ACCOUNT_MAP } from "@/lib/accounting-journal";
import { encryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const row = (
      await sql<{ provider: string; realm_id: string; mapping: string }>(
        "select provider, realm_id, mapping from accounting_connections where company_id = $1",
        [manager.companyId],
      )
    )[0];
    return viewerJson({
      provider: row?.provider ?? "",
      realmId: row?.realm_id ?? "",
      mapping: row?.mapping ? JSON.parse(row.mapping) : DEFAULT_ACCOUNT_MAP,
      quickbooksConfigured: Boolean(process.env.QBO_CLIENT_ID?.trim()),
      xeroConfigured: Boolean(process.env.XERO_CLIENT_ID?.trim()),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const provider = body.provider === "xero" ? "xero" : body.provider === "quickbooks" ? "quickbooks" : "";
    await sql(
      `insert into accounting_connections (company_id, provider, realm_id, access_token, mapping, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (company_id) do update set provider = excluded.provider, realm_id = excluded.realm_id,
         access_token = excluded.access_token, mapping = excluded.mapping, updated_at = now()`,
      [
        manager.companyId,
        provider,
        String(body.realmId ?? ""),
        body.accessToken ? encryptSecret(String(body.accessToken)) : "",
        JSON.stringify(body.mapping ?? DEFAULT_ACCOUNT_MAP),
      ],
    );
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
