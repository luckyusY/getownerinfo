import { guardRole } from "@/lib/guardRole";
import { ROLES } from "@/lib/constants";
import DealsPanel from "../DealsPanel";

export const metadata = { title: "Deals · Admin" };

export default function AdminDealsPage() {
  guardRole(ROLES.ADMIN);
  return <DealsPanel />;
}
