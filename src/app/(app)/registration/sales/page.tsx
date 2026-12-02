// The registration area was removed. Old bookmarks land on the Sales page.
import { redirect } from "next/navigation";

export default function RegistrationGone() {
  redirect("/sales");
}
