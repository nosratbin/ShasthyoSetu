import { handle, requireRole } from "@/lib/auth/guard";
import { requestsForDonor } from "@/server/blood";

// Open requests this donor can give to, without any patient details.
export const GET = handle(async () => {
  const user = await requireRole("donor");
  return Response.json(await requestsForDonor(user.id));
});
