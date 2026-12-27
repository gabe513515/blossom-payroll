import { requireManager } from "@/lib/access";
import { decryptSecret, encryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { isValidAbaRouting, normalizeEin } from "@/lib/nacha";
import { requireStepUp } from "@/lib/step-up";
import { asRecord, HttpError, jsonError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

type SettingsRow = { name: string; ein: string; ach_bank_routing: string; ach_bank_name: string };

async function loadSettings(companyId: number) {
  const row = (
    await sql<SettingsRow>(
      "select name, ein, ach_bank_routing, ach_bank_name from companies where id = $1",
      [companyId],
    )
  )[0];
  if (!row) throw new HttpError(404, "Company was not found.");
  return {
    companyName: row.name,
    ein: decryptSecret(row.ein ?? ""),
    bankRouting: decryptSecret(row.ach_bank_routing ?? ""),
    bankName: row.ach_bank_name ?? "",
  };
}

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    return Response.json(await loadSettings(manager.companyId), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const ein = normalizeEin(optionalString(body.ein, "EIN", 12));
    const bankRouting = optionalString(body.bankRouting, "Bank routing number", 9).replace(/\s/g, "");
    const bankName = optionalString(body.bankName, "Bank name", 23);
    if (ein !== "" && !/^\d{9}$/.test(ein)) throw new HttpError(400, "EIN must be 9 digits (for example 12-3456789).");
    if (bankRouting !== "" && !isValidAbaRouting(bankRouting)) {
      throw new HttpError(400, "Bank routing number must be a valid 9-digit ABA routing number.");
    }
    await sql(
      "update companies set ein = $1, ach_bank_routing = $2, ach_bank_name = $3 where id = $4",
      [ein ? encryptSecret(ein) : "", bankRouting ? encryptSecret(bankRouting) : "", bankName, manager.companyId],
    );
    return Response.json(await loadSettings(manager.companyId), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
