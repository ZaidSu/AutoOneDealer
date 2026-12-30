// Vehicle Titles was removed. This keeps old links working.
import { redirect } from "next/navigation";

export default function Gone() {
  redirect("/loans");
}
