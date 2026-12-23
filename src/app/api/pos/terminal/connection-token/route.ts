import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { syncConnectAccount } from "@/lib/pos-connect";
import { createTerminalConnectionToken } from "@/lib/pos-terminal";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    await syncConnectAccount(viewer.companyId).catch(() => undefined);
    const token = await createTerminalConnectionToken(viewer.companyId);
    return viewerJson(token);
  });
}
