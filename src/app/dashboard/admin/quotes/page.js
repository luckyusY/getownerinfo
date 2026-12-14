import { guardRole } from "@/lib/guardRole";
import { ROLES } from "@/lib/constants";
import QuotesPanel from "../QuotesPanel";

export const metadata = { title: "Quotes · Admin" };

export default function AdminQuotesPage() {
  guardRole(ROLES.ADMIN);
  return <QuotesPanel />;
}
