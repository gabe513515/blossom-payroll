import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { deleteBinPrepLog } from "@/lib/pos-bin-store";
import { requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const { id } = await context.params;
    await deleteBinPrepLog(viewer.companyId, requiredId(id, "Prep log"));
    return viewerJson({ ok: true });
  });
}
